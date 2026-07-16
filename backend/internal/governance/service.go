// Package governance — gatepass helper, flags & moderation, bans, staff
// accounts, payments reconciliation (spec 04 §11).
package governance

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/auth"
	"vitbuddy/backend/internal/cursor"
	"vitbuddy/backend/internal/db"
	"vitbuddy/backend/internal/mailer"
)

type Notifier interface {
	Enqueue(ctx context.Context, tx pgx.Tx, userID, ntype, title, body, deeplink string) error
}

type Service struct {
	pool     *pgxpool.Pool
	notifier Notifier
	mail     mailer.Mailer
}

func NewService(pool *pgxpool.Pool, notifier Notifier, mail mailer.Mailer) *Service {
	return &Service{pool: pool, notifier: notifier, mail: mail}
}

// ---- leaves (11.1–11.5) ----

type leaveReq struct {
	FromDate       string  `json:"from_date" validate:"required"`
	ToDate         string  `json:"to_date" validate:"required"`
	Destination    string  `json:"destination" validate:"required"`
	ReasonCategory string  `json:"reason_category" validate:"required,oneof=medical family_function internship_interview home_visit other"`
	ReasonInput    *string `json:"reason_input"`
	GeneratedText  string  `json:"generated_text"` // required for 11.2, absent for 11.1
}

type LeaveDTO struct {
	ID             string          `json:"id"`
	FromDate       string          `json:"from_date"`
	ToDate         string          `json:"to_date"`
	Destination    string          `json:"destination"`
	ReasonCategory string          `json:"reason_category"`
	ReasonInput    *string         `json:"reason_input"`
	GeneratedText  string          `json:"generated_text"`
	State          string          `json:"state"`
	Events         []LeaveEventDTO `json:"events,omitempty"`
	CreatedAt      time.Time       `json:"created_at"`
}

type LeaveEventDTO struct {
	FromState *string   `json:"from_state"`
	ToState   string    `json:"to_state"`
	CreatedAt time.Time `json:"created_at"`
}

func (s *Service) leaveFields(ctx context.Context, userID string, req leaveReq) (leaveFields, time.Time, time.Time, error) {
	from, err1 := time.Parse("2006-01-02", req.FromDate)
	to, err2 := time.Parse("2006-01-02", req.ToDate)
	if err1 != nil || err2 != nil || to.Before(from) {
		return leaveFields{}, from, to, apperr.New(apperr.Validation, "from_date/to_date must be YYYY-MM-DD and ordered")
	}
	f := leaveFields{FromDate: from, ToDate: to, Destination: strings.TrimSpace(req.Destination)}
	if req.ReasonInput != nil {
		f.ReasonInput = *req.ReasonInput
	}
	err := s.pool.QueryRow(ctx, `
		SELECT u.full_name, COALESCE(u.reg_no, ''), COALESCE(p.hostel_block, '—'), COALESCE(p.room_no, '—')
		FROM users u LEFT JOIN student_profiles p ON p.user_id = u.id
		WHERE u.id = $1::uuid`, userID).Scan(&f.FullName, &f.RegNo, &f.HostelBlock, &f.RoomNo)
	return f, from, to, err
}

// GenerateLeaveText — stateless preview (11.1).
func (s *Service) GenerateLeaveText(ctx context.Context, userID string, req leaveReq) (string, error) {
	f, _, _, err := s.leaveFields(ctx, userID, req)
	if err != nil {
		return "", err
	}
	text, ok := generateLeaveText(req.ReasonCategory, f)
	if !ok {
		return "", apperr.New(apperr.Validation, "Unknown reason_category")
	}
	return text, nil
}

