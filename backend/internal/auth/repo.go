package auth

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"vitbuddy/backend/internal/db"
)

var errNotFound = errors.New("not found")

type Repo struct {
	pool *pgxpool.Pool
}

func NewRepo(pool *pgxpool.Pool) *Repo { return &Repo{pool: pool} }

const userCols = `id::text, email::text, phone, password_hash, full_name, is_student, reg_no, status::text, banned_until, google_sub, google_avatar_url`

func scanUser(row pgx.Row) (*User, error) {
	var u User
	if err := row.Scan(&u.ID, &u.Email, &u.Phone, &u.PasswordHash, &u.FullName,
		&u.IsStudent, &u.RegNo, &u.Status, &u.BannedUntil, &u.GoogleSub, &u.GoogleAvatarURL); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errNotFound
		}
		return nil, err
	}
	return &u, nil
}

func (r *Repo) UserByEmail(ctx context.Context, email string) (*User, error) {
	return scanUser(r.pool.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE email = $1`, email))
}

func (r *Repo) UserByID(ctx context.Context, id string) (*User, error) {
	return scanUser(r.pool.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE id = $1::uuid`, id))
}

func (r *Repo) UserByRegNo(ctx context.Context, regNo string) (*User, error) {
	return scanUser(r.pool.QueryRow(ctx, `SELECT `+userCols+` FROM users WHERE reg_no = $1`, regNo))
}

// UpsertPendingUser implements register-overwrite semantics (spec 02 §1.3.2):
// a pending_verification row for the same email is overwritten; active rows conflict.
func (r *Repo) UpsertPendingUser(ctx context.Context, email, passwordHash, fullName, regNo string) error {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO users (email, password_hash, full_name, reg_no, status)
		VALUES ($1, $2, $3, $4, 'pending_verification')
		ON CONFLICT (email) DO UPDATE
		SET password_hash = EXCLUDED.password_hash,
		    full_name     = EXCLUDED.full_name,
		    reg_no        = EXCLUDED.reg_no,
		    updated_at    = now()
		WHERE users.status = 'pending_verification'`,
		email, passwordHash, fullName, regNo)
	return err
}

// ---- OTP ----

func (r *Repo) CreateOTP(ctx context.Context, email, purpose, codeHash string, ttl time.Duration) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE otp_verifications SET consumed_at = now()
		WHERE email = $1 AND purpose = $2::otp_purpose AND consumed_at IS NULL`, email, purpose)
	if err != nil {
		return err
	}
	_, err = r.pool.Exec(ctx, `
		INSERT INTO otp_verifications (email, purpose, code_hash, expires_at)
		VALUES ($1, $2::otp_purpose, $3, now() + $4::interval)`,
		email, purpose, codeHash, ttl.String())
	return err
}

type otpRow struct {
	ID       string
	CodeHash string
	Attempts int
}

func (r *Repo) LatestOTP(ctx context.Context, email, purpose string) (*otpRow, error) {
	var o otpRow
	err := r.pool.QueryRow(ctx, `
		SELECT id::text, code_hash, attempts FROM otp_verifications
		WHERE email = $1 AND purpose = $2::otp_purpose
		  AND consumed_at IS NULL AND expires_at > now()
		ORDER BY created_at DESC LIMIT 1`, email, purpose).
		Scan(&o.ID, &o.CodeHash, &o.Attempts)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	return &o, err
}

func (r *Repo) BumpOTPAttempts(ctx context.Context, id string) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = $1::uuid`, id)
	return err
}

func (r *Repo) ConsumeOTP(ctx context.Context, id string) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE otp_verifications SET consumed_at = now() WHERE id = $1::uuid`, id)
	return err
}

// ActivateUser flips status and provisions the gate credential in one tx (spec 02 §1.4.4).
func (r *Repo) ActivateUser(ctx context.Context, userID string, gateSecret []byte) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	if _, err := tx.Exec(ctx,
		`UPDATE users SET status = 'active', updated_at = now() WHERE id = $1::uuid`, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO gate_credentials (user_id, secret) VALUES ($1::uuid, $2)
		ON CONFLICT (user_id) WHERE revoked_at IS NULL DO NOTHING`, userID, gateSecret); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// ---- roles ----

func (r *Repo) RolesFor(ctx context.Context, userID string) ([]string, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT r.name, ur.scope_id::text
		FROM user_roles ur JOIN roles r ON r.id = ur.role_id
		WHERE ur.user_id = $1::uuid`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	roles := []string{"student"}
	for rows.Next() {
		var name string
		var scope *string
		if err := rows.Scan(&name, &scope); err != nil {
			return nil, err
		}
		if name == "student" {
			continue
		}
		if scope != nil {
			roles = append(roles, name+":"+*scope)
		} else {
			roles = append(roles, name)
		}
	}
	return roles, rows.Err()
}

