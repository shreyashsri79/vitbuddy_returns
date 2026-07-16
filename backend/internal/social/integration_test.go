package social

// Integration tests for the M4 exit criteria (spec 06):
//   - vote score triggers stay correct under 50 concurrent goroutines
//   - free-event registration respects seat limits under concurrency and exports CSV
// They need the docker-compose Postgres (`make test` starts it); otherwise they skip.

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/authz"
	"vitbuddy/backend/internal/db"
)

var (
	itPoolOnce sync.Once
	itPool     *pgxpool.Pool
	itPoolErr  error
)

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	itPoolOnce.Do(func() {
		url := os.Getenv("CC_DATABASE_URL")
		if url == "" {
			url = "postgres://vitbuddy:vitbuddy@localhost:5432/vitbuddy?sslmode=disable"
		}
		if itPoolErr = db.MigrateUp(url); itPoolErr != nil {
			return
		}
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		itPool, itPoolErr = db.NewPool(ctx, url)
	})
	if itPoolErr != nil {
		t.Skipf("postgres unavailable (run `make up`): %v", itPoolErr)
	}
	return itPool
}

func createUser(t *testing.T, pool *pgxpool.Pool, tag string) string {
	t.Helper()
	var id string
	err := pool.QueryRow(context.Background(), `
		INSERT INTO users (email, password_hash, full_name, is_student, reg_no, status)
		VALUES ($1, 'x', $2, TRUE, $3, 'active')
		RETURNING id::text`,
		fmt.Sprintf("it-%s-%d@vitbuddy.test", tag, time.Now().UnixNano()),
		"IT "+tag,
		fmt.Sprintf("IT%d", time.Now().UnixNano())).Scan(&id)
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1::uuid`, id)
	})
	return id
}

func createPost(t *testing.T, pool *pgxpool.Pool, authorID string) string {
	t.Helper()
	var id string
	err := pool.QueryRow(context.Background(), `
		INSERT INTO community_posts (author_id, type, title, body)
		VALUES ($1::uuid, 'general', 'it post', 'body') RETURNING id::text`, authorID).Scan(&id)
	if err != nil {
		t.Fatalf("create post: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM community_posts WHERE id = $1::uuid`, id)
	})
	return id
}

// TestVoteScoreTriggerConcurrent — M4 exit criterion: 50 parallel goroutines
// vote, flip, and clear; the trigger-maintained score must equal the live sum
// and the hand-computed expectation.
func TestVoteScoreTriggerConcurrent(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	repo := NewRepo(pool)

	author := createUser(t, pool, "voteauthor")
	postID := createPost(t, pool, author)

	const n = 50
	voters := make([]string, n)
	for i := range voters {
		voters[i] = createUser(t, pool, fmt.Sprintf("voter%d", i))
	}

	var wg sync.WaitGroup
	errs := make(chan error, n)
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			// Upvote, flip to downvote, and every 5th voter clears.
			if err := repo.Vote(ctx, voters[i], "post", postID, 1); err != nil {
				errs <- err
				return
			}
			if err := repo.Vote(ctx, voters[i], "post", postID, -1); err != nil {
				errs <- err
				return
			}
			if i%5 == 0 {
				if err := repo.Vote(ctx, voters[i], "post", postID, 0); err != nil {
					errs <- err
				}
			}
		}(i)
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		t.Fatalf("concurrent vote: %v", err)
	}

	// 10 voters cleared, 40 hold -1.
	want := -40
	var score, liveSum int
	if err := pool.QueryRow(ctx,
		`SELECT score, COALESCE((SELECT sum(value) FROM votes WHERE votable_type='post' AND votable_id=id), 0)
		 FROM community_posts WHERE id = $1::uuid`, postID).Scan(&score, &liveSum); err != nil {
		t.Fatalf("read score: %v", err)
	}
	if score != want || liveSum != want {
		t.Fatalf("score = %d, live sum = %d, want %d", score, liveSum, want)
	}
}

