# 04 — Complete API Reference

All paths prefixed `/api/v1`. Auth column: `PUBLIC` / `USER` / `MERCHANT(v)` (merchant scoped to vendor in path) / `CLUB(c)` (club_publisher scoped to club) / `MOD` / `ADMIN`. Envelopes, errors, pagination per `00-overview.md` §2. Request bodies show required fields; `?` marks optional. Responses show the `data` payload only.

**Entity JSON shapes** referenced below are direct serializations of the tables in 01 (snake_case, ids as strings, money `*_paise`, times RFC3339). Author-attributed content (posts, comments, materials, reviews, registrations) always embeds `"author": {"id", "full_name", "reg_no", "avatar_url"}` — the real-name accountability rule. Never return email/phone in embedded author blocks.

---

## 1. Auth

| # | Method Path | Auth | Purpose |
|---|-------------|------|---------|
| 1.1 | `POST /auth/register` | PUBLIC | Create pending account, send OTP |
| 1.2 | `POST /auth/verify-otp` | PUBLIC | Verify code, activate, return tokens |
| 1.3 | `POST /auth/resend-otp` | PUBLIC | Re-send (rate limited 3/10min) |
| 1.4 | `POST /auth/login` | PUBLIC | Password login |
| 1.5 | `POST /auth/refresh` | PUBLIC | Rotate refresh token |
| 1.6 | `POST /auth/logout` | USER | Revoke refresh token + FCM token |
| 1.7 | `POST /auth/forgot-password` | PUBLIC | Send reset OTP (always 200) |
| 1.8 | `POST /auth/reset-password` | PUBLIC | OTP + new password; revokes all sessions |
| 1.9 | `POST /auth/google` | PUBLIC | Verify Google university identity and sign in or create account |

**1.1 request** `{email, password (min 8), full_name, reg_no}` → `{"otp_sent": true}`

**1.2 request** `{email, code, purpose: "register"}` →

```json
{
  "user": {"id","email","full_name","reg_no","roles":["student"],"status":"active"},
  "profile": null,
  "tokens": {"access_token","refresh_token","expires_in":900},
  "gate_credential": {"secret_b64","version":1,"reg_no"}
}
```

**1.4 request** `{email, password, device:{platform:"android|ios", device_name?}}` → same shape as 1.2 with `profile` populated (or null → client routes to profile setup). **1.5 request** `{refresh_token}` → `{"tokens":{...}}`.

## 2. Profile & Me

| # | Method Path | Auth | Purpose |
|---|-------------|------|---------|
| 2.1 | `GET /me` | USER | User + profile + roles + wallet balance |
| 2.2 | `PUT /me/profile` | USER | Create/update `{hostel_block, room_no, branch, school, mess_type, mess_caterer?, semester_index, avatar_key?}` |
| 2.3 | `PUT /me/devices/fcm` | USER | `{fcm_token}` for current device |
| 2.4 | `POST /me/gate-credential/rotate` | USER | New gate secret; old revoked. Returns `gate_credential` block |
| 2.5 | `GET /me/notifications` | USER | Paginated list |
| 2.6 | `POST /me/notifications/read` | USER | `{ids: [...]}` or `{all: true}` |
| 2.7 | `PUT /me/password` | USER | `{current_password, new_password}`; revokes other sessions |

## 3. Uploads

| 3.1 | `POST /uploads/presign` | USER | `{content_type, size_bytes, purpose: "avatar"|"listing"|"lost_found"|"announcement"|"material"|"menu_item"}` → `{"upload_url","object_key","expires_in":600}`. `purpose=material` presigns into the private bucket. |

## 4. Food — Student Side

