# 08 — Expo frontend

User-directed stack and design revision, 2026-10-21. Applies to `mobile/`; `app/` remains the legacy Flutter implementation. Docs 00, 01, 02 and 04 still define domain/API contracts. No new backend endpoints, tables, or enums are introduced.

## Structure

- Expo, React Native, TypeScript, Expo Router: Android, iOS, responsive web preview.
- `src/app/`: routes and four-tab shell (Today, Campus, Study, Food).
- `src/ui/`: shared tokens, saved preferences, glass navigation, primitives, and responsive shell.
- `src/i18n/`: offline language catalogs and translation helper.
- `src/features/`: student screens and focused detail flows.
- `src/data/`: typed fixtures, original-repository public reference data, persistent demo state.
- `src/lib/`: pure attendance/cart/time calculations.
- UI consumes a local demo provider. AsyncStorage contains only demo data, never real credentials. Hydration precedes persistence. No API or payment requests are made in this milestone.

## Feature scope and provenance

Reference: https://github.com/shreyashsri79/VITBuddy at `3a8d45fe17c796476fc3dc8aa75e1b254d0ce06d`.
Its README and React Native frontend establish food, mess, faculty, marketplace, lost & found, and cab-sharing scope. Its mess JSON and faculty names/cabins are reused as historical reference fixtures; phone numbers and user JSON are not imported. These are not verified current campus records. Existing docs add timetable, attendance safeguards, grades, resources, event registration, community and leave drafting.

Functional local flows: dashboard shortcuts, campus search, posts/comments/votes, event registration, listing creation/sold state, details and local chat, trip creation/join/leave/cancellation, timetable/day switching, attendance logging, grade targets, resources preview, mess/caterer selection and votes, vendor/menu/cart, simulated checkout and order tracker, faculty search, lost & found reporting/resolution, leave drafting, profile editing and demo onboarding. Demo states are explicitly labeled. Campus ID is a non-scannable preview. Real identity, payment, protected materials, push, merchant and admin workflows require a separate backend-integration milestone. FFCS uses the existing community `slot_notice` shape; no invented swap endpoint.

## Visual direction

**Approved revision, 2026-10-22:** all five requested palettes are available in the Expo app. Ember (burnt orange/ivory/soft black), Cove (ivory/blue/coral), Midnight (navy/stone/crimson), Voltage (black/neon red/indigo), and Atlas (ivory/gold/navy) use independent semantic canvas, text, surface, action, event, and warning tokens. All feature screens consume the current theme. Open Appearance & language from the palette icon or Profile. Preferences persist on this device separately from demo records.

Home is an application overview: VIT Bhopal photo header, next/ongoing class and room, current/next mess meal with meal switching, attendance risks, grade targets, upcoming events, services, and active orders. Campus time uses Asia/Kolkata; no-class and missing-menu states remain available. The pass stays behind Profile. Other tabs prioritize their lists, timetable, or forms.

The floating navigation uses native Liquid Glass when supported by iOS, Expo Blur elsewhere, and solid surfaces when the user or iOS accessibility setting reduces transparency. Android blur is restricted to SDK 31+ with a BlurTargetView; older versions retain the tinted fallback. Content panels use lightly tinted surfaces, with opaque rendering when transparency is reduced. Native glass appearance requires a device check. The web implementation uses blur rather than optical refraction.

DM Sans and Space Grotesk serve English UI; the home greeting uses a restrained serif. Other languages use platform fonts for script coverage. Touch controls are at least 44px; immediate navigation avoids repeated entrance animations. Wide screens use a sidebar and two-column overview. The design studies remain archived in [`mobile/design-lab/README.md`](../mobile/design-lab/README.md); the live app is `http://localhost:8081` when the Expo server runs.

## Language support

English, Hindi, Telugu, Tamil, Odia, Bengali, Gujarati, Marathi, Kannada, Malayalam, Punjabi, Assamese, and Urdu. UI catalogs are bundled, work offline, and make no runtime translation requests. Urdu uses right-to-left layout and text direction; dates use the selected locale with the campus timezone. Preferences load before the app to avoid flashing the wrong language/theme; corrupt or unknown stored values recover to English/Ember.

`src/i18n/messages.json` records authored source strings; `catalogs.json` contains translation catalogs; `overrides.json` keeps campus-specific terminology corrections. `node scripts/extract-messages.cjs` extracts source messages after UI changes. The translation helper supports complete interpolated messages and falls back to English when missing. Names, course titles, posts, messages, menu dishes, and campus records stay as authored. Do not submit user content to translation services. Initial catalogs were machine translated during development and require native-speaker review before public release; bundled wording can be corrected without changing domain keys, filters, or API fields.

