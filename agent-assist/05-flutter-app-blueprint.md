# 05 — Flutter App Blueprint

Flutter 3.22+, Riverpod 2 codegen, dio, drift, go_router. Feature-first structure mirroring backend domains. This document fixes structure, state flow, offline behavior, and the secure viewer.

---

## 1. Project Layout

```
app/
├── lib/
│   ├── main.dart                    # ProviderScope, Firebase.initializeApp, runApp
│   ├── app.dart                     # MaterialApp.router, theme, router config
│   ├── core/
│   │   ├── api/
│   │   │   ├── api_client.dart      # dio instance + interceptors (§3)
│   │   │   ├── api_error.dart       # maps error envelope codes → typed exceptions
│   │   │   └── sse_client.dart      # EventSource wrapper for order tracking
│   │   ├── db/
│   │   │   ├── app_database.dart    # drift database, tables in §4
│   │   │   └── daos/
│   │   ├── auth/
│   │   │   ├── auth_repository.dart # token storage, refresh logic, session state
│   │   │   └── session_provider.dart# Riverpod: AsyncNotifier<Session?> — root of auth state
│   │   ├── push/push_service.dart   # FCM setup, token registration (2.3), deeplink routing
│   │   ├── router.dart              # go_router tree + auth redirect guard
│   │   ├── theme/  widgets/  utils/ # money formatting (paise→₹), date fmt (Asia/Kolkata)
│   ├── features/
│   │   ├── onboarding/              # register, otp, profile setup screens
│   │   ├── home/                    # dashboard: gate QR card, today's timetable, active order chip
│   │   ├── gate_id/                 # offline QR (§5)
│   │   ├── food/                    # vendors, menu, cart, group cart, checkout, order tracker
│   │   ├── announcements/
│   │   ├── community/
│   │   ├── academics/               # timetable, attendance, marks, gpa
│   │   ├── materials/               # vault, purchase, secure viewer (§6), wallet
│   │   ├── services/                # faculty, mess, cabs, marketplace, chat, lost&found
│   │   ├── governance/              # leave helper, timeline
│   │   └── merchant/                # merchant-role screens: queue, menu manager, scanner
│   └── gen/                         # codegen output
├── pubspec.yaml
└── analysis_options.yaml            # very_good_analysis lint set
```

**Feature package pattern** (every `features/<x>/`):

```
food/
├── data/food_api.dart          # typed API calls (dio) — mirrors 04 endpoint list 1:1
├── data/food_models.dart       # freezed DTOs matching API JSON exactly
├── providers/                  # riverpod_annotation providers/notifiers
└── ui/                         # screens + feature widgets
```

Rules: UI never touches dio — only providers. Providers call `data/` APIs and DAOs. Models are `freezed` + `json_serializable`, field names via `@JsonKey(name: 'snake_case')`.

## 2. State Management

- `sessionProvider` (`AsyncNotifier<Session?>`): holds user, profile, roles, token state. All feature providers `watch` it; logout invalidates the whole graph via `ref.invalidate`.
- Server data: `AsyncNotifier`/`FutureProvider` per screen with pull-to-refresh. Paginated feeds: a `PagedNotifier<T>` base class handling cursor accumulation — write once in `core/`, reuse for every list in the app.
- Mutations return updated entities; notifiers patch local state (no blanket refetch except after payment settlement).
- Order tracking screen: `StreamProvider` over `sse_client` topic; falls back to 10s polling of 4.11 if SSE connect fails.

## 3. Dio Interceptors (order matters)

1. **AuthInterceptor** — attach `Authorization`. On 401: single-flight refresh (mutex; queue concurrent requests), retry once; refresh fails → force logout.
2. **IdempotencyInterceptor** — auto-add `Idempotency-Key` UUID on POST to `/orders`, `/materials/*/purchase`, `/me/wallet/payouts`; key persisted with the pending action so retry after app kill reuses it.
3. **ErrorMapper** — error envelope → `ApiException(code, message, details)`; UI switches on `code` (e.g. `OUT_OF_STOCK` → show unavailable items dialog with `details.unavailable_item_ids`).

## 4. Offline Cache (drift)

Cached tables (read-through: render cache instantly, refresh from network, upsert):

| Drift table | Source | Policy |
|-------------|--------|--------|
| `cached_profile` | 2.1 | On login + profile edit |
| `slot_defs` | 8.1 | ETag; effectively immutable |
| `courses`, `attendance`, `marks`, `gpa_records` | §8 endpoints | Full offline read AND write-queue: attendance/marks edits enqueue in `pending_mutations` table, flushed on connectivity (last-write-wins, safe: single-user data) |
| `active_orders` | 4.10/4.11 | Includes `pickup_token_payload` — pickup QR must render offline |
| `mess_menus` | 10.6 | Current week |
| `timetable` | 8.5 | Current semester |

Everything else (feeds, marketplace, chat) is online-only in v1.

**Secure storage** (`flutter_secure_storage`, never drift): access/refresh tokens, gate secret, reg_no.

