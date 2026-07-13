-- Academics: slot dictionary, courses, attendance, marks, GPA (spec 01 §6).
-- Also creates the materials/wallet tables from the same spec section; their
-- endpoints land at M5.

CREATE TABLE slot_definitions (
    code        TEXT NOT NULL,
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
    starts_at   TIME NOT NULL,
    ends_at     TIME NOT NULL,
    is_lab      BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (code, day_of_week, starts_at)
);

-- Partial seed of the VIT slot matrix (admin-extensible). Matches the set the
-- Flutter fake layer ships so both worlds agree in dev.
INSERT INTO slot_definitions (code, day_of_week, starts_at, ends_at, is_lab) VALUES
('A1', 1, '08:00', '08:50', FALSE), ('A1', 3, '09:00', '09:50', FALSE),
('B1', 2, '08:00', '08:50', FALSE), ('B1', 4, '09:00', '09:50', FALSE),
('C1', 3, '08:00', '08:50', FALSE), ('C1', 5, '09:00', '09:50', FALSE),
('D1', 1, '10:00', '10:50', FALSE), ('D1', 4, '08:00', '08:50', FALSE),
('E1', 2, '10:00', '10:50', FALSE), ('E1', 5, '08:00', '08:50', FALSE),
('F1', 1, '09:00', '09:50', FALSE), ('F1', 3, '10:00', '10:50', FALSE),
('G1', 2, '09:00', '09:50', FALSE), ('G1', 5, '11:00', '11:50', FALSE),
('TA1', 5, '10:00', '10:50', FALSE),
('TB1', 1, '11:00', '11:50', FALSE),
('TC1', 4, '10:00', '10:50', FALSE),
('A2', 1, '14:00', '14:50', FALSE), ('A2', 3, '15:00', '15:50', FALSE),
('B2', 2, '14:00', '14:50', FALSE), ('B2', 4, '15:00', '15:50', FALSE),
('C2', 3, '14:00', '14:50', FALSE), ('C2', 5, '15:00', '15:50', FALSE),
('L31+L32', 2, '14:00', '15:40', TRUE),
('L45+L46', 4, '15:00', '16:40', TRUE),
('L1+L2',  1, '08:00', '09:40', TRUE),
('L15+L16', 3, '14:00', '15:40', TRUE);

CREATE TABLE user_courses (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_code    TEXT NOT NULL,
    course_title   TEXT NOT NULL,
    faculty_name   TEXT,
    slot_codes     TEXT[] NOT NULL,
    credits        SMALLINT NOT NULL DEFAULT 3,
    semester_index SMALLINT NOT NULL,
    color_hex      TEXT NOT NULL DEFAULT '#4F46E5',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, course_code, semester_index)
);
CREATE INDEX idx_user_courses_user ON user_courses (user_id, semester_index);

CREATE TYPE attendance_mark AS ENUM ('present', 'absent', 'cancelled', 'od');

CREATE TABLE attendance_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_course_id  UUID NOT NULL REFERENCES user_courses(id) ON DELETE CASCADE,
    class_date      DATE NOT NULL,
    slot_code       TEXT NOT NULL,
    mark            attendance_mark NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_course_id, class_date, slot_code)
);

CREATE TABLE mark_entries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_course_id  UUID NOT NULL REFERENCES user_courses(id) ON DELETE CASCADE,
    component       TEXT NOT NULL,
    scored          NUMERIC(6,2),
    max_marks       NUMERIC(6,2) NOT NULL,
    weight_pct      NUMERIC(5,2) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_course_id, component)
);

CREATE TABLE semester_records (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    semester_index SMALLINT NOT NULL,
    sgpa           NUMERIC(4,2) NOT NULL CHECK (sgpa BETWEEN 0 AND 10),
    credits        SMALLINT NOT NULL,
    UNIQUE (user_id, semester_index)
);

-- ===== Materials vault + wallet (endpoints land at M5) =====

CREATE TYPE material_category AS ENUM ('notes', 'pyq', 'lab_manual');
CREATE TYPE material_tier AS ENUM ('free', 'paid');
CREATE TYPE material_status AS ENUM ('active', 'hidden', 'removed');

CREATE TABLE course_materials (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    uploader_id    UUID NOT NULL REFERENCES users(id),
    course_code    TEXT NOT NULL,
    category       material_category NOT NULL,
    faculty_tag    TEXT,
    title          TEXT NOT NULL,
    description    TEXT,
    tier           material_tier NOT NULL DEFAULT 'free',
    price_paise    BIGINT CHECK (price_paise IS NULL OR price_paise BETWEEN 1000 AND 500000),
    file_key       TEXT NOT NULL,
    file_size      BIGINT NOT NULL,
    mime_type      TEXT NOT NULL,
    page_count     INT,
    status         material_status NOT NULL DEFAULT 'active',
    score          INT NOT NULL DEFAULT 0,
    download_count INT NOT NULL DEFAULT 0,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT paid_has_price CHECK (tier <> 'paid' OR price_paise IS NOT NULL)
);
CREATE INDEX idx_materials_browse ON course_materials (course_code, category, score DESC) WHERE status = 'active';
CREATE INDEX idx_materials_search ON course_materials USING gin (title gin_trgm_ops);

CREATE TABLE material_purchases (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    material_id      UUID NOT NULL REFERENCES course_materials(id),
    buyer_id         UUID NOT NULL REFERENCES users(id),
    price_paise      BIGINT NOT NULL,
    seller_cut_paise BIGINT NOT NULL,
    payment_id       UUID,
    status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','refunded')),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (material_id, buyer_id)
);
ALTER TABLE payments ADD CONSTRAINT fk_payments_material_purchase
    FOREIGN KEY (material_purchase_id) REFERENCES material_purchases(id);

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
    amount_paise  BIGINT NOT NULL,
    balance_after BIGINT NOT NULL,
    reference_id  UUID,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_wallet_ledger_user ON wallet_ledger (user_id, id DESC);

CREATE TABLE payouts (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES users(id),
    amount_paise      BIGINT NOT NULL CHECK (amount_paise >= 10000),
    upi_vpa           TEXT NOT NULL,
    status            TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','processing','paid','failed')),
    gateway_payout_id TEXT,
    failure_reason    TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
