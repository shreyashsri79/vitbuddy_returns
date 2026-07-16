// Package materials — vault + wallet + payouts (spec 04 §9, 03 §8.4/§8.6).
package materials

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/authz"
	"vitbuddy/backend/internal/cursor"
	"vitbuddy/backend/internal/db"
)

const pageLimit = 20

// Payments is the slice of the payments service we consume (consumer-declared).
type Payments interface {
	CreateForPurchase(ctx context.Context, tx pgx.Tx, purchaseID, userID string, amountPaise int64) (string, error)
	KeyID() string
}

// Notifier is the outbox enqueue hook (notifications service).
type Notifier interface {
	Enqueue(ctx context.Context, tx pgx.Tx, userID, ntype, title, body, deeplink string) error
}

type Service struct {
	pool           *pgxpool.Pool
	payments       Payments
	notifier       Notifier
	platformFeePct int
}

func NewService(pool *pgxpool.Pool, payments Payments, notifier Notifier, platformFeePct int) *Service {
	return &Service{pool: pool, payments: payments, notifier: notifier, platformFeePct: platformFeePct}
}

var errNotFound = errors.New("not found")

// ---- browse / detail (9.1–9.2) ----

const matCols = `
	m.id::text, m.course_code, m.category::text, m.faculty_tag, m.title, m.description,
	m.tier::text, m.price_paise, m.mime_type, m.file_size, m.page_count,
	m.score, m.download_count, m.created_at,
	u.id::text, u.full_name, COALESCE(u.reg_no, ''),
	COALESCE((SELECT value FROM votes v WHERE v.votable_type='material' AND v.votable_id=m.id AND v.user_id=$1::uuid), 0),
	EXISTS (SELECT 1 FROM material_purchases p WHERE p.material_id=m.id AND p.buyer_id=$1::uuid AND p.status='paid'),
	m.uploader_id = $1::uuid`

func scanMaterial(row pgx.Row) (*MaterialDTO, error) {
	var m MaterialDTO
	var isUploader bool
	err := row.Scan(&m.ID, &m.CourseCode, &m.Category, &m.FacultyTag, &m.Title, &m.Description,
		&m.Tier, &m.PricePaise, &m.MimeType, &m.FileSize, &m.PageCount,
		&m.Score, &m.DownloadCount, &m.CreatedAt,
		&m.Uploader.ID, &m.Uploader.FullName, &m.Uploader.RegNo,
		&m.MyVote, &m.Purchased, &isUploader)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	m.CanView = m.Tier == "free" || m.Purchased || isUploader
	return &m, nil
}

type BrowseFilter struct {
	Course, Category, Faculty, Tier, Sort, Query, Cursor string
}

func (s *Service) Browse(ctx context.Context, viewerID string, f BrowseFilter) ([]MaterialDTO, cursor.Meta, error) {
	before, beforeID, _ := cursor.Decode(f.Cursor)
	order := `ORDER BY m.created_at DESC, m.id DESC`
	if f.Sort == "top" {
		order = `ORDER BY m.score DESC, m.created_at DESC, m.id DESC`
	}
	q := `SELECT ` + matCols + `
		FROM course_materials m JOIN users u ON u.id = m.uploader_id
		WHERE m.status = 'active'
		  AND ($2 = '' OR m.course_code = $2)
		  AND ($3 = '' OR m.category = $3::material_category)
		  AND ($4 = '' OR m.faculty_tag ILIKE '%' || $4 || '%')
		  AND ($5 = '' OR m.tier = $5::material_tier)
		  AND ($6 = '' OR m.title ILIKE '%' || $6 || '%')
		  AND ($7 = 'top' OR (m.created_at, m.id::text) < ($8, $9))
		` + order + ` LIMIT $10`
	rows, err := s.pool.Query(ctx, q, viewerID, strings.ToUpper(f.Course), f.Category,
		f.Faculty, f.Tier, f.Query, f.Sort, before, beforeID, pageLimit+1)
	if err != nil {
		return nil, cursor.Meta{}, err
	}
	defer rows.Close()
	out := []MaterialDTO{}
	for rows.Next() {
		m, err := scanMaterial(rows)
		if err != nil {
			return nil, cursor.Meta{}, err
		}
		out = append(out, *m)
	}
	if err := rows.Err(); err != nil {
		return nil, cursor.Meta{}, err
	}
	if f.Sort == "top" { // bounded single page for top (same convention as posts)
		if len(out) > pageLimit {
			out = out[:pageLimit]
		}
		return out, cursor.Meta{}, nil
	}
	items, meta := cursor.Page(out, pageLimit, func(m MaterialDTO) (time.Time, string) { return m.CreatedAt, m.ID })
	return items, meta, nil
}