// CreateLeave — persists as drafted (11.2).
func (s *Service) CreateLeave(ctx context.Context, userID string, req leaveReq) (*LeaveDTO, error) {
	if strings.TrimSpace(req.GeneratedText) == "" {
		return nil, apperr.New(apperr.Validation, "generated_text is required")
	}
	if _, _, _, err := s.leaveFields(ctx, userID, req); err != nil {
		return nil, err
	}
	var id string
	err := db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
			INSERT INTO leave_requests (user_id, from_date, to_date, destination, reason_category, reason_input, generated_text)
			VALUES ($1::uuid, $2::date, $3::date, $4, $5, $6, $7) RETURNING id::text`,
			userID, req.FromDate, req.ToDate, req.Destination, req.ReasonCategory,
			req.ReasonInput, req.GeneratedText).Scan(&id); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO leave_state_events (leave_id, from_state, to_state)
			VALUES ($1::uuid, NULL, 'drafted')`, id)
		return err
	})
	if err != nil {
		return nil, err
	}
	return s.Leave(ctx, userID, id)
}

func (s *Service) MyLeaves(ctx context.Context, userID string) ([]LeaveDTO, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id::text, from_date::text, to_date::text, destination, reason_category,
		       reason_input, generated_text, state::text, created_at
		FROM leave_requests WHERE user_id = $1::uuid ORDER BY created_at DESC LIMIT 100`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []LeaveDTO{}
	for rows.Next() {
		var l LeaveDTO
		if err := rows.Scan(&l.ID, &l.FromDate, &l.ToDate, &l.Destination, &l.ReasonCategory,
			&l.ReasonInput, &l.GeneratedText, &l.State, &l.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

func (s *Service) Leave(ctx context.Context, userID, id string) (*LeaveDTO, error) {
	var l LeaveDTO
	err := s.pool.QueryRow(ctx, `
		SELECT id::text, from_date::text, to_date::text, destination, reason_category,
		       reason_input, generated_text, state::text, created_at
		FROM leave_requests WHERE id = $1::uuid AND user_id = $2::uuid`, id, userID).
		Scan(&l.ID, &l.FromDate, &l.ToDate, &l.Destination, &l.ReasonCategory,
			&l.ReasonInput, &l.GeneratedText, &l.State, &l.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, apperr.New(apperr.NotFound, "Leave not found")
	}
	if err != nil {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `
		SELECT from_state::text, to_state::text, created_at
		FROM leave_state_events WHERE leave_id = $1::uuid ORDER BY id`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var e LeaveEventDTO
		if err := rows.Scan(&e.FromState, &e.ToState, &e.CreatedAt); err != nil {
			return nil, err
		}
		l.Events = append(l.Events, e)
	}
	return &l, rows.Err()
}

// TransitionLeave — owner-driven, per 03 §4.2 (self-reported timeline).
func (s *Service) TransitionLeave(ctx context.Context, userID, id, to string) (*LeaveDTO, error) {
	err := db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var state string
		err := tx.QueryRow(ctx, `
			SELECT state::text FROM leave_requests
			WHERE id = $1::uuid AND user_id = $2::uuid FOR UPDATE`, id, userID).Scan(&state)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.New(apperr.NotFound, "Leave not found")
		}
		if err != nil {
			return err
		}
		if !canTransitionLeave(state, to) {
			return apperr.WithDetails(apperr.InvalidState, "Transition not allowed",
				map[string]string{"from": state, "to": to})
		}
		if _, err := tx.Exec(ctx, `
			UPDATE leave_requests SET state = $2::leave_state, updated_at = now()
			WHERE id = $1::uuid`, id, to); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO leave_state_events (leave_id, from_state, to_state)
			VALUES ($1::uuid, $2::leave_state, $3::leave_state)`, id, state, to)
		return err
	})
	if err != nil {
		return nil, err
	}
	return s.Leave(ctx, userID, id)
}

// LeaveStats — crowdsourced avg hours per transition, last 90 days (11.5).
type LeaveStat struct {
	FromState string  `json:"from_state"`
	ToState   string  `json:"to_state"`
	AvgHours  float64 `json:"avg_hours"`
	Samples   int     `json:"samples"`
}

