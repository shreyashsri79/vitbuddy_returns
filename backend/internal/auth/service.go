package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"regexp"
	"strings"
	"time"

	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/mailer"
)

const (
	otpTTL     = 10 * time.Minute
	refreshTTL = 30 * 24 * time.Hour
)

type Service struct {
	repo      *Repo
	tokens    *TokenIssuer
	mail      mailer.Mailer
	domains   []string
	regNoRe   *regexp.Regexp
	otpBypass bool
}

// SetOTPBypass makes VerifyOTP/ResetPassword accept any code (dev only,
// CC_OTP_BYPASS — spec 02 §1.4). Dies when Google sign-in replaces OTP.
func (s *Service) SetOTPBypass(v bool) { s.otpBypass = v }

func NewService(repo *Repo, tokens *TokenIssuer, mail mailer.Mailer, domains []string, regNoPattern string) *Service {
	return &Service{
		repo:    repo,
		tokens:  tokens,
		mail:    mail,
		domains: domains,
		regNoRe: regexp.MustCompile(regNoPattern),
	}
}

func sha256hex(s string) string {
	h := sha256.Sum256([]byte(s))
	return hex.EncodeToString(h[:])
}

func randomOTP() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
}

func randomBytes(n int) ([]byte, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return nil, err
	}
	return b, nil
}

func (s *Service) emailDomainAllowed(email string) bool {
	at := strings.LastIndexByte(email, '@')
	if at < 0 {
		return false
	}
	domain := strings.ToLower(email[at+1:])
	for _, d := range s.domains {
		if domain == strings.ToLower(d) {
			return true
		}
	}
	return false
}

// ---- Register (spec 02 §1.3) ----

func (s *Service) Register(ctx context.Context, req registerReq) error {
	if !s.emailDomainAllowed(req.Email) {
		return apperr.WithDetails(apperr.Validation, "Validation failed",
			map[string]string{"email": "must be a university email"})
	}
	regNo := strings.ToUpper(strings.TrimSpace(req.RegNo))
	if !s.regNoRe.MatchString(regNo) {
		return apperr.WithDetails(apperr.Validation, "Validation failed",
			map[string]string{"reg_no": "invalid registration number format"})
	}

	// Rate limit OTP sends: 3 per 10 min, 10 per day per email.
	if err := s.otpSendAllowed(ctx, req.Email); err != nil {
		return err
	}

	if existing, err := s.repo.UserByEmail(ctx, req.Email); err == nil && existing.Status == "active" {
		return apperr.New(apperr.Conflict, "An account with this email already exists")
	}
	if existing, err := s.repo.UserByRegNo(ctx, regNo); err == nil && existing.Status == "active" {
		return apperr.New(apperr.Conflict, "This registration number is already registered")
	}

	hash, err := HashPassword(req.Password)
	if err != nil {
		return err
	}
	if err := s.repo.UpsertPendingUser(ctx, strings.ToLower(req.Email), hash, strings.TrimSpace(req.FullName), regNo); err != nil {
		return apperr.Wrap(apperr.Conflict, "Could not register with these details", err)
	}
	return s.sendOTP(ctx, req.Email, "register")
}

func (s *Service) otpSendAllowed(ctx context.Context, email string) error {
	c, err := s.repo.RateLimitHit(ctx, "otp:req:"+strings.ToLower(email), 10*time.Minute)
	if err != nil {
		return err
	}
	if c > 3 {
		return apperr.New(apperr.RateLimited, "Too many OTP requests; try again later")
	}
	c, err = s.repo.RateLimitHit(ctx, "otp:day:"+strings.ToLower(email), 24*time.Hour)
	if err != nil {
		return err
	}
	if c > 10 {
		return apperr.New(apperr.RateLimited, "Daily OTP limit reached")
	}
	return nil
}

func (s *Service) sendOTP(ctx context.Context, email, purpose string) error {
	code, err := randomOTP()
	if err != nil {
		return err
	}
	if err := s.repo.CreateOTP(ctx, strings.ToLower(email), purpose, sha256hex(code), otpTTL); err != nil {
		return err
	}
	// Send after DB commit; failure is non-fatal (client has resend) — spec 02 §1.3.5.
	if err := s.mail.Send(email, "Your VITBuddy verification code",
		fmt.Sprintf("Your one-time code is %s. It expires in 10 minutes.", code)); err != nil {
		slog.Warn("otp mail send failed", "err", err)
	}
	return nil
}

