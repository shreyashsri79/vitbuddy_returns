package services

// M6 exit criteria (spec 06): trip full/cancel behavior, chat push to other
// party, listing expiry + extend. Needs docker-compose Postgres; skips otherwise.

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
		fmt.Sprintf("svc-%s-%d@vitbuddy.test", tag, time.Now().UnixNano()),
		"SVC "+tag, fmt.Sprintf("SV%d", time.Now().UnixNano())).Scan(&id)
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	return id
}

func newSvc(pool *pgxpool.Pool) *Service {
	return NewService(pool, notifications.NewService(pool))
}

func notifCount(t *testing.T, pool *pgxpool.Pool, userID, ntype string) int {
	t.Helper()
	var n int
	if err := pool.QueryRow(context.Background(), `
		SELECT count(*) FROM notifications WHERE user_id = $1::uuid AND type = $2::notification_type`,
		userID, ntype).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// TestCabTripFullConcurrent — seats race: 4-seat trip, creator + 10 joiners →
// exactly 3 more get in, status flips to full, others get CONFLICT.
func TestCabTripFullConcurrent(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := newSvc(pool)

	creator := createUser(t, pool, "cabcreator")
	trip, err := svc.CreateCabTrip(ctx, creator, cabTripReq{
		Destination: "Chennai Airport", DepartsAt: time.Now().Add(24 * time.Hour), SeatsTotal: 4,
	})
	if err != nil {
		t.Fatal(err)
	}

	const n = 10
	var ok, full int64
	var mu sync.Mutex
	var wg sync.WaitGroup
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			uid := createUser(t, pool, fmt.Sprintf("cab%d", i))
			_, err := svc.JoinCabTrip(ctx, uid, trip.ID)
			mu.Lock()
			defer mu.Unlock()
			switch {
			case err == nil:
				ok++
			case apperr.From(err).Kind == apperr.Conflict:
				full++
			default:
				t.Errorf("join: %v", err)
			}
		}(i)
	}
	wg.Wait()
	if ok != 3 || full != 7 {
		t.Fatalf("joined = %d (want 3), rejected = %d (want 7)", ok, full)
	}
	got, err := svc.tripWithMembers(ctx, creator, trip.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != "full" || got.MembersCount != 4 {
		t.Fatalf("status = %s members = %d, want full/4", got.Status, got.MembersCount)
	}

	// Creator leaving cancels + notifies members (M6 exit).
	if err := svc.LeaveCabTrip(ctx, creator, trip.ID); err != nil {
		t.Fatal(err)
	}
	var status string
	if err := pool.QueryRow(ctx, `SELECT status::text FROM cab_trips WHERE id = $1::uuid`, trip.ID).Scan(&status); err != nil {
		t.Fatal(err)
	}
	if status != "cancelled" {
		t.Fatalf("status after creator leave = %s, want cancelled", status)
	}
	var notified int
	if err := pool.QueryRow(ctx, `
		SELECT count(*) FROM notifications WHERE type = 'cab_trip_update' AND deeplink = '/services/cab-trips'
		  AND user_id IN (SELECT user_id FROM cab_trip_members WHERE trip_id = $1::uuid AND user_id <> $2::uuid)`,
		trip.ID, creator).Scan(&notified); err != nil {
		t.Fatal(err)
	}
	if notified != 3 {
		t.Fatalf("cancel notifications = %d, want 3", notified)
	}
}