// ---- devices ----

func (r *Repo) TouchDevice(ctx context.Context, userID, platform, name string) (string, error) {
	var id string
	err := r.pool.QueryRow(ctx, `
		INSERT INTO user_devices (user_id, platform, device_name)
		VALUES ($1::uuid, $2, $3) RETURNING id::text`, userID, platform, name).Scan(&id)
	return id, err
}

func (r *Repo) SetDeviceFCM(ctx context.Context, userID, fcmToken string) error {
	// Latest device for this user gets the token; duplicates cleared first.
	_, err := r.pool.Exec(ctx,
		`DELETE FROM user_devices WHERE user_id = $1::uuid AND fcm_token = $2`, userID, fcmToken)
	if err != nil {
		return err
	}
	_, err = r.pool.Exec(ctx, `
		UPDATE user_devices SET fcm_token = $2, last_seen_at = now()
		WHERE id = (SELECT id FROM user_devices WHERE user_id = $1::uuid
		            ORDER BY last_seen_at DESC LIMIT 1)`, userID, fcmToken)
	return err
}

// ---- refresh tokens ----

type refreshRow struct {
	ID         string
	UserID     string
	ExpiresAt  time.Time
	RevokedAt  *time.Time
	ReplacedBy *string
}

func (r *Repo) CreateRefresh(ctx context.Context, userID, tokenHash, deviceID string, ttl time.Duration) (string, error) {
	var id string
	err := r.pool.QueryRow(ctx, `
		INSERT INTO refresh_tokens (user_id, token_hash, device_id, expires_at)
		VALUES ($1::uuid, $2, $3::uuid, now() + $4::interval) RETURNING id::text`,
		userID, tokenHash, deviceID, ttl.String()).Scan(&id)
	return id, err
}

func (r *Repo) RefreshByHash(ctx context.Context, tokenHash string) (*refreshRow, error) {
	var row refreshRow
	err := r.pool.QueryRow(ctx, `
		SELECT id::text, user_id::text, expires_at, revoked_at, replaced_by::text
		FROM refresh_tokens WHERE token_hash = $1`, tokenHash).
		Scan(&row.ID, &row.UserID, &row.ExpiresAt, &row.RevokedAt, &row.ReplacedBy)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	return &row, err
}

func (r *Repo) RotateRefresh(ctx context.Context, oldID, newID string) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE refresh_tokens SET revoked_at = now(), replaced_by = $2::uuid
		WHERE id = $1::uuid`, oldID, newID)
	return err
}

func (r *Repo) RevokeRefreshByHash(ctx context.Context, tokenHash string) error {
	return db.WithTx(ctx, r.pool, func(tx pgx.Tx) error {
		var id, deviceID string
		err := tx.QueryRow(ctx, `SELECT id::text,device_id::text FROM refresh_tokens WHERE token_hash=$1 FOR UPDATE`, tokenHash).Scan(&id, &deviceID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `UPDATE refresh_tokens SET revoked_at=COALESCE(revoked_at,now()) WHERE id=$1::uuid`, id); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `UPDATE user_devices SET fcm_token=NULL WHERE id=$1::uuid`, deviceID)
		return err
	})
}

func (r *Repo) RevokeAllRefresh(ctx context.Context, userID string) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1::uuid AND revoked_at IS NULL`, userID)
	return err
}

// ---- gate credentials ----

func (r *Repo) ActiveGateSecret(ctx context.Context, userID string) ([]byte, int, error) {
	var secret []byte
	var version int
	err := r.pool.QueryRow(ctx, `
		SELECT secret, version FROM gate_credentials
		WHERE user_id = $1::uuid AND revoked_at IS NULL`, userID).Scan(&secret, &version)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, 0, errNotFound
	}
	return secret, version, err
}

func (r *Repo) GateSecretByRegNo(ctx context.Context, regNo string) ([]byte, string, error) {
	var secret []byte
	var userID string
	err := r.pool.QueryRow(ctx, `
		SELECT gc.secret, u.id::text
		FROM gate_credentials gc
		JOIN users u ON u.id = gc.user_id
		WHERE u.reg_no = $1 AND gc.revoked_at IS NULL AND u.status = 'active'`, regNo).
		Scan(&secret, &userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, "", errNotFound
	}
	return secret, userID, err
}

