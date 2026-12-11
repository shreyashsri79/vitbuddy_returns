# 03 — Go Backend Infrastructure Blueprint

Go 1.22+, chi, pgx/v5. Single binary, single Postgres. This document is prescriptive: folder names, layer boundaries, and concurrency patterns are fixed.

---

## 1. Repository Layout

```
vitbuddy/
├── backend/
│   ├── cmd/
│   │   └── server/
│   │       └── main.go              # wire everything, start HTTP + background workers
│   ├── internal/
│   │   ├── config/                  # envconfig struct, Load()
│   │   ├── httpserver/
│   │   │   ├── router.go            # chi route tree — the ONLY place routes are declared
│   │   │   ├── middleware/          # auth.go, ratelimit.go, idempotency.go, cors.go
│   │   │   ├── respond/             # respond.JSON, respond.Error — the ONLY way handlers write responses
│   │   │   └── sse/                 # SSE broker (see §9)
│   │   ├── auth/                    # domain package (pattern below)
│   │   ├── users/
│   │   ├── food/                    # vendors, menus, carts, orders, order tokens
│   │   ├── payments/                # razorpay client, webhooks, refunds, idempotency
│   │   ├── announcements/
│   │   ├── community/
│   │   ├── academics/               # timetable, attendance, marks, cgpa
│   │   ├── materials/               # vault, purchases, wallet, payouts
│   │   ├── services/                # faculty, mess, cabs, marketplace, lostfound, chat
│   │   ├── governance/              # leave, flags, moderation, admin
│   │   ├── notifications/           # notification service + outbox dispatcher + FCM client
│   │   ├── storage/                 # S3 presign client
│   │   ├── mailer/                  # Mailer interface + SMTP impl + log impl (dev)
│   │   └── jobs/                    # ticker-driven background jobs (§7)
│   ├── migrations/                  # golang-migrate SQL files (01-database-schema.md)
│   ├── pkg/
│   │   ├── pagination/              # cursor encode/decode
│   │   └── ids/                     # UUID helpers
│   ├── go.mod
│   └── Makefile                     # run, migrate-up, migrate-new, test, lint
├── app/                             # Flutter (05-flutter-app-blueprint.md)
└── agent-assist/                    # this spec — read before writing any code
```

### 1.1 Domain package pattern (every `internal/<domain>/` looks like this)

```
food/
├── handler.go     # HTTP layer: decode request, call service, respond. NO business logic.
├── service.go     # business rules, transactions, state machines. NO http.* imports.
├── repo.go        # SQL only. Methods take ctx + pgx.Tx or *pgxpool.Pool. NO business logic.
├── models.go      # domain structs + request/response DTOs with validate tags
└── service_test.go
```

**Layer rules (enforce in review, non-negotiable):**
1. `handler → service → repo`. Never skip a layer, never call backwards.
2. Handlers return nothing; they write via `respond.JSON(w, code, data)` / `respond.Error(w, err)`. `respond.Error` maps typed domain errors (`apperr.New(apperr.NotFound, "...")`) to the error envelope from 00 §2.7. Handlers never construct JSON error bodies by hand.
3. Transactions begin in the **service** layer: `s.db.BeginTx(ctx, ...)` → pass `tx` into repo methods. Repos never begin transactions.
4. Cross-domain calls go service→service through interfaces declared by the **consumer** (e.g. `food.PaymentCreator` interface implemented by `payments.Service`), wired in `main.go`. No import cycles: `payments` must not import `food`; the callback direction uses the outbox/webhook flow (§8.4).

### 1.2 `main.go` wiring order

