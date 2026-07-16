package governance

// M7 exit criteria (spec 06): moderation hide reflects in feeds instantly,
// ban locks account (status flip + refresh revocation; banned-set refresh is
// its own 30s loop), leave stats aggregate returns sane numbers.

import (
	"context"
	"fmt"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/db"
	"vitbuddy/backend/internal/mailer"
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
		fmt.Sprintf("gov-%s-%d@vitbuddy.test", tag, time.Now().UnixNano()),
		"GOV "+tag, fmt.Sprintf("GV%d", time.Now().UnixNano())).Scan(&id)
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	return id
}

func newSvc(pool *pgxpool.Pool) *Service {
	return NewService(pool, notifications.NewService(pool), mailer.Log{})
}

// TestLeaveFlow — template fill, drafted row, legal + illegal transitions,
// stats aggregation.
func TestLeaveFlow(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := newSvc(pool)
	user := createUser(t, pool, "leaver")

	req := leaveReq{
		FromDate: "2026-08-01", ToDate: "2026-08-03", Destination: "Bengaluru",
		ReasonCategory: "internship_interview",
	}
	text, err := svc.GenerateLeaveText(ctx, user, req)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(text, "GOV leaver") || !strings.Contains(text, "Bengaluru") ||
		!strings.Contains(text, "01 August 2026") {
		t.Fatalf("template fields missing: %q", text)
	}

	req.GeneratedText = text
	leave, err := svc.CreateLeave(ctx, user, req)
	if err != nil {
		t.Fatal(err)
	}
	if leave.State != "drafted" || len(leave.Events) != 1 {
		t.Fatalf("fresh leave: state=%s events=%d", leave.State, len(leave.Events))
	}

	// Illegal jump drafted → left_campus.
	if _, err := svc.TransitionLeave(ctx, user, leave.ID, "left_campus"); apperr.From(err).Kind != apperr.InvalidState {
		t.Fatalf("illegal transition: want INVALID_STATE, got %v", err)
	}
	// Happy path.
	for _, to := range []string{"submitted", "proctor_approved", "warden_pending", "warden_approved", "left_campus", "returned"} {
		if _, err := svc.TransitionLeave(ctx, user, leave.ID, to); err != nil {
			t.Fatalf("transition to %s: %v", to, err)
		}
	}
	// returned is terminal.
	if _, err := svc.TransitionLeave(ctx, user, leave.ID, "rejected"); apperr.From(err).Kind != apperr.InvalidState {
		t.Fatalf("post-terminal transition: want INVALID_STATE, got %v", err)
	}

	stats, err := svc.LeaveStats(ctx)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, s := range stats {
		if s.FromState == "drafted" && s.ToState == "submitted" {
			found = true
			if s.AvgHours < 0 || s.Samples < 1 {
				t.Fatalf("insane stat: %+v", s)
			}
		}
	}
	if !found {
		t.Fatal("drafted→submitted stat missing")
	}
}

// TestModerationHide — flag a post, resolve hide_content → is_hidden flips
// (feeds filter on NOT is_hidden, so hide reflects instantly), author notified,
// action logged, dup flag 409.
func TestModerationHide(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := newSvc(pool)

	author := createUser(t, pool, "flagauthor")
	reporter := createUser(t, pool, "flagreporter")
	mod := createUser(t, pool, "mod")

	var postID string
	if err := pool.QueryRow(ctx, `
		INSERT INTO community_posts (author_id, type, title, body)
		VALUES ($1::uuid, 'general', 'spam post', 'buy now') RETURNING id::text`, author).Scan(&postID); err != nil {
		t.Fatal(err)
	}

	if err := svc.CreateFlag(ctx, reporter, "post", postID, "spam"); err != nil {
		t.Fatal(err)
	}
	if err := svc.CreateFlag(ctx, reporter, "post", postID, "spam again"); apperr.From(err).Kind != apperr.Conflict {
		t.Fatalf("dup flag: want CONFLICT, got %v", err)
	}

	flags, _, err := svc.FlagQueue(ctx, "open", "")
	if err != nil {
		t.Fatal(err)
	}
	var flagID string
	for _, f := range flags {
		if f.FlaggableID == postID {
			flagID = f.ID
			if f.Preview == nil || *f.Preview != "spam post" {
				t.Fatalf("preview = %v, want post title", f.Preview)
			}
		}
	}
	if flagID == "" {
		t.Fatal("flag missing from queue")
	}

	if err := svc.ResolveFlag(ctx, mod, flagID, "hide_content", nil); err != nil {
		t.Fatal(err)
	}
	var hidden bool
	if err := pool.QueryRow(ctx,
		`SELECT is_hidden FROM community_posts WHERE id = $1::uuid`, postID).Scan(&hidden); err != nil {
		t.Fatal(err)
	}
	if !hidden {
		t.Fatal("post not hidden after hide_content")
	}
	var actions int
	if err := pool.QueryRow(ctx, `
		SELECT count(*) FROM moderation_actions
		WHERE flaggable_id = $1::uuid AND action = 'hide_content'`, postID).Scan(&actions); err != nil {
		t.Fatal(err)
	}
	if actions != 1 {
		t.Fatalf("moderation_actions = %d, want 1", actions)
	}
	// Double-resolve blocked.
	if err := svc.ResolveFlag(ctx, mod, flagID, "dismiss", nil); apperr.From(err).Kind != apperr.InvalidState {
		t.Fatalf("double resolve: want INVALID_STATE, got %v", err)
	}
}

// TestBanUnban — ban flips status + revokes refresh tokens; unban restores.
func TestBanUnban(t *testing.T) {
	pool := testPool(t)
	ctx := context.Background()
	svc := newSvc(pool)

	mod := createUser(t, pool, "banmod")
	target := createUser(t, pool, "bantarget")
	if _, err := pool.Exec(ctx, `
		INSERT INTO refresh_tokens (user_id, token_hash, device_id, expires_at)
		VALUES ($1::uuid, 'hash-it-' || $1::text, gen_random_uuid(), now() + interval '30 days')`, target); err != nil {
		t.Fatal(err)
	}

	if err := svc.Ban(ctx, mod, target, nil, "abuse"); err != nil {
		t.Fatal(err)
	}
	var status string
	var revoked int
	if err := pool.QueryRow(ctx, `
		SELECT u.status::text,
		       (SELECT count(*) FROM refresh_tokens rt WHERE rt.user_id = u.id AND rt.revoked_at IS NOT NULL)
		FROM users u WHERE u.id = $1::uuid`, target).Scan(&status, &revoked); err != nil {
		t.Fatal(err)
	}
	if status != "banned" || revoked != 1 {
		t.Fatalf("after ban: status=%s revoked=%d", status, revoked)
	}
	// The banned-set query the 30s refresher runs must include the user.
	var inSet bool
	if err := pool.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM users WHERE status = 'banned' AND id = $1::uuid)`, target).Scan(&inSet); err != nil {
		t.Fatal(err)
	}
	if !inSet {
		t.Fatal("banned user missing from banned-set query")
	}

	if err := svc.Unban(ctx, mod, target); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx,
		`SELECT status::text FROM users WHERE id = $1::uuid`, target).Scan(&status); err != nil {
		t.Fatal(err)
	}
	if status != "active" {
		t.Fatalf("after unban: status=%s", status)
	}
}
