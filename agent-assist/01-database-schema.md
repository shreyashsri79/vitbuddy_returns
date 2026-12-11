# 01 — PostgreSQL Database Schema (Complete DDL)

PostgreSQL 16. All DDL below goes into sequential migration files under `backend/migrations/` (see 03 §2). Migration file naming: `000001_extensions.up.sql`, `000001_extensions.down.sql`, `000002_auth.up.sql`, … Each numbered section below = one migration pair.

Conventions repeated from 00: UUID v4 PKs via `gen_random_uuid()`, `TIMESTAMPTZ` UTC, money in `BIGINT` paise, every FK indexed.

---

## 1. Extensions & Shared Types (`000001`)

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;      -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS citext;        -- case-insensitive emails
CREATE EXTENSION IF NOT EXISTS pg_trgm;       -- trigram search (faculty, materials, marketplace)
```

---

## 2. Identity & Auth (`000002`)

```sql
CREATE TYPE user_status AS ENUM ('pending_verification', 'active', 'banned', 'deleted');
CREATE TYPE mess_type AS ENUM ('veg', 'non_veg', 'special');

CREATE TABLE users (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email           CITEXT NOT NULL UNIQUE,          -- must end in university domain for students
    phone           TEXT,                            -- E.164, nullable until provided
    password_hash   TEXT NOT NULL,                   -- argon2id encoded string
    full_name       TEXT NOT NULL,
    google_sub      TEXT UNIQUE,                     -- verified Google subject; stable account identity
    google_avatar_url TEXT,                          -- HTTPS picture claim from verified Google token
    is_student      BOOLEAN NOT NULL DEFAULT TRUE,   -- false for merchant staff accounts
    reg_no          TEXT UNIQUE,                     -- NULL iff is_student = false
    status          user_status NOT NULL DEFAULT 'pending_verification',
    banned_until    TIMESTAMPTZ,                     -- NULL = not temp-banned; status='banned' + NULL = permanent
    ban_reason      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT student_has_reg_no CHECK (NOT is_student OR reg_no IS NOT NULL)
);
CREATE INDEX idx_users_reg_no ON users (reg_no) WHERE reg_no IS NOT NULL;

