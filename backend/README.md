# VITBuddy — Go backend

Spec: `../agent-assist/` (03 = architecture, 04 = API contracts, 06 = build order).
Status: **M0–M4 complete** — auth/identity, gate QR scan, food ordering, payments, SSE tracking, notification outbox, background jobs, academics, announcements + community.

Note: migration files are numbered sequentially by merge order (…000003, 000009, 000010); they no longer track spec doc section numbers.

## Run

```bash
make run          # starts postgres + mailhog (docker compose), migrates, serves :8080
```

- Postgres: `localhost:5432` (vitbuddy/vitbuddy) · Mailhog UI (OTP emails): http://localhost:8025
- Dev mode generates ephemeral JWT keys; for stable keys run `make keys` and export the two env vars.
- All config via `CC_*` env vars (see `internal/config/config.go`). `CC_DATABASE_URL` required (Makefile sets the docker-compose default).

## CLI

```bash
go run ./cmd/server serve
go run ./cmd/server migrate up|down
go run ./cmd/server genkeys
go run ./cmd/server create-admin --email=... [--password=...]
```

## Test

```bash
make test         # unit tests (password, JWT, gate QR spec vectors shared with Flutter)
```

## Implemented endpoints

- **Auth/identity (04 §1–2, 5.9):** register/OTP/login/refresh/logout/reset, `/me` + profile + fcm + password, gate-credential rotate, `/scan/gate`, `/me/notifications` list + read
- **Food student (04 §4):** vendors, menus, group carts (create/join/items/lock), orders (create/list/get/cancel), SSE `GET /orders/{id}/events?access_token=`, `/payments/verify`
- **Food merchant (04 §5):** dashboard, open toggle, category/item CRUD, availability toggle, live queue, transitions, pickup-token scan
- **Admin (04 §11.11/11.13):** vendor create/update, role grant/revoke
- **Webhook (04 §12.1):** `/webhooks/razorpay` — payment.captured / payment.failed / refund.processed, HMAC-gated, idempotent

## Payments in dev

Dev uses a **mock gateway** with the same signature code paths as Razorpay:
- key secret `dev_secret`, webhook secret `dev_webhook` (override via `CC_RAZORPAY_*` for prod)
- client verify: `signature = HMAC-SHA256(dev_secret, "<gw_order_id>|<payment_id>")` hex
- webhook: `X-Razorpay-Signature = HMAC-SHA256(dev_webhook, raw_body)` hex

Order lifecycle: `pending_payment → placed → accepted → preparing → ready → completed`; cancel allowed placed/accepted with automatic refund; refund.processed webhook moves cancelled→refunded. Notifications flow through the transactional outbox (dispatcher logs pushes in dev; FCM lands M8). Jobs: pending-order expiry (15 min), stale group carts, vendor prep-time recompute, nightly purge.

## Academics (M3)

- `GET /slots` dictionary (partial VIT matrix seeded, admin-extensible)
- courses CRUD with slot validation + clash detection, computed `GET /timetable`
- attendance upsert + summary with 75% safeguard math (`can_skip` / `must_attend`; `cancelled` excluded, `od` = present)
- marks bulk upsert (Σweight ≤ 100) + `GET /marks/{id}/target?grade=S…E`
- `GET/PUT /gpa`, `POST /gpa/what-if`
- attendance prompt job: pushes "Did you attend X?" within ~1 min of slot end (campus TZ), deduped per course/slot/day

## Social (M4)

- Announcements: cursor-paginated feed with category filter, club-scoped publishing (`club_publisher:<club>` role or admin), free-event registration with seat limits + close time + profile snapshots, CSV export, paid-external URL validation
- Community: posts (general / project_recruit / slot_notice with slot validation), cursor pagination + `sort=top`, one-level threaded comments, polymorphic votes with **trigger-maintained** scores/comment counts (concurrency-safe), author/moderator deletes
- Admin: club create/update

## Next milestone

M5 (spec 06): materials vault + wallet/payouts. Then Flutter HTTP wiring.
