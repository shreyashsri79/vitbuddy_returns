# VITBuddy — Liquid glass design studies

**Approved and integrated, 2026-10-22:** the user selected all five palettes as changeable themes. The Expo app now applies them across its student screens, with saved language/theme settings. Run `npm run web` from `mobile/` and open http://localhost:8081. Sections below record the earlier design comparison.

## Revision 05 — Five user-selected palette combinations

2026-10-22. Open **http://localhost:8083/?palettes=1**. Select A–E to inspect one option, or Compare all. The five requested palettes replace revision 04’s exploratory colors; the original four material studies remain at `/`.

| Option | Name | Requested colors | Application |
| --- | --- | --- | --- |
| A | Ember | Burnt orange, warm ivory, soft black | Ivory surfaces, orange selections, black text |
| B | Cove | Warm ivory, deep blue, coral orange | Ivory surfaces, blue navigation, coral next-class and event accents |
| C | Midnight | Midnight navy, warm stone grey, crimson red | Navy canvas, stone cards, crimson controls |
| D | Voltage | Deep black, neon red, indigo | Black canvas, dark cards, neon selections, indigo event dates |
| E | Atlas | Ivory, gold, deep atlas navy | Ivory surfaces, navy controls, gold next-class and event accents |

Append `&direction=a`, `b`, `c`, `d`, or `e` for a single palette. The campus photo, content hierarchy, meal controls, navigation and scenarios are shared. Attendance risk remains explicitly labeled, with separate warning tokens. This is a **preview for the user's choice**, not an approved production theme or a saved Expo preference. No native APIs, backend contracts or dependencies changed.

### Applied design skills

Read from the official repositories in temporary checkouts, without installing global skills:

