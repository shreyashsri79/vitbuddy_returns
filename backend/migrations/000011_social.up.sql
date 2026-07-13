-- Announcements + clubs (spec 01 §4) and community (spec 01 §5).

CREATE TYPE announcement_category AS ENUM ('clubs_events', 'academics', 'festivals', 'official');
CREATE TYPE event_mode AS ENUM ('none', 'free_register', 'paid_external');

CREATE TABLE clubs (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name         TEXT NOT NULL UNIQUE,
    description  TEXT,
    logo_key     TEXT,
    is_active    BOOLEAN NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE announcements (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    club_id        UUID REFERENCES clubs(id),
    author_id      UUID NOT NULL REFERENCES users(id),
    category       announcement_category NOT NULL,
    title          TEXT NOT NULL,
    body           TEXT NOT NULL,
    image_key      TEXT,
    event_mode     event_mode NOT NULL DEFAULT 'none',
    event_starts_at        TIMESTAMPTZ,
    event_venue            TEXT,
    seat_limit             INT,
    price_paise            BIGINT,
    external_pay_url       TEXT,
    registration_closes_at TIMESTAMPTZ,
    is_hidden      BOOLEAN NOT NULL DEFAULT FALSE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT paid_needs_url CHECK (event_mode <> 'paid_external' OR external_pay_url IS NOT NULL)
);
CREATE INDEX idx_announcements_feed ON announcements (category, created_at DESC) WHERE NOT is_hidden;

CREATE TABLE event_registrations (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    announcement_id  UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
    user_id          UUID NOT NULL REFERENCES users(id),
    name_snapshot    TEXT NOT NULL,
    reg_no_snapshot  TEXT NOT NULL,
    email_snapshot   TEXT NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (announcement_id, user_id)
);

CREATE TYPE post_type AS ENUM ('general', 'project_recruit', 'slot_notice');

CREATE TABLE community_posts (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id     UUID NOT NULL REFERENCES users(id),
    type          post_type NOT NULL DEFAULT 'general',
    title         TEXT NOT NULL,
    body          TEXT NOT NULL,
    course_code   TEXT,
    slot_code     TEXT,
    team_size     INT,
    is_closed     BOOLEAN NOT NULL DEFAULT FALSE,
    is_hidden     BOOLEAN NOT NULL DEFAULT FALSE,
    score         INT NOT NULL DEFAULT 0,
    comment_count INT NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_posts_feed ON community_posts (type, created_at DESC) WHERE NOT is_hidden;
CREATE INDEX idx_posts_slot ON community_posts (slot_code, created_at DESC) WHERE slot_code IS NOT NULL AND NOT is_hidden;
CREATE INDEX idx_posts_course ON community_posts (course_code) WHERE course_code IS NOT NULL;

CREATE TABLE comments (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id    UUID NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
    parent_id  UUID REFERENCES comments(id),
    author_id  UUID NOT NULL REFERENCES users(id),
    body       TEXT NOT NULL,
    is_hidden  BOOLEAN NOT NULL DEFAULT FALSE,
    score      INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_comments_post ON comments (post_id, created_at);

CREATE TYPE votable_type AS ENUM ('post', 'comment', 'material', 'mess_menu', 'faculty_review');

CREATE TABLE votes (
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    votable_type votable_type NOT NULL,
    votable_id   UUID NOT NULL,
    value        SMALLINT NOT NULL CHECK (value IN (-1, 1)),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, votable_type, votable_id)
);
CREATE INDEX idx_votes_votable ON votes (votable_type, votable_id);

-- Denormalized counters are trigger-maintained — never in Go (spec 01 §5).
CREATE OR REPLACE FUNCTION recompute_vote_score() RETURNS trigger AS $$
DECLARE
    t votable_type;
    vid UUID;
BEGIN
    IF TG_OP = 'DELETE' THEN t := OLD.votable_type; vid := OLD.votable_id;
    ELSE t := NEW.votable_type; vid := NEW.votable_id; END IF;

    IF t = 'post' THEN
        UPDATE community_posts SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='post' AND votable_id=vid), 0)
        WHERE id = vid;
    ELSIF t = 'comment' THEN
        UPDATE comments SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='comment' AND votable_id=vid), 0)
        WHERE id = vid;
    ELSIF t = 'material' THEN
        UPDATE course_materials SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='material' AND votable_id=vid), 0)
        WHERE id = vid;
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_votes_score
AFTER INSERT OR UPDATE OR DELETE ON votes
FOR EACH ROW EXECUTE FUNCTION recompute_vote_score();

CREATE OR REPLACE FUNCTION adjust_comment_count() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE community_posts SET comment_count = comment_count + 1 WHERE id = NEW.post_id;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE community_posts SET comment_count = comment_count - 1 WHERE id = OLD.post_id;
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_comment_count
AFTER INSERT OR DELETE ON comments
FOR EACH ROW EXECUTE FUNCTION adjust_comment_count();
