# 06 — Build Order (Implementation Milestones)

Sequential. Each milestone ends runnable and tested. Do not start a milestone before the previous one's exit criteria pass. Backend and Flutter tracks per milestone can run in parallel once M1 is done (Flutter codes against the spec, not against a finished server — contracts are frozen in 04).

## M0 — Skeletons (1 sprint)
- Backend: repo layout (03 §1), config, Makefile, docker-compose (postgres + minio + mailhog), migrations `000001`–`000002`, `WithTx`, `apperr`, `respond`, router with health check `GET /healthz`.
- Flutter: project layout (05 §1), theme, router shell, dio + interceptors, drift setup, freezed pipeline.
- Exit: `make run` serves healthz; `flutter run` shows shell; CI runs `go test` + `flutter analyze`.

## M1 — Auth & Identity (core, everything depends on it)
- Endpoints 1.1–1.8, 2.1–2.7, 3.1. Migrations complete for §2. Middleware chain, banned-set, rate limiter, JWT, refresh rotation + reuse detection.
- Gate credential provisioning + `POST /scan/gate` + offline QR feature in Flutter (05 §5). Shared HMAC test vectors generated.
- Onboarding screens: register → OTP → profile → home with working gate QR.
- Exit: 02 §7 auth decision table fully covered by tests; QR validates via scan endpoint with airplane-moded phone.

## M2 — Food Ordering + Payments (highest-value, hardest — do while energy is high)
- Migrations `000003`. Endpoints §4, §5, 12.1. Order state machine, group carts, Razorpay orders + verify + webhook, refunds, order tokens, SSE broker, outbox dispatcher + FCM, jobs: ExpirePendingOrders, AbandonStaleGroupCarts, RecomputeVendorPrepTime.
- Flutter: vendor list/menu, solo cart, group cart join-code flow, Razorpay checkout, live tracker (SSE + fallback), pickup QR, merchant queue + scanner + availability toggle screens.
- Exit: full money path on Razorpay test mode — place, pay, webhook capture, merchant transitions, ready push received, scan completes; cancel path refunds; webhook replay is idempotent.

## M3 — Academics
- Migration `000006` (timetable/attendance/marks half) + slot seed data. Endpoints §8. AttendancePrompts job with actionable notifications.
- Flutter: timetable grid, course add with clash detection, attendance one-tap + safeguard card, marks + target calculator, CGPA what-if. Offline write-queue for attendance/marks.
- Exit: safeguard formulas match hand-computed cases; prompt notification fires ≤2 min after slot end; offline attendance sync verified.

## M4 — Announcements + Community
- Migrations `000004`–`000005` incl. vote/count triggers. Endpoints §6, §7, 7.9 votes. Club role provisioning (11.13–11.14).
- Flutter: announcement feed with category tabs + register/external-pay cards; community feed with type/slot/course filters, post/comment/vote, project recruiter form.
- Exit: free-event registration exports CSV; vote score triggers correct under concurrent votes (test with 50 parallel goroutines).

## M5 — Materials Vault + Wallet
- Materials half of `000006`. Endpoints §9. Purchase payment purpose in webhook, wallet ledger, payouts, private-bucket presign, sandbox page-stream endpoint.
- Flutter: vault browse, upload, purchase flow, secure viewer (FLAG_SECURE + watermark + in-memory pages), wallet screen, payout request.
- Exit: buy on test mode → seller wallet credited exactly `price - 10%`; ledger sum == balance under concurrent purchases; screenshot blocked on Android viewer; payout debit-at-request verified.

## M6 — Campus Services
- Migration `000007`. Endpoints §10. Chat push, ExpireListings job, EventReminders job.
- Flutter: faculty hub, mess menu with votes, cab trips, marketplace + 7-day extend, chat, lost & found.
- Exit: listing auto-expires with notification; chat message pushes to other party; trip full/cancel notifications work.

## M7 — Governance + Admin + Hardening
- Migration `000008`. Endpoints §11. Leave templates, moderation queue, bans (immediate via banned-set), admin vendor/user/role/payout panels (Flutter admin section or minimal web later — v1: in-app admin screens).
- Hardening pass: PurgeExpired job, load test order placement (target: 200 concurrent placements no deadlock), pen-check auth matrix, slog audit for secret leakage, backup/restore drill.
- Exit: moderation hide reflects in feeds instantly; ban locks account ≤30s; leave stats aggregate returns sane numbers.

## M8 — Launch
- Staging with real university SMTP + Razorpay live keys, FCM prod, Play Store internal track / TestFlight. Seed vendors + clubs + slot dictionary. Beta cohort one hostel block. Monitor: outbox lag, webhook failures, p95 latency.

---

**Standing rules for the implementing model:**
1. Contract source of truth: 04. Schema source of truth: 01. Conflict → 01/04 win over your judgment; flag the conflict in a comment, don't improvise.
2. Every money or state mutation: transaction + `FOR UPDATE` + idempotency per 03. No exceptions.
3. Snapshots over joins for history (01 §11.4).
4. Add endpoint/table/enum → update the doc in the same commit.
5. When stuck between two designs, pick the one already used elsewhere in this spec.
