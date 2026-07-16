package middleware

import (
	"bytes"
	"net/http"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/authz"
	"vitbuddy/backend/internal/httpserver/respond"
)

// Idempotency implements spec 03 §5.4 — wraps only routes tagged idempotent
// (order create, purchase create, payout request). On `Idempotency-Key`:
// stored response → replay; miss → run handler behind a recorder, store, return.
// No header → run normally (client opted out of the guarantee).
func Idempotency(pool *pgxpool.Pool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			raw := r.Header.Get("Idempotency-Key")
			if raw == "" {
				next.ServeHTTP(w, r)
				return
			}
			key, err := uuid.Parse(raw)
			if err != nil {
				respond.Error(w, apperr.New(apperr.Validation, "Idempotency-Key must be a UUID"))
				return
			}
			p, _ := authz.FromContext(r.Context())

			// Claim the key first: concurrent duplicates collide on the PK and
			// replay whatever the winner stored.
			tag, err := pool.Exec(r.Context(), `
				INSERT INTO idempotency_keys (key, user_id, endpoint)
				VALUES ($1::uuid, $2::uuid, $3) ON CONFLICT (key) DO NOTHING`,
				key.String(), p.UserID, r.Method+" "+r.URL.Path)
			if err != nil {
				respond.Error(w, err)
				return
			}
			if tag.RowsAffected() == 0 { // replay path
				var code *int
				var body []byte
				err := pool.QueryRow(r.Context(), `
					SELECT response_code, response_body FROM idempotency_keys
					WHERE key = $1::uuid AND user_id = $2::uuid`, key.String(), p.UserID).
					Scan(&code, &body)
				if err != nil || code == nil {
					// Key claimed by another user, or original request still in
					// flight — treat as conflict rather than double-running.
					respond.Error(w, apperr.New(apperr.Conflict, "Request with this Idempotency-Key is already in progress"))
					return
				}
				w.Header().Set("Content-Type", "application/json; charset=utf-8")
				w.WriteHeader(*code)
				_, _ = w.Write(body)
				return
			}

			rec := &responseRecorder{ResponseWriter: w, status: http.StatusOK}
			next.ServeHTTP(rec, r)
			_, _ = pool.Exec(r.Context(), `
				UPDATE idempotency_keys SET response_code = $2, response_body = $3
				WHERE key = $1::uuid`, key.String(), rec.status, rec.buf.Bytes())
		})
	}
}

type responseRecorder struct {
	http.ResponseWriter
	status int
	buf    bytes.Buffer
}

func (r *responseRecorder) WriteHeader(code int) {
	r.status = code
	r.ResponseWriter.WriteHeader(code)
}

func (r *responseRecorder) Write(b []byte) (int, error) {
	r.buf.Write(b)
	return r.ResponseWriter.Write(b)
}
