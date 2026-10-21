# 07 — UI/UX Architecture & Design System

Source of truth for all visual/interaction decisions in the Flutter app. Extends docs 05; where they conflict on UI structure, this doc wins.

The user requested a fresh Expo visual direction on 2026-10-21. This document remains the legacy Flutter reference; `08-expo-app-blueprint.md` defines the replacement visual system for `mobile/`.

---

## 1. Global Navigation Architecture

**Bottom navigation (global, fixed, 4 tabs)** — state preserved via indexed stack (`StatefulShellRoute.indexedStack`):

| Tab | Label | Icon | Contents |
|-----|-------|------|----------|
| 1 | Home | `home` | Dashboard (no nested tabs) |
| 2 | Social | `forum` | Announcements · Community · Buy & Sell · Cab Share |
| 3 | Academia | `school` | Timetable · Attendance · Grades · Resources · FFCS Swap |
| 4 | Hostel & Food | `restaurant` | Mess Menu · Pre-Order · Gatepass |

**Nested navigation (top)** — inside Social/Academia/Hostel: `TabBar` directly below the app bar, sliding `UnderlineTabIndicator` (Groww-style: 3px rounded underline in primary color, label bold when selected, unselected = muted). Swipe between nested tabs supported (`TabBarView` default physics). 5+ tabs → `isScrollable: true`.

**Pushed routes (above the shell):** full-screen flows that must escape tabs — Campus ID (gate QR), Cart, Order Tracker, Order History, Post Detail, New Post, Faculty Hub, Lost & Found, vendor menu (modal sheet, not route). Onboarding stack (login/register/OTP/profile) replaces the shell entirely.

**Homeless features → placement (completing the map):**
- Faculty Hub, Lost & Found, My Orders, Campus ID → Home quick-access grid + pushable routes.
- Attendance → own Academia tab (not crammed into Grades).
- Grades tab = marks/target calculator + CGPA/what-if in one scroll.
- Profile, theme switcher, sign-out → profile sheet from Home header avatar.
- Wallet, chat, merchant screens → arrive with backend milestones; wallet goes in profile sheet, chat pushes from listings.

## 2. Component Design Specs

### A. Home (Dashboard)
Order top→bottom:
1. **Header**: greeting + first name left; right — theme toggle icon and avatar. Avatar opens **profile bottom sheet** (name, reg no, hostel/room, theme switch row, sign out). Theme change animates via `MaterialApp.themeAnimationCurve/Duration` cross-fade.
2. **Announcements carousel**: horizontal `PageView` (viewportFraction ~0.92) of top-3 recent announcements; "Featured" badge on high-priority (official/festival); page dots.
3. **Campus ID card**: mini live QR + reg no, tap → full-screen QR.
4. **Active order chip** (conditional): vendor, short code, live status; tap → tracker.
5. **The "Pulse" widget (Mess)**: dynamic card showing current meal by campus clock — 🟢 "Live now · Lunch" during a window, ⚪ "Next: Snacks · 4:30 PM" between windows. Windows: Breakfast 07:30–09:00, Lunch 12:00–14:00, Snacks 16:30–18:00, Dinner 19:00–21:00 (constants in `MessClock` service). Shows that meal's items; tap → Mess tab.
6. **Today's classes** (compact list, tap → Timetable).
7. **Quick access grid**: Faculty Hub · Lost & Found · My Orders · Campus ID.

### B. Social tab
Top tabs: **Announcements | Community | Buy & Sell | Cab Share**
- Announcements: category filter chips + card list; free-register / external-pay action cards.
- Community: Reddit-style feed — author (name + reg no), body preview, upvote/downvote with count, comment count; tap → threaded detail. FAB to compose.
- Buy & Sell: category chips + listing cards (emoji art placeholder, price prominent, expiry countdown).
- Cab Share: list of trips; **tap opens detail bottom sheet** (destination, date/time, seats, notes, creator, Join button).

