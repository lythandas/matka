# Matka — repo context for agents

Travel-journal app: users record journeys and posts (photos, videos, coordinates),
displayed on a wall. Frontend React 18 + TypeScript + Vite + shadcn/ui + Tailwind;
backend Fastify + Postgres under `backend/`. Frontend rules live in `AI_RULES.md`
(source in `src/`, pages in `src/pages/`, routes in `src/App.tsx`, shadcn components
in `src/components/ui/` are not edited — wrap them instead).

## Where things live

- `src/pages/Index.tsx` — the wall: `viewMode` state (`'list' | 'grid' | 'map'`) picks
  the card style; the list view is a single `max-w-3xl` column (the multi-column
  selector was rolled back on 2026-11-27).
- `src/components/ListPostCard.tsx` — list-view post card; renders
  `PostMediaFrame` for media, a fixed 4:3 `MapComponent` frame when the post only
  has coordinates.
- `src/components/GridPostCard.tsx` — grid-view post card (no block chart).
- `src/components/PostDetailDialog.tsx` — post detail modal opened from a card.
- `src/components/PostMediaFrame.tsx` — the block-chart media frame (below).
- `src/hooks/useMediaRatios.ts` — measures the aspect ratio of each photo URL the
  card can actually render, once, in a module-level cache shared across cards;
  off-screen cards measure nothing (IntersectionObserver-gated), the last
  in-flight measurement is aborted when its last card stops waiting, and
  unmeasured photos fall back to 4:3.
