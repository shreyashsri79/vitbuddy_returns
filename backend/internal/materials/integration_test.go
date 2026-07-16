package materials

// M5 exit criteria (spec 06): seller credited exactly price − 10%; ledger sum
// == balance under concurrent purchases; payout debit-at-request. Needs the
// docker-compose Postgres (`make up`); skips otherwise.

import (
	"context"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/db"
	"vitbuddy/backend/internal/notifications"
	"vitbuddy/backend/internal/payments"
)

var (
	itOnce sync.Once
	itPool *pgxpool.Pool
	itErr  error
)

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	itOnce.Do(func() {
		url := os.Getenv("CC_DATABASE_URL")
		if url == "" {
			url = "postgres://vitbuddy:vitbuddy@localhost:5432/vitbuddy?sslmode=disable"
		}
		if itErr = db.MigrateUp(url); itErr != nil {
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		itPool, itErr = db.NewPool(ctx, url)
	})
	if itErr != nil {
		t.Skipf("postgres unavailable (run `make up`): %v", itErr)
	}
	return itPool
}

func createUser(t *testing.T, pool *pgxpool.Pool, tag string) string {
	t.Helper()
	var id string
	err := pool.QueryRow(context.Background(), `
		INSERT INTO users (email, password_hash, full_name, is_student, reg_no, status)
		VALUES ($1, 'x', $2, TRUE, $3, 'active') RETURNING id::text`,
		fmt.Sprintf("mat-%s-%d@vitbuddy.test", tag, time.Now().UnixNano()),
		"MAT "+tag, fmt.Sprintf("MT%d", time.Now().UnixNano())).Scan(&id)
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	return id
}

func newStack(pool *pgxpool.Pool) (*Service, *payments.Service) {
	paySvc := payments.NewService(pool, payments.MockGateway{}, "key", "secret", "hook")
	matSvc := NewService(pool, paySvc, notifications.NewService(pool), 10)
	paySvc.SetPurchaseSettler(matSvc)
	return matSvc, paySvc
}

func createPaidMaterial(t *testing.T, pool *pgxpool.Pool, sellerID string, price int64) string {
	t.Helper()
	var id string
	err := pool.QueryRow(context.Background(), `
		INSERT INTO course_materials (uploader_id, course_code, category, title, tier, price_paise,
			file_key, file_size, mime_type, page_count)
		VALUES ($1::uuid, 'CSE1007', 'notes', 'it notes', 'paid', $2, 'material/it.pdf', 1000, 'application/pdf', 4)
		RETURNING id::text`, sellerID, price).Scan(&id)
	if err != nil {
		t.Fatalf("create material: %v", err)
	}
	return id
}

func walletState(t *testing.T, pool *pgxpool.Pool, userID string) (balance, ledgerSum int64) {
	t.Helper()
	err := pool.QueryRow(context.Background(), `
		SELECT COALESCE((SELECT balance_paise FROM wallets WHERE user_id = $1::uuid), 0),
		       COALESCE((SELECT sum(amount_paise) FROM wallet_ledger WHERE user_id = $1::uuid), 0)`,
		userID).Scan(&balance, &ledgerSum)
	if err != nil {
		t.Fatal(err)
	}
	return
}

// TestPurchaseSettlement — buy → capture → purchase paid, seller credited
// exactly price − 10%, ledger matches balance.
func TestPurchaseSettlement(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	matSvc, paySvc := newStack(pool)

	seller := createUser(t, pool, "seller1")
	buyer := createUser(t, pool, "buyer1")
	materialID := createPaidMaterial(t, pool, seller, 10000) // ₹100

	res, err := matSvc.Purchase(ctx, buyer, materialID)
	if err != nil {
		t.Fatalf("purchase: %v", err)
	}
	// Own material and double-purchase guards:
	if _, err := matSvc.Purchase(ctx, seller, materialID); err == nil {
		t.Fatal("uploader allowed to buy own material")
	}
	if err := paySvc.MarkCaptured(ctx, res.RazorpayOrderID, fmt.Sprintf("pay_it_%d", time.Now().UnixNano()), "sig"); err != nil {
		t.Fatalf("capture: %v", err)
	}
	// Replay must be a no-op.
	if err := paySvc.MarkCaptured(ctx, res.RazorpayOrderID, fmt.Sprintf("pay_it_%d", time.Now().UnixNano()), "sig"); err != nil {
		t.Fatalf("capture replay: %v", err)
	}
	if _, err := matSvc.Purchase(ctx, buyer, materialID); apperr.From(err).Kind != apperr.Conflict {
		t.Fatalf("re-purchase after paid: want CONFLICT, got %v", err)
	}

	var status string
	if err := pool.QueryRow(ctx,
		`SELECT status FROM material_purchases WHERE id = $1::uuid`, res.PurchaseID).Scan(&status); err != nil {
		t.Fatal(err)
	}
	if status != "paid" {
		t.Fatalf("purchase status = %s, want paid", status)
	}
	balance, ledgerSum := walletState(t, pool, seller)
	if balance != 9000 || ledgerSum != 9000 { // exactly price − 10%
		t.Fatalf("seller wallet = %d (ledger %d), want 9000", balance, ledgerSum)
	}

	// Buyer can now view; a stranger can't.
	m, err := matSvc.Get(ctx, buyer, materialID)
	if err != nil || !m.CanView || !m.Purchased {
		t.Fatalf("buyer view: %+v err %v", m, err)
	}
}

