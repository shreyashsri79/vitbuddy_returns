-- Campus Services (spec 01 §7): faculty, mess menus, cab sharing, marketplace,
-- chat, lost & found. Plus the mess_menu branch of the vote-score trigger.

CREATE TABLE faculty (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name         TEXT NOT NULL,
    school       TEXT NOT NULL,
    email        CITEXT,
    cabin        TEXT,
    created_by   UUID REFERENCES users(id),            -- crowdsourced; admin-verifiable
    is_verified  BOOLEAN NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_faculty_name ON faculty USING gin (name gin_trgm_ops);

CREATE TABLE faculty_reviews (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    faculty_id    UUID NOT NULL REFERENCES faculty(id) ON DELETE CASCADE,
    author_id     UUID NOT NULL REFERENCES users(id),
    course_code   TEXT,
    grading_score    SMALLINT NOT NULL CHECK (grading_score BETWEEN 1 AND 5),   -- leniency
    strictness_score SMALLINT NOT NULL CHECK (strictness_score BETWEEN 1 AND 5),
    teaching_score   SMALLINT NOT NULL CHECK (teaching_score BETWEEN 1 AND 5),
    body          TEXT,
    is_hidden     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (faculty_id, author_id, course_code)
);

CREATE TYPE meal_type AS ENUM ('breakfast', 'lunch', 'snacks', 'dinner');

CREATE TABLE mess_menus (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    caterer      TEXT NOT NULL,
    mess_type    mess_type NOT NULL,
    menu_date    DATE NOT NULL,
    meal         meal_type NOT NULL,
    items        TEXT[] NOT NULL,
    score        INT NOT NULL DEFAULT 0,               -- vote-maintained (votable_type 'mess_menu')
    UNIQUE (caterer, mess_type, menu_date, meal)
);
CREATE INDEX idx_mess_menus_date ON mess_menus (menu_date, caterer, mess_type);

CREATE TYPE trip_status AS ENUM ('open', 'full', 'departed', 'cancelled');

CREATE TABLE cab_trips (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_id     UUID NOT NULL REFERENCES users(id),
    destination    TEXT NOT NULL,
    departs_at     TIMESTAMPTZ NOT NULL,
    seats_total    SMALLINT NOT NULL CHECK (seats_total BETWEEN 2 AND 8),
    notes          TEXT,
    status         trip_status NOT NULL DEFAULT 'open',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_cab_trips_search ON cab_trips (departs_at, destination) WHERE status = 'open';

CREATE TABLE cab_trip_members (
    trip_id     UUID NOT NULL REFERENCES cab_trips(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users(id),
    joined_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (trip_id, user_id)
);

CREATE TYPE listing_status AS ENUM ('active', 'sold', 'expired', 'removed');
CREATE TYPE listing_category AS ENUM ('calculator', 'mattress', 'cycle', 'lab_coat', 'books', 'electronics', 'other');

CREATE TABLE marketplace_listings (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    seller_id    UUID NOT NULL REFERENCES users(id),
    category     listing_category NOT NULL,
    title        TEXT NOT NULL,
    description  TEXT,
    price_paise  BIGINT NOT NULL CHECK (price_paise >= 0),   -- 0 = free
    image_keys   TEXT[] NOT NULL DEFAULT '{}',        -- max 5, enforced in service
    status       listing_status NOT NULL DEFAULT 'active',
    expires_at   TIMESTAMPTZ NOT NULL,                -- created_at + 7 days; extend resets
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_listings_browse ON marketplace_listings (category, created_at DESC) WHERE status = 'active';

-- In-app chat threads (marketplace + lost&found contact) — hides phone numbers.
CREATE TABLE chat_threads (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    listing_id   UUID REFERENCES marketplace_listings(id),
    lost_found_id UUID,                                -- FK added below
    buyer_id     UUID NOT NULL REFERENCES users(id),   -- the initiator
    seller_id    UUID NOT NULL REFERENCES users(id),   -- the owner
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (listing_id, buyer_id),
    CONSTRAINT one_subject CHECK (num_nonnulls(listing_id, lost_found_id) = 1)
);

CREATE TABLE chat_messages (
    id          BIGSERIAL PRIMARY KEY,
    thread_id   UUID NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
    sender_id   UUID NOT NULL REFERENCES users(id),
    body        TEXT NOT NULL,
    read_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_chat_messages_thread ON chat_messages (thread_id, id);

CREATE TYPE lf_kind AS ENUM ('lost', 'found');
CREATE TYPE lf_status AS ENUM ('open', 'resolved', 'removed');

CREATE TABLE lost_found_items (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id  UUID NOT NULL REFERENCES users(id),
    kind         lf_kind NOT NULL,
    title        TEXT NOT NULL,
    description  TEXT,
    location_tag TEXT NOT NULL,
    image_keys   TEXT[] NOT NULL DEFAULT '{}',
    status       lf_status NOT NULL DEFAULT 'open',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE chat_threads ADD CONSTRAINT fk_chat_threads_lf
    FOREIGN KEY (lost_found_id) REFERENCES lost_found_items(id);

-- Extend the vote-score trigger with the mess_menu branch (same lock-then-
-- recount discipline as 000012; spec 01 §5 trigger note).
CREATE OR REPLACE FUNCTION recompute_vote_score() RETURNS trigger AS $$
DECLARE
    t votable_type;
    vid UUID;
BEGIN
    IF TG_OP = 'DELETE' THEN t := OLD.votable_type; vid := OLD.votable_id;
    ELSE t := NEW.votable_type; vid := NEW.votable_id; END IF;

    IF t = 'post' THEN
        PERFORM 1 FROM community_posts WHERE id = vid FOR UPDATE;
        UPDATE community_posts SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='post' AND votable_id=vid), 0)
        WHERE id = vid;
    ELSIF t = 'comment' THEN
        PERFORM 1 FROM comments WHERE id = vid FOR UPDATE;
        UPDATE comments SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='comment' AND votable_id=vid), 0)
        WHERE id = vid;
    ELSIF t = 'material' THEN
        PERFORM 1 FROM course_materials WHERE id = vid FOR UPDATE;
        UPDATE course_materials SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='material' AND votable_id=vid), 0)
        WHERE id = vid;
    ELSIF t = 'mess_menu' THEN
        PERFORM 1 FROM mess_menus WHERE id = vid FOR UPDATE;
        UPDATE mess_menus SET score =
            COALESCE((SELECT sum(value) FROM votes WHERE votable_type='mess_menu' AND votable_id=vid), 0)
        WHERE id = vid;
    END IF;
    RETURN NULL;
END $$ LANGUAGE plpgsql;