func (s *Service) Get(ctx context.Context, viewerID, id string) (*MaterialDTO, error) {
	m, err := scanMaterial(s.pool.QueryRow(ctx, `SELECT `+matCols+`
		FROM course_materials m JOIN users u ON u.id = m.uploader_id
		WHERE m.id = $2::uuid AND m.status <> 'removed'`, viewerID, id))
	if errors.Is(err, errNotFound) {
		return nil, apperr.New(apperr.NotFound, "Material not found")
	}
	return m, err
}

// ---- create / delete (9.3–9.4) ----

func (s *Service) Create(ctx context.Context, uploaderID string, req createReq) (*MaterialDTO, error) {
	if req.Tier == "paid" {
		if req.PricePaise == nil || *req.PricePaise < 1000 || *req.PricePaise > 500000 {
			return nil, apperr.New(apperr.Validation, "Paid materials need price_paise between 1000 and 500000")
		}
	} else {
		req.PricePaise = nil
	}
	if !strings.HasPrefix(req.FileKey, "material/") {
		return nil, apperr.New(apperr.Validation, "file_key must come from a purpose=material presign")
	}
	var id string
	err := s.pool.QueryRow(ctx, `
		INSERT INTO course_materials (uploader_id, course_code, category, faculty_tag, title,
			description, tier, price_paise, file_key, file_size, mime_type, page_count)
		VALUES ($1::uuid, $2, $3::material_category, $4, $5, $6, $7::material_tier, $8, $9, $10, $11, $12)
		RETURNING id::text`,
		uploaderID, strings.ToUpper(strings.TrimSpace(req.CourseCode)), req.Category, req.FacultyTag,
		req.Title, req.Description, req.Tier, req.PricePaise, req.FileKey, req.FileSize,
		req.MimeType, req.PageCount).Scan(&id)
	if err != nil {
		return nil, err
	}
	return s.Get(ctx, uploaderID, id)
}

// Delete — paid with sales → hidden, not deleted (buyers keep access, 04 §9.4).
func (s *Service) Delete(ctx context.Context, p authz.Principal, id string) error {
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var uploaderID, tier string
		err := tx.QueryRow(ctx, `
			SELECT uploader_id::text, tier::text FROM course_materials
			WHERE id = $1::uuid AND status <> 'removed' FOR UPDATE`, id).Scan(&uploaderID, &tier)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.New(apperr.NotFound, "Material not found")
		}
		if err != nil {
			return err
		}
		if uploaderID != p.UserID && !p.HasRole(authz.RoleModerator) {
			return apperr.New(apperr.Forbidden, "Only the uploader or a moderator can remove this material")
		}
		target := "removed"
		if tier == "paid" {
			var sales int
			if err := tx.QueryRow(ctx, `
				SELECT count(*) FROM material_purchases
				WHERE material_id = $1::uuid AND status = 'paid'`, id).Scan(&sales); err != nil {
				return err
			}
			if sales > 0 {
				target = "hidden"
			}
		}
		_, err = tx.Exec(ctx,
			`UPDATE course_materials SET status = $2::material_status WHERE id = $1::uuid`, id, target)
		return err
	})
}

// ---- download (9.5) — free tier only ----

// FileForDownload returns the object key after checks; increments download_count.
func (s *Service) FileForDownload(ctx context.Context, viewerID, id string) (fileKey string, err error) {
	var tier string
	err = s.pool.QueryRow(ctx, `
		SELECT tier::text, file_key FROM course_materials
		WHERE id = $1::uuid AND status = 'active'`, id).Scan(&tier, &fileKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", apperr.New(apperr.NotFound, "Material not found")
	}
	if err != nil {
		return "", err
	}
	if tier != "free" {
		return "", apperr.New(apperr.Forbidden, "Paid materials are viewable only in the app after purchase")
	}
	_, err = s.pool.Exec(ctx,
		`UPDATE course_materials SET download_count = download_count + 1 WHERE id = $1::uuid`, id)
	return fileKey, err
}

