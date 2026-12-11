package auth

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/db"
)

var googlePoolOnce sync.Once
var googlePool *pgxpool.Pool
var googlePoolError error
var registrationCounter atomic.Int64

func authPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	googlePoolOnce.Do(func() {
		url := os.Getenv("CC_DATABASE_URL")
		if url == "" {
			url = "postgres://vitbuddy:vitbuddy@localhost:5432/vitbuddy?sslmode=disable"
		}
		googlePoolError = db.MigrateUp(url)
		if googlePoolError != nil {
			return
		}
		googlePool, googlePoolError = db.NewPool(context.Background(), url)
	})
	if googlePoolError != nil {
		if os.Getenv("CC_DATABASE_URL") != "" {
			t.Fatal(googlePoolError)
		}
		t.Skip("Postgres unavailable")
	}
	return googlePool
}

type fixedGoogle struct{ identity GoogleIdentity }

func (g fixedGoogle) Verify(context.Context, string) (*GoogleIdentity, error) {
	id := g.identity
	return &id, nil
}
func googleService(t *testing.T) (*Service, GoogleIdentity) {
	t.Helper()
	pool := authPool(t)
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	s := NewService(NewRepo(pool), NewTokenIssuer(priv, pub), nil, []string{universityDomain}, `^[0-9]{2}[A-Z]{3}[0-9]{5}$`)
	reg := fmt.Sprintf("26BCE%05d", 10000+registrationCounter.Add(1))
	picture := "https://lh3.googleusercontent.com/test-photo"
	identity := GoogleIdentity{Subject: uuid.NewString(), FullName: "Google Student", Email: "student." + strings.ToLower(reg) + "@" + universityDomain, AvatarURL: &picture}
	s.SetGoogleVerifier(fixedGoogle{identity})
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM users WHERE google_sub=$1 OR email=$2`, identity.Subject, identity.Email)
	})
	return s, identity
}
func googleLogin(t *testing.T, s *Service) *GoogleResult {
	t.Helper()
	result, err := s.GoogleSignIn(context.Background(), googleReq{IDToken: "verified-in-test", Device: deviceReq{Platform: "android"}})
	if err != nil {
		t.Fatal(err)
	}
	if result.SessionDTO == nil {
		t.Fatal("expected a signed-in session")
	}
	return result
}
func TestGoogleSignupInfersRegistrationAndPreservesCampusProfile(t *testing.T) {
	s, identity := googleService(t)
	ctx := context.Background()
	first := googleLogin(t, s)
	if first.User.RegNo != s.registrationFromEmail(identity.Email) || first.User.Email != identity.Email || first.User.AvatarURL == nil || first.Profile != nil || first.GateCredential == nil {
		t.Fatal("Google identity/provisioning mismatch")
	}
	if _, err := s.tokens.Verify(first.Tokens.AccessToken); err != nil {
		t.Fatal("issued invalid access token")
	}
	p := Profile{HostelBlock: "Block 1", RoomNo: "304", Branch: "Computer Science", School: "SCOPE", MessType: "veg", SemesterIndex: 5}
	if err := s.SaveProfile(ctx, first.User.ID, p); err != nil {
		t.Fatal(err)
	}
	identity.FullName = "Updated Google Name"
	s.SetGoogleVerifier(fixedGoogle{identity})
	second := googleLogin(t, s)
	if second.User.ID != first.User.ID || second.User.FullName != identity.FullName || second.Profile == nil || second.Profile.RoomNo != "304" || second.GateCredential.SecretB64 != first.GateCredential.SecretB64 {
		t.Fatal("returning Google sign-in replaced account data")
	}
	var wallets, gates int
	if err := s.repo.pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM wallets WHERE user_id=$1::uuid),(SELECT count(*) FROM gate_credentials WHERE user_id=$1::uuid AND revoked_at IS NULL)`, first.User.ID).Scan(&wallets, &gates); err != nil || wallets != 1 || gates != 1 {
		t.Fatal("provisioning is not idempotent", err)
	}
	if _, err := s.Login(ctx, loginReq{Email: identity.Email, Password: googleOnlyPassword}); err == nil {
		t.Fatal("Google password sentinel was accepted")
	}
	me, err := s.Me(ctx, first.User.ID)
	if err != nil || me.User.AvatarURL == nil || me.User.FullName != identity.FullName {
		t.Fatal("GET me lost basic Google details")
	}
}
func TestGoogleSignupConcurrent(t *testing.T) {
	s, _ := googleService(t)
	const n = 8
	var wg sync.WaitGroup
	ids := make(chan string, n)
	errs := make(chan error, n)
	for i := 0; i < n; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			session, err := s.GoogleSignIn(context.Background(), googleReq{IDToken: "verified", Device: deviceReq{Platform: "ios"}})
			if err != nil {
				errs <- err
			} else {
				ids <- session.User.ID
			}
		}()
	}
	wg.Wait()
	close(ids)
	close(errs)
	for err := range errs {
		t.Fatal(err)
	}
	var id string
	for got := range ids {
		if id == "" {
			id = got
		}
		if id != got {
			t.Fatal("concurrent sign-ins created different users")
		}
	}
}
func TestGoogleSignupProtectsExistingAccounts(t *testing.T) {
	t.Run("subject cannot be rebound", func(t *testing.T) {
		s, identity := googleService(t)
		googleLogin(t, s)
		identity.Subject = uuid.NewString()
		s.SetGoogleVerifier(fixedGoogle{identity})
		_, err := s.GoogleSignIn(context.Background(), googleReq{IDToken: "verified", Device: deviceReq{Platform: "ios"}})
		if apperr.From(err).Kind != apperr.Conflict {
			t.Fatal("bound Google identity replaced")
		}
	})
	t.Run("banned account stays banned", func(t *testing.T) {
		s, _ := googleService(t)
		session := googleLogin(t, s)
		_, err := s.repo.pool.Exec(context.Background(), `UPDATE users SET status='banned' WHERE id=$1::uuid`, session.User.ID)
		if err != nil {
			t.Fatal(err)
		}
		_, err = s.GoogleSignIn(context.Background(), googleReq{IDToken: "verified", Device: deviceReq{Platform: "ios"}})
		if apperr.From(err).Kind != apperr.Banned {
			t.Fatal("banned user signed in")
		}
	})
	t.Run("pending password is discarded", func(t *testing.T) {
		s, identity := googleService(t)
		ctx := context.Background()
		_, err := s.repo.pool.Exec(ctx, `INSERT INTO users(email,password_hash,full_name,reg_no) VALUES($1,'attacker-password','Unverified Name',$2)`, identity.Email, "26BCE99998")
		if err != nil {
			t.Fatal(err)
		}
		session := googleLogin(t, s)
		user, err := s.repo.UserByID(ctx, session.User.ID)
		if err != nil || user.PasswordHash != googleOnlyPassword || session.User.RegNo != s.registrationFromEmail(identity.Email) {
			t.Fatal("unverified identity was retained")
		}
	})
	t.Run("explicit registration cannot contradict email", func(t *testing.T) {
		s, _ := googleService(t)
		_, err := s.GoogleSignIn(context.Background(), googleReq{IDToken: "verified", RegNo: "26BCE99999", Device: deviceReq{Platform: "ios"}})
		if apperr.From(err).Kind != apperr.Validation {
			t.Fatal("contradictory registration accepted")
		}
	})
	t.Run("missing suffix asks for registration without provisioning", func(t *testing.T) {
		s, identity := googleService(t)
		identity.Email = "student-" + identity.Subject + "@" + universityDomain
		s.SetGoogleVerifier(fixedGoogle{identity})
		result, err := s.GoogleSignIn(context.Background(), googleReq{IDToken: "verified", Device: deviceReq{Platform: "ios"}})
		if err != nil || !result.RequiresRegistration || result.SessionDTO != nil {
			t.Fatal("unregistered identity was provisioned")
		}
		if _, err = s.repo.UserByEmail(context.Background(), identity.Email); !errors.Is(err, errNotFound) {
			t.Fatal("pending profile created a user")
		}
	})
}
func TestGoogleRefreshRotationAndReplay(t *testing.T) {
	s, _ := googleService(t)
	session := googleLogin(t, s)
	ctx := context.Background()
	next, err := s.Refresh(ctx, session.Tokens.RefreshToken)
	if err != nil {
		t.Fatal(err)
	}
	var firstDevice, nextDevice string
	if err = s.repo.pool.QueryRow(ctx, `SELECT device_id::text FROM refresh_tokens WHERE token_hash=$1`, sha256hex(session.Tokens.RefreshToken)).Scan(&firstDevice); err != nil {
		t.Fatal(err)
	}
	if err = s.repo.pool.QueryRow(ctx, `SELECT device_id::text FROM refresh_tokens WHERE token_hash=$1`, sha256hex(next.RefreshToken)).Scan(&nextDevice); err != nil {
		t.Fatal(err)
	}
	if firstDevice != nextDevice {
		t.Fatal("refresh changed device identity")
	}
	if _, err = s.Refresh(ctx, session.Tokens.RefreshToken); err == nil {
		t.Fatal("replayed refresh token accepted")
	}
	if _, err = s.Refresh(ctx, next.RefreshToken); err == nil {
		t.Fatal("reuse did not revoke replacement")
	}
}
func TestGoogleConcurrentRefreshCannotFork(t *testing.T) {
	s, _ := googleService(t)
	session := googleLogin(t, s)
	var wg sync.WaitGroup
	var successes atomic.Int32
	var denied atomic.Int32
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := s.Refresh(context.Background(), session.Tokens.RefreshToken)
			if err == nil {
				successes.Add(1)
			} else if apperr.From(err).Kind == apperr.Unauthenticated {
				denied.Add(1)
			} else {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	if successes.Load() != 1 || denied.Load() != 1 {
		t.Fatal("refresh token rotation forked")
	}
	var active int
	if err := s.repo.pool.QueryRow(context.Background(), `SELECT count(*) FROM refresh_tokens WHERE user_id=$1::uuid AND revoked_at IS NULL`, session.User.ID).Scan(&active); err != nil || active != 0 {
		t.Fatal("replay left an active refresh token")
	}
}
func TestGoogleBrowserCookieAndCSRF(t *testing.T) {
	s, _ := googleService(t)
	h := NewHandler(s)
	h.ConfigureBrowserSessions([]string{"https://app.example"}, true)
	call := func(body, origin string, cookies []*http.Cookie, handler http.HandlerFunc) *httptest.ResponseRecorder {
		req := httptest.NewRequest("POST", "https://api.example/api/v1/auth/google", bytes.NewBufferString(body))
		req.Header.Set("Content-Type", "application/json")
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		for _, cookie := range cookies {
			req.AddCookie(cookie)
		}
		rec := httptest.NewRecorder()
		handler(rec, req)
		return rec
	}
	if rec := call(`{"id_token":"verified","device":{"platform":"web"}}`, "https://attacker.example", nil, h.Google); rec.Code != 403 {
		t.Fatal("cross-site login accepted")
	}
	rec := call(`{"id_token":"verified","device":{"platform":"web"}}`, "https://app.example", nil, h.Google)
	if rec.Code != 200 {
		t.Fatal("valid browser login rejected", rec.Code)
	}
	var data struct{ Data GoogleResult }
	if err := json.Unmarshal(rec.Body.Bytes(), &data); err != nil {
		t.Fatal(err)
	}
	if data.Data.Tokens.RefreshToken != "" {
		t.Fatal("refresh token exposed to browser JavaScript")
	}
	cookies := rec.Result().Cookies()
	if len(cookies) != 1 || !cookies[0].HttpOnly || !cookies[0].Secure || cookies[0].SameSite != http.SameSiteLaxMode || cookies[0].Path != "/api/v1/auth" {
		t.Fatal("unsafe refresh cookie")
	}
	if rec = call(`{}`, "https://attacker.example", cookies, h.Refresh); rec.Code != 403 {
		t.Fatal("cross-site cookie refresh accepted")
	}
	rec = call(`{}`, "https://app.example", cookies, h.Refresh)
	if rec.Code != 200 || len(rec.Result().Cookies()) != 1 {
		t.Fatal("cookie refresh failed")
	}
	var refresh struct{ Data struct{ Tokens TokensDTO } }
	if err := json.Unmarshal(rec.Body.Bytes(), &refresh); err != nil || refresh.Data.Tokens.RefreshToken != "" {
		t.Fatal("rotated refresh token leaked")
	}
	rec = call(`{}`, "https://app.example", rec.Result().Cookies(), h.Logout)
	if rec.Code != 200 || rec.Result().Cookies()[0].MaxAge != -1 {
		t.Fatal("logout did not clear refresh cookie")
	}
}