func (s *Service) LeaveStats(ctx context.Context) ([]LeaveStat, error) {
	rows, err := s.pool.Query(ctx, `
		WITH steps AS (
			SELECT leave_id, to_state, created_at,
			       lag(created_at) OVER (PARTITION BY leave_id ORDER BY id) AS prev_at,
			       lag(to_state)   OVER (PARTITION BY leave_id ORDER BY id) AS prev_state
			FROM leave_state_events
			WHERE created_at > now() - interval '90 days'
		)
		SELECT prev_state::text, to_state::text,
		       round(avg(EXTRACT(EPOCH FROM (created_at - prev_at)) / 3600)::numeric, 1),
		       count(*)::int
		FROM steps WHERE prev_at IS NOT NULL
		GROUP BY prev_state, to_state ORDER BY prev_state, to_state`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []LeaveStat{}
	for rows.Next() {
		var st LeaveStat
		if err := rows.Scan(&st.FromState, &st.ToState, &st.AvgHours, &st.Samples); err != nil {
			return nil, err
		}
		out = append(out, st)
	}
	return out, rows.Err()
}

// ---- flags & moderation (11.6–11.8) ----

// flagTargets: how each flaggable type is previewed, hidden, and attributed.
type flagTarget struct {
	table     string
	titleExpr string // SQL expr for the preview title
	authorCol string
	hideSQL   string // statement flipping the content hidden/removed
}

var flagTargets = map[string]flagTarget{
	"post":           {"community_posts", "title", "author_id", `UPDATE community_posts SET is_hidden = TRUE WHERE id = $1::uuid`},
	"comment":        {"comments", "left(body, 120)", "author_id", `UPDATE comments SET is_hidden = TRUE WHERE id = $1::uuid`},
	"material":       {"course_materials", "title", "uploader_id", `UPDATE course_materials SET status = 'removed' WHERE id = $1::uuid`},
	"listing":        {"marketplace_listings", "title", "seller_id", `UPDATE marketplace_listings SET status = 'removed', updated_at = now() WHERE id = $1::uuid`},
	"lost_found":     {"lost_found_items", "title", "reporter_id", `UPDATE lost_found_items SET status = 'removed' WHERE id = $1::uuid`},
	"faculty_review": {"faculty_reviews", "left(COALESCE(body, 'review'), 120)", "author_id", `UPDATE faculty_reviews SET is_hidden = TRUE WHERE id = $1::uuid`},
	"announcement":   {"announcements", "title", "author_id", `UPDATE announcements SET is_hidden = TRUE WHERE id = $1::uuid`},
}

func (s *Service) CreateFlag(ctx context.Context, reporterID, ftype, fid, reason string) error {
	t, ok := flagTargets[ftype]
	if !ok {
		return apperr.New(apperr.Validation, "Unknown flaggable_type")
	}
	var exists bool
	if err := s.pool.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM `+t.table+` WHERE id = $1::uuid)`, fid).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return apperr.New(apperr.NotFound, "Content not found")
	}
	_, err := s.pool.Exec(ctx, `
		INSERT INTO content_flags (reporter_id, flaggable_type, flaggable_id, reason)
		VALUES ($1::uuid, $2::flaggable_type, $3::uuid, $4)`, reporterID, ftype, fid, reason)
	if err != nil && strings.Contains(err.Error(), "23505") {
		return apperr.New(apperr.Conflict, "You already flagged this")
	}
	return err
}

type FlagDTO struct {
	ID            string    `json:"id"`
	FlaggableType string    `json:"flaggable_type"`
	FlaggableID   string    `json:"flaggable_id"`
	Reason        string    `json:"reason"`
	Status        string    `json:"status"`
	Preview       *string   `json:"preview"`
	Reporter      string    `json:"reporter_reg_no"`
	CreatedAt     time.Time `json:"created_at"`
}

func (s *Service) FlagQueue(ctx context.Context, status, cur string) ([]FlagDTO, cursor.Meta, error) {
	if status == "" {
		status = "open"
	}
	before, beforeID, _ := cursor.Decode(cur)
	rows, err := s.pool.Query(ctx, `
		SELECT f.id::text, f.flaggable_type::text, f.flaggable_id::text, f.reason, f.status::text,
		       f.created_at, COALESCE(u.reg_no, u.email::text)
		FROM content_flags f JOIN users u ON u.id = f.reporter_id
		WHERE f.status = $1::flag_status AND (f.created_at, f.id::text) < ($2, $3)
		ORDER BY f.created_at DESC, f.id DESC LIMIT $4`, status, before, beforeID, pageLimit+1)
	if err != nil {
		return nil, cursor.Meta{}, err
	}
	defer rows.Close()
	out := []FlagDTO{}
	for rows.Next() {
		var f FlagDTO
		if err := rows.Scan(&f.ID, &f.FlaggableType, &f.FlaggableID, &f.Reason, &f.Status,
			&f.CreatedAt, &f.Reporter); err != nil {
			return nil, cursor.Meta{}, err
		}
		out = append(out, f)
	}
	if err := rows.Err(); err != nil {
		return nil, cursor.Meta{}, err
	}
	// Embed content previews (one query per flag; queue pages are small).
	for i := range out {
		t := flagTargets[out[i].FlaggableType]
		var preview string
		if err := s.pool.QueryRow(ctx,
			`SELECT `+t.titleExpr+` FROM `+t.table+` WHERE id = $1::uuid`, out[i].FlaggableID).
			Scan(&preview); err == nil {
			out[i].Preview = &preview
		}
	}
	items, meta := cursor.Page(out, pageLimit, func(f FlagDTO) (time.Time, string) { return f.CreatedAt, f.ID })
	return items, meta, nil
}

const pageLimit = 20

// ResolveFlag (11.8): dismiss | hide_content | remove_material | remove_listing.
func (s *Service) ResolveFlag(ctx context.Context, modID, flagID, action string, note *string) error {
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		var ftype, fid, status string
		err := tx.QueryRow(ctx, `
			SELECT flaggable_type::text, flaggable_id::text, status::text
			FROM content_flags WHERE id = $1::uuid FOR UPDATE`, flagID).Scan(&ftype, &fid, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			return apperr.New(apperr.NotFound, "Flag not found")
		}
		if err != nil {
			return err
		}
		if status != "open" {
			return apperr.New(apperr.InvalidState, "Flag already resolved")
		}

		t := flagTargets[ftype]
		newStatus, actionLog := "dismissed", ""
		switch action {
		case "dismiss":
		case "hide_content":
			newStatus, actionLog = "actioned", "hide_content"
		case "remove_material":
			if ftype != "material" {
				return apperr.New(apperr.Validation, "remove_material only applies to material flags")
			}
			newStatus, actionLog = "actioned", "remove_material"
		case "remove_listing":
			if ftype != "listing" {
				return apperr.New(apperr.Validation, "remove_listing only applies to listing flags")
			}
			newStatus, actionLog = "actioned", "remove_listing"
		default:
			return apperr.New(apperr.Validation, "Unknown action")
		}

		if _, err := tx.Exec(ctx, `
			UPDATE content_flags SET status = $2::flag_status, resolved_by = $3::uuid, resolution_note = $4
			WHERE id = $1::uuid`, flagID, newStatus, modID, note); err != nil {
			return err
		}
		if newStatus == "dismissed" {
			return nil
		}

		// Flip the target + find its author for the notification.
		var authorID string
		if err := tx.QueryRow(ctx,
			`SELECT `+t.authorCol+`::text FROM `+t.table+` WHERE id = $1::uuid`, fid).Scan(&authorID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, t.hideSQL, fid); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO moderation_actions (moderator_id, action, target_user_id, flaggable_type, flaggable_id, note)
			VALUES ($1::uuid, $2, $3::uuid, $4::flaggable_type, $5::uuid, $6)`,
			modID, actionLog, authorID, ftype, fid, note); err != nil {
			return err
		}
		return s.notifier.Enqueue(ctx, tx, authorID, "moderation_notice",
			"Content removed", "One of your posts was removed after review by moderators.", "/")
	})
}

