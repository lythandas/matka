// src/utils/mediaUrls.ts

/**
 * Widths of the WebP thumbnail variants served by the backend's /thumbs
 * route (backend/src/routes/thumbnailRoutes.ts). Keep in sync with
 * THUMBNAIL_WIDTHS in backend/src/config.ts: the backend only serves these
 * four widths (see the comment there for why it is not a free parameter).
 *
 *  - cardSmall / cardLarge / dialog / dialogLarge: picked per rendered block
 *    by blockThumbWidth() — the smallest variant that fills the block.
 *  - dialog / dialogLarge: the article view (PostDetailDialog), picked by
 *    dialogThumbWidth(). The fullscreen view loads the original instead.
 */
export const THUMB_WIDTHS = {
  cardSmall: 200,
  cardLarge: 400,
  dialog: 800,
  dialogLarge: 1600,
} as const;

export type ThumbWidth = (typeof THUMB_WIDTHS)[keyof typeof THUMB_WIDTHS];

/**
 * Per-block variant choice for the cards, in four tiers over the block's
 * physical width (display width × device pixel ratio): ≤ 256 px → w200,
 * ≤ 512 → w400, ≤ 1024 → w800, above → w1600 — each tier is the smallest
 * variant that still fills its block without upscaling. An unknown width
 * (0 — first paint, unmeasured block) falls back to w400: quality-safe.
 */
export function blockThumbWidth(
  displayWidth: number,
  dpr: number,
): ThumbWidth {
  const physical = displayWidth * (dpr > 0 ? dpr : 1);
  if (physical > 0 && physical <= 256) return THUMB_WIDTHS.cardSmall;
  if (physical <= 0 || physical <= 512) return THUMB_WIDTHS.cardLarge;
  if (physical <= 1024) return THUMB_WIDTHS.dialog;
  return THUMB_WIDTHS.dialogLarge;
}

/**
 * Variant choice for the article dialog: the media column fills up to ~90vw
 * of the viewport, so a viewport wider than 1024 physical pixels
 * (innerWidth × DPR — big desktop, or a DPR3 phone) needs w1600 to keep the
 * frame sharp; anything smaller gets w800. The fullscreen view loads the
 * original, never a variant.
 */
export function dialogThumbWidth(
  viewportWidth: number,
  dpr: number,
): ThumbWidth {
  const physical = viewportWidth * (dpr > 0 ? dpr : 1);
  return physical > 1024 ? THUMB_WIDTHS.dialogLarge : THUMB_WIDTHS.dialog;
}

/**
 * Dialog variant for the current environment: reads window at call time
 * (innerWidth + devicePixelRatio), w800 when window is absent (SSR) or
 * anything goes wrong.
 */
export function currentDialogThumbWidth(): ThumbWidth {
  if (typeof window === "undefined") return THUMB_WIDTHS.dialog;
  return dialogThumbWidth(window.innerWidth, window.devicePixelRatio);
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

/**
 * Full-resolution URL of an image media item, in the preference order used
 * by every article view (zoom layer, failed-thumbnail retry, blurred
 * backdrop). Consolidated here from the private copies that used to live in
 * PostMediaFrame and MobileArticleView.
 */
export function fullSizeUrl(
  image: { urls: { large?: string; original?: string; medium?: string } },
): string {
  return image.urls.large ?? image.urls.original ?? image.urls.medium ?? "";
}
