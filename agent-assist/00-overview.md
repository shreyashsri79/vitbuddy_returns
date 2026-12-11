# VITBuddy — Engineering Specification

## Document Set

| File | Contents |
|------|----------|
| `00-overview.md` | Stack decisions, global conventions, error format, pagination, IDs, money, time |
| `01-database-schema.md` | Complete PostgreSQL DDL — every table, enum, index, constraint |
| `02-authentication.md` | Registration, OTP verification, JWT lifecycle, roles, offline dynamic QR ID |
| `03-go-backend-blueprint.md` | Folder structure, layering rules, concurrency patterns, payments, push notifications, real-time order tracking |
| `04-api-reference.md` | Every HTTP endpoint: method, path, auth, request, response, errors |
| `05-flutter-app-blueprint.md` | Flutter project structure, state management, offline caching, secure viewer |
| `06-build-order.md` | Milestone-by-milestone implementation sequence |
| `08-expo-app-blueprint.md` | User-directed Expo replacement, design, local demo scope, integration boundaries |

**Rule for implementers: do not deviate from this spec. If something is ambiguous, the convention sections below decide it. Do not invent alternative libraries, folder layouts, or response shapes.**

---

## 1. Technology Stack (LOCKED)

### Backend
| Concern | Choice | Version |
|---------|--------|---------|
| Language | Go | 1.22+ |
| HTTP router | `github.com/go-chi/chi/v5` | v5 |
| PostgreSQL driver | `github.com/jackc/pgx/v5` (with `pgxpool`) | v5 |
| Migrations | `github.com/golang-migrate/migrate/v4` | v4 |
| JWT | `github.com/golang-jwt/jwt/v5` | v5 |
| Password hashing | `golang.org/x/crypto/argon2` (Argon2id) | latest |
| Validation | `github.com/go-playground/validator/v10` | v10 |
| Config | `github.com/kelseyhightower/envconfig` | v1 |
| Logging | `log/slog` (stdlib, JSON handler) | stdlib |
| Push notifications | `firebase.google.com/go/v4` (FCM) | v4 |
| Payments | Razorpay REST API via `net/http` (no SDK; SDK is thin, use direct HTTP with signature verification) | — |
| Object storage | S3-compatible (AWS S3 or MinIO) via `github.com/aws/aws-sdk-go-v2` | v2 |
| Email (OTP) | SMTP via `net/smtp` behind an interface; production uses university SMTP relay or SES | — |
| Scheduled jobs | in-process ticker goroutines (see 03 §7) — **no external cron, no Redis, no message queue in v1** | — |
| Real-time order status | Server-Sent Events (SSE) + FCM push. **No WebSockets in v1.** | — |

**Single datastore: PostgreSQL 16.** No Redis in v1. OTPs, rate-limit counters, and refresh tokens live in Postgres tables. This is deliberate: one store, one backup story, one failure mode.

### Frontend
**2026-10-21 user-directed revision:** new frontend development uses Expo / React Native / TypeScript in `mobile/`. The existing Flutter client in `app/` is retained as a legacy reference. The Expo implementation, visual system, demo boundaries, and integration plan are defined in `08-expo-app-blueprint.md`; that document supersedes Flutter-specific choices below for `mobile/` only. API and database contracts remain unchanged.

**2026-10-22 compatibility revision:** the user requested Expo SDK 57 to match their installed Expo Go 57.0.9. Use the SDK 57 dependency set in `mobile/package.json` and doc 08. The current phone preview uses mock signup in Expo Go; do not resume native builds or Android SDK downloads for this preview.

| Concern | Choice |
|---------|--------|
| Framework | Flutter 3.22+, Dart 3.4+ |
| State management | Riverpod 2 (`flutter_riverpod`, `riverpod_annotation` codegen) |
| HTTP | `dio` |
| Local DB / offline cache | `drift` (SQLite) |
| Secure storage (tokens, QR secret) | `flutter_secure_storage` |
| Push | `firebase_messaging` |
| QR/barcode render | `qr_flutter`, `barcode_widget` |
| Routing | `go_router` |
| Payments | Razorpay Flutter SDK (`razorpay_flutter`) |

---

## 2. Global API Conventions (LOCKED)

### 2.1 Base URL & Versioning
- All endpoints are prefixed `/api/v1`.
- Example: `POST /api/v1/auth/register`.
- Breaking changes require `/api/v2`; never mutate v1 contracts.

### 2.2 Content Type
- Requests and responses are `application/json; charset=utf-8` unless the endpoint is a file upload (`multipart/form-data`) or SSE (`text/event-stream`).

### 2.3 IDs
- Every primary key is a **UUID v4**, generated server-side by Postgres `gen_random_uuid()`.
- JSON field name is always `id`. Foreign keys are `<entity>_id` (e.g. `vendor_id`).

### 2.4 Timestamps
- Stored as `TIMESTAMPTZ` in UTC.
- Serialized as RFC 3339 UTC strings: `"2026-07-12T09:30:00Z"`.
- Every table has `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`. Mutable tables also have `updated_at`.
- Campus-local display timezone (`Asia/Kolkata`) is a **client** concern. The server never stores local time. Exception: timetable slot definitions store wall-clock `TIME` values which are inherently campus-local (see 01 §9).

