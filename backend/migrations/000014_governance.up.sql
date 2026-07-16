-- Governance (spec 01 §8): gatepass helper, moderation flags, action log.

CREATE TYPE leave_state AS ENUM ('drafted', 'submitted', 'proctor_approved', 'warden_pending', 'warden_approved', 'left_campus', 'returned', 'rejected');

CREATE TABLE leave_requests (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    from_date      DATE NOT NULL,
    to_date        DATE NOT NULL,
    destination    TEXT NOT NULL,
    reason_category TEXT NOT NULL,                     -- 'medical','family_function','internship_interview','home_visit','other'
    reason_input   TEXT,                               -- raw user hint
    generated_text TEXT NOT NULL,                      -- server-templated formal paragraph
    state          leave_state NOT NULL DEFAULT 'drafted',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE leave_state_events (
    id          BIGSERIAL PRIMARY KEY,
    leave_id    UUID NOT NULL REFERENCES leave_requests(id) ON DELETE CASCADE,
    from_state  leave_state,
    to_state    leave_state NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Crowdsourced processing-time stats aggregate over leave_state_events (read-only query, no table).

CREATE TYPE flaggable_type AS ENUM ('post', 'comment', 'material', 'listing', 'lost_found', 'faculty_review', 'announcement');
CREATE TYPE flag_status AS ENUM ('open', 'actioned', 'dismissed');

CREATE TABLE content_flags (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id    UUID NOT NULL REFERENCES users(id),
    flaggable_type flaggable_type NOT NULL,
    flaggable_id   UUID NOT NULL,
    reason         TEXT NOT NULL,
    status         flag_status NOT NULL DEFAULT 'open',
    resolved_by    UUID REFERENCES users(id),
    resolution_note TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (reporter_id, flaggable_type, flaggable_id)
);
CREATE INDEX idx_flags_queue ON content_flags (status, created_at) WHERE status = 'open';

CREATE TABLE moderation_actions (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    moderator_id UUID NOT NULL REFERENCES users(id),
    action       TEXT NOT NULL CHECK (action IN ('hide_content','restore_content','temp_ban','perm_ban','unban','remove_material','remove_listing')),
    target_user_id UUID REFERENCES users(id),
    flaggable_type flaggable_type,
    flaggable_id  UUID,
    note          TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