CREATE TABLE student_profiles (
    user_id          UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    hostel_block     TEXT NOT NULL,                  -- e.g. 'A Block'
    room_no          TEXT NOT NULL,                  -- e.g. '512'
    branch           TEXT NOT NULL,                  -- e.g. 'CSE Core'
    school           TEXT NOT NULL,                  -- e.g. 'SCOPE'
    mess_type        mess_type NOT NULL,
    mess_caterer     TEXT,                           -- e.g. 'CRCL' — FK-free, admin-maintained string list
    semester_index   SMALLINT NOT NULL CHECK (semester_index BETWEEN 1 AND 12),
    avatar_key       TEXT,                           -- S3 object key
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TYPE otp_purpose AS ENUM ('register', 'login_2fa', 'password_reset', 'phone_verify');

CREATE TABLE otp_verifications (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email          CITEXT NOT NULL,
    purpose        otp_purpose NOT NULL,
    code_hash      TEXT NOT NULL,                    -- SHA-256 hex of the 6-digit code
    attempts       SMALLINT NOT NULL DEFAULT 0,      -- verify attempts; >=5 invalidates
    expires_at     TIMESTAMPTZ NOT NULL,             -- now() + 10 minutes
    consumed_at    TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_otp_email_purpose ON otp_verifications (email, purpose, created_at DESC);

CREATE TABLE refresh_tokens (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),  -- this id IS the token's jti
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash     TEXT NOT NULL,                    -- SHA-256 of the opaque refresh token
    device_id      UUID NOT NULL,                    -- references user_devices.id (soft; device may be deleted)
    expires_at     TIMESTAMPTZ NOT NULL,             -- now() + 30 days
    revoked_at     TIMESTAMPTZ,
    replaced_by    UUID,                             -- rotation chain; set when rotated
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens (user_id);
CREATE UNIQUE INDEX idx_refresh_tokens_hash ON refresh_tokens (token_hash);

CREATE TABLE user_devices (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform       TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
    fcm_token      TEXT,                             -- NULL until app registers it
    device_name    TEXT,                             -- 'Pixel 7'
    last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, fcm_token)
);
CREATE INDEX idx_user_devices_user ON user_devices (user_id);

CREATE TABLE roles (
    id    SMALLSERIAL PRIMARY KEY,
    name  TEXT NOT NULL UNIQUE      -- 'student','merchant','club_publisher','moderator','admin'
);
INSERT INTO roles (name) VALUES ('student'), ('merchant'), ('club_publisher'), ('moderator'), ('admin');

CREATE TABLE user_roles (
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id     SMALLINT NOT NULL REFERENCES roles(id),
    -- scope: club_publisher is scoped to a club; merchant is scoped to a vendor. NULL otherwise.
    scope_id    UUID,
    granted_by  UUID REFERENCES users(id),
    granted_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- NULLs break composite PKs, so uniqueness is an expression index (NULL scope → zero-uuid):
CREATE UNIQUE INDEX idx_user_roles_unique
    ON user_roles (user_id, role_id, COALESCE(scope_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Offline rotating gate QR (library/mess check-in). One active credential per user.
CREATE TABLE gate_credentials (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    secret       BYTEA NOT NULL,                     -- 32 random bytes; delivered ONCE to device, stored server-side for scanner verification
    version      INT NOT NULL DEFAULT 1,             -- bump to force re-provision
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
    bucket       TEXT PRIMARY KEY,                   -- e.g. 'otp:req:someone@vit.ac.in:2026-07-12T09:10'
    count        INT NOT NULL DEFAULT 1,
    window_ends  TIMESTAMPTZ NOT NULL
);
```

---

## 3. Food Ordering (`000003`)

```sql
CREATE TYPE vendor_status AS ENUM ('active', 'paused', 'offboarded');
CREATE TYPE order_status AS ENUM ('pending_payment', 'placed', 'accepted', 'preparing', 'ready', 'completed', 'cancelled', 'refunded');
CREATE TYPE payment_status AS ENUM ('created', 'authorized', 'captured', 'failed', 'refund_initiated', 'refunded');

CREATE TABLE vendors (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name             TEXT NOT NULL,
    location         TEXT NOT NULL,                  -- 'Foodys, near SJT'
    description      TEXT,
    image_key        TEXT,
    status           vendor_status NOT NULL DEFAULT 'active',
    is_open          BOOLEAN NOT NULL DEFAULT FALSE, -- merchant toggles per shift
    opens_at         TIME,                           -- display only, campus-local
    closes_at        TIME,
    avg_prep_seconds INT NOT NULL DEFAULT 600,       -- rolling average, updated by job (03 §7)
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE menu_categories (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id   UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,                        -- 'Beverages', 'Maggi Corner'
    sort_order  INT NOT NULL DEFAULT 0
);
CREATE INDEX idx_menu_categories_vendor ON menu_categories (vendor_id);

CREATE TABLE menu_items (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id     UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    category_id   UUID NOT NULL REFERENCES menu_categories(id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    description   TEXT,
    price_paise   BIGINT NOT NULL CHECK (price_paise >= 0),
    is_veg        BOOLEAN NOT NULL DEFAULT TRUE,
    image_key     TEXT,
    is_available  BOOLEAN NOT NULL DEFAULT TRUE,     -- the instant merchant stock toggle
    deleted_at    TIMESTAMPTZ,                       -- soft delete; keep for order history joins
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_menu_items_vendor ON menu_items (vendor_id) WHERE deleted_at IS NULL;

-- Group carts: roommates build one cart together, one person pays.
CREATE TYPE group_cart_status AS ENUM ('open', 'locked', 'ordered', 'abandoned');

CREATE TABLE group_carts (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id    UUID NOT NULL REFERENCES vendors(id),
    owner_id     UUID NOT NULL REFERENCES users(id),
    join_code    TEXT NOT NULL UNIQUE,               -- 6-char A-Z0-9, share with roommates
    status       group_cart_status NOT NULL DEFAULT 'open',
    expires_at   TIMESTAMPTZ NOT NULL,               -- now() + 30 min; job abandons stale carts
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE group_cart_items (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_cart_id  UUID NOT NULL REFERENCES group_carts(id) ON DELETE CASCADE,
    user_id        UUID NOT NULL REFERENCES users(id),  -- who added it (their cost bucket)
    menu_item_id   UUID NOT NULL REFERENCES menu_items(id),
    quantity       INT NOT NULL CHECK (quantity BETWEEN 1 AND 20),
    note           TEXT                                 -- 'extra cheese'
);
CREATE INDEX idx_group_cart_items_cart ON group_cart_items (group_cart_id);

CREATE TABLE orders (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    short_code         TEXT NOT NULL,                 -- human token e.g. 'FD-4821', unique per vendor per day
    vendor_id          UUID NOT NULL REFERENCES vendors(id),
    payer_id           UUID NOT NULL REFERENCES users(id),
    group_cart_id      UUID REFERENCES group_carts(id),   -- NULL for solo orders
    status             order_status NOT NULL DEFAULT 'pending_payment',
    subtotal_paise     BIGINT NOT NULL,
    platform_fee_paise BIGINT NOT NULL DEFAULT 0,
    total_paise        BIGINT NOT NULL,
    pickup_note        TEXT,
    queue_position     INT,                           -- snapshot at placement, display only
    placed_at          TIMESTAMPTZ,                   -- when payment captured
    ready_at           TIMESTAMPTZ,
    completed_at       TIMESTAMPTZ,
    cancelled_reason   TEXT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_orders_vendor_active ON orders (vendor_id, status) WHERE status IN ('placed','accepted','preparing','ready');
CREATE INDEX idx_orders_payer ON orders (payer_id, created_at DESC);

CREATE TABLE order_items (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id        UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    menu_item_id    UUID NOT NULL REFERENCES menu_items(id),
    for_user_id     UUID NOT NULL REFERENCES users(id),   -- cost attribution in group orders; = payer for solo
    name_snapshot   TEXT NOT NULL,                    -- denormalized: menu item name at order time
    price_snapshot  BIGINT NOT NULL,                  -- paise at order time
    quantity        INT NOT NULL,
    note            TEXT
);
CREATE INDEX idx_order_items_order ON order_items (order_id);

-- Append-only audit of order state transitions. Powers the tracker UI + SSE.
CREATE TABLE order_events (
    id          BIGSERIAL PRIMARY KEY,
    order_id    UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    from_status order_status,
    to_status   order_status NOT NULL,
    actor_id    UUID,                                 -- merchant staff or system
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_order_events_order ON order_events (order_id, id);

CREATE TABLE payments (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- polymorphic purpose: exactly one of order_id / material_purchase_id is set
    order_id            UUID REFERENCES orders(id),
    material_purchase_id UUID,                        -- FK added in migration 000006 after that table exists
    user_id             UUID NOT NULL REFERENCES users(id),
    amount_paise        BIGINT NOT NULL,
    status              payment_status NOT NULL DEFAULT 'created',
    gateway             TEXT NOT NULL DEFAULT 'razorpay',
    gateway_order_id    TEXT UNIQUE,                  -- razorpay_order_id
    gateway_payment_id  TEXT UNIQUE,                  -- razorpay_payment_id (set on capture)
    gateway_signature   TEXT,
    failure_reason      TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT one_purpose CHECK (num_nonnulls(order_id, material_purchase_id) = 1)
);
CREATE INDEX idx_payments_user ON payments (user_id, created_at DESC);

CREATE TABLE refunds (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id          UUID NOT NULL REFERENCES payments(id),
    amount_paise        BIGINT NOT NULL,
    gateway_refund_id   TEXT UNIQUE,
    status              TEXT NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated','processed','failed')),
    reason              TEXT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Order pickup token: verifies at the counter. One row per paid order.
CREATE TABLE order_tokens (
    order_id     UUID PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
    token_hash   TEXT NOT NULL,          -- SHA-256 of signed QR payload
    scanned_at   TIMESTAMPTZ,
    scanned_by   UUID REFERENCES users(id)
);
```

---

## 4. Announcements & Clubs (`000004`)

```sql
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
-- Publishing rights = user_roles row (role 'club_publisher', scope_id = clubs.id)

CREATE TABLE announcements (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    club_id        UUID REFERENCES clubs(id),          -- NULL for admin/official posts
    author_id      UUID NOT NULL REFERENCES users(id),
    category       announcement_category NOT NULL,
    title          TEXT NOT NULL,
    body           TEXT NOT NULL,                      -- markdown
    image_key      TEXT,
    event_mode     event_mode NOT NULL DEFAULT 'none',
    -- event fields (only when event_mode != 'none'):
    event_starts_at   TIMESTAMPTZ,
    event_venue       TEXT,
    seat_limit        INT,                             -- NULL = unlimited
    price_paise       BIGINT,                          -- paid_external only, display
    external_pay_url  TEXT,                            -- paid_external only
    registration_closes_at TIMESTAMPTZ,
    is_hidden      BOOLEAN NOT NULL DEFAULT FALSE,     -- moderation
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT paid_needs_url CHECK (event_mode <> 'paid_external' OR external_pay_url IS NOT NULL)
);
CREATE INDEX idx_announcements_feed ON announcements (category, created_at DESC) WHERE NOT is_hidden;

CREATE TABLE event_registrations (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    announcement_id  UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
    user_id          UUID NOT NULL REFERENCES users(id),
    -- snapshot passed to the club's list export:
    name_snapshot    TEXT NOT NULL,
    reg_no_snapshot  TEXT NOT NULL,
    email_snapshot   TEXT NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (announcement_id, user_id)
);
```

---

## 5. Community (`000005`)

```sql
CREATE TYPE post_type AS ENUM ('general', 'project_recruit', 'slot_notice');

CREATE TABLE community_posts (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id    UUID NOT NULL REFERENCES users(id),
    type         post_type NOT NULL DEFAULT 'general',
    title        TEXT NOT NULL,
    body         TEXT NOT NULL,
    -- project_recruit extras:
    course_code  TEXT,                                 -- 'CSE3011'
    slot_code    TEXT,                                 -- 'L31+L32' or 'A1'
    team_size    INT,
    is_closed    BOOLEAN NOT NULL DEFAULT FALSE,       -- recruiter found team / thread locked
    is_hidden    BOOLEAN NOT NULL DEFAULT FALSE,       -- moderation
    score        INT NOT NULL DEFAULT 0,               -- denormalized vote sum, trigger-maintained
    comment_count INT NOT NULL DEFAULT 0,              -- denormalized, trigger-maintained
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_posts_feed ON community_posts (type, created_at DESC) WHERE NOT is_hidden;
CREATE INDEX idx_posts_slot ON community_posts (slot_code, created_at DESC) WHERE slot_code IS NOT NULL AND NOT is_hidden;
CREATE INDEX idx_posts_course ON community_posts (course_code) WHERE course_code IS NOT NULL;

CREATE TABLE comments (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id      UUID NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
    parent_id    UUID REFERENCES comments(id),          -- one level of nesting max (enforce in service layer)
    author_id    UUID NOT NULL REFERENCES users(id),
    body         TEXT NOT NULL,
    is_hidden    BOOLEAN NOT NULL DEFAULT FALSE,
    score        INT NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_comments_post ON comments (post_id, created_at);

-- Polymorphic votes: posts, comments, materials, mess menu days.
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
```

**Trigger (same migration):** after INSERT/UPDATE/DELETE on `votes` where `votable_type IN ('post','comment')`, recompute `score` on the target row — the trigger must lock the target row (`SELECT … FOR UPDATE`) in a separate statement *before* the recount, so the recount statement's snapshot postdates any concurrent voter's commit (a single-statement recount keeps a stale snapshot after blocking under READ COMMITTED and loses concurrent votes; see migration `000012`). After INSERT/DELETE on `comments`, adjust `community_posts.comment_count` by delta. Write these as plpgsql triggers — do not maintain counts in Go.

---

## 6. Academics: Timetable, Attendance, Marks, Materials (`000006`)

```sql
-- Static slot dictionary, seeded from VIT's slot matrix. Admin-editable.
CREATE TABLE slot_definitions (
    code        TEXT NOT NULL,                        -- 'A1', 'TA1', 'L31'
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),  -- ISO: 1=Mon
    starts_at   TIME NOT NULL,                        -- campus-local wall clock
    ends_at     TIME NOT NULL,
    is_lab      BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (code, day_of_week, starts_at)        -- one code = multiple meetings
);
-- NOTE: one slot code maps to MULTIPLE rows (A1 meets Mon 08:00 and Wed 09:00 etc.).
-- Seed data ships as static INSERTs in the academics migration from the official slot timetable.
-- NOTE: implemented migration files are numbered by merge order (this section = 000010).

CREATE TABLE user_courses (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_code   TEXT NOT NULL,                      -- 'CSE1007'
    course_title  TEXT NOT NULL,
    faculty_name  TEXT,
    slot_codes    TEXT[] NOT NULL,                    -- ['A1','TA1'] — validated against slot_definitions
    credits       SMALLINT NOT NULL DEFAULT 3,
    semester_index SMALLINT NOT NULL,
    color_hex     TEXT NOT NULL DEFAULT '#4F46E5',    -- client display
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, course_code, semester_index)
);
CREATE INDEX idx_user_courses_user ON user_courses (user_id, semester_index);

CREATE TYPE attendance_mark AS ENUM ('present', 'absent', 'cancelled', 'od');  -- od = on-duty (counts as present)

CREATE TABLE attendance_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_course_id  UUID NOT NULL REFERENCES user_courses(id) ON DELETE CASCADE,
    class_date      DATE NOT NULL,
    slot_code       TEXT NOT NULL,
    mark            attendance_mark NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_course_id, class_date, slot_code)
);

-- Marks ledger: user-entered CAT/quiz/DA/lab scores.
CREATE TABLE mark_entries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_course_id  UUID NOT NULL REFERENCES user_courses(id) ON DELETE CASCADE,
    component       TEXT NOT NULL,                    -- 'CAT1','CAT2','Quiz1','DA1','LabFAT','FAT'
    scored          NUMERIC(6,2),                     -- NULL = not yet taken (target calc input)
    max_marks       NUMERIC(6,2) NOT NULL,
    weight_pct      NUMERIC(5,2) NOT NULL,            -- contribution to final 100
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_course_id, component)
);

-- Historic semester results for CGPA tracking.
CREATE TABLE semester_records (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    semester_index SMALLINT NOT NULL,
    sgpa           NUMERIC(4,2) NOT NULL CHECK (sgpa BETWEEN 0 AND 10),
    credits        SMALLINT NOT NULL,
    UNIQUE (user_id, semester_index)
);

-- ===== Materials Vault =====
CREATE TYPE material_category AS ENUM ('notes', 'pyq', 'lab_manual');
CREATE TYPE material_tier AS ENUM ('free', 'paid');
CREATE TYPE material_status AS ENUM ('active', 'hidden', 'removed');

CREATE TABLE course_materials (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    uploader_id   UUID NOT NULL REFERENCES users(id),
    course_code   TEXT NOT NULL,
    category      material_category NOT NULL,
    faculty_tag   TEXT,                               -- 'Prof. Kumar'
    title         TEXT NOT NULL,
    description   TEXT,
    tier          material_tier NOT NULL DEFAULT 'free',
    price_paise   BIGINT CHECK (price_paise IS NULL OR price_paise BETWEEN 1000 AND 500000), -- ₹10–₹5000, paid only
    file_key      TEXT NOT NULL,                      -- S3; paid files live in a private bucket
    file_size     BIGINT NOT NULL,
    mime_type     TEXT NOT NULL,
    page_count    INT,
    status        material_status NOT NULL DEFAULT 'active',
    score         INT NOT NULL DEFAULT 0,             -- trigger-maintained from votes
    download_count INT NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT paid_has_price CHECK (tier <> 'paid' OR price_paise IS NOT NULL)
);
CREATE INDEX idx_materials_browse ON course_materials (course_code, category, score DESC) WHERE status = 'active';
CREATE INDEX idx_materials_search ON course_materials USING gin (title gin_trgm_ops);

CREATE TABLE material_purchases (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    material_id  UUID NOT NULL REFERENCES course_materials(id),
    buyer_id     UUID NOT NULL REFERENCES users(id),
    price_paise  BIGINT NOT NULL,                     -- snapshot
    seller_cut_paise BIGINT NOT NULL,                 -- price - platform commission (10%)
    payment_id   UUID,                                -- set after payments row created
    status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','refunded')),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (material_id, buyer_id)
);
ALTER TABLE payments ADD CONSTRAINT fk_payments_material_purchase
    FOREIGN KEY (material_purchase_id) REFERENCES material_purchases(id);

-- ===== Wallet: double-entry ledger =====
CREATE TABLE wallets (
    user_id        UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    balance_paise  BIGINT NOT NULL DEFAULT 0 CHECK (balance_paise >= 0),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TYPE ledger_entry_type AS ENUM ('material_sale_credit', 'payout_debit', 'refund_debit', 'admin_adjustment');

CREATE TABLE wallet_ledger (
    id            BIGSERIAL PRIMARY KEY,
    user_id       UUID NOT NULL REFERENCES users(id),
    entry_type    ledger_entry_type NOT NULL,
    amount_paise  BIGINT NOT NULL,                    -- positive = credit, negative = debit
    balance_after BIGINT NOT NULL,
    reference_id  UUID,                               -- material_purchase id / payout id
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_wallet_ledger_user ON wallet_ledger (user_id, id DESC);

CREATE TABLE payouts (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       UUID NOT NULL REFERENCES users(id),
    amount_paise  BIGINT NOT NULL CHECK (amount_paise >= 10000),   -- min ₹100 withdrawal
    upi_vpa       TEXT NOT NULL,
    status        TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','processing','paid','failed')),
    gateway_payout_id TEXT,
    failure_reason TEXT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

**Wallet invariant:** `wallets.balance_paise` must always equal `SUM(wallet_ledger.amount_paise)` for that user. Every wallet mutation happens in ONE transaction that (a) inserts a ledger row and (b) updates the balance with `UPDATE wallets SET balance_paise = balance_paise + $1 WHERE user_id = $2 AND balance_paise + $1 >= 0`. If the UPDATE affects 0 rows on a debit, the transaction rolls back with `INSUFFICIENT_FUNDS`.

---

## 7. Campus Services (`000007`)

<!-- NOTE: implemented migration files are numbered by merge order (this section = 000013). -->

```sql
-- Faculty index & reviews
CREATE TABLE faculty (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name         TEXT NOT NULL,
    school       TEXT NOT NULL,                        -- 'SCOPE'
    email        CITEXT,
    cabin        TEXT,                                 -- 'SJT 401-A'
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

-- Mess menus
CREATE TYPE meal_type AS ENUM ('breakfast', 'lunch', 'snacks', 'dinner');

CREATE TABLE mess_menus (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    caterer      TEXT NOT NULL,                        -- 'CRCL'
    mess_type    mess_type NOT NULL,
    menu_date    DATE NOT NULL,
    meal         meal_type NOT NULL,
    items        TEXT[] NOT NULL,                      -- ['Idli','Sambar','Chutney']
    score        INT NOT NULL DEFAULT 0,               -- vote-maintained (votable_type 'mess_menu')
    UNIQUE (caterer, mess_type, menu_date, meal)
);
CREATE INDEX idx_mess_menus_date ON mess_menus (menu_date, caterer, mess_type);

-- Cab sharing
CREATE TYPE trip_status AS ENUM ('open', 'full', 'departed', 'cancelled');

CREATE TABLE cab_trips (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_id     UUID NOT NULL REFERENCES users(id),
    destination    TEXT NOT NULL,                      -- free text + suggest list client-side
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

-- Buy & Sell marketplace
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

-- Lost & Found
CREATE TYPE lf_kind AS ENUM ('lost', 'found');
CREATE TYPE lf_status AS ENUM ('open', 'resolved', 'removed');

CREATE TABLE lost_found_items (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id  UUID NOT NULL REFERENCES users(id),
    kind         lf_kind NOT NULL,
    title        TEXT NOT NULL,
    description  TEXT,
    location_tag TEXT NOT NULL,                        -- 'TT Ground Floor Bench'
    image_keys   TEXT[] NOT NULL DEFAULT '{}',
    status       lf_status NOT NULL DEFAULT 'open',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE chat_threads ADD CONSTRAINT fk_chat_threads_lf
    FOREIGN KEY (lost_found_id) REFERENCES lost_found_items(id);
```

---

## 8. Governance (`000008`)

<!-- NOTE: implemented migration files are numbered by merge order (this section = 000014). -->

```sql
-- Gatepass helper: generated formal reason text + timeline log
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

-- Moderation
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
```

---

## 9. Notifications (`000009`)

```sql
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
    deeplink    TEXT,                                  -- app route, e.g. '/orders/<id>'
    read_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user ON notifications (user_id, created_at DESC);

-- Outbox: guarantees push delivery survives crashes. Written in the SAME transaction
-- as the domain change; a dispatcher goroutine polls and sends via FCM (03 §6).
CREATE TABLE notification_outbox (
    id           BIGSERIAL PRIMARY KEY,
    notification_id UUID NOT NULL REFERENCES notifications(id),
    attempts     SMALLINT NOT NULL DEFAULT 0,
    next_attempt TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at      TIMESTAMPTZ,
    last_error   TEXT
);
CREATE INDEX idx_outbox_pending ON notification_outbox (next_attempt) WHERE sent_at IS NULL;
```

---

## 10. Entity-Relationship Summary

```
users 1—1 student_profiles
users 1—N user_devices, refresh_tokens, user_roles, notifications, wallets(1—1)
vendors 1—N menu_categories 1—N menu_items
group_carts 1—N group_cart_items ; orders N—1 vendors ; orders 1—N order_items ; orders 1—1 order_tokens
payments N—1 (orders XOR material_purchases)
clubs 1—N announcements 1—N event_registrations
community_posts 1—N comments ; votes → (post|comment|material|mess_menu|faculty_review)
user_courses 1—N attendance_logs, mark_entries ; slot_definitions = static dictionary
course_materials 1—N material_purchases ; wallets 1—N wallet_ledger ; payouts N—1 users
faculty 1—N faculty_reviews ; mess_menus standalone
cab_trips 1—N cab_trip_members
marketplace_listings 1—N chat_threads 1—N chat_messages ; lost_found_items 1—N chat_threads
leave_requests 1—N leave_state_events
content_flags / moderation_actions → polymorphic targets
notifications 1—1 notification_outbox
```

## 11. Hard Rules for Implementers

1. **Never `SELECT *`** in queries used by the API — list columns explicitly.
2. **All multi-table writes in a transaction** — order placement, payment capture, wallet mutation, vote+score are the canonical cases.
3. **Soft-delete only where specified** (`menu_items.deleted_at`, status enums). Everything else hard-deletes via CASCADE.
4. **Denormalized snapshots are intentional** (`name_snapshot`, `price_snapshot`, registration snapshots) — order history must survive menu edits and profile changes. Never join live tables for historical display.
5. **Do not add columns without updating this document first.**


### Google identity migration (`000015_google_identity`) — 2026-10-22

Adds `users.google_sub TEXT UNIQUE` and `users.google_avatar_url TEXT`. Existing rows remain valid with NULL values. Google-only accounts retain the NOT NULL password column using the non-password sentinel `!google-only` (never accepted by Argon2 verification). Names and photos come from verified Google claims. Registration numbers are extracted from the final dotted local-part segment of the verified university email, uppercased and validated with `REG_NO_PATTERN`; unmatched addresses require explicit registration entry. This user-directed rule supersedes the previous assumption that registration numbers cannot be derived from the email convention. Names are never parsed from the email.