func (s *Service) ResendOTP(ctx context.Context, req resendOTPReq) error {
	if err := s.otpSendAllowed(ctx, req.Email); err != nil {
		return err
	}
	return s.sendOTP(ctx, req.Email, req.Purpose)
}

// ---- Verify OTP (spec 02 §1.4) ----

func (s *Service) VerifyOTP(ctx context.Context, req verifyOTPReq) (*SessionDTO, error) {
	otp, err := s.repo.LatestOTP(ctx, strings.ToLower(req.Email), req.Purpose)
	if err != nil {
		return nil, apperr.New(apperr.OTPInvalid, "Wrong or expired code")
	}
	if otp.Attempts >= 5 {
		_ = s.repo.ConsumeOTP(ctx, otp.ID)
		return nil, apperr.New(apperr.RateLimited, "Too many attempts; request a new code")
	}
	if !s.otpBypass && subtle.ConstantTimeCompare([]byte(sha256hex(req.Code)), []byte(otp.CodeHash)) != 1 {
		_ = s.repo.BumpOTPAttempts(ctx, otp.ID)
		return nil, apperr.New(apperr.OTPInvalid, "Wrong or expired code")
	}
	if err := s.repo.ConsumeOTP(ctx, otp.ID); err != nil {
		return nil, err
	}

	user, err := s.repo.UserByEmail(ctx, req.Email)
	if err != nil {
		return nil, apperr.New(apperr.NotFound, "Account not found")
	}

	if req.Purpose == "register" {
		secret, err := randomBytes(32)
		if err != nil {
			return nil, err
		}
		if err := s.repo.ActivateUser(ctx, user.ID, secret); err != nil {
			return nil, err
		}
		user.Status = "active"
	}
	return s.buildSession(ctx, user, "web", "otp-verify")
}

// ---- Login (spec 02 §2) ----

func (s *Service) Login(ctx context.Context, req loginReq) (*SessionDTO, error) {
	c, err := s.repo.RateLimitHit(ctx, "login:"+strings.ToLower(req.Email), 15*time.Minute)
	if err != nil {
		return nil, err
	}
	if c > 10 {
		return nil, apperr.New(apperr.RateLimited, "Too many login attempts; try again later")
	}

	user, err := s.repo.UserByEmail(ctx, req.Email)
	if err != nil {
		DummyVerify()
		return nil, apperr.New(apperr.Unauthenticated, "Invalid email or password")
	}
	if !VerifyPassword(req.Password, user.PasswordHash) {
		return nil, apperr.New(apperr.Unauthenticated, "Invalid email or password")
	}
	switch user.Status {
	case "banned":
		details := map[string]string{}
		if user.BannedUntil != nil {
			details["banned_until"] = user.BannedUntil.UTC().Format(time.RFC3339)
		}
		return nil, apperr.WithDetails(apperr.Banned, "Account is banned", details)
	case "pending_verification":
		return nil, apperr.WithDetails(apperr.Forbidden, "Email not verified",
			map[string]string{"reason": "verify_email"})
	case "deleted":
		return nil, apperr.New(apperr.Unauthenticated, "Invalid email or password")
	}

	platform := req.Device.Platform
	if platform == "" {
		platform = "web"
	}
	return s.buildSession(ctx, user, platform, req.Device.DeviceName)
}

