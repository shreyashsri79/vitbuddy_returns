package auth

import (
	"context"
	"encoding/base64"
	"errors"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"vitbuddy/backend/internal/apperr"
	"vitbuddy/backend/internal/db"
)

func userDTO(user *User, roles []string) UserDTO {
	return UserDTO{ID: user.ID, Email: user.Email, FullName: user.FullName, AvatarURL: user.GoogleAvatarURL, RegNo: deref(user.RegNo), Roles: roles, Status: user.Status}
}
func (s *Service) buildSession(ctx context.Context, user *User, platform, deviceName string) (*SessionDTO, error) {
	roles, err := s.repo.RolesFor(ctx, user.ID)
	if err != nil {
		return nil, err
	}
	var session *SessionDTO
	err = db.WithTx(ctx, s.repo.pool, func(tx pgx.Tx) error {
		current, err := scanUser(tx.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE id=$1::uuid FOR UPDATE`, user.ID))
		if err != nil {
			return err
		}
		if current.Status != "active" {
			return apperr.New(apperr.Forbidden, "This account is unavailable")
		}
		access, err := s.tokens.IssueAccess(current.ID, roles, current.IsStudent)
		if err != nil {
			return err
		}
		raw, err := randomBytes(32)
		if err != nil {
			return err
		}
		refresh := base64.RawURLEncoding.EncodeToString(raw)
		var deviceID string
		if err = tx.QueryRow(ctx, `INSERT INTO user_devices(user_id,platform,device_name) VALUES($1::uuid,$2,$3) RETURNING id::text`, current.ID, platform, deviceName).Scan(&deviceID); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `INSERT INTO refresh_tokens(user_id,token_hash,device_id,expires_at) VALUES($1::uuid,$2,$3::uuid,now()+$4::interval)`, current.ID, sha256hex(refresh), deviceID, refreshTTL.String()); err != nil {
			return err
		}
		session = &SessionDTO{User: userDTO(current, roles), Tokens: TokensDTO{AccessToken: access, RefreshToken: refresh, ExpiresIn: int(accessTTL.Seconds())}}
		var p Profile
		err = tx.QueryRow(ctx, `SELECT hostel_block,room_no,branch,school,mess_type::text,mess_caterer,semester_index,avatar_key FROM student_profiles WHERE user_id=$1::uuid`, current.ID).Scan(&p.HostelBlock, &p.RoomNo, &p.Branch, &p.School, &p.MessType, &p.MessCaterer, &p.SemesterIndex, &p.AvatarKey)
		if err == nil {
			session.Profile = &p
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		var secret []byte
		var version int
		err = tx.QueryRow(ctx, `SELECT secret,version FROM gate_credentials WHERE user_id=$1::uuid AND revoked_at IS NULL`, current.ID).Scan(&secret, &version)
		if err == nil {
			session.GateCredential = &GateCredentialDTO{SecretB64: base64.StdEncoding.EncodeToString(secret), Version: version, RegNo: deref(current.RegNo)}
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		return nil
	})
	return session, err
}

// Lock the user before the refresh row, serializing rotation and reuse revocation.
func (s *Service) Refresh(ctx context.Context, rawToken string) (*TokensDTO, error) {
	old, err := s.repo.RefreshByHash(ctx, sha256hex(rawToken))
	if err != nil {
		return nil, apperr.New(apperr.Unauthenticated, "Invalid refresh token")
	}
	roles, err := s.repo.RolesFor(ctx, old.UserID)
	if err != nil {
		return nil, err
	}
	var tokens *TokensDTO
	var reused bool
	err = db.WithTx(ctx, s.repo.pool, func(tx pgx.Tx) error {
		user, err := scanUser(tx.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE id=$1::uuid FOR UPDATE`, old.UserID))
		if err != nil {
			return err
		}
		var revoked *time.Time
		var expires time.Time
		var deviceID string
		if err = tx.QueryRow(ctx, `SELECT revoked_at,expires_at,device_id::text FROM refresh_tokens WHERE id=$1::uuid FOR UPDATE`, old.ID).Scan(&revoked, &expires, &deviceID); err != nil {
			return err
		}
		if revoked != nil {
			reused = true
			_, err = tx.Exec(ctx, `UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1::uuid AND revoked_at IS NULL`, user.ID)
			return err
		}
		if time.Now().After(expires) || user.Status != "active" {
			return apperr.New(apperr.Unauthenticated, "Invalid refresh token")
		}
		access, err := s.tokens.IssueAccess(user.ID, roles, user.IsStudent)
		if err != nil {
			return err
		}
		raw, err := randomBytes(32)
		if err != nil {
			return err
		}
		refresh := base64.RawURLEncoding.EncodeToString(raw)
		var id string
		err = tx.QueryRow(ctx, `INSERT INTO refresh_tokens(user_id,token_hash,device_id,expires_at) VALUES($1::uuid,$2,$3::uuid,now()+$4::interval) RETURNING id::text`, user.ID, sha256hex(refresh), deviceID, refreshTTL.String()).Scan(&id)
		if err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `UPDATE refresh_tokens SET revoked_at=now(),replaced_by=$2::uuid WHERE id=$1::uuid`, old.ID, id); err != nil {
			return err
		}
		tokens = &TokensDTO{AccessToken: access, RefreshToken: refresh, ExpiresIn: int(accessTTL.Seconds())}
		return nil
	})
	if err != nil {
		return nil, err
	}
	if reused {
		slog.Warn("refresh token reuse detected; sessions revoked", "user_id", old.UserID)
		return nil, apperr.New(apperr.Unauthenticated, "Invalid refresh token")
	}
	return tokens, nil
}
