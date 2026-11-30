// src/utils/articleGestures.ts

/**
 * Gesture decided by a completed touch swipe in the fullscreen mobile
 * article view (photo-first, Google-Photos style):
 *  - horizontal swipe → move between the article's photos;
 *  - vertical swipe → move between articles.
 */
export type ArticleSwipe =
  | "photo-next"
  | "photo-previous"
  | "article-next"
  | "article-previous"
  | null;

/** Default swipe distance (px) below which a gesture is ignored. */
export const SWIPE_THRESHOLD = 80;

/**
 * Resolve a finished swipe to a navigation intent.
 *
 * Convention (same as PostDetailDialog's touch handling): dx/dy are the
 * total finger displacement computed as start − end, so a positive dy is
 * an upward swipe and a positive dx a leftward one — positive = up/left
 * = next.
 *
 * Both axes under the threshold → null (a tap or a stray jiggle, not a
 * swipe). Otherwise the dominant axis wins: strictly more horizontal
 * than vertical (|dx| > |dy|) → photo navigation, anything else
 * (including the exact tie) → article navigation. The sign of the
 * dominant axis picks the direction; vertically, an upward swipe
 * (dy > 0) means next article, matching the dialog's
 * deltaY > threshold → onNext behavior.
 */
export function resolveArticleSwipe(
  dx: number,
  dy: number,
  threshold: number = SWIPE_THRESHOLD,
): ArticleSwipe {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < threshold && ay < threshold) return null;
  if (ax > ay) return dx > 0 ? "photo-next" : "photo-previous";
  return dy > 0 ? "article-next" : "article-previous";
}
