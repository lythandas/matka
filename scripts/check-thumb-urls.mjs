// Check harness for src/utils/mediaUrls.ts — dependency-free, node:assert only.
// Run via `npm run check:thumbs`, which first transpiles the TS util with esbuild
// into node_modules/.cache/thumb-urls.mjs (imported below).
import assert from "node:assert";
import * as mod from "../node_modules/.cache/thumb-urls.mjs";

const { THUMB_WIDTHS, thumbnailUrl, blockThumbWidth, dialogThumbWidth, currentDialogThumbWidth } = mod;

// --- Exported surface ------------------------------------------------------
assert.equal(typeof THUMB_WIDTHS, "object", "THUMB_WIDTHS exporté");
assert.equal(THUMB_WIDTHS.cardSmall, 200, "largeur carte petite");
assert.equal(THUMB_WIDTHS.cardLarge, 400, "largeur carte grande");
assert.equal(THUMB_WIDTHS.dialog, 800, "largeur dialog article");
assert.equal(THUMB_WIDTHS.dialogLarge, 1600, "largeur dialog grands écrans");
assert.equal(typeof blockThumbWidth, "function", "blockThumbWidth exporté");
assert.equal(typeof dialogThumbWidth, "function", "dialogThumbWidth exporté");

// --- thumbnailUrl: dérivation .w{N}.webp ------------------------------------
// Tout le raster passe en WebP (l'alpha PNG survit en WebP) : jpg, png, webp,
// bmp, tiff, extensions en majuscules.
assert.equal(
  thumbnailUrl("/uploads/abc-original.jpg"),
  "/thumbs/abc-original.w800.webp",
  "jpg, largeur par défaut (dialog)",
);
assert.equal(
  thumbnailUrl("/uploads/abc-original.jpg", 400),
  "/thumbs/abc-original.w400.webp",
  "jpg w400",
);
assert.equal(
  thumbnailUrl("/uploads/abc-original.jpg", 200),
  "/thumbs/abc-original.w200.webp",
  "jpg w200",
);
assert.equal(
  thumbnailUrl("/uploads/abc-original.PNG", 400),
  "/thumbs/abc-original.w400.webp",
  "PNG majuscule → webp (alpha en WebP)",
);
assert.equal(
  thumbnailUrl("/uploads/photo.webp", 200),
  "/thumbs/photo.w200.webp",
  "source webp → vignette webp",
);
assert.equal(
  thumbnailUrl("/uploads/scan.bmp", 400),
  "/thumbs/scan.w400.webp",
  "bmp → webp",
);

assert.equal(
  thumbnailUrl("/uploads/abc-original.jpg", 1600),
  "/thumbs/abc-original.w1600.webp",
  "jpg w1600",
);

// --- thumbnailUrl: URLs non dérivables, inchangées ---------------------------
assert.equal(thumbnailUrl("/uploads/icon.svg", 400), "/uploads/icon.svg",
  "svg vectoriel → original");
assert.equal(thumbnailUrl("/uploads/anim.gif", 400), "/uploads/anim.gif",
  "gif animé → original");
assert.equal(thumbnailUrl("/uploads/xyz-original", 400), "/uploads/xyz-original",
  "sans extension (legacy prod #241) → original");
assert.equal(thumbnailUrl("https://cdn.example.com/img.jpg", 400),
  "https://cdn.example.com/img.jpg", "hors /uploads → inchangé");
assert.equal(thumbnailUrl(undefined, 400), undefined, "undefined → undefined");
assert.equal(thumbnailUrl(null, 400), undefined, "null → undefined");

// --- blockThumbWidth: règle par bloc, 4 paliers --------------------------------
// Largeur physique du bloc (display x DPR) : <= 256 -> w200, <= 512 -> w400,
// <= 1024 -> w800, au-dela -> w1600 (photo unique sur desktop retina).
assert.equal(blockThumbWidth(180, 1), 200, "bloc 180 px DPR1 → w200");
assert.equal(blockThumbWidth(256, 1), 200, "frontière ≤ 256 → w200");
assert.equal(blockThumbWidth(257, 1), 400, "juste au-dessus → w400");
assert.equal(blockThumbWidth(180, 2), 400, "bloc 180 px DPR2 (360) → w400");
assert.equal(blockThumbWidth(90, 3), 400, "bloc 90 px DPR3 (270) → w400");
assert.equal(blockThumbWidth(120, 2), 200, "bloc 120 px DPR2 (240 ≤ 256) → w200");
assert.equal(blockThumbWidth(512, 1), 400, "frontière ≤ 512 → w400");
assert.equal(blockThumbWidth(513, 1), 800, "juste au-dessus → w800");
assert.equal(blockThumbWidth(350, 2), 800, "2 photos desktop DPR2 (700) → w800");
assert.equal(blockThumbWidth(1024, 1), 800, "frontière ≤ 1024 → w800");
assert.equal(blockThumbWidth(1025, 1), 1600, "juste au-dessus → w1600");
assert.equal(blockThumbWidth(700, 2), 1600, "photo unique desktop DPR2 (1400) → w1600");
// Largeur inconnue (premier rendu, bloc non mesuré) : w400 prudent.
assert.equal(blockThumbWidth(0, 2), 400, "largeur inconnue (0) → w400 prudent");

// --- dialogThumbWidth: remplir le cadre selon l'écran -------------------------
// Viewport physique (innerWidth x DPR) > 1000 px -> w1600 (grands écrans,
// mobile DPR3), sinon w800. Le plein écran charge l'original, pas une variante.
assert.equal(dialogThumbWidth(1920, 1), 1600, "desktop 1920 DPR1 → w1600");
assert.equal(dialogThumbWidth(1280, 1), 1600, "desktop 1280 DPR1 → w1600");
assert.equal(dialogThumbWidth(1024, 1), 800, "laptop 1024 DPR1 → w800");
assert.equal(dialogThumbWidth(390, 3), 1600, "mobile 390 DPR3 (1170) → w1600");
assert.equal(dialogThumbWidth(390, 2), 800, "mobile 390 DPR2 (780) → w800");
assert.equal(dialogThumbWidth(1000, 1), 800, "≤ 1024 → w800");
assert.equal(dialogThumbWidth(1025, 1), 1600, "juste au-dessus de 1024 → w1600");
assert.equal(dialogThumbWidth(0, 1), 800, "viewport inconnu (0) → w800");
assert.equal(typeof currentDialogThumbWidth, "function", "currentDialogThumbWidth exporté");

// currentDialogThumbWidth lit window au moment de l'appel (SSR-safe).
globalThis.window = { innerWidth: 1920, devicePixelRatio: 1 };
assert.equal(currentDialogThumbWidth(), 1600, "window 1920x1 → w1600");
globalThis.window = { innerWidth: 390, devicePixelRatio: 2 };
assert.equal(currentDialogThumbWidth(), 800, "window 390x2 → w800");
delete globalThis.window;
assert.equal(currentDialogThumbWidth(), 800, "sans window (SSR) → w800");

console.log("check:thumbs — mediaUrls (webp, 4 largeurs, règles par bloc et par écran) : OK");