### 2.5 Money
- All monetary amounts are **integer paise** (`BIGINT` in DB, `int64` in Go, `int` in Dart).
- JSON field names end in `_paise`: `"price_paise": 4500` = ₹45.00.
- Never use floats for money anywhere in the codebase.

### 2.6 Success Envelope
Every 2xx JSON response:
```json
{
  "data": { ... } | [ ... ],
  "meta": { "next_cursor": "...", "has_more": true }   // only on paginated lists
}
```

### 2.7 Error Envelope
Every 4xx/5xx response:
```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Human-readable summary safe to show in UI.",
    "details": { "field_name": "reason" }   // optional, present for validation errors
  }
}
```

**Canonical error codes** (the complete allowed list — do not invent new ones without adding here):

| HTTP | Code | Meaning |
|------|------|---------|
| 400 | `VALIDATION_FAILED` | Request body/params failed validation |
| 400 | `INVALID_STATE` | Action not allowed in the entity's current state (e.g. cancel a READY order) |
| 401 | `UNAUTHENTICATED` | Missing/expired/invalid access token |
| 401 | `OTP_INVALID` | Wrong or expired OTP |
| 403 | `FORBIDDEN` | Authenticated but lacks role/ownership |
| 403 | `BANNED` | Account is banned |
| 404 | `NOT_FOUND` | Entity does not exist (or is hidden from this user) |
| 409 | `CONFLICT` | Duplicate (e.g. reg no already registered), or optimistic concurrency failure |
| 410 | `EXPIRED` | Resource expired (listing, token, event) |
| 422 | `INSUFFICIENT_FUNDS` | Wallet balance too low |
| 422 | `OUT_OF_STOCK` | Menu item toggled unavailable between cart and order placement |
| 429 | `RATE_LIMITED` | Too many requests / OTP attempts |
| 500 | `INTERNAL` | Unhandled server error (never leak internals in `message`) |
| 503 | `PAYMENT_GATEWAY_DOWN` | Razorpay unreachable |

### 2.8 Pagination
- **Cursor-based everywhere.** No offset pagination.
- Query params: `?limit=20&cursor=<opaque>`. `limit` max 50, default 20.
- Cursor is base64 of `<sort_value>|<id>` (keyset). Server generates; client treats as opaque.
- Response `meta.next_cursor` is `null` when exhausted.

### 2.9 Authentication Header
- `Authorization: Bearer <access_jwt>` on every authenticated endpoint.
- Endpoints in `04-api-reference.md` are marked: `PUBLIC`, `USER` (any verified student), `MERCHANT`, `CLUB`, `ADMIN`.

### 2.10 Idempotency
- All payment-creating endpoints accept header `Idempotency-Key: <uuid>` (client-generated).
- Server stores key → response in `idempotency_keys` table for 24h; replays return stored response with header `Idempotency-Replayed: true`.

### 2.11 Rate Limits (enforced in middleware, backed by `rate_limit_counters` table)
| Scope | Limit |
|-------|-------|
| OTP request per email | 3 per 10 min, 10 per day |
| OTP verify attempts per code | 5 (then code invalidated) |
| Login attempts per account | 10 per 15 min |
| Post/comment creation per user | 30 per hour |
| Global per-IP | 300 requests per minute |

### 2.12 File Uploads
- Client requests a presigned S3 PUT URL (`POST /api/v1/uploads/presign`), uploads directly to S3, then submits the returned `object_key` in the entity-creation request.
- Server validates declared `content_type` ∈ {`image/jpeg`, `image/png`, `image/webp`, `application/pdf`} and `size_bytes` ≤ 25 MB (materials) / 5 MB (images).
- The API server never proxies file bytes, **except** the paid-material sandbox stream (04 §10.8) which must be access-controlled per request.
- User-directed exception (2026-10-22): the optional consent-gated timetable scanner (04 §8.13) forwards a bounded image crop transiently to Gemini for inference. It never stores the image or changes registration data.

---

## 3. Domain Glossary (use these exact terms in code)

| Term | Meaning |
|------|---------|
| `reg_no` | University registration number, e.g. `22BCE1234`. Unique per student, immutable. |
| `slot` | VIT timetable slot code, e.g. `A1`, `TB2`, `L31+L32`. |
| `vendor` | On-campus food outlet (food court stall, night canteen, tuck shop). |
| `order token` | Short-lived signed QR payload proving a paid order at pickup. |
| `gate credential` | Long-lived per-user secret powering the offline rotating library/mess QR. |
| `material` | An uploaded study resource (notes/PYQ/lab manual), free or paid. |
| `wallet` | In-app paise balance for material sellers; withdrawable via UPI payout. |
| `club` | Verified student organization with publish rights in the Announcement tab. |

## 4. Actors & Roles

| Role constant | Who | Grants |
|---------------|-----|--------|
| `student` | Every verified user (default) | All USER endpoints |
| `merchant` | Canteen operator account | Vendor dashboard: menu, availability, order fulfilment |
| `club_publisher` | Whitelisted club leader | Create announcements/events for their club |
| `moderator` | Student moderators | Moderation queue: hide posts, resolve flags |
| `admin` | App administrators | Everything: vendor onboarding, role provisioning, bans, payouts |

A user has role `student` plus zero or more elevated roles (many-to-many, see `user_roles` table). Merchants may be non-student accounts (staff) — they still live in `users` with `is_student=false` and no `reg_no`.
