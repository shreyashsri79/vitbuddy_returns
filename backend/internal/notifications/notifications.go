// Package notifications: transactional outbox + dispatcher (spec 03 §6).
// Rule: any user-visible notification is inserted in the SAME transaction
// as the domain change, then delivered asynchronously by the dispatcher.
package notifications

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/authz"
	"vitbuddy/backend/internal/httpserver/respond"
)

// Pusher delivers one push. Dev: LogPusher. Prod: FCM client (M8).
type Pusher interface {
	Push(ctx context.Context, userID, title, body, deeplink string) error
}

type LogPusher struct{}

func (LogPusher) Push(_ context.Context, userID, title, body, deeplink string) error {
	slog.Info("push (log pusher)", "user_id", userID, "title", title, "body", body, "deeplink", deeplink)
	return nil
}

type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service { return &Service{pool: pool} }

// Enqueue inserts notification + outbox row inside the caller's transaction.
func (s *Service) Enqueue(ctx context.Context, tx pgx.Tx, userID, ntype, title, body, deeplink string) error {
	var id string
	if err := tx.QueryRow(ctx, `
		INSERT INTO notifications (user_id, type, title, body, deeplink)
		VALUES ($1::uuid, $2::notification_type, $3, $4, $5) RETURNING id::text`,
		userID, ntype, title, body, deeplink).Scan(&id); err != nil {
		return err
	}
	_, err := tx.Exec(ctx,
		`INSERT INTO notification_outbox (notification_id) VALUES ($1::uuid)`, id)
	return err
}

// ---- dispatcher (03 §6): poll → claim FOR UPDATE SKIP LOCKED → worker pool ----

type outboxRow struct {
	ID       int64
	UserID   string
	Title    string
	Body     string
	Deeplink *string
	Attempts int
}

func RunDispatcher(ctx context.Context, pool *pgxpool.Pool, pusher Pusher) {
	for {
		select {
		case <-ctx.Done():
			return
		case <-time.After(2 * time.Second):
		}
		rows, err := claim(ctx, pool)
		if err != nil {
			if ctx.Err() == nil {
				slog.Warn("outbox claim failed", "err", err)
			}
			continue
		}
		if len(rows) == 0 {
			continue
		}
		sem := make(chan struct{}, 16)
		var wg sync.WaitGroup
		for _, row := range rows {
			wg.Add(1)
			sem <- struct{}{}
			go func(r outboxRow) {
				defer wg.Done()
				defer func() { <-sem }()
				deeplink := ""
				if r.Deeplink != nil {
					deeplink = *r.Deeplink
				}
				err := pusher.Push(ctx, r.UserID, r.Title, r.Body, deeplink)
				markResult(ctx, pool, r, err)
			}(row)
		}
		wg.Wait()
	}
}

func claim(ctx context.Context, pool *pgxpool.Pool) ([]outboxRow, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx) //nolint:errcheck

	rows, err := tx.Query(ctx, `
		SELECT o.id, n.user_id::text, n.title, n.body, n.deeplink, o.attempts
		FROM notification_outbox o
		JOIN notifications n ON n.id = o.notification_id
		WHERE o.sent_at IS NULL AND o.next_attempt <= now()
		ORDER BY o.id LIMIT 100
		FOR UPDATE OF o SKIP LOCKED`)
	if err != nil {
		return nil, err
	}
	var out []outboxRow
	for rows.Next() {
		var r outboxRow
		if err := rows.Scan(&r.ID, &r.UserID, &r.Title, &r.Body, &r.Deeplink, &r.Attempts); err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, r)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	// Push the claim window forward so a crash mid-batch retries in 60s
	// instead of double-sending immediately.
	for _, r := range out {
		if _, err := tx.Exec(ctx,
			`UPDATE notification_outbox SET next_attempt = now() + interval '60 seconds' WHERE id = $1`, r.ID); err != nil {
			return nil, err
		}
	}
	return out, tx.Commit(ctx)
}

func markResult(ctx context.Context, pool *pgxpool.Pool, r outboxRow, pushErr error) {
	if pushErr == nil {
		_, err := pool.Exec(ctx,
			`UPDATE notification_outbox SET sent_at = now() WHERE id = $1`, r.ID)
		if err != nil && ctx.Err() == nil {
			slog.Warn("outbox mark sent failed", "err", err)
		}
		return
	}
	// Exponential backoff: 2^attempts * 30s, dead after 6 attempts.
	backoff := time.Duration(1<<min(r.Attempts+1, 6)) * 30 * time.Second
	_, err := pool.Exec(ctx, `
		UPDATE notification_outbox
		SET attempts = attempts + 1, last_error = $2,
		    next_attempt = CASE WHEN attempts + 1 >= 6 THEN 'infinity'::timestamptz
		                        ELSE now() + $3::interval END
		WHERE id = $1`, r.ID, pushErr.Error(), backoff.String())
	if err != nil && ctx.Err() == nil {
		slog.Warn("outbox mark failure failed", "err", err)
	}
}

// ---- HTTP: GET /me/notifications, POST /me/notifications/read (spec 04 §2.5–2.6) ----

type Handler struct{ pool *pgxpool.Pool }

func NewHandler(pool *pgxpool.Pool) *Handler { return &Handler{pool: pool} }

type notificationDTO struct {
	ID        string    `json:"id"`
	Type      string    `json:"type"`
	Title     string    `json:"title"`
	Body      string    `json:"body"`
	Deeplink  *string   `json:"deeplink"`
	ReadAt    *string   `json:"read_at"`
	CreatedAt time.Time `json:"created_at"`
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	p, _ := authz.FromContext(r.Context())
	rows, err := h.pool.Query(r.Context(), `
		SELECT id::text, type::text, title, body, deeplink, read_at::text, created_at
		FROM notifications WHERE user_id = $1::uuid
		ORDER BY created_at DESC LIMIT 50`, p.UserID)
	if err != nil {
		respond.Error(w, err)
		return
	}
	defer rows.Close()
	out := []notificationDTO{}
	for rows.Next() {
		var n notificationDTO
		if err := rows.Scan(&n.ID, &n.Type, &n.Title, &n.Body, &n.Deeplink, &n.ReadAt, &n.CreatedAt); err != nil {
			respond.Error(w, err)
			return
		}
		out = append(out, n)
	}
	respond.JSON(w, http.StatusOK, out)
}

func (h *Handler) MarkRead(w http.ResponseWriter, r *http.Request) {
	p, _ := authz.FromContext(r.Context())
	var req struct {
		IDs []string `json:"ids"`
		All bool     `json:"all"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respond.Error(w, apperr.New(apperr.Validation, "Malformed JSON body"))
		return
	}
	var err error
	if req.All {
		_, err = h.pool.Exec(r.Context(),
			`UPDATE notifications SET read_at = now() WHERE user_id = $1::uuid AND read_at IS NULL`, p.UserID)
	} else {
		_, err = h.pool.Exec(r.Context(), `
			UPDATE notifications SET read_at = now()
			WHERE user_id = $1::uuid AND id = ANY($2::uuid[]) AND read_at IS NULL`, p.UserID, req.IDs)
	}
	if err != nil {
		respond.Error(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]bool{"updated": true})
}
