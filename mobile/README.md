# VITBuddy · Expo

An Expo / React Native student app for VIT Bhopal, with a sharp VIT Bhopal photo backdrop at the top, floating glass navigation, illustrated campus services, five saved themes, and thirteen interface languages.

**Open the app at http://localhost:8081 after starting the server.** Use **Profile → Appearance & language** to switch between Ember, Cove, Midnight, Voltage, and Atlas. Language options include English, Hindi, Telugu, Tamil, Odia, Bengali, Gujarati, Marathi, Kannada, Malayalam, Punjabi, Assamese, and Urdu. Theme and language persist on this device. Reduced transparency is available in Appearance; Urdu uses right-to-left layout.

The approved palette prototypes remain at http://localhost:8083/?palettes=1 when `npm run design:preview` runs. See [the design studies and research](design-lab/README.md).

The existing Flutter app and Go backend remain in `../app` and `../backend`. The stack change is recorded in [the Expo blueprint](../agent-assist/08-expo-app-blueprint.md).

## Run

Node 22 LTS and npm are recommended.

Expo is pinned to `57.0.31` in the manifest and lockfile. Keep SDK 57 unless the user explicitly requests a version change; use `npm ci` to reproduce the locked dependencies.

```bash
cd mobile
npm ci
npm run web        # browser preview
npm start          # Expo development server
npm run android    # open a configured Android device/emulator
npm run ios        # open an iOS simulator on macOS
```

This project uses Expo SDK 57 to match Expo Go 57.0.9. Run `npm start` and scan the QR in Expo Go on the same Wi-Fi. Signup is a local mock with prefilled details and code `123456`; no real account is created. This preview needs no Android SDK download, native compilation or EAS account. Real Google sign-in requires a future native development build; see the authentication setup guide.

The exported web client is a single-page app. `npm run preview` includes the fallback needed for direct links and refreshes; configure the same `/index.html` fallback on any static host.

No backend, environment variables, API keys, payments account, or email service is needed. The app opens directly into the demo. The profile screen includes an onboarding preview; its demonstration code is `123456`, and it never sends email or creates an account.

## Explore

- **Today:** next class with time/room, current/next mess meal and meal switching for hostelers, attendance risks, grade targets, upcoming events, shortcuts and campus menu discovery. Campus pass is accessible from Profile.
- **Campus:** searchable community posts, votes, saved posts, composer, replies, event registration, marketplace categories/saved finds, listing creation and sold state, item details, local chat preview, cab trip creation/join/leave/cancellation.
- **Study:** weekly timetable, daily attendance upserts and 75% safeguards, grade targets, CGPA what-if, 566 searchable PYQs, paper practice and history, free/paid demo notes, local PDF/image uploads, saved resources, offline FFCS planning, faculty options, clash checks, auto-build, named plans, JSON backups and slot notices.
- **Food:** campus menus, dietary labels, availability and prices, plus a universal planning cart with quantities and subtotals grouped by shop. The cart persists locally and helps students order in person; app ordering/payment remains unavailable. Hostelers also see seven-day historical mess menus, caterer selection and meal votes. Gatepass has been removed from Food.
- **Residence in the mock preview:** choose Hosteler or Day scholar during signup or in Profile. Day scholars skip hostel/room fields and see no mess content on Today or Food. The selection persists locally; older saved profiles default to Hosteler. Connected Google profile support still follows the existing hostel-based API contract.
- **Campus services:** searchable faculty names/cabins, lost & found reporting/resolution, global search, local notifications, profile editing, saved activity counts, onboarding preview, demo reset.

Local edits survive app/browser restarts using AsyncStorage. Reset campus demo records from **Profile → Reset local demo**. The Study library and FFCS plans are stored separately and remain on the device. Food ordering and simulated kitchen updates are disabled. Old order records remain stored, but order-submission controls and notifications are hidden; the cart is an editable planning list.

## Honest demo boundaries

Payments, real authentication, gate/pickup QR credentials, protected material downloads, push/SSE, live messaging, publishing uploads to other students, group carts, merchant and admin tools are not integrated. Full course/marks editing and role-specific back-office screens are outside this student demo. Sample chat messages stay local; no other user receives them. Campus ID uses a non-scannable symbol. Original demo notes can be unlocked with a clearly labeled, no-charge demo purchase. Production material payments and protected streams are not connected.

This is a frontend milestone, not a production launch or a completed replacement backend. It makes no capacity or zero-hosting-cost guarantee. The 100 req/s normal and 5–10k req/s burst targets need measured backend load tests. See the blueprint for integration conventions and the traffic assumptions to validate.

## Validation

Restored photo/glass design verified locally on 2026-10-22: TypeScript, ESLint, 15 unit tests and 21 browser scenarios pass. Visual checks cover the main screens, detail flows, all five palettes, 320–390px phones, Urdu, and 1440px desktop, with clean browser consoles and no horizontal page overflow. Native runtime/device testing remains outstanding.

