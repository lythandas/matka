// src/utils/mediaUrls.ts

/**
 * Widths of the WebP thumbnail variants served by the backend's /thumbs
 * route (backend/src/routes/thumbnailRoutes.ts). Keep in sync with
 * THUMBNAIL_WIDTHS in backend/src/config.ts: the backend only serves these
 * three widths (see the comment there for why it is not a free parameter).
 *
 *  - cardSmall / cardLarge: list & grid cards, picked per rendered block by
 *    blockThumbWidth() — a card never requests w800.
 *  - dialog: the article view (PostDetailDialog). The fullscreen view loads
 *    the original instead — no variant is ever upscaled above display size.
 */
export const THUMB_WIDTHS = {
  cardSmall: 200,
  cardLarge: 400,
  dialog: 800,
} as const;

export type ThumbWidth = (typeof THUMB_WIDTHS)[keyof typeof THUMB_WIDTHS];

/**
 * Per-block variant choice for the cards: a block whose physical width
 * (display width × device pixel ratio) fits within 256 px gets w200,
 * anything wider gets w400 — the breakpoint where a 200 px WebP stops being
 * enough pixels for the block it covers. An unknown width (0 — first paint,
 * unmeasured block) falls back to w400: quality-safe.
 */
export function blockThumbWidth(
  displayWidth: number,
  dpr: number,
): ThumbWidth {
  const physical = displayWidth * (dpr > 0 ? dpr : 1);
  return physical > 0 && physical <= 256
    ? THUMB_WIDTHS.cardSmall
    : THUMB_WIDTHS.cardLarge;
}

/**
 * URL of the downscaled WebP variant of an uploaded image, or the URL
 * unchanged when it cannot be mapped to one (not an /uploads file, svg —
 * vector, gif — animated, no extension…). In those cases the caller simply
 * loads the original, like before.
 *
 * `/uploads/abc-original.jpg` → `/thumbs/abc-original.w800.webp` (the source
 * extension is dropped: the variant is always WebP, whatever the source).
 * Every raster source becomes WebP (PNG alpha survives in WebP, so the old
 * "PNG stays PNG" rule is retired); SVG and GIF keep redirecting to the
 * original server-side, so their URLs are never rewritten here.
 */
export function thumbnailUrl(
  url: string | undefined | null,
  width: number = THUMB_WIDTHS.dialog,
): string | undefined {
  if (!url) return undefined;
  const uploadsPrefix = "/uploads/";
  if (!url.startsWith(uploadsPrefix)) return url;
  const fileName = url.slice(uploadsPrefix.length);
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0) return url;
  const sourceExt = fileName.slice(dot + 1).toLowerCase();
  if (sourceExt === "svg" || sourceExt === "gif") return url;
  return `/thumbs/${fileName.slice(0, dot)}.w${width}.webp`;
}