// ---- bans (11.9–11.10) ----

// Ban: status → banned, revoke all refresh tokens; banned-set picks it up ≤30s.
func (s *Service) Ban(ctx context.Context, modID, userID string, until *time.Time, reason string) error {
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE users SET status = 'banned', banned_until = $2, ban_reason = $3, updated_at = now()
			WHERE id = $1::uuid AND status <> 'deleted'`, userID, until, reason)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return apperr.New(apperr.NotFound, "User not found")
		}
		if _, err := tx.Exec(ctx, `
			UPDATE refresh_tokens SET revoked_at = now()
			WHERE user_id = $1::uuid AND revoked_at IS NULL`, userID); err != nil {
			return err
		}
		action := "perm_ban"
		if until != nil {
			action = "temp_ban"
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO moderation_actions (moderator_id, action, target_user_id, note)
			VALUES ($1::uuid, $2, $3::uuid, $4)`, modID, action, userID, reason)
		return err
	})
}

func (s *Service) Unban(ctx context.Context, adminID, userID string) error {
	return db.WithTx(ctx, s.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE users SET status = 'active', banned_until = NULL, ban_reason = NULL, updated_at = now()
			WHERE id = $1::uuid AND status = 'banned'`, userID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return apperr.New(apperr.NotFound, "User is not banned")
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO moderation_actions (moderator_id, action, target_user_id)
			VALUES ($1::uuid, 'unban', $2::uuid)`, adminID, userID)
		return err
	})
}