```bash
npm run typecheck
npm run lint
npm test
npx expo-doctor
npm run export                  # production web export in dist/
npm run preview                 # serve dist/ at http://localhost:8082
npx expo export --platform all  # Android, iOS, and web bundles
npx playwright install chromium
npm run test:e2e
```

If using an existing Chrome installation:

```bash
PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/google-chrome npm run test:e2e
# Or validate an already-running production preview:
PREVIEW_URL=http://localhost:8082 PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/google-chrome npm run test:e2e
```

- Unit tests also cover FFCS slot validation, clashes, credit limits, backtracking and JSON backup validation.
- Unit tests cover palette contrast, offline catalog completeness and placeholder integrity, translation fallback, and paise math, attendance boundary properties, India-time meal rollover, grade targets, attendance replacement, multi-shop cart quantities/grouping and disabled checkout, legacy residence hydration, decimal price parsing and ownership guards.
- Study browser checks cover PYQ search/bookmarks/practice history, demo note purchases, persisted image/PDF uploads, FFCS clash rejection, auto-build, save/import/export, offline planning, subject filtering, phone course/week navigation, and phone layouts.
- Browser tests cover all five themes, all thirteen languages, saved/corrupt preferences, reduced transparency, and registrations/reload, checkout/tracking/pickup, attendance/replies, mobile navigation/trips/faculty search, onboarding validation, marketplace creation/sold state, trip creation/cancellation and lost-item reporting/resolution.
- Native bundle generation does not substitute for device testing. iOS/Android runtime behavior still needs a physical device or emulator pass.


## Translation maintenance

Catalogs are bundled in `src/i18n/`; there are no runtime translation requests. Interface text changes language, while names, posts, messages, menu items, and campus records stay as written. Run `node scripts/extract-messages.cjs` after changing UI copy, then update the corresponding catalogs. Campus-specific wording corrections belong in `src/i18n/overrides.json`. Interpolation markers such as `{{0}}` must remain intact. Missing messages fall back to English. Initial translations are machine-generated and need native-speaker review before public release.

Native glass is available only on supported iOS versions/devices. Expo Blur provides the web/Android fallback, and reduced transparency uses solid surfaces. Native bundle checks do not verify device-specific glass rendering.

## Structure

```text
src/app/          Expo Router routes, tab shell, onboarding, detail entry
src/ui/           design tokens, saved preferences, glass shell, accessible primitives, SVG art
src/features/     student screens and domain-specific detail flows
src/data/         typed fixtures, pure demo reducer, persistence provider
src/i18n/         bundled language catalogs and translation helper
src/lib/          money, attendance, grades, campus clock and unit tests
e2e/              browser interaction tests
assets/           original app mark, local photographs
screenshots/      desktop and phone previews
```

UI consumes local providers. Paper metadata is bundled; opening an external PYQ image accesses its original public source. The existing `/api/v1` contracts and database schema remain unchanged. Future server adapters must preserve secure token storage, single-flight refresh, opaque pagination, payment idempotency and server-confirmed capture.

## Sources and design references