## 5. Offline Gate QR (`features/gate_id`)

- Full-screen card on home. `Timer.periodic(1s)`: compute `T = now.millisecondsSinceEpoch ~/ 1000 ~/ 30`, HMAC-SHA256 via `package:crypto`, build `CCGV1|…` payload (02 §5.1), render `QrImageView` + `BarcodeWidget(Barcode.code128())`.
- Countdown ring shows seconds to next rotation. Brightness forced to max while visible (`screen_brightness`).
- Works with airplane mode: secret + reg_no from secure storage, time from device clock. Show subtle warning if device clock skew vs last-known server time (from response `Date` headers, stored) exceeds 60s.

## 6. Secure Material Viewer (`features/materials`)

Paid content anti-redistribution, best-effort by design (02 §5.4 spirit — deter, not defeat):

- **Screenshot block:** Android `FLAG_SECURE` on the viewer route (`window.addFlags`) via platform channel or `screen_protector` package; iOS screenshot detection → overlay + log. Applied on route enter, removed on exit.
- **Page streaming:** viewer fetches one page at a time from 9.7 into memory (`Uint8List`), renders via `pdfx` from memory. **Never write page bytes to disk.** LRU of 5 pages in RAM.
- **Watermark:** semi-transparent diagonal overlay of buyer's `reg_no` + name painted over every page (client-side `CustomPainter`) — leaked photos identify the leaker.
- Free-tier files: normal download (9.5) to app documents dir, open with `pdfx` from file.

## 7. Push & Deeplinks

- `push_service`: request permission, get FCM token → 2.3; refresh listener re-registers.
- Foreground message → in-app banner. Tap (any state) → `router.go(message.data['deeplink'])`.
- Deeplink routes mirror backend `deeplink` values: `/orders/:id`, `/attendance/prompt`, `/chats/:id`, `/announcements/:id`, `/me/wallet`.
- Attendance prompt notification (03 §7.1): Android actionable buttons (Present/Absent/Cancelled) via `flutter_local_notifications` actions → background handler posts 8.6 directly (queued to `pending_mutations` if offline).

## 8. Payments (Razorpay checkout)

```dart
final resp = await foodApi.createOrder(cartReq);              // 4.9
_razorpay.open({
  'key': resp.payment.razorpayKeyId,
  'order_id': resp.payment.razorpayOrderId,
  'amount': resp.payment.amountPaise,
  'prefill': {'email': session.user.email, 'contact': session.user.phone},
});
// EVENT_PAYMENT_SUCCESS → POST /payments/verify (4.14) → navigate to tracker screen
// EVENT_PAYMENT_ERROR   → show retry; order auto-cancels server-side in 15 min
```

Never trust the SDK success alone — the tracker screen shows `placed` only after verify (or SSE says so via webhook path).

## 9. Router Guards

- Redirect: no session → `/login` (except onboarding routes). Session but `profile == null` → `/onboarding/profile`.
- Role-gated tabs: `merchant` role → merchant dashboard entry visible; `moderator/admin` → moderation entry. Guard routes server-side too — client checks are cosmetic.

## 10. Testing

- Unit: providers with mocked APIs (`mocktail`), HMAC QR payload golden tests against fixtures shared with the Go repo (same test vectors file `agent-assist/fixtures/gate_qr_vectors.json` — generate from Go, assert in Dart).
- Widget: onboarding flow, cart math (per-member split totals), attendance safeguard rendering.
- Integration (`integration_test`): register→OTP→profile→home happy path against a local backend seeded via `make seed`.

---

## 11. Fake API Layer (implemented, pre-M1 status)

The app currently runs **fully offline against dummy data** so frontend and backend tracks stay independent and anyone can demo without a server.

- `core/config/app_config.dart` → `USE_FAKE_API` dart-define, **default `true`**. Flip default to `false` when the Go backend is wired; keep the flag forever as the offline dev/test mode.
- `data/api/apis.dart` — abstract API surfaces (AuthApi, FoodApi, FeedApi, AcademicsApi, ServicesApi). UI/providers depend only on these. HTTP implementations must match these signatures.
- `data/fake/fake_store.dart` — single in-memory seed dataset (vendors, menus, posts, courses, attendance, mess, trips, listings…). **DEV fixture — keep after backend integration.**
- `data/fake/fake_apis.dart` — fake impls with ~350ms simulated latency; orders auto-advance placed→accepted→preparing→ready on timers so the tracker demos offline. Fake OTP: `123456`. Any login credentials accepted.
- Session persists via SharedPreferences (fake mode only — real tokens move to flutter_secure_storage at M1 per §4).

**Temporary deviations from §1–§2, to be reconciled at M1:** plain Riverpod providers instead of riverpod_annotation codegen; hand-written models instead of freezed; no drift/dio/firebase wiring yet (deps declared). These were deferred to keep the offline milestone dependency-light; the layer boundaries (UI → providers → api interfaces) already match the spec.
