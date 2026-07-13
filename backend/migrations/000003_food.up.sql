CREATE TYPE vendor_status AS ENUM ('active', 'paused', 'offboarded');
CREATE TYPE order_status AS ENUM ('pending_payment', 'placed', 'accepted', 'preparing', 'ready', 'completed', 'cancelled', 'refunded');
CREATE TYPE payment_status AS ENUM ('created', 'authorized', 'captured', 'failed', 'refund_initiated', 'refunded');
CREATE TYPE group_cart_status AS ENUM ('open', 'locked', 'ordered', 'abandoned');

CREATE TABLE vendors (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name             TEXT NOT NULL,
    location         TEXT NOT NULL,
    description      TEXT,
    image_key        TEXT,
    status           vendor_status NOT NULL DEFAULT 'active',
    is_open          BOOLEAN NOT NULL DEFAULT FALSE,
    opens_at         TIME,
    closes_at        TIME,
    avg_prep_seconds INT NOT NULL DEFAULT 600,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE menu_categories (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id   UUID NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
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
    is_available  BOOLEAN NOT NULL DEFAULT TRUE,
    deleted_at    TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_menu_items_vendor ON menu_items (vendor_id) WHERE deleted_at IS NULL;

CREATE TABLE group_carts (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id    UUID NOT NULL REFERENCES vendors(id),
    owner_id     UUID NOT NULL REFERENCES users(id),
    join_code    TEXT NOT NULL UNIQUE,
    status       group_cart_status NOT NULL DEFAULT 'open',
    expires_at   TIMESTAMPTZ NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE group_cart_items (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_cart_id  UUID NOT NULL REFERENCES group_carts(id) ON DELETE CASCADE,
    user_id        UUID NOT NULL REFERENCES users(id),
    menu_item_id   UUID NOT NULL REFERENCES menu_items(id),
    quantity       INT NOT NULL CHECK (quantity BETWEEN 1 AND 20),
    note           TEXT
);
CREATE INDEX idx_group_cart_items_cart ON group_cart_items (group_cart_id);

CREATE TABLE orders (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    short_code         TEXT NOT NULL,
    vendor_id          UUID NOT NULL REFERENCES vendors(id),
    payer_id           UUID NOT NULL REFERENCES users(id),
    group_cart_id      UUID REFERENCES group_carts(id),
    status             order_status NOT NULL DEFAULT 'pending_payment',
    subtotal_paise     BIGINT NOT NULL,
    platform_fee_paise BIGINT NOT NULL DEFAULT 0,
    total_paise        BIGINT NOT NULL,
    pickup_note        TEXT,
    queue_position     INT,
    placed_at          TIMESTAMPTZ,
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
    for_user_id     UUID NOT NULL REFERENCES users(id),
    name_snapshot   TEXT NOT NULL,
    price_snapshot  BIGINT NOT NULL,
    quantity        INT NOT NULL,
    note            TEXT
);
CREATE INDEX idx_order_items_order ON order_items (order_id);

CREATE TABLE order_events (
    id          BIGSERIAL PRIMARY KEY,
    order_id    UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    from_status order_status,
    to_status   order_status NOT NULL,
    actor_id    UUID,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_order_events_order ON order_events (order_id, id);

CREATE TABLE payments (
    id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id             UUID REFERENCES orders(id),
    material_purchase_id UUID,
    user_id              UUID NOT NULL REFERENCES users(id),
    amount_paise         BIGINT NOT NULL,
    status               payment_status NOT NULL DEFAULT 'created',
    gateway              TEXT NOT NULL DEFAULT 'razorpay',
    gateway_order_id     TEXT UNIQUE,
    gateway_payment_id   TEXT UNIQUE,
    gateway_signature    TEXT,
    failure_reason       TEXT,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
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

CREATE TABLE order_tokens (
    order_id     UUID PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
    token_hash   TEXT NOT NULL,
    scanned_at   TIMESTAMPTZ,
    scanned_by   UUID REFERENCES users(id)
);