func (r *Repo) RotateGateCredential(ctx context.Context, userID string, newSecret []byte) (int, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	var oldVersion int
	err = tx.QueryRow(ctx, `
		UPDATE gate_credentials SET revoked_at = now()
		WHERE user_id = $1::uuid AND revoked_at IS NULL RETURNING version`, userID).Scan(&oldVersion)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return 0, err
	}
	newVersion := oldVersion + 1
	if _, err := tx.Exec(ctx, `
		INSERT INTO gate_credentials (user_id, secret, version) VALUES ($1::uuid, $2, $3)`,
		userID, newSecret, newVersion); err != nil {
		return 0, err
	}
	return newVersion, tx.Commit(ctx)
}

// ---- profile ----

func (r *Repo) ProfileFor(ctx context.Context, userID string) (*Profile, error) {
	var p Profile
	err := r.pool.QueryRow(ctx, `
		SELECT hostel_block, room_no, branch, school, mess_type::text, mess_caterer, semester_index, avatar_key
		FROM student_profiles WHERE user_id = $1::uuid`, userID).
		Scan(&p.HostelBlock, &p.RoomNo, &p.Branch, &p.School, &p.MessType, &p.MessCaterer,
			&p.SemesterIndex, &p.AvatarKey)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotFound
	}
	return &p, err
}

func (r *Repo) UpsertProfile(ctx context.Context, userID string, p Profile) error {
	return db.WithTx(ctx, r.pool, func(tx pgx.Tx) error {
		var locked string
		if err := tx.QueryRow(ctx, `SELECT id::text FROM users WHERE id=$1::uuid FOR UPDATE`, userID).Scan(&locked); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
		INSERT INTO student_profiles
		  (user_id, hostel_block, room_no, branch, school, mess_type, mess_caterer, semester_index, avatar_key)
		VALUES ($1::uuid, $2, $3, $4, $5, $6::mess_type, $7, $8, $9)
		ON CONFLICT (user_id) DO UPDATE SET
		  hostel_block = EXCLUDED.hostel_block, room_no = EXCLUDED.room_no,
		  branch = EXCLUDED.branch, school = EXCLUDED.school,
		  mess_type = EXCLUDED.mess_type, mess_caterer = EXCLUDED.mess_caterer,
		  semester_index = EXCLUDED.semester_index, avatar_key = EXCLUDED.avatar_key,
		  updated_at = now()`,
			userID, p.HostelBlock, p.RoomNo, p.Branch, p.School, p.MessType, p.MessCaterer,
			p.SemesterIndex, p.AvatarKey)
		return err
	})
}

func (r *Repo) UpdatePassword(ctx context.Context, userID, hash string) error {
	_, err := r.pool.Exec(ctx,
		`UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1::uuid`, userID, hash)
	return err
}

// ---- rate limiting (precise per-account buckets, spec 03 §5.3) ----

func (r *Repo) RateLimitHit(ctx context.Context, bucket string, window time.Duration) (int, error) {
	var count int
	err := r.pool.QueryRow(ctx, `
		INSERT INTO rate_limit_counters (bucket, count, window_ends)
		VALUES ($1, 1, now() + $2::interval)
		ON CONFLICT (bucket) DO UPDATE
		SET count = CASE WHEN rate_limit_counters.window_ends < now() THEN 1
		                 ELSE rate_limit_counters.count + 1 END,
		    window_ends = CASE WHEN rate_limit_counters.window_ends < now() THEN now() + $2::interval
		                       ELSE rate_limit_counters.window_ends END
		RETURNING count`, bucket, window.String()).Scan(&count)
	return count, err
}

// ---- role provisioning (spec 02 §4, endpoints 11.13) ----

func (r *Repo) GrantRole(ctx context.Context, userID, role string, scopeID *string, grantedBy string) error {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO user_roles (user_id, role_id, scope_id, granted_by)
		SELECT $1::uuid, id, $3::uuid, $4::uuid FROM roles WHERE name = $2
		ON CONFLICT DO NOTHING`, userID, role, scopeID, grantedBy)
	return err
}

func (r *Repo) RevokeRole(ctx context.Context, userID, role string, scopeID *string) error {
	_, err := r.pool.Exec(ctx, `
		DELETE FROM user_roles ur USING roles ro
		WHERE ur.role_id = ro.id AND ur.user_id = $1::uuid AND ro.name = $2
		  AND ur.scope_id IS NOT DISTINCT FROM $3::uuid`, userID, role, scopeID)
	return err
}

// ---- banned set ----

func (r *Repo) BannedUserIDs(ctx context.Context) (map[string]struct{}, error) {
	rows, err := r.pool.Query(ctx, `SELECT id::text FROM users WHERE status = 'banned'`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	set := map[string]struct{}{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		set[id] = struct{}{}
	}
	return set, rows.Err()
}