// ---- admin staff accounts (11.12) ----

func (s *Service) CreateStaffUser(ctx context.Context, email, fullName string) (string, error) {
	raw := make([]byte, 12)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	tempPassword := base64.RawURLEncoding.EncodeToString(raw)
	hash, err := auth.HashPassword(tempPassword)
	if err != nil {
		return "", err
	}
	var id string
	err = s.pool.QueryRow(ctx, `
		INSERT INTO users (email, password_hash, full_name, is_student, status)
		VALUES ($1, $2, $3, FALSE, 'active') RETURNING id::text`, email, hash, fullName).Scan(&id)
	if err != nil {
		if strings.Contains(err.Error(), "23505") {
			return "", apperr.New(apperr.Conflict, "Email already registered")
		}
		return "", err
	}
	// Temp password goes out by email only — never in the API response.
	if err := s.mail.Send(email, "Your VITBuddy staff account",
		fmt.Sprintf("Hello %s,\n\nYour staff account is ready. Temporary password: %s\nPlease change it after first login.", fullName, tempPassword)); err != nil {
		return "", fmt.Errorf("account created but mail failed: %w", err)
	}
	return id, nil
}

// ---- admin payments reconciliation (11.17) ----

type PaymentRow struct {
	ID             string    `json:"id"`
	OrderID        *string   `json:"order_id"`
	PurchaseID     *string   `json:"material_purchase_id"`
	UserRegNo      string    `json:"user_reg_no"`
	AmountPaise    int64     `json:"amount_paise"`
	Status         string    `json:"status"`
	GatewayOrderID string    `json:"gateway_order_id"`
	CreatedAt      time.Time `json:"created_at"`
}

func (s *Service) AdminPayments(ctx context.Context, orderID, user, cur string) ([]PaymentRow, cursor.Meta, error) {
	before, beforeID, _ := cursor.Decode(cur)
	rows, err := s.pool.Query(ctx, `
		SELECT p.id::text, p.order_id::text, p.material_purchase_id::text,
		       COALESCE(u.reg_no, u.email::text), p.amount_paise, p.status::text,
		       p.gateway_order_id, p.created_at
		FROM payments p JOIN users u ON u.id = p.user_id
		WHERE ($1 = '' OR p.order_id = $1::uuid)
		  AND ($2 = '' OR u.reg_no = $2 OR u.email::text = $2)
		  AND (p.created_at, p.id::text) < ($3, $4)
		ORDER BY p.created_at DESC, p.id DESC LIMIT $5`, orderID, user, before, beforeID, pageLimit+1)
	if err != nil {
		return nil, cursor.Meta{}, err
	}
	defer rows.Close()
	out := []PaymentRow{}
	for rows.Next() {
		var p PaymentRow
		if err := rows.Scan(&p.ID, &p.OrderID, &p.PurchaseID, &p.UserRegNo, &p.AmountPaise,
			&p.Status, &p.GatewayOrderID, &p.CreatedAt); err != nil {
			return nil, cursor.Meta{}, err
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, cursor.Meta{}, err
	}
	items, meta := cursor.Page(out, pageLimit, func(p PaymentRow) (time.Time, string) { return p.CreatedAt, p.ID })
	return items, meta, nil
}