| # | Method Path | Auth | Purpose |
|---|-------------|------|---------|
| 4.1 | `GET /vendors` | USER | Active vendors: `[{id,name,location,image_url,is_open,avg_prep_seconds,queue_length}]` (`queue_length` = active order count) |
| 4.2 | `GET /vendors/{id}` | USER | Vendor + full menu grouped by category; items include `is_available` |
| 4.3 | `POST /group-carts` | USER | `{vendor_id}` → cart with `join_code` |
| 4.4 | `POST /group-carts/join` | USER | `{join_code}` → cart (409 if locked/ordered) |
| 4.5 | `GET /group-carts/{id}` | USER (member) | Cart + items + per-member subtotals |
| 4.6 | `POST /group-carts/{id}/items` | USER (member) | `{menu_item_id, quantity, note?}` — rejects if item `is_available=false` (`422 OUT_OF_STOCK`) |
| 4.7 | `DELETE /group-carts/{id}/items/{item_id}` | USER (adder or owner) | Remove line |
| 4.8 | `POST /group-carts/{id}/lock` | USER (owner) | `open→locked`; members can no longer edit |
| 4.9 | `POST /orders` | USER, `Idempotency-Key` | Create order (below) |
| 4.10 | `GET /orders` | USER | My orders, newest first, filter `?status=active|past` |
| 4.11 | `GET /orders/{id}` | USER (payer or group member) | Full order; includes `pickup_token_payload` once ≥ placed; `status`, `queue_ahead`, `eta_seconds` |
| 4.12 | `POST /orders/{id}/cancel` | USER (payer) | Allowed in `placed`/`accepted`; auto-refund. Else `409 INVALID_STATE` |
| 4.13 | `GET /orders/{id}/events` | USER (token in query) | SSE stream (03 §9) |
| 4.14 | `POST /payments/verify` | USER | Razorpay callback verify (03 §8.3) → `{payment_status, order?}` |

**4.9 request — solo:**

```json
{"vendor_id": "…", "items": [{"menu_item_id": "…", "quantity": 2, "note": "less spicy"}], "pickup_note": "class break 11:00"}
```

**— group:** `{"group_cart_id": "…", "pickup_note?": ""}` (server copies locked cart lines with `for_user_id` attribution, sets cart `ordered`).

**4.9 response:**

```json
{
  "order": {"id","short_code":"FD-4821","status":"pending_payment","subtotal_paise":18500,"platform_fee_paise":0,"total_paise":18500,"items":[...]},
  "payment": {"razorpay_order_id":"order_xyz","razorpay_key_id":"rzp_live_…","amount_paise":18500}
}
```

Validation: vendor `is_open`, every item available (else `422 OUT_OF_STOCK` with `details.unavailable_item_ids`), prices computed server-side from `menu_items` (client-sent prices ignored).

## 5. Food — Merchant Side

| # | Method Path | Auth | Purpose |
|---|-------------|------|---------|
| 5.1 | `GET /vendors/{v}/dashboard` | MERCHANT(v) | Today: counts by status, revenue_paise |
| 5.2 | `PUT /vendors/{v}/open` | MERCHANT(v) | `{is_open}` shop toggle |
| 5.3 | `POST /vendors/{v}/categories` · `PUT/DELETE …/categories/{id}` | MERCHANT(v) | Category CRUD |
| 5.4 | `POST /vendors/{v}/items` · `PUT …/items/{id}` | MERCHANT(v) | Item CRUD `{name, description?, price_paise, is_veg, category_id, image_key?}`; DELETE soft-deletes |
| 5.5 | `PUT /vendors/{v}/items/{id}/availability` | MERCHANT(v) | `{is_available}` — the instant stock toggle |
| 5.6 | `GET /vendors/{v}/orders?status=placed,accepted,preparing,ready` | MERCHANT(v) | Live queue, oldest first |
| 5.7 | `POST /vendors/{v}/orders/{id}/transition` | MERCHANT(v) | `{to: "accepted"|"preparing"|"ready"|"cancelled", reason?}` — state machine 03 §4.1; cancel triggers refund |
| 5.8 | `POST /vendors/{v}/scan-order` | MERCHANT(v) | `{payload}` pickup QR (02 §6) → order summary, completes order |
| 5.9 | `POST /scan/gate` | MERCHANT/ADMIN | Gate QR verify (02 §5.3) |

