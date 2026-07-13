# VITBuddy — Flutter app

Runs **fully offline** against dummy data (no backend needed).

## Run

```bash
flutter pub get
flutter run                 # device/emulator
flutter run -d chrome       # browser
```

Offline demo mode is the default (`USE_FAKE_API=true`). Sign in with **any email/password**; registration OTP is **123456**.

Once the Go backend exists:

```bash
flutter run --dart-define=USE_FAKE_API=false --dart-define=API_BASE_URL=http://10.0.2.2:8080/api/v1
```

## What works offline

4-tab navigation (Home · Social · Academia · Hostel & Food) with nested swipeable top tabs, light/dark theme toggle (persisted), design system per `../agent-assist/07-ui-design-system.md`.

- Onboarding: login / register / OTP / profile setup (fake auth)
- Home: announcements carousel with Featured badges, rotating offline gate QR (real HMAC), mess "Pulse" widget (live/next meal by clock), active order chip, today's classes, quick access (Faculty, Lost & Found, Orders, Campus ID), profile sheet with theme switch
- Social: Announcements (filters, free-event register, external-pay card) · Community (votes with scale-pop + haptics, comments, composer) · Buy & Sell · Cab Share (detail bottom sheet + join)
- Academia: Timetable (day selector) · Attendance (75% safeguard math, one-tap log) · Grades (marks + grade targets + CGPA what-if) · Resources (free/paid materials by course) · FFCS Swap (Have→Want cards + post swap)
- Hostel & Food: Mess menu with quality votes · Pre-Order (vendor grid → modal menu sheet → sticky cart → checkout → live tracker with pickup QR) · Gatepass reason generator

## Test

```bash
flutter analyze && flutter test
```

Spec: `../agent-assist/` (see `05-flutter-app-blueprint.md` §11 for the fake-layer contract).