```go
cfg := config.Load()
pool := pgxpool.New(ctx, cfg.DatabaseURL)     // MaxConns=20, health check ping
migrateUp(cfg)                                 // run migrations on boot
// infra
fcm := notifications.NewFCM(cfg)
mail := mailer.NewSMTP(cfg)                    // mailer.NewLog() when cfg.Env == "dev"
s3 := storage.New(cfg)
rzp := payments.NewRazorpayClient(cfg)
broker := sse.NewBroker()
// services (inject only what each needs)
notifSvc := notifications.NewService(pool, fcm)
paySvc   := payments.NewService(pool, rzp, notifSvc, broker)
foodSvc  := food.NewService(pool, paySvc, notifSvc, broker)
... 
// background workers, all tied to one errgroup + root context
g.Go(func() error { return notifications.RunOutboxDispatcher(ctx, pool, fcm) })
g.Go(func() error { return jobs.Run(ctx, pool, notifSvc) })
g.Go(func() error { return httpServer.ListenAndServe() })
// SIGTERM → cancel ctx → server.Shutdown(30s) → pool.Close()
```

Graceful shutdown is mandatory: in-flight orders/payments must complete. HTTP `Shutdown` with 30s timeout, then workers drain, then pool closes.

---

## 2. Configuration (envconfig)

```go
type Config struct {
    Env                 string   `default:"dev"`                 // dev | staging | prod
    Port                int      `default:"8080"`
    DatabaseURL         string   `required:"true"`
    JWTPrivateKey       string   `required:"true"`               // base64 PEM Ed25519
    JWTPublicKey        string   `required:"true"`
    AllowedEmailDomains []string `default:"vitbhopal.ac.in"`
    RegNoPattern        string   `default:"^[0-9]{2}[A-Z]{3}[0-9]{5}$"`
    RazorpayKeyID       string   `required:"true"`
    RazorpayKeySecret   string   `required:"true"`
    RazorpayWebhookSecret string `required:"true"`
    S3Endpoint          string   `default:"http://localhost:9000"` // MinIO in dev; empty = real AWS
    S3PublicEndpoint    string   // presigned-URL host as clients see it; empty = S3Endpoint. Needed when the server reaches MinIO by docker service name but clients hit localhost
    S3Bucket            string   `default:"vitbuddy-public"`     // dev default; set real values outside dev
    S3PrivateBucket     string   `default:"vitbuddy-private"`    // paid materials
    S3Region            string   `default:"ap-south-1"`
    S3AccessKey         string   `default:"minioadmin"`
    S3SecretKey         string   `default:"minioadmin"`
    SMTPHost, SMTPUser, SMTPPass string
    FCMCredentialsJSON  string   `required:"true"`
    PlatformFeePct      int      `default:"10"`                  // materials commission
    CampusTZ            string   `default:"Asia/Kolkata"`
    CORSAllowedOrigins  []string `default:"http://localhost:*,http://127.0.0.1:*"` // 02 §3.3; "prefix*" = prefix match (Flutter web dev ports)
}
```

Env prefix `CC_` (e.g. `CC_DATABASE_URL`). No config files, no flags except CLI subcommands (`serve`, `migrate`, `create-admin`).

Optional timetable scanner (doc 04 §8.13): `CC_GEMINI_API_KEY` remains backend-only; `CC_GEMINI_MODEL` defaults to `gemini-3.1-flash-lite`; `CC_TIMETABLE_SCAN_DEV_TOKEN` enables only the dev mock-preview route and is rejected outside `dev`. Academics scan handler → scan service → Gemini HTTP adapter. This transient inference has no repository or database mutations. The adapter uses the fixed Google Generative Language HTTPS host, an API-key header (never query string), structured JSON output and a 60-second cancellable deadline. Image/request/provider-response size limits, output validation, one active inference and a shared 3/minute burst-1 limiter bound work. No automatic retries, request-body logging or image persistence. Docker Compose passes these optional variables from ignored `backend/.env`; no client bundle may contain the Gemini key.

For local Docker Compose, ignored `backend/.env` may supply `CC_GOOGLE_CLIENT_IDS`, `CC_CORS_ALLOWED_ORIGINS` and the opt-in legacy `CC_OTP_BYPASS`. Compose passes these as environment variables to the server; the Go binary does not read dotenv files. Copy `.env.example` for the supported local values. The container API remains on host port 80.