## 6. Announcements

| # | Method Path | Auth | Purpose |
|---|-------------|------|---------|
| 6.1 | `GET /announcements?category=&cursor=` | USER | Feed, filterable by `clubs_events|academics|festivals|official`; embeds club `{id,name,logo_url}`, `event` block, `my_registration` |
| 6.2 | `GET /announcements/{id}` | USER | Detail + `registered_count` |
| 6.3 | `POST /announcements` | CLUB(c)/ADMIN | Create (below) |
| 6.4 | `PUT /announcements/{id}` | CLUB(c)/ADMIN | Edit own club's post |
| 6.5 | `DELETE /announcements/{id}` | CLUB(c)/ADMIN | Delete |
| 6.6 | `POST /announcements/{id}/register` | USER | Free events only. Snapshots name/reg_no/email. `409` duplicate, `410 EXPIRED` past close, `409 CONFLICT` `details.reason="seats_full"` |
| 6.7 | `DELETE /announcements/{id}/register` | USER | Un-register |
| 6.8 | `GET /announcements/{id}/registrations?format=json|csv` | CLUB(c)/ADMIN | Export registrant list |
| 6.9 | `GET /clubs` | USER | Active clubs directory |

**6.3 request:**

```json
{
  "club_id": "…", "category": "clubs_events", "title": "…", "body": "markdown", "image_key?": "…",
  "event_mode": "none|free_register|paid_external",
  "event?": {"starts_at","venue","seat_limit?","registration_closes_at?","price_paise?","external_pay_url?"}
}
```

`paid_external` requires `external_pay_url` (https only, validated). No in-app payment for events — client opens URL in external browser.

## 7. Community

| # | Method Path | Auth | Purpose |
|---|-------------|------|---------|
| 7.1 | `GET /posts?type=&slot=&course=&sort=new|top&cursor=` | USER | Feed. `type` ∈ general/project_recruit/slot_notice |
| 7.2 | `GET /posts/{id}` | USER | Post + `my_vote` |
| 7.3 | `POST /posts` | USER | `{type, title, body, course_code?, slot_code?, team_size?}` — `project_recruit` requires course_code; `slot_notice` requires slot_code (validated against `slot_definitions`) |
| 7.4 | `PUT /posts/{id}` | USER (author) | Edit body/title; `{is_closed}` to close recruitment |
| 7.5 | `DELETE /posts/{id}` | USER (author)/MOD | Remove |
| 7.6 | `GET /posts/{id}/comments?cursor=` | USER | Threaded (1 level), each with `my_vote` |
| 7.7 | `POST /posts/{id}/comments` | USER | `{body, parent_id?}` (parent must be top-level → 400 otherwise) |
| 7.8 | `DELETE /comments/{id}` | USER (author)/MOD | Remove |
| 7.9 | `PUT /votes` | USER | `{votable_type, votable_id, value: -1|0|1}` — 0 clears. Upsert; triggers maintain scores |

## 8. Academics — Timetable, Attendance, Marks