Feature scope and historical mess/faculty data: [original VITBuddy repository](https://github.com/shreyashsri79/VITBuddy), commit `3a8d45fe17c796476fc3dc8aa75e1b254d0ce06d`. Imported faculty records contain only names and cabins; no phone numbers or user-profile data were imported. Menus and cabins are historical, not verified current records. Other people, events, vendors, products and academic records are illustrative fixtures.

Design research: [Are.na](https://www.are.na/), [Nothing’s software design brief](https://nothing.tech/pages/software-submission), and [Read.cv interface examples](https://nicelydone.club/apps/readcv). The layout, brand mark, and event artwork are original to this frontend. The current design follows the [approved palette studies](design-lab/README.md).

Photographs are bundled locally for offline demo use; their source URLs are listed in [asset sources](assets/SOURCES.md). Fonts are bundled from the DM Sans and Space Grotesk Google Fonts packages under their included open-font licenses.

![Desktop preview](screenshots/top-backdrop-desktop.png)

![Phone preview](screenshots/top-backdrop-today.png)

## Study library and FFCS

Open [Resources](http://localhost:8081/study?tab=Resources) or [FFCS](http://localhost:8081/study?tab=FFCS).

PYQ metadata comes from [PassVitian’s public papers catalog](https://passvitian.in/papers), snapshot 22 October 2026. Original files are linked, not mirrored; they need internet. Paper practice is self-assessed, with a timer, answer scratchpad and saved review; unfinished work stays in screen memory until Finish. There is no generated or official answer key.

Uploads accept PDF/JPEG/PNG/WebP up to 25 MB. Files stay in IndexedDB on web and the app’s documents directory on native; metadata uses AsyncStorage. Clearing browser/app storage removes the local library. Native file picking and PDF sharing use SDK 57 APIs. Native PDF opening uses the system sharing sheet; device verification remains necessary.

Mock FFCS uses the public Bhopal theory grid from [FFCS Timetable](https://ffcs-timetable.vercel.app/). Sample faculty and course options are illustrative. Add actual offerings, select one option per course or auto-build, and compare saved copies. The grid uses A11/A12-style slots; unverified lab slots are rejected. Plans never change registered courses or connect to VTOP. Export a JSON backup before clearing app storage; imports validate the complete plan before saving it.

Once loaded, planning and saved notes work without network access. The web preview needs connectivity to load/reload its app shell; it is not an installed offline PWA. Native bundles have no such web-shell dependency. External paper images still need internet.

Study previews: [phone subjects and papers](screenshots/rethink-resources-phone.png) · [notes covers](screenshots/rethink-notes-phone.png) · [desktop library](screenshots/rethink-resources-desktop.png) · [desktop FFCS planner](screenshots/rethink-ffcs-desktop.png).

Study uses illustrated workspace navigation, subject-based paper browsing, illustrated note covers, and a colour-coded calendar beside the FFCS course shortlist on desktop. On phones, Courses and Your week are adjacent views; auto-build opens the compact week and daily agenda. Midnight and Voltage use dark content surfaces; all five palettes and reduced-transparency preferences remain available. The older paper-style Study screenshots are historical.

## October 22 phone redesign

The current app uses compact DM Sans typography, original illustrated categories, a localized week strip, colourful course cards, event posters, and two-column marketplace/vendor browsing. Today brings classes, attendance and meals into the first screen. Bottom navigation reserves its own space; search, notifications and profile sit in the header. Five palettes and thirteen languages remain available.

Phone design research: [Airbnb](https://news.airbnb.com/en-uk/2025-summer-release-now-you-can-airbnb-more-than-an-airbnb/), [Structured](https://structured.app/), [Partiful](https://partiful.com/) and [Things](https://culturedcode.com/things/features/). References informed hierarchy, category navigation and browsing; the app artwork is original.

Current previews: [Today](screenshots/top-backdrop-today.png) · [Campus](screenshots/mobile-first-campus.png) · [Study](screenshots/mobile-first-study.png) · [Food](screenshots/mobile-first-food.png) · [Marketplace](screenshots/mobile-first-market.png) · [Desktop](screenshots/top-backdrop-desktop.png). The `revamp-*` and `rethink-*` images are previous iterations.

## Restored photo and glass direction

The current visual direction places the supplied VIT Bhopal photo behind the top 320px, fading into the page below and floats the glass navbar over the content. Native Liquid Glass remains enabled on supported iOS; other supported platforms use blur with reflective edges and translucent selection. Reduced transparency produces solid navigation and canvas.

Classes, attendance, meals and timetable entries now use open compositions and dividing lines instead of repeated rounded cards. Posters, photography and illustrations supply the visual identity. The desktop sidebar uses the same glass material. Content can scroll clear of the floating dock.

Current previews: [Today](screenshots/top-backdrop-today.png) · [Midnight](screenshots/top-backdrop-midnight.png) · [Desktop](screenshots/top-backdrop-desktop.png). The `mobile-first-*` images document the superseded plain-canvas iteration.

The focused glass audit verifies CSS backdrop blur in the web preview, opaque reduced-transparency behavior, and clearance for the last scrollable action beneath the floating navbar. Native iOS optical rendering still requires a device check.


Image import: open **Study → FFCS → Scan timetable image**, choose a screenshot/photo with course names and slot codes, optionally rotate/crop, and tap **Read timetable**. Review/edit every row, fill missing credits, then confirm and use the timetable. The previous draft is backed up in Saved plans. Recognition runs locally using a bundled 10.4 MB OCR asset in an iframe/WebView; no screenshot is uploaded and no native build is needed for the SDK 57 Expo Go preview. First loading the app/asset still needs the preview connection. Explicit theory slots are supported; lab mappings and arbitrary calendar layouts need manual review. Build the asset with `npm run build:ocr`; model provenance and license notices are in `assets/SOURCES.md`.

For difficult timetable images, choose **Gemini AI**, crop out personal details and press **Send to Gemini**. This explicitly uploads the crop through VITBuddy to Google; free-tier data-use terms apply. Check all returned courses before saving. **On this device** keeps OCR local.

The optional Gemini key belongs only in ignored `backend/.env` as `CC_GEMINI_API_KEY`; never place it in an `EXPO_PUBLIC_` variable. `CC_GEMINI_MODEL` selects the model (default `gemini-3.1-flash-lite`). Local mock signup uses a disposable server `CC_TIMETABLE_SCAN_DEV_TOKEN` and matching mobile `EXPO_PUBLIC_TIMETABLE_SCAN_TOKEN`, plus `EXPO_PUBLIC_TIMETABLE_SCAN_URL=http://<computer-LAN-IP>/api/v1`. This capability is only for the LAN development preview; production requires the authenticated endpoint and HTTPS. Restart the backend after changing its key/configuration. Google quota/model availability depends on the project; billing is not enabled automatically.

Gemini browser checks use a configured development preview (the default production-transform test fixture intentionally disables cloud demo access): `PREVIEW_URL=http://localhost:8087 PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/google-chrome npx playwright test e2e/gemini-scan.spec.ts --workers=1`. Proxy responses are mocked; these checks do not consume Gemini quota. Backend provider/validation checks: `go test -race ./internal/academics` from `backend/`.