Local Docker Compose builds MinIO from the upstream Go module pinned to security release `RELEASE.2025-10-15T17-29-55Z` in `backend/docker/minio.Dockerfile`; the previous public `minio/minio:latest` image is no longer available. Storage endpoints, credentials, buckets and persistent volume remain the same. Container readiness uses `/minio/health/ready`.

---

## 3. Database Access Rules

- `pgxpool.Pool` injected into repos. Query with `pool.Query/QueryRow` + manual `Scan` into structs (no ORM, no sqlc in v1 — keep the toolchain minimal; revisit sqlc post-v1).
- Every query takes `ctx`. Handler context carries request deadline of 15s (middleware `http.TimeoutHandler` excluded for SSE routes).
- Transaction helper in `pkg/`:

```go
func WithTx(ctx context.Context, pool *pgxpool.Pool, fn func(pgx.Tx) error) error
// begins, calls fn, commits; rollback on error or panic (re-panic after rollback)
```

- **Locking discipline for hot rows:** order state transitions and wallet mutations use `SELECT ... FOR UPDATE` on the parent row inside the transaction. Never rely on application-level mutexes for data invariants — the server must stay correct when horizontally scaled later.

---

## 4. State Machines (implement as pure functions, table-driven tests)

### 4.1 Order

```
pending_payment → placed        (payment captured — webhook or verify endpoint)
pending_payment → cancelled     (payment failed / 15-min expiry job)
placed          → accepted      (merchant)
placed          → cancelled     (merchant reject → auto-refund)
accepted        → preparing     (merchant)
preparing       → ready         (merchant — fires push "Order ready!")
ready           → completed     (token scanned)
placed|accepted → cancelled     (student cancel → auto-refund; NOT after preparing)
cancelled(paid) → refunded      (refund webhook processed)
```

```go
var orderTransitions = map[OrderStatus][]OrderStatus{ ... }
func CanTransition(from, to OrderStatus) bool
```

Service method `TransitionOrder(ctx, orderID, to, actorID)`:
1. `WithTx`: `SELECT ... FOR UPDATE` order row.
2. `CanTransition` check → else `apperr.InvalidState`.
3. UPDATE status + timestamp columns; INSERT `order_events`.
4. INSERT `notifications` + `notification_outbox` rows for the payer (same tx).
5. After commit: `broker.Publish("order:"+orderID, event)` for live SSE watchers.

### 4.2 Leave: `drafted→submitted→proctor_approved→warden_pending→warden_approved→left_campus→returned`, any pre-`left_campus` state → `rejected`. Student-driven (self-reported), same pattern, no auth beyond ownership.

### 4.3 Listing: `active→sold|expired|removed`; `expired→active` (extend, resets `expires_at = now()+7d`).

---

## 5. Middleware Details

### 5.1 Auth middleware
- Parse bearer JWT with Ed25519 public key. Populate `ctx` with `auth.Principal{UserID, Roles, IsStudent}`.
- Check banned-set (§5.2). Banned → 403 `BANNED`.

### 5.2 Banned-set refresher
Goroutine, every 30s: `SELECT id FROM users WHERE status='banned'` into `atomic.Pointer[map[uuid.UUID]struct{}]`. Middleware reads the pointer — lock-free, immediate bans without per-request DB hits. (Campus scale: banned list is tiny.)

### 5.3 Rate limiter
Fixed-window counters in `rate_limit_counters` via single upsert:

```sql
INSERT INTO rate_limit_counters (bucket, count, window_ends)
VALUES ($1, 1, $2)
ON CONFLICT (bucket) DO UPDATE
SET count = CASE WHEN rate_limit_counters.window_ends < now() THEN 1 ELSE rate_limit_counters.count + 1 END,
    window_ends = CASE WHEN rate_limit_counters.window_ends < now() THEN $2 ELSE rate_limit_counters.window_ends END
RETURNING count;
```

