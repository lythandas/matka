# Plan — Vignettes responsives WebP (w200/w400/w800)

Approved in conversation 2026-11-30. Goal: serve thumbnails at ~display size
(Immich-style), all raster in WebP q75, original only for fullscreen.
Priority: fast mobile loading.

## Spec (decisions from the conversation)

- Backend serves a whitelist of widths: 200, 400, 800 (`THUMBNAIL_WIDTHS`,
  env-overridable). Any other width 404s (current behavior for wrong width).
- All raster output becomes WebP q75 (alpha preserved — PNG sources included;
  the "PNG stays PNG" rule is retired). SVG/GIF still 302 to the original.
  Unreadable source still redirects to the original, never a 500.
- Card list view: per-block variant — `block.w × DPR ≤ 256 → w200, else w400`
  (cards never use w800). Grid view: same rule on the cell width.
- Detail dialog (article view): w800 instead of `urls.large`.
- Fullscreen only: the `<img>` src swaps to the original URL while
  `isFullScreen` is active, back to w800 on exit.
- Idle preload preloads the w800 variant only — no full-res preload anymore.
- Fallback chain on error: thumb → original → placeholder (unchanged behavior,
  re-verified with the new URLs).
- Old disk cache entries (`*.w800.jpg`, `*.w800.png`) become dead: one-shot
  cleanup documented for prod, applied on the local stack.

## Constraints

- #220-style sync: frontend width constants and backend whitelist must stay
  in sync — both sides get a single source comment pointing at each other.
- No test framework exists in this repo; verification gates are the repo's
  check scripts (`check:layout`, `check:dates`), a new `check:thumbs` for the
  pure URL logic (TDD: RED then GREEN), build, and the local docker stack
  (user rule #215).

## Task 1 — Frontend pure logic + check script (TDD)

- `src/utils/mediaUrls.ts`: `thumbnailUrl(url, width)` emits `.w{N}.webp`
  (PNG sources too — WebP keeps alpha). New exported
  `blockThumbWidth(displayWidth: number, dpr: number): 200 | 400` implementing
  the per-block rule. Retire the single `THUMBNAIL_WIDTH` constant in favor of
  `THUMB_WIDTHS = { card200: 200, card400: 400, dialog: 800 }` (names TBD,
  keep it minimal).
- New `scripts/check-thumb-urls.mjs` (pattern of `check-media-layout.mjs`),
  wired as `npm run check:thumbs`: asserts thumbnailUrl mapping (jpg/png
  source → webp, svg/gif/extensionless unchanged, non-/uploads unchanged) and
  the blockThumbWidth thresholds (256 boundary, DPR scaling).
- RED: run `npm run check:thumbs` before touching mediaUrls.ts — it must fail
  (module missing / old behavior). GREEN: implement, re-run, pass.

## Task 2 — Backend: width whitelist + WebP

- `backend/src/config.ts`: `THUMBNAIL_WIDTHS` parsed from
  `THUMBNAIL_WIDTHS` env (comma-separated, default `200,400,800`);
  `THUMBNAIL_JPEG_QUALITY` reused as WebP quality (rename or alias, keep env
  compat). Keep the sync comment pointing at `src/utils/mediaUrls.ts`.
- `backend/src/routes/thumbnailRoutes.ts`: parse requested width, 404 unless
  whitelisted; output format WebP for every raster source
  (`sharp().webp({ quality })`), drop the png/jpeg branch and the
  `requestedFormat` check (extension always `.webp`); cache naming, atomic
  write, redirect fallbacks unchanged.
- Verified live in Task 4 (curl on the stack); no backend test harness exists
  — ruling, see ledger.

## Task 3 — Frontend wiring

- `PostMediaFrame.tsx`: per-block `src` via
  `thumbnailUrl(imageUrl, blockThumbWidth(block.w, dpr))`; preload URLs become
  the w800 variants (`thumbnailUrl(fullSize, 800)`); ratio measurement keeps
  using whatever URL it uses today (ratios are width-invariant).
- `GridPostCard.tsx`: same rule on the cell width (or w400 fallback if the
  cell width is not measurable — check what the grid exposes).
- `PostDetailDialog.tsx`: image src = `thumbnailUrl(currentMedia.urls.large, 800)`;
  while `isFullScreen` → original URL; back on exit. Verify the error
  fallback chain still lands on the placeholder.
- `useImagePreload` consumers updated (no full-res anywhere).

## Task 4 — Validation, checks, docs

- `npm run check:thumbs && npm run check:layout && npm run check:dates`,
  `npm run build`.
- Local docker stack (http://localhost:8080): curl the three variants and
  compare served sizes; wall multi-photo mobile + desktop, dialog, fullscreen
  (original fetched only on toggle), error fallback. Purge old `*.jpg/*.png`
  entries from the local thumbs cache.
- Update `agents.md` (thumbnails section: widths, WebP, per-block rule,
  fullscreen-only original) and project memory (#217, #219, #220, #223 era
  facts superseded).

## Review Focus

- Variant flip on resize (block.w crossing 256) — acceptable, but no infinite
  re-render loop (ResizeObserver whole-pixel guard already in place).
- Legacy extensionless URLs (prod #241): thumbnailUrl returns the original —
  dialog then loads the original as "w800"? Check the fallback path.
- `useImagePreload` cache keys: URL changes must not collide with full-res
  keys of the old scheme.