Research and implementation references:
- [Design research and applied Emil Kowalski, Impeccable, and Taste skills](../mobile/design-lab/README.md).
- [Expo SDK 58 BlurView](https://docs.expo.dev/versions/v58.0.0/sdk/blur-view/).
- [Expo Liquid Glass](https://docs.expo.dev/versions/latest/sdk/glass-effect/).
- [Expo LinearGradient](https://docs.expo.dev/versions/latest/sdk/linear-gradient/).

## Integration and traffic

Keep money in integer paise. Keep domain fields snake_case. Historical order lines contain item-name and price snapshots. Attendance follows doc 04 §8.7. Demo transactions are local only and do not assert backend transaction safety.

Future HTTP adapters must preserve `/api/v1`, error envelopes and cursor pagination; use single-flight token refresh, secure native token storage, persisted idempotency keys for checkout, server-confirmed payment capture, SSE while tracking active orders, and a 10-second fallback only when SSE fails. Use cache reads, request deduplication, cancellation and bounded pagination; never poll every dashboard widget. Do not cache paid material bytes.

100 req/s sustained is 8.64 million requests/day. 5–10k req/s bursts and effectively zero hosting cost are targets, not guarantees; the frontend cannot establish server capacity. Before launch, measure request mix, burst duration, database contention, pooled connections, NAT-aware rate limits and bandwidth using load tests against the Go/Postgres implementation. No backend scaling claims or architecture changes are made here.

## Study expansion — 2026-10-22

User-directed frontend addition. Study groups Academics/Resources/FFCS at the top level, retains Timetable/Attendance/Grades deep links, and adds a resource shelf with PYQs, Notes, and My library, plus a separate FFCS workspace.

- `src/data/papers.json` bundles **metadata only** for 566 public catalog entries from `https://passvitian.in/api/list-papers`, observed via `https://passvitian.in/papers` on 22 October 2026. Subject codes are normalized to uppercase; original titles and HTTPS source URLs are preserved. No uploads are sent to PassVitian. Opening source images needs internet; metadata search works locally. External availability and file rights remain with their source.
- Paper practice uses the actual selected paper with a timer, answer scratchpad, question navigation, self-assessed confidence and persisted completion history. It does not invent OCR output or an official answer key. Unfinished answers remain in screen memory until Finish; this is disclosed before starting.
- Notes include original, readable demo documents, free and paid examples. Demo purchases explicitly take no money and store title/price snapshots, with duplicate purchase prevention. Only original demo content is unlocked this way. Production purchase authorization and protected streaming still follow doc 04; no production paid bytes are cached.
- Local uploads accept PDF/JPEG/PNG/WebP up to 25 MB and course/title metadata. Paid note prices use integer paise, ₹10–₹5,000 per doc 01. Actual files live in IndexedDB on web or app documents on native, never in AsyncStorage. Uploads are local and not published. A failed metadata save removes the newly copied file. Native PDFs use the SDK 58 viewer/share APIs; web uses a document iframe. Device checks are still required for native viewing.
- `vitbuddy:study:v1` stores metadata, saved-resource IDs, practice results, original-demo purchase receipts, course options and timetable snapshots. Hydration precedes writes; writes are serialized and committed to UI only after storage succeeds. Storage failure does not silently erase saved data.
- FFCS implements the public theory grid observed at `https://ffcs-timetable.vercel.app/`, independently implemented in `src/lib/planner.ts`. The reference uses Bhopal A11/A12-style slots, whereas backend docs currently show A1/TA1 examples. **This is a client-only mock dictionary; it does not replace `/slots` or mutate registered courses.** Unverified lab mappings are rejected. Confirm the live university grid before registration.
- Mock planning supports manual faculty/course options, clash checks, one option per course, configurable credit limits, backtracking auto-generation for selected courses, weekly grid/agenda, named snapshot plans and versioned JSON import/export. Imports validate the entire file before changing state. Auto-generation replaces the draft only on success and is bounded at 50,000 search nodes. Seed faculty/offerings are labeled examples. Slot notices preserve the existing community flow.
- Offline planning requires no remote APIs once the app is loaded. Native bundles work offline; the web preview is not a service-worker-installed PWA and needs a connection to initially load/reload its app shell. JSON backups support offline transfer without a server.
- Existing five themes and all 13 languages apply. New interface text is bundled with the same authoring-time machine translation workflow; academic documents and user-authored content remain as written.

SDK references: [DocumentPicker](https://docs.expo.dev/versions/v58.0.0/sdk/document-picker/), [FileSystem](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/), [Sharing](https://docs.expo.dev/versions/v58.0.0/sdk/sharing/). SDK-compatible modules installed with Expo. No endpoint/table/enum is added in this expansion.

## Study and shell composition revision — 2026-10-22

User requested a less generic interface. The live app now separates navigation material from working content: a compact workspace switcher, underlined secondary tabs, an ambient canvas, and a desktop sidebar. All five palettes remain selectable; Midnight now uses dark navy content surfaces. Reduced-transparency mode removes the ambient gradient and uses solid navigation controls. Native iOS glass still requires device verification; Android workspace controls without a blur target use a solid fallback.

Resources starts with real catalog subjects. Tapping a subject filters papers; global search clears that filter. Compact paper rows expose course, exam and date, while notes use illustrated covers. Subject diagrams are original local SVG artwork. Desktop places saved/practice context beside the library; narrow screens prioritize browsing. Paper files, practice, demo purchases, bookmarks and uploads retain the existing storage and source boundaries.

FFCS puts a vertical time-axis calendar beside faculty/course choices on wide screens. Phones separate Courses and Your week into adjacent views, avoiding a long scroll between faculty choices and the calendar. Auto-build and loading a saved plan open Your week, which combines a compact interactive week with the selected day's readable agenda. Stable course colours connect calendar cells, agenda entries and course choices; labels also identify courses. Plan saving, clash checks, credit limits and JSON backups use the existing domain implementation. The home next-class block has stronger visual priority while the campus photo and meal overview remain.

Implementation: `ui/atmosphere.tsx`, `ui/workspace.tsx`, `features/study/Schedule.tsx`, with shared material/theme/shell changes. No backend contract changes. New authored text is bundled in all existing language catalogs; academic titles remain as sourced. Current visual references are in `mobile/screenshots/rethink-*.png`.

## App-wide layout revamp — 2026-10-22

User requested a full layout restructure and a fresher visual direction. This revision supersedes the earlier ambient-panel composition above; it preserves the four main routes, all five palettes, language preferences and local demo behavior.

- Shared visual system: warm paper for Ember, solid reading surfaces, 14px panel corners, fine dividing rules, larger Space Grotesk headings, restrained shadows and compact rectangular filters. Detail screens, forms, resources and the planner inherit these primitives. Working navigation uses underlined tabs; the mobile global dock retains the existing native glass/blur and reduced-transparency fallbacks.
- Shell: full-height desktop navigation with separate campus utilities and profile; a consistent compact app bar on every main phone screen. Mobile content keeps clearance beneath the floating dock and respects safe areas.
- Today: greeting beside a campus photograph, a four-action shortcut strip, a prominent class/time panel, attendance and grade summaries, a meal selector, dated event rows and a numbered campus-services grid. Desktop pairs the class column with meals/events; phones use a compact greeting/photo row and vertical content.
- Campus: divided conversation rows replace repeated feed cards. Wide screens add an event sidebar with original geometric artwork; phones prioritize the feed. Events, marketplace and cab share retain their filters and actions.
- Study: a larger workspace masthead, underlined Academics/Resources/FFCS navigation, semester summary, course-coloured timetable rails, and two-column attendance/grade panels on desktop. Attendance logging, grade calculations, library and FFCS logic are unchanged.
- Food: a prominent meal header with an existing bundled food photograph on wide screens, numbered meal panels in two columns on desktop, and a single readable menu on phones. Ordering, meal voting, caterer/day selection and leave drafting remain available.

No new runtime dependencies, backend routes, tables or domain enums. Existing bundled photographs and SVG artwork are reused. Visual verification artifacts use `mobile/screenshots/revamp-*`; native glass and device rendering still require an iOS/Android device check.


## Phone-first redesign — 2026-10-22

This iteration supersedes the paper-and-ink layout above following the user's request for better phone design. Research reviewed official [Airbnb app screens](https://news.airbnb.com/en-uk/2025-summer-release-now-you-can-airbnb-more-than-an-airbnb/), [Structured](https://structured.app/), [Partiful](https://partiful.com/), and [Things](https://culturedcode.com/things/features/). Applied principles: illustrated service categories, readable daily schedules, image-led browsing, event posters, and restrained grouping. All new vector artwork is original and bundled in the app.

- Shared system: white/light reading surfaces in Ember and Cove, DM Sans headings, compact 28px phone page titles, 20px content corners, light dividers and round filters. Dark palettes and all saved preferences remain available. Language-specific platform fonts retain script coverage.
- Phone shell: campus location, search, unread notifications, and profile at the top. The global bottom navigation reserves its own layout space and respects the safe-area inset, keeping content actions unobscured. Existing native glass/blur/accessibility fallbacks remain. Appearance is reached through Profile (or the desktop sidebar).
- Today: compact greeting/date, next class and room, attendance/grade summaries, four meal tabs, illustrated shortcuts, event posters, vendor photographs and campus utilities. No oversized greeting/photo hero. Existing India-time and meal rollover calculations remain.
- Campus: Events opens first; illustrated navigation leads to Community, Marketplace and Cab share. Each event uses a poster also shown in its detail view. Marketplace uses a genuine two-column phone grid with visible price/title/condition and save controls. Listing and ride creation sit within their relevant sections.
- Study: illustrated Academics/Resources/FFCS navigation, localized week strip, and course-coloured schedule cards. Resource browsing and the FFCS course/week workflow retain their established functions; the planner has a dedicated timetable illustration.
- Food: illustrated Mess/Pre-order/Gatepass navigation, compact caterer selector, localized week strip and meal panels, plus two-column outlet photographs. Current-meal indicators appear only on the matching day.
- Translation extraction excludes SVG paths and internal illustration keys; new UI labels are bundled in all 12 non-English catalogs. Corrected malformed Thursday translations in Urdu/Assamese and extraneous weekday punctuation in Odia during phone review. Existing names, dishes, courses and user content remain authored data.

Implementation: `ui/illustrations.tsx`, `ui/event-cover.tsx`, shared theme/primitives/shell/workspace, Home, Campus, Study, Food, the FFCS header, vendor/event details and contextual detail-page titles. Visual artifacts: `mobile/screenshots/mobile-first-*.png`. These are browser previews at phone and desktop dimensions; native device rendering still requires verification. No backend contracts, persistence formats or runtime dependencies change.

Validation for this revision: TypeScript and ESLint pass; 15 unit tests and all 21 browser scenarios pass across the student-flow, Study and preference suites. The first event run caught an SVG web warning; replacing rotation/origin props with SVG transforms removed it, and that scenario passed on rerun. Browser visual checks cover 320–390px phones, 1440px desktop, all five themes and Urdu. No native-device validation is claimed.


## Restored photographic atmosphere and liquid glass — 2026-10-22

The user explicitly rejected the minimal white treatment and repetitive cards, and requested the blurred image backdrop and liquid-glass navigation back. This direction supersedes the plain canvas and reserved white footer from the preceding phone revision.

- Following the user’s placement and sharpness corrections, the supplied VIT Bhopal lion photograph occupies only the top 320px as an unblurred backdrop, fading vertically into the solid theme canvas. It no longer fills the screen. `Atmosphere` is shared by the shell; an ambient context avoids stacking another background inside each main page. Detail pages receive the same photographic environment. Reduced transparency uses the solid theme canvas. Navigation retains its separate glass effect.
- The mobile navbar floats over the scrolling content again. Its glass material has translucent tint, a reflective edge, a soft shadow and a translucent selected-tab pill. Native supported iOS uses `GlassView`; web and supported Android use `BlurView`. Android's backdrop includes the photo and content inside `BlurTargetView`. Unsupported Android versions and reduced-transparency settings use an opaque fallback. The desktop navigation also uses the glass material.
- Scroll content includes space for the floating navbar and safe-area inset, so final controls can be scrolled clear of the dock.
- The default content group is open and divided, rather than a filled rounded card. Today's class is unboxed; attendance and grades share a divided status row; meals sit directly on the photograph. Study uses coloured timetable lines. Campus posters, product photographs and illustrations remain distinct media elements, with their metadata on the background. Community and ride introductions are open compositions.
- Secondary text in light palettes is darker for readability over the photo. All five palettes, thirteen languages, domain actions, persistence, data provenance and accessibility settings remain available. No dependency or backend/API/schema changes.

Visual previews: `mobile/screenshots/glass-return-*.png`. Browser screenshots are approximations of glass, not proof of native iOS optical rendering; native device validation remains outstanding.

Validation: all 15 unit tests and 21 browser scenarios pass for the restored design. Phone/desktop visual checks cover all five palettes and RTL. A focused browser audit confirms actual backdrop blur, removal of photo/blur in reduced-transparency mode, no horizontal overflow, and the last home action scrolling clear of the floating dock. A separate dark scrim keeps fallback glass controls legible over bright event posters; it is not applied over native Liquid Glass.

Top-backdrop placement previews: `mobile/screenshots/top-backdrop-{today,midnight,desktop}.png`. This placement refinement preserves the floating glass navigation and open content layouts.