Returned count > limit → 429. Global per-IP limit uses an in-memory `golang.org/x/time/rate` limiter map instead (DB roundtrip per request is wasteful for the coarse limit); the DB table is for the precise per-account limits (OTP, login, posting).

### 5.4 Idempotency middleware
Wraps only routes tagged idempotent (order create, purchase create, payout request). On `Idempotency-Key` header: look up `idempotency_keys`; hit → replay stored response; miss → run handler with a response recorder, store code+body, return.

---

## 6. Push Notifications (outbox pattern + worker pool)

**Why outbox:** a push fired directly inside a request can be lost on crash and can't be retried. Rule: any service creating a user-visible notification inserts `notifications` + `notification_outbox` **in the same transaction** as the domain change.

**Dispatcher** (`notifications.RunOutboxDispatcher`), single goroutine loop + worker pool:

```go
for {
    select { case <-ctx.Done(): return nil; case <-time.After(2 * time.Second): }
    rows := claim(ctx, pool)   // SELECT ... FROM notification_outbox
                               // WHERE sent_at IS NULL AND next_attempt <= now()
                               // ORDER BY id LIMIT 100
                               // FOR UPDATE SKIP LOCKED  ← safe for multiple instances
    // fan out to a bounded worker pool
    sem := make(chan struct{}, 16)
    var wg sync.WaitGroup
    for _, row := range rows {
        wg.Add(1); sem <- struct{}{}
        go func(r OutboxRow) {
            defer wg.Done(); defer func() { <-sem }()
            err := sendFCM(ctx, r)          // multicast to all user_devices with fcm_token
            markResult(ctx, pool, r, err)   // success: sent_at=now()
                                            // failure: attempts++, next_attempt = now() + 2^attempts * 30s, cap 6 attempts
        }(row)
    }
    wg.Wait()
}
```

- FCM `UNREGISTERED` error → delete that `user_devices.fcm_token` (stale token cleanup inline).
- Notification payload: `notification` block (title/body) + `data` block `{"deeplink": "/orders/<id>", "type": "order_status"}` — Flutter routes on `deeplink`.

---

## 7. Background Jobs (`internal/jobs`, one ticker each, all in the errgroup)

| Job | Interval | Action |
|-----|----------|--------|
| `ExpirePendingOrders` | 1 min | `pending_payment` orders older than 15 min → `cancelled`; release nothing (no inventory holds in v1) |
| `AbandonStaleGroupCarts` | 5 min | `open`/`locked` group carts past `expires_at` → `abandoned` |
| `ExpireListings` | 1 hour | active listings past `expires_at` → `expired`; enqueue `listing_expiry` notification ("Extend?") |
| `AttendancePrompts` | 1 min | see §7.1 |
| `RecomputeVendorPrepTime` | 10 min | `avg_prep_seconds` = rolling avg of (`ready_at - placed_at`) over last 50 completed orders per vendor |
| `PurgeExpired` | 24 h | delete consumed OTPs > 7d, expired idempotency keys > 24h, dead rate-limit buckets, revoked refresh tokens > 60d |
| `UnbanExpired` | 5 min | `banned` users whose `banned_until` passed → `active` (temp bans lapse without admin action; permanent bans have NULL `banned_until`) |
| `EventReminders` | 15 min | push to registrants of events starting within 24h (once — dedupe via notifications table check) |

### 7.1 Attendance prompt job (the one-tap logger driver)
Every minute:
1. Compute current campus-local time from `CampusTZ`.
2. Find `slot_definitions` rows where `ends_at` fell inside the last minute for today's `day_of_week`.
3. For each ended slot code, find `user_courses` where `slot_codes @> ARRAY[code]` and `semester_index` = the user's active semester and no `attendance_logs` row exists for (course, today, slot).
4. Insert notification + outbox: title `"Did you attend <course_code>?"`, deeplink `/attendance/prompt?course=<user_course_id>&slot=<code>&date=<today>`. Flutter shows actionable notification with Present/Absent/Cancelled buttons hitting `POST /attendance/logs`.