// TestCommentCountTriggerConcurrent — comment_count must track concurrent
// inserts and deletes exactly.
func TestCommentCountTriggerConcurrent(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	repo := NewRepo(pool)

	author := createUser(t, pool, "ccauthor")
	postID := createPost(t, pool, author)

	const n = 50
	ids := make([]string, n)
	var wg sync.WaitGroup
	errs := make(chan error, n)
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			id, err := repo.InsertComment(ctx, postID, author, "c", nil)
			if err != nil {
				errs <- err
				return
			}
			ids[i] = id
		}(i)
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		t.Fatalf("concurrent comment insert: %v", err)
	}

	// Delete every 5th concurrently.
	var dwg sync.WaitGroup
	derrs := make(chan error, n)
	for i := 0; i < n; i += 5 {
		dwg.Add(1)
		go func(id string) {
			defer dwg.Done()
			if err := repo.DeleteComment(ctx, id); err != nil {
				derrs <- err
			}
		}(ids[i])
	}
	dwg.Wait()
	close(derrs)
	for err := range derrs {
		t.Fatalf("concurrent comment delete: %v", err)
	}

	var count int
	if err := pool.QueryRow(ctx,
		`SELECT comment_count FROM community_posts WHERE id = $1::uuid`, postID).Scan(&count); err != nil {
		t.Fatalf("read comment_count: %v", err)
	}
	if count != n-n/5 {
		t.Fatalf("comment_count = %d, want %d", count, n-n/5)
	}
}

func createFreeEvent(t *testing.T, pool *pgxpool.Pool, authorID string, seatLimit int) string {
	t.Helper()
	var id string
	err := pool.QueryRow(context.Background(), `
		INSERT INTO announcements (author_id, category, title, body, event_mode, event_starts_at, seat_limit)
		VALUES ($1::uuid, 'clubs_events', 'it event', 'body', 'free_register', now() + interval '1 day', $2)
		RETURNING id::text`, authorID, seatLimit).Scan(&id)
	if err != nil {
		t.Fatalf("create event: %v", err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM announcements WHERE id = $1::uuid`, id)
	})
	return id
}

// TestRegisterSeatLimitConcurrent — 50 students race for 10 seats; exactly 10
// must win (FOR UPDATE serializes the seat check, spec 04 §6.6).
func TestRegisterSeatLimitConcurrent(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := NewService(NewRepo(pool), pool)

	admin := createUser(t, pool, "evadmin")
	annID := createFreeEvent(t, pool, admin, 10)

	const n = 50
	users := make([]string, n)
	for i := range users {
		users[i] = createUser(t, pool, fmt.Sprintf("reg%d", i))
	}

	var ok, full int64
	var mu sync.Mutex
	var wg sync.WaitGroup
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func(uid string) {
			defer wg.Done()
			_, err := svc.Register(ctx, uid, annID)
			mu.Lock()
			defer mu.Unlock()
			switch {
			case err == nil:
				ok++
			case apperr.From(err).Kind == apperr.Conflict:
				full++
			default:
				t.Errorf("register: %v", err)
			}
		}(users[i])
	}
	wg.Wait()

	if ok != 10 || full != 40 {
		t.Fatalf("registered = %d (want 10), rejected = %d (want 40)", ok, full)
	}
	var count int
	if err := pool.QueryRow(ctx,
		`SELECT count(*) FROM event_registrations WHERE announcement_id = $1::uuid`, annID).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 10 {
		t.Fatalf("event_registrations = %d, want 10", count)
	}
}

// TestRegistrationsCSV — M4 exit criterion: registrant list exports as CSV
// with snapshot columns (spec 04 §6.8).
func TestRegistrationsCSV(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := NewService(NewRepo(pool), pool)
	h := NewHandler(svc)

	admin := createUser(t, pool, "csvadmin")
	annID := createFreeEvent(t, pool, admin, 5)
	student := createUser(t, pool, "csvstudent")
	if _, err := svc.Register(ctx, student, annID); err != nil {
		t.Fatalf("register: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/announcements/"+annID+"/registrations?format=csv", nil)
	rctx := chi.NewRouteContext()
	rctx.URLParams.Add("annID", annID)
	reqCtx := context.WithValue(req.Context(), chi.RouteCtxKey, rctx)
	reqCtx = authz.WithPrincipal(reqCtx, authz.Principal{UserID: admin, Roles: []string{authz.RoleAdmin}})
	rec := httptest.NewRecorder()

	h.Registrations(rec, req.WithContext(reqCtx))

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/csv") {
		t.Fatalf("content-type = %q, want text/csv", ct)
	}
	body := rec.Body.String()
	if !strings.HasPrefix(body, "name,reg_no,email,registered_at\n") {
		t.Fatalf("missing CSV header: %q", body)
	}
	if !strings.Contains(body, "IT csvstudent") {
		t.Fatalf("registrant snapshot missing from CSV: %q", body)
	}
}