- `src/utils/mediaUrls.ts` — maps an `/uploads/…` image URL to its downscaled
  `/thumbs/…w800…` variant (unchanged URL when it can't be mapped).
- `src/utils/imagePreloader.ts` + `src/hooks/useImagePreload.ts` — module-level
  background preloader (max 2 concurrent, `fetchPriority=low`, dedup) fed at
  idle time by cards in view, so PostDetailDialog's full-resolution images are
  already in the browser cache.
- `src/hooks/useInViewOnce.ts` — once-only IntersectionObserver gate for cards
  that don't render a PostMediaFrame (GridPostCard).
- `src/utils/mediaLayout.ts` — pure geometry of the block chart (no React, no DOM).
- `backend/src/routes/` — Fastify routes: `journeyRoutes`, `postRoutes`,
  `mediaRoutes`, `publicJourneyRoutes`, `userRoutes`, `protectedUserRoutes`,
  `uploadRoutes` (extension-tolerant `GET /uploads/:fileName`, see
  `backend/src/utils/resolveUpload.ts`), `thumbnailRoutes` (`.w800` vignettes).
  Rate limit 100/min applies to `/api` only — static media is unlimited.
- `docs/superpowers/` — design specs and plans; `docs/mockups/` — HTML mockups.
  `docs/mockups/post-media-fill-options.html` is the reference for the media frame;
  its option-B geometry is historical (it still implements the old "natural row
  height closest to the frame" cost) — `src/utils/mediaLayout.ts` and the spec
  are authoritative.
- `docs/mockups/calendar-post-navigation.html` + spec/plan
  `2026-11-27-calendar-post-navigation*` — calendar navigation by post date,
  **implemented** (2026-11-27, commits ce178fe..db59894):
  - `src/utils/postDates.ts` — pure grouping (local-date key, month range,
    first post of a day in displayed order), pinned by `npm run check:dates`.
  - `src/components/PostCalendarPanel.tsx` — fixed one-month panel glued to
    the left edge of the centered `max-w-3xl` wall column
    (`left: max(1.5rem, calc(50% - 650px))`: 384 half-wall + 242 panel +
    24 gap; follows the column on resize, falls back to the window edge).
    Wrapper around the shadcn `Calendar` (react-day-picker v8, `ui/` never
    edited): compact 32px round cells, `modifiersClassNames` for the markers
    (days with posts = discreet `primary` dot; current day = theme-color ring
    + accent bg), `fromMonth`/`toMonth` bound the chevrons to the journey
    months, days outside the journey extent are disabled, days without posts
    are inert. Custom `Day` component (via `useDayRender`) adds the per-day
    `title`/`aria-label` (« date — n posts »).
  - `src/hooks/useCalendarNavigation.ts` — shared calendar wiring (pattern of
    `usePostHashLinks`): topmost-visible-post tracking (window `scroll`
    throttled by rAF, reading line at 96px), day-click handler (list-view
    switch first, then scroll + ~1.6 s `ring-primary` highlight via
    `highlightPost` from usePostHashLinks) and `jumpToPost` (mobile grid tap
    on Index). Used by **Index AND PublicJourneyPage** — parity by
    construction. The scroll itself is `scrollToCard` from usePostHashLinks
    (computed position + measured sticky header): the previous
    `scrollIntoView({smooth})` + immediate `window.scrollBy` combo cancelled
    itself in Chrome and never scrolled (fixed 2026-12-09).
  - `src/pages/Index.tsx` renders the panel (`key={journey.id}`, posts > 0);
    `src/pages/PublicJourneyPage.tsx` renders it identically on the public
    journey view (posts > 0). `PublicPageLayout` also renders the scroll
    helpers (`DraggableScrollbar` desktop / `ScrollToTopButton` mobile), same
    as `AppLayout`.
  - **Auto-switch of the displayed month** only on a genuine month change of
    the current day (effect keyed on the current day's month, not on the
    displayed month) — manual chevron browsing is never parasited, no timer.
  - **Desktop only**: hidden below `xl` (1280px) — above xl the panel's right
    edge exactly touches the cards' left edge, so it never overlaps; mobile
    is out of scope (spec). i18n keys `indexPage.calendarPanel` /
    `indexPage.dayWithPosts` in the four locales. The mockup itself (v1–v4
    history: browser break of v1, v2 floated, v3 glued per user feedback)
    remains checked headless by `scripts/check-calendar-mockup.mjs`.

## Checks

- `html { scrollbar-gutter: stable }` in `src/globals.css` (2026-12-09): keeps
  the viewport scrollbar gutter reserved so Radix dialog scroll locks
  (react-remove-scroll) don't shift fixed panels (calendar, drag scrollbar).
  Never remove; measured fix (Chrome): 7.5/15px shift → 0.
- `npm run check:layout` — unit-checks `mediaLayout` geometry via
  `scripts/check-media-layout.mjs`.
- `npm run check:dates` — unit-checks `postDates` grouping via
  `scripts/check-post-dates.mjs` (esbuild + node:assert, TZ pinned).
- `node scripts/check-calendar-mockup.mjs` — headless check of the calendar
  mockup (static references + emulated-DOM execution + behaviour assertions).
- `npx tsc --noEmit -p tsconfig.app.json` — type-check.
- `npm run build` — production build. `npm run lint` — ESLint.
- `npm run dev` — Vite dev server on port **8080** (set in both `package.json`
  and `vite.config.ts`).

## Media-frame conventions (list view)

- One fixed **4:3 frame** per post card (`FRAME_RATIO`, `frameHeight` in
  `mediaLayout.ts`); all the post's photos tile inside it as a justified block
  chart.
- Block widths are proportional to each photo's **measured aspect ratio**
  (`useMediaRatios`); row heights vary so the frame is covered exactly.
- The **row count maximises the photos' visible area** (mean visible source
  fraction under `object-cover`, ties to fewer rows) — crop-minimal, not
  frame-height matching; `check:layout` pins the floors per case.
- Max **7 blocks** per frame; **4 blocks** below 480 px frame width
  (`MAX_MEDIA_BLOCKS`, `MAX_MEDIA_BLOCKS_NARROW`, `NARROW_FRAME_PX`).
- **4 px gutters** between blocks (`DEFAULT_GAP`).
- Block order = `media_items` order (block *i* is photo *i*).
- Photos beyond the cap are counted by a `+N` dark veil on the last block.
- A video plays in the frame only when the post has **no image at all** —
  `object-contain` on the black frame, `controls` kept (whole video visible).
  On a mixed `[video, photo]` post the photos win on the card and the video is
  played from the detail dialog (accepted loss).

## Image downscaling & background preloading

Design spec: `docs/superpowers/specs/2026-11-27-image-downscaling-design.md`.
Rules that later changes must keep:

- **Thumbnails**: all raster variants are **WebP q75** served by
  `GET /thumbs/:fileName` (`backend/src/routes/thumbnailRoutes.ts`) as
  `abc-original.w{N}.webp` (source extension dropped, resolution tolerant via
  `resolveUploadFile`). Generated with sharp on first request (EXIF-rotated,
  `withoutEnlargement`, WebP carries alpha natively — no flatten, PNG
  transparency survives), cached in `UPLOADS_PATH/thumbs/` (temp+rename).
  Served `immutable` for a year. Old `*.w800.jpg`/`.png` cache entries are
  dead (old URL shape now 400s) — one-shot prod cleanup at deploy time:
  `find "$UPLOADS_PATH/thumbs" -name '*.w800.jpg' -o -name '*.w800.png' -delete`
  (disk space only, they are never requested again).
- **Four widths only** (200/400/800/1600, `THUMBNAIL_WIDTHS` backend /
  `THUMB_WIDTHS` frontend, env `THUMBNAIL_WIDTHS` overridable): URLs are
  content-addressed, an open width parameter would let anyone spray the disk
  with variants. Roles: cards pick **per rendered block** via
  `blockThumbWidth` (physical block width ≤ 256 → w200, ≤ 512 → w400,
  ≤ 1024 → w800, above → w1600 — e.g. two photos on a retina desktop get
  w800 blocks, a single-photo retina card gets w1600); the article dialog
  picks per screen via `dialogThumbWidth` (viewport × DPR ≤ 1024 → w800,
  else w1600).
- **Dialog layout by content**: a post with media (or a location — the map
  stands in for the photo) keeps the media-column + details-column layout;
  a text-only post drops the media column entirely — the article takes the
  full width (`sm:max-w-2xl`) and the dialog's height follows its text
  (no fixed 90vh). GridPostCard cells use w400 (no measured cell width).
  svg/gif redirect to the original. Unprocessable sources fall back to a
  redirect to the original, never a hard 500. Measured gains vs the old
  single w800 JPEG: w200 ≈ 3.7 KB, w400 ≈ 10.7 KB, w800 webp ≈ 31 KB,
  w1600 ≈ 82 KB (old jpg ≈ 40 KB, original ≈ 6 MB).
- **Fullscreen-only original**: PostDetailDialog shows the dialog variant
  (w800/w1600 per screen) and swaps the `<img>` src to the original only
  while `isFullScreen` is active.
  Error chain everywhere: thumb → original → placeholder.
- **Public by design**: `/thumbs` sits outside the authenticated scope, same
  model as the `/uploads` static serving (UUID = capability token). Don't put
  it behind auth without doing the same for `/uploads`.
- **Ratios**: `useMediaRatios` measures the w400 variant URLs — fine, the
  backend only shrinks (never crops), so the aspect ratio is identical, and
  w400 blocks reuse the cached fetch. A failed thumbnail (backend not
  upgraded, generation failed) makes the card `<img>` retry the **original**
  URL before ever showing the placeholder — a frontend deploy ahead of the
  backend degrades to today's behaviour, not to blank cards.
- **Preloading**: PostMediaFrame/GridPostCard call `useImagePreload` with the
  **dialog variants** (`thumbnailUrl(large ?? original, currentDialogThumbWidth())`
  — w800 or w1600 per screen, exactly what PostDetailDialog shows on open), gated on the card being near the viewport
  and scheduled via `requestIdleCallback` (2 s timeout; `setTimeout` fallback
  for Safari). The preloader caps at 2 concurrent low-priority downloads,
  dedups, and never aborts a started download — the viewport gate + cap is
  the bandwidth guard. Photos beyond the block cap are *not* preloaded
  (dialog fetches on demand). Nothing preloads the original anymore —
  fullscreen fetches it on toggle.
- Upload route unchanged: `mediaInfo.urls` still points everything at the
  original; the frontend derives thumbnails client-side, so legacy DB rows and
  new uploads behave identically.
- Frontend URL derivation is unit-checked by `npm run check:thumbs`
  (`scripts/check-thumb-urls.mjs`, pattern of `check:layout`) — part of the
  merge checks.

## Mobile article view (v1.6.0, branch `mobile-article-view`)

- On mobile (`useIsMobile()`), `PostDetailDialog` delegates its ENTIRE render
  to `MobileArticleView` (early return after the last hook — the
  `fullscreenchange` effect; keep new hooks ABOVE that return). Desktop path
  untouched. Parents (Index, PublicJourneyPage) unchanged — same 8 props.
- `MobileArticleView` = fullscreen photo-first view: header (avatar/date +
  MapPin icon if localized, no label), **fixed-height photo zone**
  (`h-[62vh]`, map stand-in `h-[40vh]`, img/video `object-contain`
  centered — landscape photos letterbox with black bars; stable layout,
  see v1.7.1 note below), chevrons + dots (absolutely positioned,
  self-adapting), text scrollable below, minimap below the text when
  the post has media AND coordinates; no media + coordinates → map
  stands in for the photo in a fixed `h-[40vh]` zone (map is the
  stand-in, not the hero); text-only → no photo zone at all.
- **Tap-to-open (Index.tsx `handlePostClick`)**: mobile keeps the
  jump-to-post behavior (switch to list + scroll + highlight) ONLY from
  the grid view; from any other view (feed/list, map) a tap opens the
  article view exactly like desktop (`selectedPostForDetail` +
  `selectedPostIndex` + `isDetailDialogOpen`). Before v1.6.1 the mobile
  detail dialog was unreachable from the authenticated app.
- **Android back button**: on open the view pushes one history entry
  (`history.pushState({ matkaArticleView: true })`) and a `popstate`
  listener closes it — back press = close. Pushed only on open, never on
  swipe-to-another-post. The ✕ consumes the entry via
  `window.history.back()` (the popstate listener performs the single
  close) when one was pushed (`pushedHistoryRef`), direct `onClose`
  otherwise. Known accepted: back while the photo zoom is open closes
  the whole view (zoom is a plain CSS layer, not a history step); a
  programmatic close by the parent orphans the pushed entry (one dead
  back press later). The push is idempotent per open (ref-guarded —
  React StrictMode double-invokes effects in dev).
- **Vertical navigation = pull-to-navigate ring (v1.7.0)**: a vertical
  pull fills a progress ring (threshold 110 px) that drifts with the
  finger; a full ring at release navigates. Pull down = more recent
  article, pull up = older. Arming is Gmail-style (v1.7.1 — the initial
  velocity-based "quick flick scrolls" discrimination stole every slow
  drag and made the text unscrollable): native scrolling wins wherever
  the text can still scroll in the drag direction; the pull arms only
  outside the text zone (photo/header/map stand-in), on text shorter
  than its container, or at the text's scroll boundary in that
  direction. A scroll that reaches its boundary mid-gesture keeps
  scrolling (release and pull again to navigate). The armed drag is
  stolen via `preventDefault`. Bails on `video, .leaflet-container`
  targets, multi-touch (pinch) and while a slide transition is running.
  On commit: the old post renders as a ghost layer sliding out in the
  pull direction (`mav-out-*` keyframes in globals.css) while the new
  one enters from the opposite side (`mav-in-*`), 340 ms, then the
  ghost unmounts. `newerDirection` prop (+1/-1 index delta toward a more
  recent post) because list order differs per page: Index passes
  `sortOrder === 'desc' ? -1 : 1`, public page keeps the default -1
  (DESC from API). Prop is optional on PostDetailDialog and
  MobileArticleView, default -1.
- **Photo zone fixed height (v1.7.1, back to letterboxing)**: the zone
  is a fixed `h-[62vh]` (map stand-in `h-[40vh]`) with the img/video
  `object-contain` centered — landscape photos letterbox with black
  bars. The v1.6.1 aspect-adaptive zone (natural height, no bars) made
  the article layout jump with each swiped photo's ratio; the user
  preferred the stable layout over the recovered screen space.
- **Carousel preload**: the next carousel image (index+1, wrap-around)
  is preloaded (`new Image()` on the dialog thumbnail variant) whenever
  the viewed media changes, so swiping to it is instant.
- **Timeline scroll leak fixed**: `document.body.style.overflow =
  "hidden"` while the view is open (restored on close) — the background
  timeline can no longer be scrolled through the article. The text zone
  also carries `overscroll-contain`.
- Gestes (`src/utils/articleGestures.ts`, `resolveArticleSwipe`, unit-checked
  by `npm run check:gestures`): deltas = start − end, positive = finger
  up/left = next; threshold 80 px, dominant axis, tie → vertical.
  Horizontal = photo next/previous (root gesture handlers, undecided
  phase). Vertical article navigation now goes through the pull ring
  above, NOT `resolveArticleSwipe` (which still resolves horizontal
  photo swipes and keeps its vertical/article cases for the desktop
  dialog).
  Video touches bail out of the gesture handlers (and stopPropagation)
  so control scrubbing doesn't navigate.
- Media index resets on `[isOpen, post.id]` (a swipe swaps the post while
  open — index must not survive across posts).
- Photo zoom = `isPhotoZoom` fixed inset-0 CSS layer (Maximize/Minimize button
  like desktop, NO `requestFullscreen` — unsupported on iOS for a div). The
  original URL exists in the DOM ONLY in that layer; the article zone shows
  the dialog variant (w800/w1600). `fullSizeUrl` is duplicated as a private
  helper in MobileArticleView (it's private in PostMediaFrame) — consolidate
  into a `mediaUrls.ts` export before a third copy appears.
- Known accepted trade-offs: pan-dragging the map stand-in bails out of
  gestures (leaflet) but a pan ending outside the map can resolve as a
  photo swipe; a scroll that reaches its boundary mid-gesture does not
  turn into a pull — release and pull again.
- Mockup: `docs/mockups/mobile-article-view.html` (options A/B/C, real local
  data) and `docs/mockups/mobile-nav-mechanism.html` (the pull-ring
  mechanism, option A retained). Spec:
  `docs/superpowers/specs/2026-11-30-mobile-article-view-design.md`,
  plan: `docs/superpowers/plans/2026-11-30-mobile-article-view.md`.

## Mobile composer & journey admin (v1.8.0)

Mockups: `docs/mockups/mobile-create-post.html` and
`docs/mockups/mobile-manage-journey.html` (options A/B/C; user picked A
for both).

### Create post — mobile composer (mockup A)
- `CreatePostDialog.tsx`: `DialogContent` goes fullscreen below `md:`
  (768px, matches `useIsMobile` — NOT `sm:`/640px, that would leave a
  640-768 gap where the mobile layout renders in a desktop-styled
  dialog); `DialogHeader` hidden on mobile.
- `CreatePostFormContent.tsx`: `if (isMobile)` render branch (all hooks
  above it) — top bar (✕ / Brouillon / Publier), autosave hint line
  (`lastDraftSavedAt` state, set on every draft save + manual
  draft-submit), title input, date chip (PostDatePicker reused, chip
  classes) + journey-name chip, media grid 4 columns with per-item ✕ and
  a dashed add tile, borderless textarea, LocationSearch block, map
  h-28 with clear button, thumb action bar (Photos / Ma position /
  Chercher) pinned at the bottom. Own hidden file input
  (`media-upload-mobile`) — the desktop branch keeps `media-upload`.
- Desktop branch untouched. `EditPostDialog` has its own form, NOT
  affected (potential future work).
- i18n: `mobileComposer.*` (draft, autosaveHint, draftSavedAt, addTile,
  photos, myLocation, searchLocation) + `common.remove`, 4 locales.

### Manage journey — mobile settings page (mockup A)
- `ManageJourneyDialog.tsx`: same fullscreen-below-md pattern; mobile
  header = appbar (✕ + journey name) instead of DialogTitle; label/field
  grids stack on mobile (`flex flex-col` → `md:grid md:grid-cols-4`).
- Collaborator permissions: mobile = labeled `PermissionChip`s
  (Publier/Modifier/Supprimer, green = granted / red = denied, one tap
  toggles ONE permission) under the name row; desktop keeps the icon
  ToggleGroup + Tooltips (tooltips don't exist on touch).
- Delete journey: mobile = red "danger zone" card at the end of the
  scroll (own AlertDialog, same handler); desktop footer unchanged and
  hidden on mobile.
- i18n: `manageJourneyDialog.permPublish/permModify/permDelete/
  dangerZone/dangerZoneHint`, 4 locales.

Known follow-up resolved in v1.9.0: EditPostDialog now has the same
mobile composer (fullscreen below md:, top bar ✕ / Enregistrer /
Publier (draft + can-publish), 4-col media grid, thumb action bar, own
`media-upload-mobile` input). The built-in shadcn close X (absolute
right-4 top-4) is hidden below md: on CreatePostDialog, EditPostDialog
and ManageAccountDialog — it overlapped the top-bar publish/save button.

## v1.9.0/v1.10.0 — mobile fixes + admin site / account pages, HEIC support

- **HEIC uploads**: HEIC/HEIF (default on iPhone, increasingly standard on
  Android and recent cameras) is now supported — the backend detects the
  container by ftyp major brand (heic/heix/hevc/hevx/mif1/msf1, checked
  BEFORE the generic mp4 'ftyp' test which also matches HEIC) and
  transcodes to JPEG q90 at upload time (`heic-decode`, pure wasm
  libheif; sharp re-encode; typings in `src/types/heic-decode.d.ts`
  because the module is a callable CJS export, not named exports —
  `import decodeHeic from 'heic-decode'`). Verified live on the local
  stack: 2.99 MB HEIC → `-original.jpg` in 1.1 s, thumbnails generated.
  libheif ≥1.16 applies the stored orientation while decoding (the
  orientation getter is absent from the wasm build, confirming the
  version). `SUPPORTED_MEDIA_TYPES` (post media inputs) lists
  image/heic|heif; `SUPPORTED_IMAGE_TYPES` (profile image, cropped
  client-side in an <img>) deliberately does NOT — only Safari renders
  HEIC in an <img>.
- **bodyLimit**: fastify raised 12 MB → 14 MB — media uploads are base64
  JSON (~+33% over the raw 10 MB cap), valid uploads died as 413 at the
  content-type parser. Verified live: 13 MB body parses, 15 MB → 413.
- **AdminPage mobile**: users and journeys render as card lists below
  md: (avatar, name/@username, date + admin chip or owner+globe, action
  icon buttons) instead of the horizontal-scroll tables; tables
  `hidden md:block`.
- **ManageAccountDialog mobile**: same fullscreen settings-page pattern
  as ManageJourneyDialog — appbar (✕ + title + Enregistrer), stacked
  label/field rows, built-in X hidden below md:, desktop footer
  `hidden md:flex`. ImageCropper untouched.

## v2.0.0 — article views redesign (horizontal mobile reader + immersive desktop), dark maps, order fix

- **MobileArticleView rewritten** (option A + I3, mockups
  `mobile-article-redesign.html` / `article-integration-desktop.html`):
  horizontal reader — swipe left/right navigates articles on the whole
  screen (text included), vertical = native scroll of the single column
  (photo → map band → text scroll together; `touch-action: pan-y`,
  passive listeners, no preventDefault). The pull ring and vertical
  navigation of v1.7.x are gone (globals.css keyframes `mav-in/out-*`
  vertical replaced by horizontal `mav-h-*`). Photo zone `h-[46vh]`
  object-cover (FILL, slight crop — letterbox abandoned per validated
  mockup); carousel is a translated flex track; swiping past the
  carousel's ends continues to the next/previous article; tap on the
  photo (350 ms swipe-guard) or Maximize opens the CSS zoom layer.
  Located posts: I3 map band `h-[120px]` under the photo, tap expands to
  `70vh`, floating "place" chip (no coordinates — user directive);
  located text-only keeps the 40vh map stand-in. Author header + ✕, no
  counters. Android back (pushState/popstate), body scroll lock,
  carousel preload and effectiveMediaIndex clamp carried over from
  v1.7.1.
- **PostDetailDialog rewritten (desktop)** — immersive mix
  (`desktop-article-mix.html`, locked design): one fixed blurred
  backdrop (current photo, blur 30px / brightness .42) behind the whole
  screen; screen 1 = stage (photo ≤ 78vw × 64vh, title/date veil,
  scroll hint) then, in the SAME scroller, the reading column (map card
  240px + text, 660px, justified) rises over the same blur — no opaque
  sheet. Photos: navrow as grid row 2 of the stage (exact photo width —
  white chevrons at the ends, story-like segments centered between,
  hidden on single-photo articles), crossfade 380 ms via stacked keyed
  `<img>` layers (`StagePhoto`), next photo preloaded, chevrons clamp
  (no wrap). NO counters (photo or article — user directive). Articles:
  visible round side buttons at mid-height (click on the button ONLY —
  hot zones rejected), keyboard ← →, scene slides in on change
  (`adv-scene-in-*`), reading position rewound to the hero screen.
  requestFullscreen API dropped entirely (iOS-incompatible, no longer
  needed). The desktop dialog never fetches the original file as an
  <img> src anymore — the stage shows the w800/w1600 variant, and the
  original appears only as the blurred backdrop's CSS background.
  (v2.0.1: the backdrop now uses the dialog variant too — the original
  is only loaded by the zoom layer; see the v2.0.1 section.)
- **Order fix**: Index's handleNext/PreviousPost indexed `posts`
  (unsorted) while the click index came from `displayedPosts` (sorted) —
  the article view now follows the current feed sort. `newerDirection`
  prop deleted (horizontal nav is list-order by construction; public
  page is DESC = list order too).
- **Dark maps**: MapComponent uses the configured tile provider (default
  MapTiler `darkmatter`, `VITE_MAP_TILES_URL` template + `VITE_MAP_TILES_KEY`
  — empty-string build args fall back on `||`, not `??`) with no-key
  fallback to OSM darkened by CSS filter (`.matka-map-dark`); halo
  pastille divIcon pin replaces Leaflet's default red marker; zoom
  buttons removed everywhere (drag/dblclick/pinch kept). Key in local
  `.env` (gitignored) and GH secret `VITE_MAP_TILES_KEY` for CI builds
  (docker-publish.yml build-args).
  (v2.0.1: tiles config moved to runtime server env vars — the
  VITE_MAP_TILES_* build args no longer exist; see the v2.0.1 section.)
- `fullSizeUrl` consolidated as an export of `mediaUrls.ts` (was private
  in PostMediaFrame + MobileArticleView).
- i18n: `mobileArticleView.place` / `photoFullscreen`, 4 locales.

## v2.0.1 — prod regression fixes + map tiles server config + dissolve transitions

- **Photo stacking on transitions (reported on prod)**: root causes were
  (a) StagePhoto not remounting on article change, so the previous
  article's photo lingered as a layer, (b) an entrance zoom animation on
  the photo playing AFTER the scene slide (the "pop in"), (c) the blurred
  backdrop reloading the 6 MB original on every article change (dark
  flash). All fixed: StagePhoto remounts per article (`key={post.id}`),
  the photo carries NO animation of its own on article change (appears
  once decoded, carried by the article transition), and the backdrop
  uses the dialog variant (w800/w1600, ~30 KB). The original file is now
  loaded ONLY by the desktop zoom layer.
- **Transition style locked: "sequential dissolve"** (chosen live via a
  temporary T-key cycler over 4 candidates, cycler removed afterwards).
  Article change: ghost layer of the leaving article (self-contained —
  own blurred backdrop + static screens via `renderScreens(prevPost,
  ghost)`, mobile-style live/ghost parametrization) fades out 220 ms
  while the live scroller fades in 300 ms with a 180 ms delay — never
  two photos at full opacity. Photo change: old layer fades out, new
  fades in once decoded (`adv-photo-fade-*`). CSS: `adv-dissolve-*`,
  `adv-photo-fade-*` in globals.css (push/scene/full candidates removed).
  Mobile article pager unchanged (opaque full-width translation).
- **Location chips**: reverse geocoding via Nominatim
  (`src/utils/placeName.ts` — localStorage + in-memory cache per
  coordinates, 5 s timeout, shortest sensible name: POI name → locality
  → first display_name segment). Icon always present when a post has
  coordinates; text only when resolved; generic "lieu" chip and the
  header MapPin removed. Applied at all three spots (mobile I3 chip,
  desktop veil, desktop map card).
- **Map tiles served at runtime from docker env vars** (user directive:
  env vars, not yaml/secrets): backend reads `MAP_TILES_LIGHT` /
  `MAP_TILES_DARK` / `MAP_TILES_KEY` (docker-compose, defaults baked in
  `backend/src/config.ts`, real values in gitignored `.env` like
  `JWT_SECRET`) and exposes them on public `GET /api/config`
  (`backend/src/routes/configRoutes.ts`). Frontend fetches at bootstrap
  (`src/config/mapTiles.ts`), MapComponent picks positron (light) /
  darkmatter (dark) per resolved theme; no-key fallback = OSM +
  `.matka-map-dark` CSS filter in dark theme only. All build-time
  `VITE_MAP_TILES_*` gone (Dockerfile, compose, GH workflow,
  `.env.example`). The earlier yaml + docker-secret approach was
  dropped before ever being deployed.
- **Desktop fullscreen restored**: Maximize button on the stage photo →
  CSS zoom layer (`fixed inset-0`, original full resolution, native
  pinch/scroll, backdrop click or ✕ to close). requestFullscreen stays
  abandoned.
- Prod deploy (tamerlan, done by the user): add `MAP_TILES_KEY` to the
  stack `.env`, `docker compose pull && up -d`, then purge the dead
  thumbnail cache: `find backend/uploads/thumbs \( -name '*.w800.jpg'
  -o -name '*.w800.png' \) -delete`.

## v2.0.2 — map tiles config moved to the admin UI (app_settings table)

- Supersedes the v2.0.1 env-var approach: `MAP_TILES_LIGHT` / `MAP_TILES_DARK`
  / `MAP_TILES_KEY` docker env vars are GONE (compose, .env.example,
  backend config.ts). The two tile URL templates (light/dark theme) are
  now admin-configured: new `app_settings` key/value table (created in
  db.ts, seeded with `map_tiles_light` / `map_tiles_dark` = ''), admin
  routes `GET/PUT /api/settings/map-tiles` (authenticated scope, admin
  flag required — 401/403 otherwise), AdminPage has a "Cartes" card with
  the two URL fields + save.
- The provider key, when there is one, is part of the stored URL
  (client-side by design — protect it with domain restrictions in the
  provider console, e.g. MapTiler → matka.temujin.fr + localhost). There
  is NO separate key field anywhere: `GET /api/config` (public) serves
  only `{ map: { tiles: { light, dark } } }` read straight from the
  table; empty value for a theme → frontend falls back to OSM (CSS
  dark filter in dark theme). Frontend `src/config/mapTiles.ts` has no
  key notion; `resolveTilesUrl` returns the template as-is.
- Local stack note: the local DB has the real MapTiler URLs set in
  app_settings (for testing); the local .env no longer carries
  MAP_TILES_KEY.
- Prod deploy (tamerlan, user-driven): `docker compose pull && up -d`,
  then paste the two URLs (key included) in AdminPage → Cartes; the
  MAP_TILES_KEY line can be dropped from the stack .env.

## v2.1.0 — article deep links (#post= / #at=)

- Sharing is URL-fragment only (explicit choice: no share button). Two forms:
  `#post=<uuid>` while an article is open, `#at=<uuid>` for the current scroll
  position in the feed. Resolution is UUID-only; an unknown UUID is silently
  ignored. "Copy the address bar" IS the share mechanism.
- One shared hook, `src/hooks/usePostHashLinks.ts`, wired identically into
  Index (private timeline) and PublicJourneyPage (visitor) — same behavior
  authenticated vs visitor, mobile and desktop. Cards carry `post-<uuid>`
  anchors (list + grid, both pages; helper `postAnchorId` in `src/utils/postHash.ts`).
- Dialog/article open: the fragment rides the EXISTING mobile history entry
  (single pushState per open in MobileArticleView, fragment added on top);
  article→article navigation updates the fragment via `replaceState` only.
  PostDetailDialog must NEVER get `key={post.id}` (would remount and create a
  second history entry). On close the fragment is stripped (desktop) /
  restored to pre-open hash via back (mobile).
- Scroll-spy: IntersectionObserver, topmost card = FIRST card in display
  order still intersecting (NOT max ratio — ratios go stale between
  threshold crossings), rootMargin compensates the sticky header, observer
  rebuilt on list↔grid switch (`spyScope`), suspended while an article is
  open, on the drafts tab (Index) and in map view.
- Check: `npm run check:deeplinks` (contract tests for postHash util, incl.
  topmost-by-display-order). Live smoke harness (29 scenarios, public+index,
  desktop+mobile, CDP chrome headless, no screenshots): kept in the SDD
  workspace `.superpowers/sdd/2026-12-08-article-deep-links/deeplinks-smoke.mjs`
  (not committed — relies on local docker stack + real DB data). Note for
  reruns: the backend rate-limits /api to 100/min — the harness throttles
  via x-ratelimit headers before each page load.
- Follow-ups (review 2026-12-09, non-blocking): `#post=` residue on mobile
  close when spy is inactive (map view/drafts tab); arrival `ready` gate
  does not resolve-and-clean on empty/errored journeys; header height for
  rootMargin measured once per observer lifetime (stale on resize); spec
  scroll-suppression during arrival smooth-scroll not implemented (plan
  divergence, harmless intermediate #at= writes).

## v2.3.0 — desktop article view: photo-first navigation (halves click, no chevrons)

- **Stage = FIXED frame** `min(90vw,1720px) × 78vh` (was photo-sized 78vw×64vh
  → 84vw×72vh → final): the photo (and video) is `object-contain` inside it,
  letterboxing shows the blurred backdrop, and the overlays never move when
  the photo's aspect ratio changes. The photo's REAL contained rect is
  computed in JS (`reportImageRect`, from natural size; followed on resize
  and media load; identity guard against the React #185 setState loop) and
  carried in `photoRect` (stage-relative).
- **Photo navigation without chevrons** (chevron/band/crescent designs were
  explored in `docs/mockups/photo-nav-*.html` and abandoned — final directive:
  no visible affordance): a transparent click zone covers the photo's real
  rect — RIGHT half = next photo, LEFT half = previous; past the carousel's
  ends the same click continues to the adjacent article (linear, no wrap —
  keyboard-identical semantics). The zone renders BEFORE the zoom button and
  the segments so they keep their own clicks. Single-photo articles: the
  click still chains articles (parity with the keyboard).
- **Zoom button** sits on the photo's top-right corner (real rect, not the
  frame's). **Zoom layer** (CSS fullscreen, original full-res): the carousel
  stays alive there — same halves click on the image + story-like segments at
  the bottom (stopPropagation, backdrop click closes); article chaining from
  the zoom closes it via the `[isOpen, post.id]` reset effect.
- **Keyboard**: ← → run the carousel then chain articles (rewind to the
  immersive screen, active in the zoom layer too); ↑ ↓ alternate between the
  two screens (↓ = one viewport = start of the reading column, same target as
  the clickable bouncing down arrow; both `preventDefault` ONLY when they
  act — mid-text the arrows keep their native scroll — and both swallowed
  while the zoom layer is open). On the reading column ← → are disabled
  (carousel nav is a stage concern).
- Photo index + zoom reset on `[isOpen, post.id]` (index could point past a
  shorter carousel after overflow navigation); next photo preloaded for a
  crossfade. Mobile view untouched (its own swipe/tap semantics, see its
  section). `goToText` i18n key added to the 4 locales.

## v2.3.1 — fix crash React #185 at photo→article overflow (prod incident 2026-12-10)

- Symptom (prod, v2.3.0): running through all photos of a post then chaining
  to the next article crashed the dialog — Minified React error #185 + a
  cascade `Cannot read properties of undefined (reading '_leaflet_pos')`
  (React teardown under Leaflet; MapComponent itself cleans up fine with
  map.remove()).
- Root cause, reproduced locally and on prod: at article chaining the ghost
  layer (leaving article) AND the live StagePhoto both carried
  reportImageRect; with both bitmaps already cached (idle card preloader)
  and different aspect ratios, each render flipped photoRect between the
  two rects — the identity guard only skips SAME values, so two opposing
  writers = infinite setState loop (#185). Local data never showed it
  because all local photos share the 3:2 ratio (identical rects).
- Fix: the ghost's static img no longer reports its rect (no ref/onLoad) —
  photoRect keeps the previous article's rect until the new photo decodes,
  like pre-fixed-frame behavior. Single writer = stable.
- Repro data used then removed: portrait (2:3) test post in the local DB +
  uploads file, deleted after validation. Roundtrips portrait↔3:2, full
  walk through all posts, halves click, zoom: all green, zero console
  errors.

## v2.4.0 — pre-fill post location from photo EXIF GPS

- Feature: photos carrying GPS in their EXIF automatically pre-fill the
  post's location in the creation form and the edit dialog (only when the
  post has none — never over an existing location). First photo with GPS in
  selection order wins; videos skipped. Toast
  `common.locationDetectedFromPhoto` (4 locales), map + ✕ unchanged for
  fixing/removing.
- Implementation (frontend only, zero backend/DB change): `exifr` 7.1.3 in
  the browser, new util `src/utils/exifGps.ts`
  (`extractPhotoGps`/`firstPhotoGps`, silent on missing GPS), wired in
  `handleMediaFileChange` of CreatePostFormContent (shared mobile/desktop)
  and EditPostDialog, in parallel with the upload, functional guard
  `setCoordinates(prev => prev ?? gps)`.
- Design doc: `docs/superpowers/specs/2026-12-10-exif-gps-autolocation-design.md`
  (approach 1 frontend-only chosen over backend-at-upload).
- Validated: typecheck, 5 merge checks, vite build, locales JSON, node smoke
  test of the util (geotagged/no-GPS/order/video). NOT yet validated
  hands-on in a browser: user had no test device at ship time. Open point:
  iOS Safari long stripped GPS EXIF at file-pick; 2025 reports say the web
  picker now preserves it — to confirm from a phone on first occasion.
  Reminder: originals served by `/uploads` keep full EXIF GPS in the clear
  on public journeys (pre-existing, unaddressed).
- Post-ship diagnosis (2026-12-10, prod test from Android/Firefox): photo
  taken with the phone camera, GPS visible in the gallery, but the uploaded
  original reached the server as a JPEG with NO EXIF at all. Root cause:
  **Android OS-level redaction** — an app reading photos through MediaStore
  gets unredacted EXIF only with the `ACCESS_MEDIA_LOCATION` manifest
  permission, which browsers (Firefox AND Chrome) deliberately don't hold
  (Firefox bug 2029620). The bytes are stripped before the page's JS sees
  them, so nothing client- or server-side can recover it. Decision: keep
  the feature as-is (works on desktop and any raw-file path), no code
  change. Working paths on Android: pick the file via the "File" browser
  (`DCIM/Camera`) instead of the Gallery option, or an original downloaded
  from Immich / any document provider serving raw bytes; the composer's
  "Ma position" (browser geolocation) is unaffected. iOS still untested.

## Barre de progression d'upload (branche upload-progress, 2026-12-10)

- Feature: remplacement du texte « Téléchargement... » figé par une barre de
  progression réelle (octets réellement envoyés, XHR `upload.onprogress`),
  agrégée sur tout le lot, avec « photo 2/5 · 42 % » puis « Traitement... »
  quand le corps est parti mais que le serveur transcode (sharp/HEIC). Pas de
  vitesse ni d'ETA (directive utilisateur). Même barre desktop/mobile sur les
  3 surfaces: CreatePostFormContent, EditPostDialog (desktop + mobile),
  ManageAccountDialog (image de profil).
- Implementation (frontend only, zéro changement backend — le corps de
  requête JSON base64 est inchangé): driver partagé
  `src/utils/upload.ts` (`uploadMediaWithProgress`, `uploadMediaFile`,
  `aggregateProgress`, `fileToBase64`) qui remplace les 3 copies inline du
  FileReader+fetch; composant `src/components/UploadProgressBar.tsx`
  (radix Progress h-2); clés i18n `common.uploadFileOf` +
  `common.processingMedia` (4 locales).
- Check: `npm run check:uploads` (pattern check-* existant, esbuild --bundle
  car le driver importe ../config/api; le --bundle inline les imports que node
  ne saurait pas résoudre depuis node_modules/.cache). Fait partie des gates
  de merge.
- Design doc: `docs/superpowers/specs/2026-12-10-upload-progress-design.md`,
  plan: `docs/superpowers/plans/2026-12-10-upload-progress.md`.
- Validated: tsc, 6 check:*, integration test du driver contre la vraie stack
  locale (branche sur :8081, `docker compose -p matka-uploadprogress`,
  override db sans ports + app 8081:8080) — requête acceptée, séquence
  d'états 0→…→100→processing, mediaInfo parsé. Rendu visuel en navigateur à
  valider par l'utilisateur (http://localhost:8081, user progresstest/
  test1234, compte admin créé pour l'occasion — à nettoyer ou garder).
- Post-revue live (utilisateur, :8081): la barre desktop du formulaire de
  création était dans le conteneur aperçu (vide au premier upload) → jamais
  rendue; déplacée top-level (28b3050). Clé indexPage.uploadingMedia
  manquante (bouton affichait le code brut) ajoutée aux 4 locales — bug
  préexistant. Sur localhost l'upload est instantané: la barre se valide au
  throttle DevTools ou en vraie connexion mobile.
