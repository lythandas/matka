// Check harness for src/utils/mediaUrls.ts — dependency-free, node:assert only.
// Run via `npm run check:thumbs`, which first transpiles the TS util with esbuild
// into node_modules/.cache/thumb-urls.mjs (imported below).
import assert from "node:assert";
import * as mod from "../node_modules/.cache/thumb-urls.mjs";

const { THUMB_WIDTHS, thumbnailUrl, blockThumbWidth } = mod;

// --- Exported surface ------------------------------------------------------
assert.equal(typeof THUMB_WIDTHS, "object", "THUMB_WIDTHS exporté");
assert.equal(THUMB_WIDTHS.cardSmall, 200, "largeur carte petite");
assert.equal(THUMB_WIDTHS.cardLarge, 400, "largeur carte grande");
assert.equal(THUMB_WIDTHS.dialog, 800, "largeur dialog article");
assert.equal(typeof blockThumbWidth, "function", "blockThumbWidth exporté");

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

// --- blockThumbWidth: règle par bloc -----------------------------------------
// block.w × DPR ≤ 256 → 200, sinon 400. Les cartes ne montent jamais à 800.
assert.equal(blockThumbWidth(180, 1), 200, "bloc 180 px DPR1 → w200");
assert.equal(blockThumbWidth(256, 1), 200, "frontière ≤ 256 → w200");
assert.equal(blockThumbWidth(257, 1), 400, "juste au-dessus → w400");
assert.equal(blockThumbWidth(180, 2), 400, "bloc 180 px DPR2 (360) → w400");
assert.equal(blockThumbWidth(90, 3), 400, "bloc 90 px DPR3 (270) → w400");
assert.equal(blockThumbWidth(120, 2), 200, "bloc 120 px DPR2 (240 ≤ 256) → w200");
// Largeur inconnue (premier rendu, bloc non mesuré) : w400 prudent.
assert.equal(blockThumbWidth(0, 2), 400, "largeur inconnue (0) → w400 prudent");

console.log("check:thumbs — mediaUrls (webp, 3 largeurs, règle par bloc) : OK");