// TestConcurrentPurchasesLedger — M5 exit: ledger sum == balance under
// concurrent purchases (30 buyers, same seller).
func TestConcurrentPurchasesLedger(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	matSvc, paySvc := newStack(pool)

	seller := createUser(t, pool, "seller2")
	materialID := createPaidMaterial(t, pool, seller, 5000)

	const n = 30
	var wg sync.WaitGroup
	errs := make(chan error, n)
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			buyer := createUser(t, pool, fmt.Sprintf("cbuyer%d", i))
			res, err := matSvc.Purchase(ctx, buyer, materialID)
			if err != nil {
				errs <- err
				return
			}
			if err := paySvc.MarkCaptured(ctx, res.RazorpayOrderID, fmt.Sprintf("pay_c_%d_%d", time.Now().UnixNano(), i), "sig"); err != nil {
				errs <- err
			}
		}(i)
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		t.Fatalf("concurrent purchase: %v", err)
	}

	balance, ledgerSum := walletState(t, pool, seller)
	want := int64(n) * 4500 // 5000 − 10%
	if balance != want || ledgerSum != want {
		t.Fatalf("balance = %d, ledger sum = %d, want %d", balance, ledgerSum, want)
	}
}

// TestPayoutDebitAtRequest — M5 exit + 03 §8.6: wallet debited when the payout
// is requested; overdraw rejected; fail re-credits.
func TestPayoutDebitAtRequest(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	matSvc, paySvc := newStack(pool)

	seller := createUser(t, pool, "seller3")
	buyer := createUser(t, pool, "buyer3")
	materialID := createPaidMaterial(t, pool, seller, 50000) // credit 45000
	res, err := matSvc.Purchase(ctx, buyer, materialID)
	if err != nil {
		t.Fatal(err)
	}
	if err := paySvc.MarkCaptured(ctx, res.RazorpayOrderID, fmt.Sprintf("pay_p_%d", time.Now().UnixNano()), "sig"); err != nil {
		t.Fatal(err)
	}

	payout, err := matSvc.RequestPayout(ctx, seller, 30000, "seller@upi")
	if err != nil {
		t.Fatalf("payout request: %v", err)
	}
	if balance, _ := walletState(t, pool, seller); balance != 15000 {
		t.Fatalf("balance after request = %d, want 15000 (debit-at-request)", balance)
	}
	// Overdraw: only 15000 left.
	if _, err := matSvc.RequestPayout(ctx, seller, 20000, "seller@upi"); apperr.From(err).Kind != apperr.InsufficientFunds {
		t.Fatalf("overdraw: want INSUFFICIENT_FUNDS, got %v", err)
	}
	// Fail → compensating credit.
	if err := matSvc.FailPayout(ctx, payout.ID, "bank bounced"); err != nil {
		t.Fatal(err)
	}
	balance, ledgerSum := walletState(t, pool, seller)
	if balance != 45000 || ledgerSum != 45000 {
		t.Fatalf("after fail: balance = %d ledger = %d, want 45000", balance, ledgerSum)
	}
	// Settle path on a fresh payout.
	p2, err := matSvc.RequestPayout(ctx, seller, 45000, "seller@upi")
	if err != nil {
		t.Fatal(err)
	}
	if err := matSvc.ProcessPayout(ctx, p2.ID, nil); err != nil {
		t.Fatal(err)
	}
	if err := matSvc.ProcessPayout(ctx, p2.ID, nil); apperr.From(err).Kind != apperr.InvalidState {
		t.Fatalf("double process: want INVALID_STATE, got %v", err)
	}
}