func (s *Service) buildSession(ctx context.Context, user *User, platform, deviceName string) (*SessionDTO, error) {
	roles, err := s.repo.RolesFor(ctx, user.ID)
	if err != nil {
		return nil, err
	}
	deviceID, err := s.repo.TouchDevice(ctx, user.ID, platform, deviceName)
	if err != nil {
		return nil, err
	}

	access, err := s.tokens.IssueAccess(user.ID, roles, user.IsStudent)
	if err != nil {
		return nil, err
	}
	refreshRaw, err := randomBytes(32)
	if err != nil {
		return nil, err
	}
	refresh := base64.RawURLEncoding.EncodeToString(refreshRaw)
	if _, err := s.repo.CreateRefresh(ctx, user.ID, sha256hex(refresh), deviceID, refreshTTL); err != nil {
		return nil, err
	}

	dto := &SessionDTO{
		User: UserDTO{
			ID: user.ID, Email: user.Email, FullName: user.FullName,
			RegNo: deref(user.RegNo), Roles: roles, Status: user.Status,
		},
		Tokens: TokensDTO{AccessToken: access, RefreshToken: refresh, ExpiresIn: int(accessTTL.Seconds())},
	}
	if p, err := s.repo.ProfileFor(ctx, user.ID); err == nil {
		dto.Profile = p
	}
	// Gate secret re-delivered on login/verify — must survive reinstall (spec 02 §2.4, §5.4).
	if secret, version, err := s.repo.ActiveGateSecret(ctx, user.ID); err == nil {
		dto.GateCredential = &GateCredentialDTO{
			SecretB64: base64.StdEncoding.EncodeToString(secret),
			Version:   version,
			RegNo:     deref(user.RegNo),
		}
	}
	return dto, nil
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// ---- Refresh rotation with reuse detection (spec 02 §3.2) ----

func (s *Service) Refresh(ctx context.Context, rawToken string) (*TokensDTO, error) {
	row, err := s.repo.RefreshByHash(ctx, sha256hex(rawToken))
	if err != nil {
		return nil, apperr.New(apperr.Unauthenticated, "Invalid refresh token")
	}
	if row.RevokedAt != nil {
		// Reuse of a rotated token — assume theft, kill the whole family.
		slog.Warn("refresh token reuse detected; revoking all sessions", "user_id", row.UserID)
		_ = s.repo.RevokeAllRefresh(ctx, row.UserID)
		return nil, apperr.New(apperr.Unauthenticated, "Invalid refresh token")
	}
	if time.Now().After(row.ExpiresAt) {
		return nil, apperr.New(apperr.Unauthenticated, "Invalid refresh token")
	}

	user, err := s.repo.UserByID(ctx, row.UserID)
	if err != nil || user.Status != "active" {
		return nil, apperr.New(apperr.Unauthenticated, "Invalid refresh token")
	}
	roles, err := s.repo.RolesFor(ctx, user.ID)
	if err != nil {
		return nil, err
	}

	access, err := s.tokens.IssueAccess(user.ID, roles, user.IsStudent)
	if err != nil {
		return nil, err
	}
	newRaw, err := randomBytes(32)
	if err != nil {
		return nil, err
	}
	newRefresh := base64.RawURLEncoding.EncodeToString(newRaw)
	newID, err := s.repo.CreateRefresh(ctx, user.ID, sha256hex(newRefresh), "00000000-0000-0000-0000-000000000000", refreshTTL)
	if err != nil {
		return nil, err
	}
	if err := s.repo.RotateRefresh(ctx, row.ID, newID); err != nil {
		return nil, err
	}
	return &TokensDTO{AccessToken: access, RefreshToken: newRefresh, ExpiresIn: int(accessTTL.Seconds())}, nil
}

func (s *Service) Logout(ctx context.Context, rawToken string) error {
	return s.repo.RevokeRefreshByHash(ctx, sha256hex(rawToken))
}

// ---- Password reset (spec 02 §1.4) ----

func (s *Service) ForgotPassword(ctx context.Context, email string) error {
	if err := s.otpSendAllowed(ctx, email); err != nil {
		return err
	}
	// Always succeed outwardly; only send if account exists.
	if _, err := s.repo.UserByEmail(ctx, email); err != nil {
		return nil
	}
	return s.sendOTP(ctx, email, "password_reset")
}

func (s *Service) ResetPassword(ctx context.Context, req resetReq) error {
	otp, err := s.repo.LatestOTP(ctx, strings.ToLower(req.Email), "password_reset")
	if err != nil {
		return apperr.New(apperr.OTPInvalid, "Wrong or expired code")
	}
	if otp.Attempts >= 5 {
		_ = s.repo.ConsumeOTP(ctx, otp.ID)
		return apperr.New(apperr.RateLimited, "Too many attempts; request a new code")
	}
	if !s.otpBypass && subtle.ConstantTimeCompare([]byte(sha256hex(req.Code)), []byte(otp.CodeHash)) != 1 {
		_ = s.repo.BumpOTPAttempts(ctx, otp.ID)
		return apperr.New(apperr.OTPInvalid, "Wrong or expired code")
	}
	if err := s.repo.ConsumeOTP(ctx, otp.ID); err != nil {
		return err
	}
	user, err := s.repo.UserByEmail(ctx, req.Email)
	if err != nil {
		return apperr.New(apperr.NotFound, "Account not found")
	}
	hash, err := HashPassword(req.NewPassword)
	if err != nil {
		return err
	}
	if err := s.repo.UpdatePassword(ctx, user.ID, hash); err != nil {
		return err
	}
	return s.repo.RevokeAllRefresh(ctx, user.ID)
}

func (s *Service) ChangePassword(ctx context.Context, userID string, req changePasswordReq) error {
	user, err := s.repo.UserByID(ctx, userID)
	if err != nil {
		return apperr.New(apperr.NotFound, "Account not found")
	}
	if !VerifyPassword(req.CurrentPassword, user.PasswordHash) {
		return apperr.New(apperr.Unauthenticated, "Current password is incorrect")
	}
	hash, err := HashPassword(req.NewPassword)
	if err != nil {
		return err
	}
	if err := s.repo.UpdatePassword(ctx, userID, hash); err != nil {
		return err
	}
	return s.repo.RevokeAllRefresh(ctx, userID)
}

// ---- Gate credential (spec 02 §5) ----

func (s *Service) RotateGateCredential(ctx context.Context, userID string) (*GateCredentialDTO, error) {
	user, err := s.repo.UserByID(ctx, userID)
	if err != nil {
		return nil, apperr.New(apperr.NotFound, "Account not found")
	}
	secret, err := randomBytes(32)
	if err != nil {
		return nil, err
	}
	version, err := s.repo.RotateGateCredential(ctx, userID, secret)
	if err != nil {
		return nil, err
	}
	return &GateCredentialDTO{
		SecretB64: base64.StdEncoding.EncodeToString(secret),
		Version:   version,
		RegNo:     deref(user.RegNo),
	}, nil
}

type ScanResult struct {
	Valid       bool    `json:"valid"`
	FullName    string  `json:"full_name,omitempty"`
	RegNo       string  `json:"reg_no,omitempty"`
	HostelBlock *string `json:"hostel_block,omitempty"`
}

// ScanGate verifies a rotating gate QR (spec 02 §5.3). Scan failure is a
// domain result (200 + valid:false), not an HTTP error.
func (s *Service) ScanGate(ctx context.Context, payload string) (*ScanResult, error) {
	regNo, ok := VerifyGatePayload(payload, time.Now(), func(rn string) ([]byte, error) {
		secret, _, err := s.repo.GateSecretByRegNo(ctx, rn)
		if errors.Is(err, errNotFound) {
			return nil, nil
		}
		return secret, err
	})
	if !ok {
		return &ScanResult{Valid: false}, nil
	}
	user, err := s.repo.UserByRegNo(ctx, regNo)
	if err != nil {
		return &ScanResult{Valid: false}, nil
	}
	res := &ScanResult{Valid: true, FullName: user.FullName, RegNo: regNo}
	if p, err := s.repo.ProfileFor(ctx, user.ID); err == nil {
		res.HostelBlock = &p.HostelBlock
	}
	return res, nil
}

// ---- Me (spec 04 §2) ----

type MeDTO struct {
	User    UserDTO  `json:"user"`
	Profile *Profile `json:"profile"`
}

func (s *Service) Me(ctx context.Context, userID string) (*MeDTO, error) {
	user, err := s.repo.UserByID(ctx, userID)
	if err != nil {
		return nil, apperr.New(apperr.NotFound, "Account not found")
	}
	roles, err := s.repo.RolesFor(ctx, userID)
	if err != nil {
		return nil, err
	}
	dto := &MeDTO{User: UserDTO{
		ID: user.ID, Email: user.Email, FullName: user.FullName,
		RegNo: deref(user.RegNo), Roles: roles, Status: user.Status,
	}}
	if p, err := s.repo.ProfileFor(ctx, userID); err == nil {
		dto.Profile = p
	}
	return dto, nil
}

func (s *Service) SaveProfile(ctx context.Context, userID string, p Profile) error {
	return s.repo.UpsertProfile(ctx, userID, p)
}

func (s *Service) SetFCM(ctx context.Context, userID, token string) error {
	return s.repo.SetDeviceFCM(ctx, userID, token)
}