// ---- purchase (9.6) + settlement (03 §8.4) ----

type PurchaseResult struct {
	PurchaseID      string `json:"purchase_id"`
	RazorpayOrderID string `json:"razorpay_order_id"`
	RazorpayKeyID   string `json:"razorpay_key_id"`
	AmountPaise     int64  `json:"amount_paise"`
}

func (s *Service) Purchase(ctx context.Context, buyerID, materialID string) (*PurchaseResult, error) {
	var result *PurchaseResult
	err := db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var uploaderID, tier string
		var price *int64
		err := tx.QueryRow(ctx, `
			SELECT uploader_id::text, tier::text, price_paise FROM course_materials
			WHERE id = $1::uuid AND status = 'active' FOR UPDATE`, materialID).
			Scan(&uploaderID, &tier, &price)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.New(apperr.NotFound, "Material not found")
		}
		if err != nil {
			return err
		}
		if tier != "paid" || price == nil {
			return apperr.New(apperr.Validation, "This material is free — no purchase needed")
		}
		if uploaderID == buyerID {
			return apperr.New(apperr.Validation, "You uploaded this material")
		}

		sellerCut := *price - *price*int64(s.platformFeePct)/100

		// Reuse a pending purchase (abandoned checkout) or create one; a paid
		// one is a conflict.
		var purchaseID, status string
		err = tx.QueryRow(ctx, `
			SELECT id::text, status FROM material_purchases
			WHERE material_id = $1::uuid AND buyer_id = $2::uuid FOR UPDATE`,
			materialID, buyerID).Scan(&purchaseID, &status)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			if err := tx.QueryRow(ctx, `
				INSERT INTO material_purchases (material_id, buyer_id, price_paise, seller_cut_paise)
				VALUES ($1::uuid, $2::uuid, $3, $4) RETURNING id::text`,
				materialID, buyerID, *price, sellerCut).Scan(&purchaseID); err != nil {
				return err
			}
		case err != nil:
			return err
		case status == "paid":
			return apperr.New(apperr.Conflict, "You already own this material")
		}

		gatewayOrderID, err := s.payments.CreateForPurchase(ctx, tx, purchaseID, buyerID, *price)
		if err != nil {
			return err
		}
		result = &PurchaseResult{
			PurchaseID: purchaseID, RazorpayOrderID: gatewayOrderID,
			RazorpayKeyID: s.payments.KeyID(), AmountPaise: *price,
		}
		return nil
	})
	return result, err
}

// OnPurchaseCaptured — payments.PurchaseSettler. Runs inside the capture
// transaction: purchase → paid, seller wallet credited exactly price − fee%.
func (s *Service) OnPurchaseCaptured(ctx context.Context, tx pgx.Tx, purchaseID string) error {
	var materialID, buyerID, status string
	var sellerCut int64
	err := tx.QueryRow(ctx, `
		SELECT material_id::text, buyer_id::text, status, seller_cut_paise
		FROM material_purchases WHERE id = $1::uuid FOR UPDATE`, purchaseID).
		Scan(&materialID, &buyerID, &status, &sellerCut)
	if err != nil {
		return err
	}
	if status == "paid" {
		return nil // replay
	}
	if _, err := tx.Exec(ctx,
		`UPDATE material_purchases SET status = 'paid' WHERE id = $1::uuid`, purchaseID); err != nil {
		return err
	}
	var sellerID, title string
	if err := tx.QueryRow(ctx, `
		SELECT uploader_id::text, title FROM course_materials WHERE id = $1::uuid`, materialID).
		Scan(&sellerID, &title); err != nil {
		return err
	}
	if err := mutateWallet(ctx, tx, sellerID, "material_sale_credit", sellerCut, &purchaseID); err != nil {
		return err
	}
	return s.notifier.Enqueue(ctx, tx, sellerID, "material_sold",
		"Your material sold 💸", "\""+title+"\" was purchased. Wallet credited.",
		"/vault/materials/"+materialID)
}