// TestChatFlow — thread dedupe, message push to other party, unread + read.
func TestChatFlow(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := newSvc(pool)

	seller := createUser(t, pool, "chatseller")
	buyer := createUser(t, pool, "chatbuyer")
	listing, err := svc.CreateListing(ctx, seller, listingReq{
		Category: "books", Title: "DSA book", PricePaise: 20000,
	})
	if err != nil {
		t.Fatal(err)
	}

	threadID, err := svc.OpenChat(ctx, buyer, &listing.ID, nil)
	if err != nil {
		t.Fatal(err)
	}
	dup, err := svc.OpenChat(ctx, buyer, &listing.ID, nil)
	if err != nil || dup != threadID {
		t.Fatalf("dup thread: %s vs %s (%v)", dup, threadID, err)
	}
	if _, err := svc.OpenChat(ctx, seller, &listing.ID, nil); apperr.From(err).Kind != apperr.Validation {
		t.Fatalf("self-chat: want VALIDATION, got %v", err)
	}

	if _, err := svc.SendMessage(ctx, buyer, threadID, "Is this available?"); err != nil {
		t.Fatal(err)
	}
	// Push landed for the seller (M6 exit: chat message pushes to other party).
	if n := notifCount(t, pool, seller, "chat_message"); n != 1 {
		t.Fatalf("seller chat notifications = %d, want 1", n)
	}
	// Unread badge for seller, then reading clears it.
	chats, err := svc.MyChats(ctx, seller)
	if err != nil || len(chats) == 0 {
		t.Fatalf("seller chats: %v %v", chats, err)
	}
	if chats[0].UnreadCount != 1 {
		t.Fatalf("unread = %d, want 1", chats[0].UnreadCount)
	}
	if _, err := svc.Messages(ctx, seller, threadID); err != nil {
		t.Fatal(err)
	}
	chats, _ = svc.MyChats(ctx, seller)
	if chats[0].UnreadCount != 0 {
		t.Fatalf("unread after read = %d, want 0", chats[0].UnreadCount)
	}
	// Outsider can't read the thread.
	outsider := createUser(t, pool, "chatoutsider")
	if _, err := svc.Messages(ctx, outsider, threadID); apperr.From(err).Kind != apperr.Forbidden {
		t.Fatalf("outsider read: want FORBIDDEN, got %v", err)
	}
}

// TestListingExpiryAndExtend — the ExpireListings job statement flips overdue
// listings + notifies; extend brings them back with a fresh window.
func TestListingExpiryAndExtend(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := newSvc(pool)

	seller := createUser(t, pool, "expseller")
	listing, err := svc.CreateListing(ctx, seller, listingReq{
		Category: "cycle", Title: "Old cycle", PricePaise: 150000,
	})
	if err != nil {
		t.Fatal(err)
	}
	// Force overdue, then run the job's statement (same SQL as jobs.Run).
	if _, err := pool.Exec(ctx, `
		UPDATE marketplace_listings SET expires_at = now() - interval '1 hour' WHERE id = $1::uuid`,
		listing.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `
		WITH expired AS (
			UPDATE marketplace_listings SET status = 'expired', updated_at = now()
			WHERE status = 'active' AND expires_at < now()
			RETURNING id, seller_id, title),
		notifs AS (
			INSERT INTO notifications (user_id, type, title, body, deeplink)
			SELECT seller_id, 'listing_expiry', 'Listing expired',
			       '"' || title || '" expired. Extend it for 7 more days?',
			       '/services/listings/' || id::text
			FROM expired RETURNING id)
		INSERT INTO notification_outbox (notification_id) SELECT id FROM notifs`); err != nil {
		t.Fatal(err)
	}
	var status string
	if err := pool.QueryRow(ctx,
		`SELECT status::text FROM marketplace_listings WHERE id = $1::uuid`, listing.ID).Scan(&status); err != nil {
		t.Fatal(err)
	}
	if status != "expired" {
		t.Fatalf("status = %s, want expired", status)
	}
	if n := notifCount(t, pool, seller, "listing_expiry"); n != 1 {
		t.Fatalf("expiry notifications = %d, want 1", n)
	}

	// Extend: expired → active, expires_at ≈ now()+7d (03 §4.3).
	if err := svc.ExtendListing(ctx, seller, listing.ID); err != nil {
		t.Fatal(err)
	}
	var expiresAt time.Time
	if err := pool.QueryRow(ctx, `
		SELECT expires_at FROM marketplace_listings WHERE id = $1::uuid AND status = 'active'`,
		listing.ID).Scan(&expiresAt); err != nil {
		t.Fatalf("listing not active after extend: %v", err)
	}
	if d := time.Until(expiresAt); d < 6*24*time.Hour || d > 8*24*time.Hour {
		t.Fatalf("expires_at %v not ~7 days out", d)
	}
	// Sold listings can't be extended.
	if err := svc.MarkListingSold(ctx, seller, listing.ID); err != nil {
		t.Fatal(err)
	}
	if err := svc.ExtendListing(ctx, seller, listing.ID); apperr.From(err).Kind != apperr.InvalidState {
		t.Fatalf("extend sold: want INVALID_STATE, got %v", err)
	}
}