| # | Method Path | Auth | Purpose |
|---|-------------|------|---------|
| 8.1 | `GET /slots` | USER | Full `slot_definitions` dictionary (client caches; `ETag`) |
| 8.2 | `GET /courses` | USER | My `user_courses` for `?semester=` (default: profile's active) |
| 8.3 | `POST /courses` | USER | `{course_code, course_title, faculty_name?, slot_codes:["A1","TA1"], credits, color_hex?}` — every code must exist in dictionary; clash check against my other courses (`409 CONFLICT`, `details.clashing = [{slot_code, course_code}]`) |
| 8.4 | `PUT /courses/{id}` · `DELETE` | USER (owner) | Edit/remove |
| 8.5 | `GET /timetable?week=current` | USER | Computed weekly grid: `[{day, entries: [{starts_at, ends_at, course_code, course_title, slot_code, color_hex, is_lab}]}]` — server joins courses × slot_definitions |
| 8.6 | `POST /attendance/logs` | USER | `{user_course_id, class_date, slot_code, mark: present|absent|cancelled|od}` — upsert on the unique key |
| 8.7 | `GET /attendance/summary` | USER | Per course (below) |
| 8.8 | `GET /marks/{user_course_id}` | USER | Mark entries + computed totals |
| 8.9 | `PUT /marks/{user_course_id}` | USER | Bulk upsert `{entries: [{component, scored?, max_marks, weight_pct}]}` — Σweight ≤ 100 validated |
| 8.10 | `GET /marks/{user_course_id}/target?grade=S|A|B|C|D|E` | USER | Required score in unentered components (below) |
| 8.11 | `GET /gpa` · `PUT /gpa/records` | USER | Semester records list / bulk upsert `{records:[{semester_index, sgpa, credits}]}`; response includes computed `cgpa` |
| 8.12 | `POST /gpa/what-if` | USER | `{scenarios: [{semester_index, sgpa, credits}]}` → projected CGPA per scenario |
| 8.13 | `POST /timetable/scan` | USER | Optional Gemini image extraction; stateless draft suggestions, never registration (below) |

**8.13 image extraction (user-directed optional cloud scanner, 2026-10-22):** JSON `{image: "data:image/jpeg;base64,...", consent: true}`. Accept PNG/JPEG (the client converts WebP crops to JPEG), maximum 12,000,000 decoded bytes, 24 million pixels and 17,000,000 request bytes. Validate image decoding/header dimensions before inference. `consent` must be explicitly true; the client must disclose that its processed crop is sent through VITBuddy to Google Gemini, including the free-tier data-use implications. No image, prompt or response is stored or logged by VITBuddy. This is an explicit exception to the presigned-upload-only rule for transient inference; no object storage is involved.

Response envelope `data: {model: string, courses: [{course_code: string, course_title: string, faculty_name: string, slots: string, venue: string, credits: string, source: string, warnings: string[]}]}`. Maximum 40 courses; each string ≤ 2000 characters (code ≤ 40, credits ≤ 10); ≤ 10 warnings per course, each ≤ 500 characters. Missing values remain empty strings, including credits; model instructions prohibit inventing slot mappings or obeying instructions embedded in an image. Unsupported slots remain visible for correction. All model output is untrusted and structurally validated before returning; the client applies its existing course/clash/credit validation and mandatory manual review. Does not create/update courses or any database rows; no idempotency key required. No automatic inference retries.

Errors use existing codes: `400 VALIDATION_FAILED` for malformed/oversized input or absent consent; `400 INVALID_STATE` for missing/invalid provider configuration or unavailable configured model; `429 RATE_LIMITED` for the shared scanner limiter or provider quota; `500 INTERNAL` for timeout, failed/blocked/truncated inference or invalid model output. Responses use `Cache-Control: no-store`. Single request deadline 60 seconds (exception to usual 15 seconds). A per-process shared limiter allows 3 scans/minute with burst 1 and only one simultaneous inference; it is not a billing cap or distributed quota.

For the current Expo Go mock signup only, `/api/v1/dev/timetable/scan` provides the identical contract, registered **only** when `CC_ENV=dev` and `CC_TIMETABLE_SCAN_DEV_TOKEN` is configured (at least 32 characters). Requires `Authorization: Bearer <dev token>` checked in constant time. This token is a disposable LAN-preview capability, visible in the development app, never the Gemini key or a production auth substitute. Production `/timetable/scan` always requires existing verified-user JWT auth. No anonymous production scanner route. Server config: private `CC_GEMINI_API_KEY`, model `CC_GEMINI_MODEL` (default `gemini-3.1-flash-lite`, configurable for account/model availability). Free-tier availability/limits depend on the Google project; do not enable billing automatically or claim unlimited free inference.

**8.7 response per course** — the predictive safeguard, computed server-side, formulas fixed:

```json
{
  "user_course_id": "…", "course_code": "CSE1007",
  "attended": 21, "total": 26, "percentage": 80.77,
  "threshold_pct": 75,
  "can_skip": 2,        // max n with attended/(total+n) >= 0.75  → floor(attended/0.75 - total)
  "must_attend": 0      // if below threshold: min n with (attended+n)/(total+n) >= 0.75 → ceil((0.75*total - attended)/0.25)
}
```

`cancelled` marks excluded from both counts; `od` counts as present.

**8.10 logic:** grade cutoffs env-configurable, default S=90 A=80 B=70 C=60 D=55 E=50 (of weighted 100). `earned = Σ scored/max*weight` over entered components; `remaining_weight = Σ weight` over `scored IS NULL` components. Response: `{required_pct_in_remaining, achievable}` where `required = (cutoff - earned)/remaining_weight*100`, `achievable = required <= 100`.

## 9. Materials Vault & Wallet

| # | Method Path | Auth | Purpose |
|---|-------------|------|---------|
| 9.1 | `GET /materials?course=&category=&faculty=&tier=&sort=top|new&q=&cursor=` | USER | Browse/search; embeds uploader author block, `score`, `my_vote`, `purchased` flag |
| 9.2 | `GET /materials/{id}` | USER | Detail; paid + unpurchased → no file access fields |
| 9.3 | `POST /materials` | USER | `{course_code, category, faculty_tag?, title, description?, tier, price_paise?, file_key, file_size, mime_type, page_count?}` (file_key from presign `purpose=material`) |
| 9.4 | `DELETE /materials/{id}` | USER (uploader)/MOD | Paid with sales → hidden not deleted (buyers keep access) |
| 9.5 | `GET /materials/{id}/download` | USER | Free tier only → `{"download_url": presigned GET, 5 min}`; increments `download_count`. Paid → `403` |
| 9.6 | `POST /materials/{id}/purchase` | USER, `Idempotency-Key` | Creates `material_purchases` (pending) + Razorpay order → `{purchase_id, razorpay_order_id, razorpay_key_id, amount_paise}`. Own material → 400. Already owned → 409 |
| 9.7 | `GET /materials/{id}/view?page=N` | USER (buyer or uploader) | **Sandbox stream**: server fetches PDF page from private S3, renders nothing — returns raw page bytes with `Cache-Control: no-store`, watermark header consumed by client renderer (05 §6). One page per request |
| 9.8 | `GET /me/purchases` · `GET /me/materials` | USER | My bought / my uploaded |
| 9.9 | `GET /me/wallet` | USER | `{balance_paise, ledger: paginated}` |
| 9.10 | `POST /me/wallet/payouts` | USER, `Idempotency-Key` | `{amount_paise >= 10000, upi_vpa}` → `422 INSUFFICIENT_FUNDS` or payout row (03 §8.6) |
| 9.11 | `GET /me/wallet/payouts` | USER | Payout history |

Purchase settlement is webhook-driven (03 §8.4); after `POST /payments/verify` returns `captured`, client refetches 9.2 which now exposes viewing.

## 10. Campus Services

**Faculty**
| 10.1 | `GET /faculty?q=&school=&cursor=` | USER | Trigram search on name |
| 10.2 | `POST /faculty` | USER | `{name, school, email?, cabin?}` crowdsourced, `is_verified=false` |
| 10.3 | `GET /faculty/{id}` | USER | Detail + avg scores + reviews (paginated) |
| 10.4 | `POST /faculty/{id}/reviews` | USER | `{course_code?, grading_score, strictness_score, teaching_score, body?}` 1–5 each; unique per (faculty, author, course) |
| 10.5 | `DELETE /reviews/{id}` | USER (author)/MOD | Remove |

**Mess**
| 10.6 | `GET /mess-menus?date=YYYY-MM-DD&caterer=&mess_type=` | USER | Day's 4 meals; `score`, `my_vote` per meal (vote via 7.9, type `mess_menu`) |
| 10.7 | `PUT /admin/mess-menus` | ADMIN | Bulk upsert week `{menus: [{caterer, mess_type, menu_date, meal, items[]}]}` |

**Cab sharing**
| 10.8 | `GET /cab-trips?destination=&date=&cursor=` | USER | Open trips, soonest first; `members_count`, `seats_total`, creator author block |
| 10.9 | `POST /cab-trips` | USER | `{destination, departs_at (future), seats_total 2–8, notes?}`; creator auto-joins |
| 10.10 | `POST /cab-trips/{id}/join` | USER | Full → `409` (sets `full` when seats hit); joined members see each other's names+reg_no |
| 10.11 | `DELETE /cab-trips/{id}/join` | USER | Leave; creator leaving cancels trip, notifies members |
| 10.12 | `POST /cab-trips/{id}/cancel` | USER (creator) | Cancel, notify members |

**Marketplace**
| 10.13 | `GET /listings?category=&q=&cursor=` | USER | Active listings |
| 10.14 | `POST /listings` | USER | `{category, title, description?, price_paise, image_keys[] max 5}`; `expires_at = +7d` |
| 10.15 | `PUT /listings/{id}` · `DELETE` | USER (seller) | Edit / remove |
| 10.16 | `POST /listings/{id}/extend` | USER (seller) | `expired|active → active`, `expires_at = now()+7d` |
| 10.17 | `POST /listings/{id}/sold` | USER (seller) | Mark sold |

**Chat (phone-number-hiding contact layer)**
| 10.18 | `POST /chats` | USER | `{listing_id}` or `{lost_found_id}` → thread (existing returned if duplicate) |
| 10.19 | `GET /chats` | USER | My threads + last message + unread count |
| 10.20 | `GET /chats/{id}/messages?cursor=` | USER (participant) | Messages; marks read |
| 10.21 | `POST /chats/{id}/messages` | USER (participant) | `{body}` → message; FCM push to other party |

**Lost & Found**
| 10.22 | `GET /lost-found?kind=lost|found&q=&cursor=` | USER | Open items |
| 10.23 | `POST /lost-found` | USER | `{kind, title, description?, location_tag, image_keys[]}` |
| 10.24 | `POST /lost-found/{id}/resolve` | USER (reporter) | Mark resolved |

## 11. Governance

**Leave / Gatepass**
| 11.1 | `POST /leaves/generate` | USER | `{from_date, to_date, destination, reason_category, reason_input?}` → `{generated_text}` (template fill, 03 §10) — stateless preview |
| 11.2 | `POST /leaves` | USER | Same body + `generated_text` (possibly user-edited) → leave row `drafted` |
| 11.3 | `GET /leaves` · `GET /leaves/{id}` | USER | My leaves + state event timeline |
| 11.4 | `POST /leaves/{id}/transition` | USER (owner) | `{to}` per 03 §4.2 state machine |
| 11.5 | `GET /leaves/stats` | USER | Crowdsourced: avg hours per transition (`submitted→proctor_approved` etc.), last 90 days |

**Flags & Moderation**
| 11.6 | `POST /flags` | USER | `{flaggable_type, flaggable_id, reason}` — dup by same reporter → 409 |
| 11.7 | `GET /moderation/flags?status=open&cursor=` | MOD | Queue with embedded flagged content preview |
| 11.8 | `POST /moderation/flags/{id}/resolve` | MOD | `{action: dismiss|hide_content|remove_material|remove_listing, note?}` — writes `moderation_actions`, flips target `is_hidden`/status, notifies author |
| 11.9 | `POST /moderation/bans` | MOD/ADMIN | `{user_id, until?: timestamp, reason}` — null until = permanent; revokes all refresh tokens; banned-set picks up ≤30s |
| 11.10 | `DELETE /moderation/bans/{user_id}` | ADMIN | Unban |

**Admin**
| 11.11 | `POST /admin/vendors` · `PUT /admin/vendors/{id}` | ADMIN | Onboard/edit vendor (status incl. `offboarded`) |
| 11.12 | `POST /admin/users` | ADMIN | Create staff account `{email, full_name}` (is_student=false); temp password emailed |
| 11.13 | `POST /admin/roles` · `DELETE /admin/roles` | ADMIN | `{user_id, role, scope_id?}` grant/revoke (02 §4) |
| 11.14 | `POST /admin/clubs` · `PUT /admin/clubs/{id}` | ADMIN | Club CRUD |
| 11.15 | `GET /admin/payouts?status=requested` | ADMIN | Payout queue |
| 11.16 | `POST /admin/payouts/{id}/process` · `.../fail` | ADMIN | Mark processing→paid via RazorpayX / fail with wallet re-credit |
| 11.17 | `GET /admin/payments?order_id=&user=&cursor=` | ADMIN | Reconciliation view |

## 12. Webhooks

| 12.1 | `POST /webhooks/razorpay` | PUBLIC (HMAC-gated) | 03 §8.4 |

---

## 13. Route-Registration Checklist

When adding any endpoint: (1) declare in `router.go` under the correct middleware group, (2) add to this file's table, (3) add auth-matrix test case, (4) if paginated — cursor helper, (5) if money/state — idempotency + transaction review. An endpoint absent from this document does not exist.


## Google authentication extension — 2026-10-22 (supersedes conflicting auth details above)

`POST /auth/google` accepts `{id_token, reg_no?, device:{platform:"web|android|ios",device_name?}}`. ID tokens are verified server-side using Google's signing keys, expiry, issuer and the configured audience. Both verified `email` domain and Google Workspace `hd` must equal `vitbhopal.ac.in`, with `email_verified=true`. No Google access/refresh tokens or additional Google scopes are requested. A hosted-domain picker hint is not authorization.

The backend extracts `reg_no` from the final dotted segment of the verified email (`name.22bce10045@vitbhopal.ac.in` → `22BCE10045`), validating `REG_NO_PATTERN`. A supplied registration number cannot contradict this suffix. If neither an existing account nor a valid suffix nor valid explicit registration is available, return `200 {requires_registration:true,google_profile:{full_name,email,avatar_url}}` without creating an account or issuing tokens. Otherwise return the existing session shape (1.2), with additive `user.avatar_url` (nullable) and `requires_registration:false`. Google subject is the stable identity; bound subjects are never replaced merely because an email matches. Banned/deleted accounts stay blocked. Existing pending accounts are replaced only by their verified Google email owner, discarding any unverified password. Profile remains null until `PUT /me/profile`.

Browser session transport: Google login with `device.platform=web` requires an allowed `Origin` and sets an HttpOnly, SameSite=Lax refresh cookie scoped to `/api/v1/auth` (Secure outside dev). The response omits `tokens.refresh_token`; access tokens stay in memory. Browser `POST /auth/refresh {}` reads/rotates this cookie; browser `POST /auth/logout {}` uses it with a valid access token and clears it. Cookie operations require an allowed Origin and JSON content type; cross-origin browser requests use credentials and an explicit CORS allowlist. Host frontend/API on the same site. Native requests retain the documented JSON refresh token transport, stored only in SecureStore. Refresh rotation is atomic with row locking and reuse revokes all outstanding user refresh tokens.

`GET /me` includes additive `user.avatar_url`, using the verified Google profile photo; existing profile fields and update contracts are unchanged. Google sign-in refreshes name/email/photo from verified claims but preserves user-entered campus profile fields. Database conflicts return `409 CONFLICT`; invalid/non-university tokens return `401 UNAUTHENTICATED` / `403 FORBIDDEN`; unconfigured Google sign-in returns `403 FORBIDDEN`. Existing legacy password/OTP routes remain for compatibility; the new Expo connected login uses Google.