// ---- wallet core (01 §6 invariant) ----

// mutateWallet inserts a ledger row and moves the balance in one transaction.
// Debits (negative amount) are guarded: 0 rows updated → INSUFFICIENT_FUNDS.
func mutateWallet(ctx context.Context, tx pgx.Tx, userID, entryType string, amountPaise int64, refID *string) error {
	if _, err := tx.Exec(ctx, `
		INSERT INTO wallets (user_id) VALUES ($1::uuid) ON CONFLICT (user_id) DO NOTHING`, userID); err != nil {
		return err
	}
	var balanceAfter int64
	err := tx.QueryRow(ctx, `
		UPDATE wallets SET balance_paise = balance_paise + $2, updated_at = now()
		WHERE user_id = $1::uuid AND balance_paise + $2 >= 0
		RETURNING balance_paise`, userID, amountPaise).Scan(&balanceAfter)
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.New(apperr.InsufficientFunds, "Wallet balance too low")
	}
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO wallet_ledger (user_id, entry_type, amount_paise, balance_after, reference_id)
		VALUES ($1::uuid, $2::ledger_entry_type, $3, $4, $5::uuid)`,
		userID, entryType, amountPaise, balanceAfter, refID)
	return err
}

// ---- me: purchases / uploads / wallet / payouts (9.8–9.11) ----

func (s *Service) MyPurchases(ctx context.Context, userID string) ([]PurchaseDTO, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT p.id::text, p.material_id::text, m.title, m.course_code, p.price_paise, p.status, p.created_at
		FROM material_purchases p JOIN course_materials m ON m.id = p.material_id
		WHERE p.buyer_id = $1::uuid ORDER BY p.created_at DESC LIMIT 200`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []PurchaseDTO{}
	for rows.Next() {
		var p PurchaseDTO
		if err := rows.Scan(&p.ID, &p.MaterialID, &p.MaterialTitle, &p.CourseCode,
			&p.PricePaise, &p.Status, &p.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

func (s *Service) MyMaterials(ctx context.Context, userID string) ([]MaterialDTO, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+matCols+`
		FROM course_materials m JOIN users u ON u.id = m.uploader_id
		WHERE m.uploader_id = $1::uuid AND m.status <> 'removed'
		ORDER BY m.created_at DESC LIMIT 200`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []MaterialDTO{}
	for rows.Next() {
		m, err := scanMaterial(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *m)
	}
	return out, rows.Err()
}

type WalletDTO struct {
	BalancePaise int64            `json:"balance_paise"`
	Ledger       []LedgerEntryDTO `json:"ledger"`
}

func (s *Service) Wallet(ctx context.Context, userID string) (*WalletDTO, error) {
	w := &WalletDTO{Ledger: []LedgerEntryDTO{}}
	err := s.pool.QueryRow(ctx,
		`SELECT balance_paise FROM wallets WHERE user_id = $1::uuid`, userID).Scan(&w.BalancePaise)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `
		SELECT id, entry_type::text, amount_paise, balance_after, reference_id::text, created_at
		FROM wallet_ledger WHERE user_id = $1::uuid ORDER BY id DESC LIMIT 100`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var e LedgerEntryDTO
		if err := rows.Scan(&e.ID, &e.EntryType, &e.AmountPaise, &e.BalanceAfter,
			&e.ReferenceID, &e.CreatedAt); err != nil {
			return nil, err
		}
		w.Ledger = append(w.Ledger, e)
	}
	return w, rows.Err()
}

// RequestPayout — money debited from wallet at request time, not payout
// success (spec 03 §8.6 — prevents double-withdrawal races).
func (s *Service) RequestPayout(ctx context.Context, userID string, amountPaise int64, upiVpa string) (*PayoutDTO, error) {
	if amountPaise < 10000 {
		return nil, apperr.New(apperr.Validation, "Minimum payout is ₹100")
	}
	if !strings.Contains(upiVpa, "@") {
		return nil, apperr.New(apperr.Validation, "upi_vpa doesn't look like a UPI ID")
	}
	var out PayoutDTO
	err := db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			INSERT INTO payouts (user_id, amount_paise, upi_vpa)
			VALUES ($1::uuid, $2, $3)
			RETURNING id::text, amount_paise, upi_vpa, status, failure_reason, created_at`,
			userID, amountPaise, upiVpa).
			Scan(&out.ID, &out.AmountPaise, &out.UpiVpa, &out.Status, &out.FailureReason, &out.CreatedAt)
		if err != nil {
			return err
		}
		return mutateWallet(ctx, tx, userID, "payout_debit", -amountPaise, &out.ID)
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (s *Service) MyPayouts(ctx context.Context, userID string) ([]PayoutDTO, error) {
	return s.listPayouts(ctx,
		`SELECT id::text, user_id::text, amount_paise, upi_vpa, status, failure_reason, created_at
		 FROM payouts WHERE user_id = $1::uuid ORDER BY created_at DESC LIMIT 100`, userID)
}

// ---- admin payouts (11.15–11.16) ----

func (s *Service) AdminPayouts(ctx context.Context, status string) ([]PayoutDTO, error) {
	if status == "" {
		status = "requested"
	}
	return s.listPayouts(ctx,
		`SELECT id::text, user_id::text, amount_paise, upi_vpa, status, failure_reason, created_at
		 FROM payouts WHERE status = $1 ORDER BY created_at LIMIT 200`, status)
}

func (s *Service) listPayouts(ctx context.Context, q string, arg any) ([]PayoutDTO, error) {
	rows, err := s.pool.Query(ctx, q, arg)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []PayoutDTO{}
	for rows.Next() {
		var p PayoutDTO
		if err := rows.Scan(&p.ID, &p.UserID, &p.AmountPaise, &p.UpiVpa, &p.Status,
			&p.FailureReason, &p.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// ProcessPayout — v1 semi-manual (03 §8.6): admin confirms the RazorpayX
// transfer happened out-of-band; we record it.
func (s *Service) ProcessPayout(ctx context.Context, payoutID string, gatewayPayoutID *string) error {
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var status, userID string
		err := tx.QueryRow(ctx,
			`SELECT status, user_id::text FROM payouts WHERE id = $1::uuid FOR UPDATE`, payoutID).
			Scan(&status, &userID)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.New(apperr.NotFound, "Payout not found")
		}
		if err != nil {
			return err
		}
		if status != "requested" && status != "processing" {
			return apperr.New(apperr.InvalidState, "Payout already settled")
		}
		if _, err := tx.Exec(ctx, `
			UPDATE payouts SET status = 'paid', gateway_payout_id = $2, updated_at = now()
			WHERE id = $1::uuid`, payoutID, gatewayPayoutID); err != nil {
			return err
		}
		return s.notifier.Enqueue(ctx, tx, userID, "payout_update",
			"Payout sent 🏦", "Your withdrawal was transferred to your UPI ID.", "/wallet")
	})
}

// FailPayout — compensating ledger credit refunds the wallet (03 §8.6).
func (s *Service) FailPayout(ctx context.Context, payoutID, reason string) error {
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var status, userID string
		var amount int64
		err := tx.QueryRow(ctx, `
			SELECT status, user_id::text, amount_paise FROM payouts
			WHERE id = $1::uuid FOR UPDATE`, payoutID).Scan(&status, &userID, &amount)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.New(apperr.NotFound, "Payout not found")
		}
		if err != nil {
			return err
		}
		if status != "requested" && status != "processing" {
			return apperr.New(apperr.InvalidState, "Payout already settled")
		}
		if _, err := tx.Exec(ctx, `
			UPDATE payouts SET status = 'failed', failure_reason = $2, updated_at = now()
			WHERE id = $1::uuid`, payoutID, reason); err != nil {
			return err
		}
		// Compensating credit (03 §8.6); ledger enum has no payout-refund type,
		// so it lands as admin_adjustment referencing the payout.
		if err := mutateWallet(ctx, tx, userID, "admin_adjustment", amount, &payoutID); err != nil {
			return err
		}
		return s.notifier.Enqueue(ctx, tx, userID, "payout_update",
			"Payout failed", "Your withdrawal could not be processed; the amount is back in your wallet.", "/wallet")
	})
}
