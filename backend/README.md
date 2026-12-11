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
- Local MinIO builds the pinned upstream [security release `RELEASE.2025-10-15T17-29-55Z`](https://github.com/minio/minio/releases/tag/RELEASE.2025-10-15T17-29-55Z) from source because the old public container image is unavailable. The first start takes longer; later starts reuse the image and existing `miniodata` volume.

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

## Google university login

`POST /api/v1/auth/google` verifies Google ID tokens, accepts only `@vitbhopal.ac.in` Workspace accounts, imports name/email/photo and extracts registration from the final email suffix. Set `CC_GOOGLE_CLIENT_IDS` to the Google **Web** OAuth client ID and configure allowed browser origins. Migration 000015 adds unique Google identity binding and the photo URL. Existing OTP/password routes remain compatible; new Expo connected login uses Google.

Follow [the complete Google Cloud / Expo setup](../agent-assist/09-google-sign-in-setup.md). Real Google sign-in needs your OAuth clients; default Expo mode remains the local demo. Web uses an HttpOnly refresh cookie, native uses SecureStore, and refresh rotation is atomic.

For Docker, copy `.env.example` to `.env`, fill in the public Web OAuth client ID, then run `docker compose up -d --build --wait`. The container API is `http://localhost/api/v1`; use that URL in Expo. Compose loads local values into environment variables, and the Go binary stays environment-only. Legacy OTP bypass is opt-in.

### Optional Gemini timetable scanning

Set `CC_GEMINI_API_KEY` privately in ignored `.env`, with `CC_GEMINI_MODEL=gemini-3.1-flash-lite`. The new project key was refused inference access to 2.5 Flash; The preview uses 3.1 Flash-Lite, verified end-to-end after standard Flash models returned intermittent high-demand errors. Recreate the Compose app after changes. The verified-user endpoint is `POST /api/v1/timetable/scan`; see spec 04 §8.13 for consent, limits, response and errors. Images and provider responses are transient, never logged or stored. Google's own data-use terms still apply, particularly on the free tier.

For the LAN Expo Go mock preview only, `CC_TIMETABLE_SCAN_DEV_TOKEN` (random, at least 32 characters) enables `/api/v1/dev/timetable/scan`, requiring that token as a Bearer header. Its mobile counterpart is `EXPO_PUBLIC_TIMETABLE_SCAN_TOKEN`; this is not the Gemini key. The route is absent outside `CC_ENV=dev`, and config rejects a dev token outside dev. Production uses existing JWT auth and HTTPS. The shared per-process scanner limiter is 3/minute, burst 1, with one simultaneous inference; it is not a spending cap. No automatic retries or billing enrollment.
