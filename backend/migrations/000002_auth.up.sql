CREATE TYPE user_status AS ENUM ('pending_verification', 'active', 'banned', 'deleted');
CREATE TYPE mess_type AS ENUM ('veg', 'non_veg', 'special');

CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           CITEXT NOT NULL UNIQUE,
    phone           TEXT,
    password_hash   TEXT NOT NULL,
    full_name       TEXT NOT NULL,
    is_student      BOOLEAN NOT NULL DEFAULT TRUE,
    reg_no          TEXT UNIQUE,
    status          user_status NOT NULL DEFAULT 'pending_verification',
    banned_until    TIMESTAMPTZ,
    ban_reason      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT student_has_reg_no CHECK (NOT is_student OR reg_no IS NOT NULL)
);
CREATE INDEX idx_users_reg_no ON users (reg_no) WHERE reg_no IS NOT NULL;

CREATE TABLE student_profiles (
    user_id          UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    hostel_block     TEXT NOT NULL,
    room_no          TEXT NOT NULL,
    branch           TEXT NOT NULL,
    school           TEXT NOT NULL,
    mess_type        mess_type NOT NULL,
    mess_caterer     TEXT,
    semester_index   SMALLINT NOT NULL CHECK (semester_index BETWEEN 1 AND 12),
    avatar_key       TEXT,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TYPE otp_purpose AS ENUM ('register', 'login_2fa', 'password_reset', 'phone_verify');

CREATE TABLE otp_verifications (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email          CITEXT NOT NULL,
    purpose        otp_purpose NOT NULL,
    code_hash      TEXT NOT NULL,
    attempts       SMALLINT NOT NULL DEFAULT 0,
    expires_at     TIMESTAMPTZ NOT NULL,
    consumed_at    TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_otp_email_purpose ON otp_verifications (email, purpose, created_at DESC);

CREATE TABLE user_devices (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform       TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
    fcm_token      TEXT,
    device_name    TEXT,
    last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, fcm_token)
);
CREATE INDEX idx_user_devices_user ON user_devices (user_id);

CREATE TABLE refresh_tokens (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash     TEXT NOT NULL,
    device_id      UUID NOT NULL,
    expires_at     TIMESTAMPTZ NOT NULL,
    revoked_at     TIMESTAMPTZ,
    replaced_by    UUID,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens (user_id);
CREATE UNIQUE INDEX idx_refresh_tokens_hash ON refresh_tokens (token_hash);

CREATE TABLE roles (
    id    SMALLSERIAL PRIMARY KEY,
    name  TEXT NOT NULL UNIQUE
);
INSERT INTO roles (name) VALUES ('student'), ('merchant'), ('club_publisher'), ('moderator'), ('admin');

CREATE TABLE user_roles (
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id     SMALLINT NOT NULL REFERENCES roles(id),
    scope_id    UUID,
    granted_by  UUID REFERENCES users(id),
    granted_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_user_roles_unique
    ON user_roles (user_id, role_id, COALESCE(scope_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE TABLE gate_credentials (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    secret       BYTEA NOT NULL,
    version      INT NOT NULL DEFAULT 1,
    revoked_at   TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX idx_gate_credentials_active ON gate_credentials (user_id) WHERE revoked_at IS NULL;

CREATE TABLE idempotency_keys (
    key            UUID PRIMARY KEY,
    user_id        UUID NOT NULL,
    endpoint       TEXT NOT NULL,
    response_code  INT,
    response_body  JSONB,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE rate_limit_counters (
    bucket       TEXT PRIMARY KEY,
    count        INT NOT NULL DEFAULT 1,
    window_ends  TIMESTAMPTZ NOT NULL
);
