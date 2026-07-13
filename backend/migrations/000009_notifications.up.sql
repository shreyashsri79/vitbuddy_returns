CREATE TYPE notification_type AS ENUM (
    'order_status', 'attendance_prompt', 'announcement', 'event_reminder',
    'chat_message', 'material_sold', 'payout_update', 'cab_trip_update',
    'listing_expiry', 'moderation_notice'
);

CREATE TABLE notifications (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type        notification_type NOT NULL,
    title       TEXT NOT NULL,
    body        TEXT NOT NULL,
    deeplink    TEXT,
    read_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user ON notifications (user_id, created_at DESC);

CREATE TABLE notification_outbox (
    id           BIGSERIAL PRIMARY KEY,
    notification_id UUID NOT NULL REFERENCES notifications(id),
    attempts     SMALLINT NOT NULL DEFAULT 0,
    next_attempt TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at      TIMESTAMPTZ,
    last_error   TEXT
);
CREATE INDEX idx_outbox_pending ON notification_outbox (next_attempt) WHERE sent_at IS NULL;
