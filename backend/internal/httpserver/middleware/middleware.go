package middleware

import (
	"context"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"golang.org/x/time/rate"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/authz"
	"vitbuddy/backend/internal/httpserver/respond"
)

type TokenVerifier interface {
	Verify(token string) (authz.Principal, error)
}

type BannedLister interface {
	BannedUserIDs(ctx context.Context) (map[string]struct{}, error)
}

// BannedSet: lock-free banned-user lookup, refreshed every 30s (spec 03 §5.2).
type BannedSet struct {
	set atomic.Pointer[map[string]struct{}]
}

func NewBannedSet() *BannedSet {
	b := &BannedSet{}
	empty := map[string]struct{}{}
	b.set.Store(&empty)
	return b
}

func (b *BannedSet) Contains(userID string) bool {
	_, ok := (*b.set.Load())[userID]
	return ok
}

func (b *BannedSet) Run(ctx context.Context, lister BannedLister) {
	refresh := func() {
		rctx, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		set, err := lister.BannedUserIDs(rctx)
		if err != nil {
			slog.Warn("banned set refresh failed", "err", err)
			return
		}
		b.set.Store(&set)
	}
	refresh()
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			refresh()
		}
	}
}

// Auth verifies the bearer JWT, checks bans, and stores the Principal in ctx.
func Auth(verifier TokenVerifier, banned *BannedSet) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			header := r.Header.Get("Authorization")
			token, ok := strings.CutPrefix(header, "Bearer ")
			if !ok || token == "" {
				// EventSource can't set headers; SSE routes pass ?access_token= (spec 03 §9).
				token = r.URL.Query().Get("access_token")
			}
			if token == "" {
				respond.Error(w, apperr.New(apperr.Unauthenticated, "Missing bearer token"))
				return
			}
			p, err := verifier.Verify(token)
			if err != nil {
				respond.Error(w, err)
				return
			}
			if banned.Contains(p.UserID) {
				respond.Error(w, apperr.New(apperr.Banned, "Account is banned"))
				return
			}
			next.ServeHTTP(w, r.WithContext(authz.WithPrincipal(r.Context(), p)))
		})
	}
}

// RequireRole gates a route on a role (any scope). Admin always passes.
func RequireRole(role string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			p, ok := authz.FromContext(r.Context())
			if !ok || !p.HasRole(role) {
				respond.Error(w, apperr.New(apperr.Forbidden, "Insufficient permissions"))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// IPRateLimit: coarse global per-IP limiter, in-memory (spec 03 §5.3).
func IPRateLimit(rps rate.Limit, burst int) func(http.Handler) http.Handler {
	var mu sync.Mutex
	limiters := map[string]*rate.Limiter{}
	get := func(ip string) *rate.Limiter {
		mu.Lock()
		defer mu.Unlock()
		l, ok := limiters[ip]
		if !ok {
			l = rate.NewLimiter(rps, burst)
			limiters[ip] = l
		}
		return l
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ip := r.RemoteAddr
			if i := strings.LastIndexByte(ip, ':'); i >= 0 {
				ip = ip[:i]
			}
			if !get(ip).Allow() {
				respond.Error(w, apperr.New(apperr.RateLimited, "Too many requests"))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// Logger logs one line per request via slog.
func Logger(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		sw := &statusWriter{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(sw, r)
		attrs := []any{
			"method", r.Method,
			"path", r.URL.Path,
			"status", sw.status,
			"duration_ms", time.Since(start).Milliseconds(),
		}
		if p, ok := authz.FromContext(r.Context()); ok {
			attrs = append(attrs, "user_id", p.UserID)
		}
		slog.Info("http", attrs...)
	})
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(code int) {
	w.status = code
	w.ResponseWriter.WriteHeader(code)
}

// Flush passes through so SSE handlers see an http.Flusher.
func (w *statusWriter) Flush() {
	if f, ok := w.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

// Unwrap supports http.ResponseController.
func (w *statusWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }
