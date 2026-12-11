# 02 — Authentication, Authorization & Offline Identity

Covers: registration/onboarding, OTP verification, login, JWT lifecycle, refresh rotation, role checks, the offline rotating gate QR, and the order pickup token. All table references point to `01-database-schema.md` §2–3.

---

## 1. Registration & Verified Onboarding

### 1.1 Rules
- Students register with their **university email** (`@vitbhopal.ac.in` — configurable env var `ALLOWED_EMAIL_DOMAINS`, comma-separated) and their **registration number**.
- `reg_no` format validated with regex env `REG_NO_PATTERN`, default `^[0-9]{2}[A-Z]{3}[0-9]{5}$` (e.g. `22BCE10045`).
- One account per email AND per reg_no (`UNIQUE` constraints; violation → `409 CONFLICT`).
- Cross-check: the numeric year prefix of `reg_no` and the email local-part are NOT cryptographically linked — the email domain ownership + OTP **is** the verification. Do not attempt to parse names out of emails.
- Account is unusable (`status='pending_verification'`) until email OTP verified.

### 1.2 Flow (client screens ↔ endpoints)

```
[Screen 1: email + reg_no + password + full_name]
        POST /api/v1/auth/register
        → creates users row (pending_verification), sends OTP email
[Screen 2: 6-digit OTP entry]
        POST /api/v1/auth/verify-otp
        → status=active, returns token pair + provisioning payload
[Screen 3: profile setup — hostel block, room, branch, school, mess type, semester]
        PUT /api/v1/me/profile
        → creates student_profiles row
[Home]
```

### 1.3 Registration endpoint behavior (exact)

`POST /api/v1/auth/register`
1. Validate body (see 04 §1). Reject non-allowed email domain with `VALIDATION_FAILED`, details `{"email": "must be a university email"}`.
2. If email or reg_no exists with `status='active'` → `409 CONFLICT`. If exists with `pending_verification`, **overwrite** the row (name, password) and re-issue OTP — this makes abandoned registrations retryable.
3. Hash password: Argon2id, params `time=1, memory=64MB, threads=4, keyLen=32`, random 16-byte salt, encoded in the standard `$argon2id$v=19$m=65536,t=1,p=4$<salt>$<hash>` format.
4. Generate 6-digit numeric OTP with `crypto/rand`. Store SHA-256 hex in `otp_verifications` with `purpose='register'`, `expires_at = now()+10m`. Invalidate (`consumed_at=now()`) any prior unconsumed OTPs for same email+purpose.
5. Send OTP email through the `Mailer` interface. Email send happens **after** the DB transaction commits; if it fails, respond 200 anyway (client has a "resend" button → `POST /auth/resend-otp`).
6. Respond `200 {"data": {"otp_sent": true}}`. Never reveal whether an email already existed in error timing — the 409 path is acceptable disclosure for a closed campus app.

### 1.4 OTP verification behavior (exact)

`POST /api/v1/auth/verify-otp` body `{email, code, purpose}`:
1. Load newest unconsumed, unexpired `otp_verifications` row for (email, purpose). None → `401 OTP_INVALID`.
2. If `attempts >= 5` → `429 RATE_LIMITED` and mark consumed.
3. Compare SHA-256(code) constant-time (`crypto/subtle.ConstantTimeCompare`). Mismatch → increment `attempts`, return `401 OTP_INVALID`.
4. Match → transaction: set `consumed_at`, set user `status='active'`, create `wallets` row (balance 0), create `gate_credentials` row (32 random bytes).
5. Issue token pair (§3) and return the **provisioning payload** (§5.2). This is the ONLY time the gate secret crosses the wire.

Password reset uses the same table with `purpose='password_reset'`: `POST /auth/forgot-password` (always 200, sends OTP if account exists) then `POST /auth/reset-password {email, code, new_password}` which also revokes ALL refresh tokens for the user.

**Dev bypass:** `CC_OTP_BYPASS=true` (refused outside `CC_ENV=dev`) skips step 3 — any code is accepted; the row, consumption, and rate limits still apply. Exists because dev mail goes to mailhog, not real inboxes. Both the OTP flow and this flag are slated for replacement by Google sign-in (`@vitbhopal.ac.in` workspace accounts).

---

## 2. Login

`POST /api/v1/auth/login` body `{email, password, device: {platform, device_name}}`:
1. Rate limit: 10 attempts / 15 min per email (`rate_limit_counters`).
2. Load user by email. Not found → run a dummy Argon2 verification anyway (constant-time behavior), return `401 UNAUTHENTICATED` with message `"Invalid email or password"`. Same message for wrong password.
3. `status='banned'` → `403 BANNED` with `banned_until` in details. `pending_verification` → `403 FORBIDDEN` details `{"reason":"verify_email"}` — client routes to OTP screen.
4. Create/refresh `user_devices` row. Issue token pair. Return user + profile + roles + provisioning payload (gate secret is **re-delivered on login** — it must survive app reinstall; see §5.4 threat note).

---

## 3. JWT Lifecycle

### 3.1 Access token
- **Algorithm: EdDSA (Ed25519).** Keys from env `JWT_PRIVATE_KEY` / `JWT_PUBLIC_KEY` (base64 PEM). No HS256 anywhere.
- TTL: **15 minutes**.
- Claims (exact set, nothing more):

```json
{
  "iss": "vitbuddy",
  "sub": "<user uuid>",
  "exp": 1760000000,
  "iat": 1759999100,
  "jti": "<uuid>",
  "rls": ["student", "club_publisher:<club_uuid>"],   // role[:scope_id]
  "stu": true                                          // is_student
}
```

- Roles are embedded so middleware never hits the DB per request. Consequence: role grants/revocations take up to 15 min to propagate — acceptable. **Bans must be immediate**, so the auth middleware additionally checks an in-memory banned-user set refreshed every 30s from the DB (see 03 §5.2).

### 3.2 Refresh token
- Opaque 256-bit random value, base64url. Client stores in `flutter_secure_storage`, never in SQLite.
- Server stores only SHA-256 in `refresh_tokens`. TTL 30 days.
- `POST /api/v1/auth/refresh` body `{refresh_token}`:
  1. Hash, look up. Missing/expired → `401 UNAUTHENTICATED`.
  2. **Reuse detection:** if row has `revoked_at` set (already rotated) → someone replayed an old token. Revoke the ENTIRE chain (follow `replaced_by`) and every refresh token of that user. Return 401. Log security event.
  3. Valid → rotate: mark old revoked, insert new row (`replaced_by` on old points to new), return new access + refresh pair.
- `POST /api/v1/auth/logout` revokes the presented refresh token and clears the device's `fcm_token`.

### 3.3 Middleware chain (order matters)

```
RequestID → RealIP → slog logger → Recoverer → CORS →
RateLimit(global per-IP) → [public routes]
                          → Auth(JWT verify + ban check) → RequireRole(...) → [protected routes]
```

`RequireRole("merchant", scope: vendorIDFromPath)` — for scoped roles, the scope claim segment must equal the resource ID in the URL, or `admin` role bypasses.

---

## 4. Role Provisioning

- `admin` seeded via CLI: `./server create-admin --email=...` (never via API).
- Admin grants roles: `POST /api/v1/admin/roles` `{user_id, role, scope_id}` → inserts `user_roles`. Revoke via DELETE.
- `club_publisher` scope_id = club UUID. `merchant` scope_id = vendor UUID. `moderator`/`admin` scope NULL.
- Granting merchant role to a non-student staff account: admin first creates the account via `POST /api/v1/admin/users` (is_student=false, temp password emailed, forced reset on first login via `password_reset` OTP flow).

---

## 5. Offline Dynamic Gate QR (library/mess check-in)

### 5.1 Design
TOTP-style rotating HMAC. Works with zero connectivity on the student device. Scanners (library gate, mess hall) are online devices operated by staff running the merchant/scanner endpoint.

- Per-user 32-byte secret `K` (`gate_credentials.secret`), provisioned at verify/login over TLS, stored in `flutter_secure_storage` (Android Keystore / iOS Keychain backed).
- Time step: 30 seconds. `T = floor(unix_now / 30)`.
- Code: `MAC = HMAC-SHA256(K, "gate:v1:" || reg_no || ":" || T)`, truncated to first 10 bytes.
- QR payload (pipe-separated, then rendered as QR):

```
CCGV1|<reg_no>|<T>|<base64url(MAC[0:10])>
```

- Client regenerates the QR every second (displays countdown ring); payload changes each 30s window. Also renders CODE-128 barcode of same payload beneath for legacy scanners.

### 5.2 Provisioning payload (returned by verify-otp and login)

```json
{
  "gate_credential": {
    "secret_b64": "<base64 of 32 bytes>",
    "version": 1,
    "reg_no": "22BCE10045"
  }
}
```

### 5.3 Scanner verification
`POST /api/v1/scan/gate` (role: `merchant` or `admin` — scanner accounts get merchant role scoped to a synthetic "gate" vendor):
1. Parse payload. Reject wrong prefix/version.
2. Look up user by reg_no; load active gate credential.
3. Recompute MAC for `T-1`, `T`, `T+1` (±30s clock skew). Constant-time compare.
4. Match → `200 {"data": {"valid": true, "full_name", "reg_no", "hostel_block", "avatar_url"}}`. Mismatch → `200 {"data": {"valid": false}}` (200 not 4xx — scan "failure" is a domain result, not an HTTP error).
5. Banned/revoked credential → `valid: false`.

### 5.4 Threat notes (implementers: read, then follow, do not redesign)
- Secret re-delivery on login means password compromise = QR cloning. Mitigation: login sends push notification "New device signed in" to other devices; user can hit `POST /api/v1/me/gate-credential/rotate` which bumps `version`, generates new secret, revokes old, and returns the new secret to the calling (authenticated) device only.
- 30s window + campus scanner online-verification makes replay effectively useless beyond one gate entry.
- This is an access-convenience credential, not a payment credential. Accepted risk level documented; do not add complexity here.

---

## 6. Order Pickup Token (paid food orders)

Different from the gate QR: single order, single scan, no rotation needed.

- On payment capture (webhook, 03 §8.4), server generates payload:

```
CCOV1|<order_id>|<base64url(Ed25519 signature over "order:v1:"+order_id+":"+total_paise)>
```

- Signature uses the same server Ed25519 key pair as JWTs (separate context string prevents cross-protocol reuse). SHA-256 of the full payload stored in `order_tokens.token_hash`.
- Payload delivered inside `GET /orders/{id}` response once status ≥ `placed`; client caches it in drift DB so it displays offline.
- Merchant scans: `POST /api/v1/vendors/{vendor_id}/scan-order` body `{payload}`:
  1. Verify signature, hash match, order belongs to this vendor.
  2. Order status must be `ready` (scan at `preparing` → `409 INVALID_STATE` with message "Order not ready yet"; already `completed` → message "Already picked up", include `scanned_at`).
  3. Success → transaction: order → `completed`, `order_tokens.scanned_at=now()`, insert `order_events` row. Respond with order summary + items for handover verification.

---

## 7. Auth Decision Table (paste into middleware tests)

| Situation | Result |
|-----------|--------|
| No `Authorization` header on protected route | 401 `UNAUTHENTICATED` |
| Malformed/expired JWT | 401 `UNAUTHENTICATED` |
| Valid JWT, user in banned-set | 403 `BANNED` |
| Valid JWT, lacks required role | 403 `FORBIDDEN` |
| Valid JWT, has scoped role but wrong scope_id for resource | 403 `FORBIDDEN` |
| Valid JWT, `admin` role, any scoped route | allow |
| Refresh with revoked token | 401 + revoke user's entire token family |
| OTP 6th attempt | 429 `RATE_LIMITED`, code dead |
| Login while `pending_verification` | 403 `FORBIDDEN` `{"reason":"verify_email"}` |


## 8. Google Workspace sign-in — user-directed revision, 2026-10-22

This section supersedes conflicting student onboarding rules in §1 for the Expo client. Existing legacy endpoints remain compatible. Use `POST /auth/google` (04 §1.9) with an ID token from Google Identity Services on web or a native Google sign-in SDK. Verify the signature, expected audience, allowed Google issuer, expiry, non-empty subject, `email_verified=true`, exact email domain and exact `hd=vitbhopal.ac.in` on the server. Persist only Google subject, name, email and HTTPS photo URL, never provider access/refresh/ID tokens.

Per the user's university email convention, extract registration from the final dotted local-part suffix and validate the configured registration regex. Never parse a person's name from the email. An explicit registration may only be used when the convention does not produce a valid registration. Google `name`, email and photo populate basic identity; hostel, room, branch, school, mess and semester are confirmed by the student using `/me/profile`.

Provision Google accounts, wallets and active gate credentials in one transaction, locking the subject/email and the user row. Unique subject/email/registration constraints arbitrate concurrency; retries preserve the user and gate credential. Active email accounts may be linked only to an unbound subject; pending accounts discard any unverified password and registration in favor of the verified owner. Bans/deletions are never reversed by sign-in. Return existing token/provisioning contracts and updated Google identity.

Web stores refresh tokens only in an HttpOnly cookie, validates browser Origins on cookie operations, and keeps access/provisioning tokens in memory. Native stores refresh/gate credentials in SecureStore. Use single-flight rotation; server rotation uses a refresh row `FOR UPDATE`, revokes old tokens atomically, preserves the device and detects reuse. Auth errors use the existing envelope; logs never contain provider credentials or tokens. Google Cloud configuration and platform setup are documented in `agent-assist/09-google-sign-in-setup.md`.