### C. Academia tab
Top tabs: **Timetable | Attendance | Grades | Resources | FFCS Swap** (scrollable)
- Timetable: day selector (Mon–Fri segmented) + time-ordered class cards, left color bar per course.
- Attendance: per-course cards, % ring/bar colored green/red at 75%, can-skip / must-attend line, quick +Present/+Absent.
- Grades: per-course marks expandables with grade-target chips; CGPA hero card + what-if sliders below.
- Resources: course-code grouped material cards (title, category badge Notes/PYQ/Lab, faculty tag, uploader name+reg no, score, FREE / price chip). Paid tap → "arrives with backend" notice for now.
- FFCS Swap: **two-column Have → Want** cards (slot chips with arrow), course code, poster, Contact button; FAB to post a swap.

### D. Hostel & Food tab
Top tabs: **Mess Menu | Pre-Order | Gatepass**
- Mess Menu: Pulse-style highlight of current/next meal on top, then all 4 meals with items as chips + 👍/👎 quality votes.
- Pre-Order: **2-column vendor grid** (emoji art, name, open/closed pill, queue + prep time). Tap → **modal bottom sheet** (DraggableScrollableSheet ~85%) with category-sectioned menu, qty steppers, **sticky "View cart · ₹total" button** pinned bottom. Cart → checkout → tracker are pushed routes.
- Gatepass: reason generator form (category, destination, date range) → formal paragraph card with copy; leave timeline log arrives with backend.

## 3. Design System Constants (`lib/core/theme/design.dart`)

| Property | Spec |
|----------|------|
| Primary color | `0xFF2A5CFF` brand blue (seed for both schemes) |
| Radius | 16 cards/sheets · 8 buttons/inputs · 24 modal top corners |
| Spacing | 16 page edges · 12 component inner · 8 tight |
| Shadow | `BoxShadow(blurRadius: 10, offset: (0,2), color: black12)` light only; dark uses surface tint, no shadow |
| Animation | `Curves.easeOutCubic`, 300 ms — everywhere (tabs, theme, scale, sheets) |
| Type scale | Material 3 defaults; titles `w600`; no custom fonts v1 |
| Dark mode | Full parity, persisted (`ThemeMode` in prefs), default = system |

## 4. Interaction Patterns

- **Swipe** horizontally between nested tabs.
- **Micro-interactions**: upvote/downvote scale-pop (1.0→1.25→1.0, 300ms easeOutCubic) + `HapticFeedback.lightImpact`; Join/Register/Add-to-cart `mediumImpact`; press-down scale 0.97 on interactive cards.
- **Empty states**: minimal animated illustration (pulsing icon in tonal circle — pure Flutter, no Lottie dep v1; swap to Lottie assets later without API change), one-line message, optional action.
- **Loading**: centered progress for first load; pull-to-refresh on all feeds.
- **Errors**: cloud-off icon + retry button; snackbars for action failures.

## 5. Implementation Map (agents follow this order)

1. `core/theme/design.dart` — constants above. `core/theme/theme_data.dart` — light/dark `ColorScheme.fromSeed(0xFF2A5CFF)`; `themeModeProvider` persisted in prefs.
2. Shell: 4-branch `StatefulShellRoute.indexedStack` + `NavigationBar`.
3. `core/widgets/nested_tabs.dart` — reusable `NestedTabScaffold` (app bar + Groww underline `TabBar` + `TabBarView`) via `DefaultTabController`.
4. `core/utils/mess_clock.dart` — meal-window service driving the Pulse widget.
5. Feature tab bodies embed into the three shells; screens that push keep own Scaffold.
6. Micro-interaction widgets: `VoteButton` (scale+haptic), `PressableCard`, `AnimatedEmptyState`.

Hard rule: no screen defines its own colors, radii, paddings, durations — import from `design.dart`. New UI must reuse `NestedTabScaffold`, `VoteButton`, `PressableCard`, `AnimatedEmptyState` instead of re-implementing.