Batch the inserts (single multi-row INSERT per slot code). Dedupe guard: the "no existing log" check plus a `notifications` uniqueness check on (user, type, deeplink, same day).

---

## 8. Payments (Razorpay integration — exact flow)

### 8.1 Actors
- **Razorpay Orders API** for collection (UPI/cards/netbanking/wallets happen inside Razorpay's Flutter checkout — we never touch card data; PCI scope stays with gateway).
- **RazorpayX Payouts** for seller UPI withdrawals (admin-triggered in v1, §8.6).

### 8.2 Order payment flow (food; material purchase identical with different purpose)

```
Flutter                    Go server                          Razorpay
   |  POST /orders (cart)     |                                   |
   |------------------------->| create orders row (pending_payment)
   |                          | POST /v1/orders ------------------>  (amount, receipt=order uuid)
   |                          |<-- razorpay_order_id --------------|
   |<-- {order, rzp_order_id, key_id}                              |
   | open Razorpay checkout SDK with rzp_order_id ---------------->|
   |<-- payment done: {payment_id, order_id, signature} -----------|
   |  POST /payments/verify   |                                   |
   |------------------------->| verify HMAC signature             |
   |                          | mark captured, order → placed     |
   |<-- {order: placed, token}|                                   |
   |                          |<===== webhook payment.captured ===|  (authoritative backstop)
```

### 8.3 Signature verification (client-callback path)
`POST /api/v1/payments/verify` body `{razorpay_order_id, razorpay_payment_id, razorpay_signature}`:

```go
expected := hex(hmacSHA256(cfg.RazorpayKeySecret, razorpayOrderID + "|" + razorpayPaymentID))
if !hmac.Equal([]byte(expected), []byte(signature)) { return apperr.Validation("bad signature") }
```

Then the same capture transaction as the webhook (§8.4) — both paths call one idempotent service method `payments.MarkCaptured(ctx, gatewayOrderID, gatewayPaymentID)`.

### 8.4 Webhook (authoritative)
`POST /api/v1/webhooks/razorpay` (PUBLIC, signature-gated):
1. Read raw body. Verify header `X-Razorpay-Signature` = HMAC-SHA256(webhook_secret, raw body). Fail → 400, no processing.
2. Events handled: `payment.captured`, `payment.failed`, `refund.processed`. Everything else → 200 ignore.
3. `MarkCaptured` (idempotent): `WithTx` → `SELECT payments ... WHERE gateway_order_id=$1 FOR UPDATE`. Already `captured` → return nil (webhook retry / double path). Else set captured, store payment_id, then by purpose:
   - **food order:** order `pending_payment → placed`, set `placed_at`, `queue_position` = count of active orders at that vendor, generate order token (02 §6), notification outbox, SSE publish.
   - **material purchase:** purchase → `paid`; wallet credit to seller: ledger row `material_sale_credit` +`seller_cut_paise` (price minus `PlatformFeePct`), balance update; notification `material_sold` to seller.
4. `payment.failed` → payments `failed`, order `cancelled` (reason "payment_failed") or purchase stays `pending` (client may retry with a fresh payment).
5. Respond 200 fast (< 5s); all work is in the one transaction, no external calls inside the handler.

### 8.5 Refunds
`payments.Refund(ctx, paymentID, reason)`: insert `refunds` row (`initiated`), call Razorpay `POST /v1/payments/{id}/refund` (full amount), store `gateway_refund_id`. Webhook `refund.processed` → refunds `processed`, order → `refunded`, notification. Called automatically on merchant-reject and student-cancel of paid orders.

### 8.6 Payouts (v1: semi-manual)
Student requests payout (min ₹100): `WithTx` → ledger debit `payout_debit` (balance check via guarded UPDATE, 01 §6) + `payouts` row `requested`. Admin dashboard lists requests; admin marks `processing` → fires RazorpayX payout API → webhook/poll marks `paid`. On `failed`: compensating ledger credit refunds the wallet. **Money is debited from wallet at request time, not at payout success** — prevents double-withdrawal races.

---

## 9. Real-Time Order Tracking (SSE broker)

`GET /api/v1/orders/{id}/events` — `text/event-stream`, auth via `?access_token=` query param (EventSource can't set headers; token validated identically).

```go
type Broker struct {
    mu   sync.RWMutex
    subs map[string]map[chan []byte]struct{}   // topic → subscriber channels
}
func (b *Broker) Subscribe(topic string) (ch chan []byte, cancel func())  // ch buffered 8
func (b *Broker) Publish(topic string, payload []byte)                    // non-blocking: full channel → drop (client refetches on reconnect)
```

Handler: subscribe to `order:<id>`, immediately send current status as first event, then stream; heartbeat comment `: ping` every 25s; client disconnect (ctx done) → cancel. Events:

```
event: status
data: {"order_id":"...","status":"preparing","queue_ahead":3,"eta_seconds":420}
```

`queue_ahead` = active orders at vendor placed before this one. `eta_seconds` = `queue_ahead * vendor.avg_prep_seconds` (crude, fine for v1). FCM push is the delivery guarantee for backgrounded apps; SSE is the live screen.

**Scale note:** broker is in-process. Fine for one instance. If we ever run N instances, swap Publish/Subscribe to Postgres LISTEN/NOTIFY (interface is already shaped for it) — do not build this now.

---

## 10. Gatepass Text Generation

No LLM call. `governance/leavetext.go` holds a template per `reason_category` with slot-in fields (name, reg_no, hostel, room, dates, destination, guardian contact). Formal-tone templates reviewed once by humans, stored as Go string constants. `POST /leaves/generate` fills and returns; user edits client-side before submitting to the real proctor system (outside our app).

---

## 11. Logging, Errors, Testing

- `slog` JSON to stdout. Every request logs: method, path, status, duration_ms, user_id, request_id. Never log tokens, passwords, OTP codes, gate secrets, or full QR payloads.
- Domain errors: `internal/apperr` package — `apperr.New(kind, msg)` with kinds mapping 1:1 to the 00 §2.7 table. `respond.Error` does the mapping; `INTERNAL` errors log the full chain, respond generically.
- Tests: service-layer tests against a real Postgres (dockertest or `TEST_DATABASE_URL`), table-driven state machine tests, webhook signature tests with recorded fixtures. Handler tests via `httptest` for auth matrix (02 §7). Target: every state machine transition and every wallet mutation path has a test.

## 12. Makefile Targets

```
make run            # go run ./cmd/server serve
make migrate-new name=foo
make migrate-up / migrate-down
make test           # go test ./... (spins up postgres via docker compose)
make lint           # golangci-lint run
```

## Google identity extension — 2026-10-22

`auth/google.go` verifies Google ID tokens with the official Go `idtoken` validator and enforces exact university email/Workspace-domain claims. `CC_GOOGLE_CLIENT_IDS` is an explicit audience allowlist; unset disables Google sign-in. Preserve the existing Go 1.25 module baseline and existing dependency versions. Schema/API additions are in docs 01/04; setup is in doc 09.

Account binding/provisioning is transactional, with advisory locks for a not-yet-existing Google subject/email, existing user `FOR UPDATE`, and unique email/registration/subject constraints. Pending registrations discard unverified credentials; bans and established Google bindings remain authoritative. `auth/session.go` creates sessions transactionally and rotates refresh tokens under user/refresh row locks, with committed replay revocation. Browser cookie operations enforce allowed Origin + JSON body; CORS allows credentials only on allowed origins. Outside dev, Google login requires explicit HTTPS CORS origins (no wildcard). Native clients retain bearer/JSON refresh contracts. Profiles lock the owning user before an upsert.