- [Emil Kowalski — emil-design-eng](https://github.com/emilkowalski/skills/tree/main/skills/emil-design-eng), revision `2d22863`: immediate frequent navigation, 160ms press feedback, brief pointer-opened sheets, no keyboard-triggered sheet animation, reduced motion.
- [Impeccable](https://github.com/pbakaus/impeccable), revision `1820a1e`: Operate mode, `colorize` guidance and craft floor; semantic color roles, contrast, responsive inspection. Context and mechanical detector were run.
- [Taste](https://github.com/Leonxlnx/taste-skill/tree/main/skills/taste-skill), revision `6010f91`: app-screen guidance; accent-ladder reference, seed `221026`, keeping palette/type. The user's requested glass, navy, ivory/orange and indigo take precedence over Taste's contrary aesthetic defaults. This reference informs restrained accent placement, not a replacement desktop shell.

The screen answers “What do I need to know about my campus day?” Its recognizable elements are the supplied VIT Bhopal photograph, timetable slots/rooms and the actual historical Mayuri menu fixture. Next class leads, followed by mess, attendance/grade summaries and upcoming events. Data remains the labeled demo Wednesday described in revision 02; it must be replaced with authenticated/current records at integration.

| Before | After | Why |
| --- | --- | --- |
| Four exploratory palettes | Five explicitly requested combinations | Makes the user's choices directly comparable |
| Shared foreground/accent assumptions | Separate canvas, surface, action, signal, warning and event tokens | Keeps light cards on navy and neon controls readable |
| Small dashboard metadata | Larger labels and phone touch targets | Improves scanability and interaction |
| Every sheet opening animated | Pointer-only entrance; keyboard and reduced motion are immediate | Keeps repeated use responsive |

### Verification and limitations

Browser checks cover all five palettes: meal switching and preservation across tabs, four destinations, detail sheets and Escape, empty-day/unavailable-menu scenarios, filter E and reload, reduced transparency, reduced motion, keyboard opening and horizontal overflow at 320/390/768px. Seven solid-text token pairs per palette exceed 4.5:1; this does not assert contrast on every translucent/photo pixel. Phone and comparison screenshots were visually inspected. Lint and TypeScript checks passed.

The Impeccable detector's remaining side-border warning belongs to archived original option D, outside the new palette mode. Taste's static scanner also sees archived gradient treatments; the selected photo scrim and floating glass dock are explicit user requirements. The browser audit allows button effects and device-frame shadow because they represent the requested floating navigation and comparison frame, not resting content cards. The comparison board's large heading is presentation chrome, not an app-screen h1. The final Taste browser audit reported zero failures with those two explicit allowances. Remaining warnings concern the board heading size, compact secondary metadata, and a border-color detector that treats translucent navy borders as opaque; rendered borders were visually checked. These are browser approximations of glass, not native optical refraction.

Screenshots: `screenshots/five-palettes.png`, `screenshots/midnight-mobile.png`.

## Revision 04 — Earlier campus color exploration (superseded)

The earlier four-palette experiments were superseded by revision 05’s explicit user palette list. They were not approved production themes.

## Revision 03 — VIT Bhopal photo in option C

On 2026-10-22 the user requested a VIT Bhopal background for the third option and supplied [this Google image-share link](https://share.google/W1p4gv5SvV9hkWDqU). It resolves to the golden winged-lion photograph used by [VIT Bhopal's official YouTube channel](https://www.youtube.com/c/vitbhopalofficial). Option C now uses that image locally, with a CSS crop and dark gradient preserving text contrast. The dashboard hierarchy and the other three options are unchanged. This is a background preference, not yet selection of a final app theme.

## Revision 02 — Application overview first

The user's follow-up clarified the job of the homepage: a glimpse of mess food, personal classes, upcoming events and dashboards. Revision 02 replaces the four hero-led compositions with **one shared application hierarchy** in four visual treatments. The previous art-direction notes below are research history, not approval of a theme.

- Compact greeting, campus search and profile/pass access.
- Next class with time, room, slot and the following class; timetable drill-down.
- Today's mess with breakfast/lunch/snacks/dinner switching, caterer, dishes and serving window.
- Attendance risk and grade-target summaries. DBMS uses the existing fixture's 18/25 attendance: three additional attended classes reach 21/28, exactly 75%.
- Two upcoming events with dates, club and detail access; Campus is restored as the fourth dock destination alongside Today, Study and Food.
- Campus essentials below the overview: marketplace, cab share, resources and faculty.

The review controls simulate a regular day, a day with no personal classes, and an unavailable menu. Meal selection persists across tab navigation within each phone until reload. Every design uses the same sample Wednesday, 21 October 2026, at 10:41. Classes, course counts, rooms and faculty follow `src/data/fixtures.ts`; Mayuri boys' Wednesday meals follow the historical `src/data/mess.json`. Menu transcription is retained as historical reference, not verified current food information. Event dates apply the fixture offsets to the sample day. These are browser prototypes, not live university records.

The four variants now differ in material, accent and header treatment while keeping the application tasks comparable. Large pass cards, decorative countdowns and full-screen photography no longer consume the dashboard. A visual theme remains unselected.

2026-10-21. The user rejected the initial campus-journal UI and requested substantial design research, several alternatives, and a choice before implementation. These original browser studies record the early alternatives. They are archived; the current Expo implementation and subsequent revisions are documented below.

## Preview

From `mobile/`:

```sh
npm run design:preview
```

Open http://localhost:8083. Choose a direction to enlarge it, switch the Today / Study / Food dock, open detail sheets, or compare reduced transparency. Individual links use `?direction=a`, `b`, `c`, or `d`. The page does not submit a preference; reply in the conversation with the chosen direction or combination.

The standalone HTML/CSS/JS lives here to avoid installing speculative native dependencies before the user chooses a design. Fonts and illustrative photos are local. No network connection, account, API, payment, or tracking service is required after the page loads. Sample class times, attendance and prices illustrate visual hierarchy; they are not current university data.

## Four original directions

| Direction          | Composition and material                                                                                                       | Why choose it                                                                                 | Tradeoff                                                                                                          |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **A — Luma**       | Pearl, blue and apricot ambient light; generous typography; next-class panel; floating glass navigation and shortcut controls. | A calm everyday utility that makes classes, attendance and food easy to scan.                 | The most familiar direction; needs precise motion and original icon detail to feel distinctive.                   |
| **B — Afterhours** | Graphite and olive, citrus emphasis, a sculptural class countdown, purple event typography, smoked-glass dock.                 | Strong visual character for campus events and late-night use.                                 | Requires a carefully designed light counterpart; large countdown cannot displace urgent information.              |
| **C — Fieldwork**  | Photography fills the top canvas; editorial serif headline; forest-green agenda; transparent controls above media.             | The most social and atmospheric treatment; lets actual campus photography establish identity. | Depends on good licensed campus photos and deliberate text contrast. The study's forest is illustrative, not VIT. |
| **D — Current**    | Cobalt masthead, translucent student pass with original concentric artwork, compact weekly calendar, crisp white agenda.       | A recognizable VITBuddy identity with practical everyday information.                         | Strong blue must stay concentrated in the identity layer to avoid fatigue across long forms.                      |

Recommendation: **D's identity with A's restraint on information-heavy screens**. This is a design judgment, not a user decision. Keep all existing feature flows when translating the chosen direction into Expo.

## Research and application

The following sources were inspected on 2026-10-21. References inform principles; their screenshots, branding and implementation code are not copied into the app.

- [Apple — Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/): floating controls, adaptive contrast, separation between navigation and content, and accessibility modifiers. Application: a small number of material surfaces with readable content, rather than stacking blur on every element. Clear material over photography requires an appropriate dimming treatment.
- [Apple — Materials](https://developer.apple.com/design/human-interface-guidelines/materials): official material reference. The WWDC transcript supplied the accessible detailed guidance when the documentation page required JavaScript.
- [Angel Villanueva — Smart Home glass study](https://liquidglassdesign.com/gallery/smart-home-app-liquid-glass): the visual reference was inspected at full size. Subtle edge reflections and environmental color give a surface thickness. Interpretation: Luma's ambient light and Fieldwork's environmental glass. Avoid the reference's low-contrast small white copy for academic information.
- [Dmitri Litvinov — Plane Maps glass study](https://liquidglassdesign.com/gallery/plane-maps-liquid-glass): inspected the artwork's concentric depth and restrained accent color. Interpretation: Afterhours' dial and Current's original pass artwork, not an imported icon.
- [Minimal navigation, maximum clarity](https://liquidglassdesign.com/gallery/minimal-navigation-maximum-clarity): a focused navigation reference, useful for exploring a compact floating dock.
- [Family](https://family.co/): a product reference for approachable wallet identity and customization. Interpretation: the student pass as a personal, recognizable object instead of a generic metric card.
- [Opal](https://opalapp.com/): a focus-product reference. Interpretation: one dominant time-related object and controlled emphasis in Afterhours, rather than many competing widgets.
- [Cosmos](https://www.cosmos.so/): a visual discovery reference. Interpretation: media establishes the atmosphere in Fieldwork; interface controls remain subordinate to the content.

## Component investigation

| Candidate                                                                            | Findings from primary documentation                                                                                                                                                          | Decision for the eventual Expo redesign                                                                                                    |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| [Expo GlassEffect, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/glass-effect/) | Native iOS glass; `GlassView` requires iOS 26+, otherwise falls back to a regular view. Runtime availability and reduced-transparency checks are distinct. Included in the matching Expo Go. | Preferred native iOS implementation, with explicit runtime and accessibility handling. Do not assume its fallback supplies Android blur.   |
| [Expo BlurView, SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/blur-view/)       | Android supports `BlurTargetView` plus a referenced `BlurView`. Efficient blur uses Android 12+ APIs; `dimezisBlurViewSdk31Plus` avoids expensive blur on older versions.                    | Preferred Android treatment, with a tinted opaque fallback and limited blur regions. Also useful for web/older iOS. Profile real hardware. |
| [Callstack Liquid Glass](https://github.com/callstack/liquid-glass)                  | MIT; native iOS 26; React Native 0.80+ and Xcode 26+. Not supported in Expo Go.                                                                                                              | Valid alternative for a custom development build, but no reason to add a second native glass dependency alongside Expo's module now.       |
| [rdev/liquid-glass-react](https://github.com/rdev/liquid-glass-react)                | MIT; DOM React component, refraction and elasticity controls. Safari/Firefox do not show its displacement effect.                                                                            | Web experiment only. It is not a drop-in React Native component. No code imported.                                                         |
| [Liqui Design](https://liqui.design/)                                                | DOM components built on Base UI with canvas-generated displacement/SVG filters. Refraction is Chromium-only with frosted fallback in Safari/Firefox.                                         | Useful browser reference, not the native implementation. No dependency installed or code imported.                                         |

The browser studies use CSS backdrop blur, gradients, inset highlights and original vector icon paths. They approximate the proposed material; they do **not** implement native optical refraction or prove native rendering performance. The countdown is intentionally fixed sample data. Motion is limited to short sheet/control transitions and respects `prefers-reduced-motion`; the comparison provides a reduced-transparency toggle. Modal previews support Escape, focus return and a focus trap.

After selection, establish shared tokens/material components and update `agent-assist/08-expo-app-blueprint.md`, then redesign the actual Expo routes and full detail flows. Validate contrast, text scaling, screen-reader semantics, safe areas, keyboard behavior, native frame pacing, and both platform fallbacks. No change to API/schema, campus credentials, backend load or hosting-cost claims is implied by this design study.

## Assets

- DM Sans and Space Grotesk: local font files from the project's existing `@expo-google-fonts` packages, distributed under their SIL Open Font License. License files are included in `assets/`.
- `assets/forest.jpg`: [Unsplash source image](https://images.unsplash.com/photo-1441974231531-c6227db76b6e), downloaded at 900px. Illustrative woodland, not a campus location.
- `assets/vit-bhopal.jpg`: user-selected VIT Bhopal winged-lion photograph, downloaded unchanged at 900 × 900 from the [official channel image URL](https://yt3.googleusercontent.com/ytc/AIdro_mJWzHVZ_Z-CS-UCAVq4HqZ5T4_lN3RWPM4NaunK723Rw=s900-c-k-c0x00ffffff-no-rj). Used in option C from revision 03; this is not an Unsplash asset and no open-license claim is made. The forest asset remains only as provenance for earlier screenshots.
- Coffee and noodle photos: existing project assets; see [`../assets/SOURCES.md`](../assets/SOURCES.md).
- The forest, coffee and noodle photos use the [Unsplash license](https://unsplash.com/license). External design-reference images were only inspected in temporary research storage and are not redistributed here.
- Icons, glass treatments, concentric artwork and compositions are original code authored for this study.

## Live app composition revision — 22 October 2026

The studies above are archived explorations. The current implementation is the Expo app at **http://localhost:8081**, with all five saved palettes. This revision responds to the request for a less generic interface: the floating dock uses glass, while Study is composed around subjects, documents and a working calendar. Papers use compact rows, notes use original diagram covers, and FFCS relates course choices directly to coloured timetable cells. Midnight uses dark content surfaces. The home keeps the VIT Bhopal photograph and gives the next class a clearer focal point.

Current screenshots: [phone resources](../screenshots/rethink-resources-phone.png), [phone notes](../screenshots/rethink-notes-phone.png), [desktop library](../screenshots/rethink-resources-desktop.png), [desktop planner](../screenshots/rethink-ffcs-desktop.png). These are captures of the working app, not separate mockups. Native glass and hardware performance still require device checks.

## Campus print language — live exploration, 22 October 2026

Approved composition checkpoint: **`da9091f`**. The next exploration is implemented in the live Expo preview at **http://localhost:8081**. The user's image feedback made a shared illustration language the focus of this pass.

The nine service objects now share two inks, cream cutout edges, an offset color layer and small print marks. Theme accents recolor the family together. Photography receives a matching print border and overlapping illustration; event covers use stronger poster palettes, rules and dot textures. The top campus photograph stays unblurred, and the floating dock retains glass. These are original editable vectors rather than a stock PNG pack. No new raster asset or image-generation service was needed.

The visual principle is **campus print studio**: illustrations, photographic prints and event posters belong to one student publication. Keep operational text upright and legible; concentrate the expressive treatment in images and headings. Future extensions can carry the same rules to timetable tickets and subject artwork. Avoid unrelated illustration styles or random decorative stickers.

Research: [Spotify's Wrapped campaign design](https://newsroom.spotify.com/2025-12-03/wrapped-marketing-campaign/) informed the limited-palette print/collage approach. [Nike Run Club](https://www.nike.com/nrc-app) was reviewed for its emphasis on personal statistics and practical tasks. No brand artwork or screenshots are redistributed.

Implementation: `src/ui/illustrations.tsx`, `photo-print.tsx`, `event-cover.tsx`, shared workspace navigation, Today and Food. Native rendering still requires a device check. Browser previews: `screenshots/campus-print-*.png`.

Validation: TypeScript and ESLint are clean, all 21 browser scenarios pass, and phone/desktop visual checks report no console errors or horizontal page overflow. This art pass remains uncommitted after the approved checkpoint.

## Motion pass — 22 October 2026

The live app now uses short content reveals, a sliding glass-dock selection, damped press feedback, meal transitions and toast entrances. Movement is limited to transform/opacity. The shared motion provider follows OS reduced motion, including changes while an animation is running; navigation and content updates stay immediate. No runtime dependency was added.

[Phone motion recording](../screenshots/motion-preview.webm) · [Resting phone screenshot](../screenshots/motion-today.png). The recording is from the browser preview; native animations and glass still require device validation. Implementation and timing rules are documented in `agent-assist/08-expo-app-blueprint.md`.
