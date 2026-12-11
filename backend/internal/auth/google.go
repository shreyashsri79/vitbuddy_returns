package auth

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"google.golang.org/api/idtoken"
	"google.golang.org/api/option"
	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/db"
)

const universityDomain = "vitbhopal.ac.in"
const googleOnlyPassword = "!google-only"

type GoogleIdentity struct {
	Subject   string  `json:"-"`
	FullName  string  `json:"full_name"`
	Email     string  `json:"email"`
	AvatarURL *string `json:"avatar_url"`
}
type GoogleVerifier interface {
	Verify(context.Context, string) (*GoogleIdentity, error)
}
type googleVerifier struct {
	validator *idtoken.Validator
	audiences []string
}

func NewGoogleVerifier(ctx context.Context, audiences []string) (GoogleVerifier, error) {
	validator, err := idtoken.NewValidator(ctx, option.WithHTTPClient(&http.Client{Timeout: 10 * time.Second}))
	if err != nil {
		return nil, err
	}
	return &googleVerifier{validator: validator, audiences: audiences}, nil
}
func (g *googleVerifier) Verify(ctx context.Context, token string) (*GoogleIdentity, error) {
	for _, audience := range g.audiences {
		if strings.TrimSpace(audience) == "" {
			continue
		}
		payload, err := g.validator.Validate(ctx, token, audience)
		if err == nil {
			return googleIdentity(payload)
		}
	}
	return nil, apperr.New(apperr.Unauthenticated, "Google sign-in expired or could not be verified. Please try again.")
}
func googleIdentity(p *idtoken.Payload) (*GoogleIdentity, error) {
	if p == nil || p.Subject == "" || (p.Issuer != "accounts.google.com" && p.Issuer != "https://accounts.google.com") {
		return nil, apperr.New(apperr.Unauthenticated, "Invalid Google identity")
	}
	email, _ := p.Claims["email"].(string)
	verified, _ := p.Claims["email_verified"].(bool)
	hd, _ := p.Claims["hd"].(string)
	email = strings.ToLower(strings.TrimSpace(email))
	parts := strings.Split(email, "@")
	if !verified || len(parts) != 2 || parts[0] == "" || parts[1] != universityDomain || hd != universityDomain || strings.ContainsAny(email, " \t\r\n") {
		return nil, apperr.New(apperr.Forbidden, "Use your @vitbhopal.ac.in Google Workspace account.")
	}
	name, _ := p.Claims["name"].(string)
	name = strings.TrimSpace(name)
	if name == "" {
		name = "VIT student"
	}
	identity := &GoogleIdentity{Subject: p.Subject, FullName: name, Email: email}
	if picture, ok := p.Claims["picture"].(string); ok {
		if u, err := url.Parse(picture); err == nil && u.Scheme == "https" && u.Host != "" && u.User == nil {
			identity.AvatarURL = &picture
		}
	}
	return identity, nil
}
func (s *Service) registrationFromEmail(email string) string {
	local, _, ok := strings.Cut(email, "@")
	if !ok {
		return ""
	}
	dot := strings.LastIndex(local, ".")
	if dot < 1 {
		return ""
	}
	reg := strings.ToUpper(local[dot+1:])
	if !s.regNoRe.MatchString(reg) {
		return ""
	}
	return reg
}

type googleReq struct {
	IDToken string    `json:"id_token" validate:"required,max=16384"`
	RegNo   string    `json:"reg_no" validate:"max=32"`
	Device  deviceReq `json:"device"`
}
type GoogleResult struct {
	*SessionDTO          `json:",omitempty"`
	RequiresRegistration bool            `json:"requires_registration"`
	GoogleProfile        *GoogleIdentity `json:"google_profile,omitempty"`
}

func (s *Service) SetGoogleVerifier(v GoogleVerifier) { s.google = v }
func (s *Service) GoogleSignIn(ctx context.Context, req googleReq) (*GoogleResult, error) {
	if s.google == nil {
		return nil, apperr.New(apperr.Forbidden, "Google sign-in is being set up. Please try again later.")
	}
	if req.Device.Platform != "web" && req.Device.Platform != "android" && req.Device.Platform != "ios" {
		return nil, apperr.New(apperr.Validation, "Choose a supported sign-in platform")
	}
	identity, err := s.google.Verify(ctx, req.IDToken)
	if err != nil {
		return nil, err
	}
	// Verification is the trust boundary: request fields never supply Google identity.
	reg := s.registrationFromEmail(identity.Email)
	supplied := strings.ToUpper(strings.TrimSpace(req.RegNo))
	if supplied != "" && !s.regNoRe.MatchString(supplied) {
		return nil, apperr.New(apperr.Validation, "Enter a valid registration number, such as 22BCE10045.")
	}
	if reg != "" && supplied != "" && reg != supplied {
		return nil, apperr.New(apperr.Validation, "Registration number must match your university email.")
	}
	if reg == "" {
		reg = supplied
	}
	count, err := s.repo.RateLimitHit(ctx, "google:"+identity.Subject, 15*time.Minute)
	if err != nil {
		return nil, err
	}
	if count > 10 {
		return nil, apperr.New(apperr.RateLimited, "Too many sign-in attempts; try again later")
	}
	secret, err := randomBytes(32)
	if err != nil {
		return nil, err
	}
	user, err := s.repo.googleAccount(ctx, *identity, reg, secret)
	if err != nil {
		return nil, err
	}
	if user == nil {
		return &GoogleResult{RequiresRegistration: true, GoogleProfile: identity}, nil
	}
	session, err := s.buildSession(ctx, user, req.Device.Platform, req.Device.DeviceName)
	if err != nil {
		return nil, err
	}
	return &GoogleResult{SessionDTO: session}, nil
}

func (r *Repo) googleAccount(ctx context.Context, identity GoogleIdentity, reg string, secret []byte) (*User, error) {
	var result *User
	err := db.WithTx(ctx, r.pool, func(tx pgx.Tx) error {
		// Serialize first sign-ins before a user row exists. Row locks protect existing accounts.
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "google:"+identity.Subject); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, "google-email:"+identity.Email); err != nil {
			return err
		}
		user, err := scanUser(tx.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE google_sub=$1 FOR UPDATE`, identity.Subject))
		if errors.Is(err, errNotFound) {
			user, err = scanUser(tx.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE email=$1 FOR UPDATE`, identity.Email))
		}
		if err != nil && !errors.Is(err, errNotFound) {
			return err
		}
		if user != nil {
			switch user.Status {
			case "banned":
				return apperr.New(apperr.Banned, "This account is banned")
			case "deleted":
				return apperr.New(apperr.Forbidden, "This account is unavailable")
			}
			if !user.IsStudent {
				return apperr.New(apperr.Forbidden, "Use a student university account")
			}
			if user.GoogleSub != nil && *user.GoogleSub != identity.Subject {
				return apperr.New(apperr.Conflict, "This email is linked to a different Google account")
			}
			if user.Status == "active" && reg != "" && deref(user.RegNo) != reg {
				return apperr.New(apperr.Conflict, "The registration number on this account needs review")
			}
		}
		if user == nil || user.Status == "pending_verification" {
			if reg == "" {
				return nil
			}
			if user == nil {
				user, err = scanUser(tx.QueryRow(ctx, `INSERT INTO users(email,password_hash,full_name,reg_no,status,google_sub,google_avatar_url)
     VALUES($1,$2,$3,$4,'active',$5,$6) ON CONFLICT DO NOTHING RETURNING `+userCols, identity.Email, googleOnlyPassword, identity.FullName, reg, identity.Subject, identity.AvatarURL))
				if errors.Is(err, errNotFound) {
					return apperr.New(apperr.Conflict, "This email or registration number is already registered")
				}
				if err != nil {
					return err
				}
			} else {
				if _, err = tx.Exec(ctx, `UPDATE users SET password_hash=$2,reg_no=$3,status='active' WHERE id=$1::uuid`, user.ID, googleOnlyPassword, reg); err != nil {
					return googleConflict(err)
				}
				if _, err = tx.Exec(ctx, `UPDATE otp_verifications SET consumed_at=now() WHERE email=$1 AND consumed_at IS NULL`, identity.Email); err != nil {
					return err
				}
			}
		}
		// Existing names/photos are refreshed from Google; campus fields are preserved.
		result, err = scanUser(tx.QueryRow(ctx, `UPDATE users SET email=$2,full_name=$3,google_sub=$4,google_avatar_url=$5,updated_at=now() WHERE id=$1::uuid RETURNING `+userCols, user.ID, identity.Email, identity.FullName, identity.Subject, identity.AvatarURL))
		if err != nil {
			return googleConflict(err)
		}
		if _, err = tx.Exec(ctx, `INSERT INTO wallets(user_id) VALUES($1::uuid) ON CONFLICT(user_id) DO NOTHING`, user.ID); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `INSERT INTO gate_credentials(user_id,secret) VALUES($1::uuid,$2) ON CONFLICT(user_id) WHERE revoked_at IS NULL DO NOTHING`, user.ID, secret); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `INSERT INTO user_roles(user_id,role_id) SELECT $1::uuid,id FROM roles WHERE name='student' ON CONFLICT DO NOTHING`, user.ID)
		return err
	})
	return result, err
}
func googleConflict(err error) error {
	var pgErr interface{ SQLState() string }
	if errors.As(err, &pgErr) && pgErr.SQLState() == "23505" {
		return apperr.New(apperr.Conflict, "This email or registration number is already registered")
	}
	return err
}
