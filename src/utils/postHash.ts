/**
 * Article deep links (URL fragments).
 *
 * Two fragment forms, resolved by post UUID only (never by index — display
 * order differs between Index, where the client sorts and can flip, and the
 * public journey, which follows API order):
 *
 *   #post=<uuid>  an article is open — set by PostDetailDialog while open,
 *                 follows article-to-article navigation (replaceState only)
 *   #at=<uuid>    a position in the feed — scroll-spy target, updated by
 *                 usePostHashLinks as the topmost visible card changes
 *
 * All writes are history.replaceState (no new history entries); the single
 * pushState on open belongs to MobileArticleView and must stay unique.
 */

/** DOM anchor id of a post card: `post-<id>`. */
export function postAnchorId(postId: string): string {
  return `post-${postId}`;
}

export type PostHashKind = "post" | "at";

export interface ParsedPostHash {
  kind: PostHashKind;
  postId: string;
}

/**
 * Parse a raw location hash (`window.location.hash`, leading `#` included).
 * Accepts exactly `#post=<non-empty>` or `#at=<non-empty>` (lowercase);
 * anything else — foreign fragments, empty ids, missing `#` — yields null
 * and must be left untouched.
 */
export function parsePostHash(hash: string): ParsedPostHash | null {
  // Post ids are UUIDs — accept a conservative id charset (alphanumerics and
  // dashes) so foreign fragments carrying `&`, `%` or spaces are left
  // untouched instead of being parsed as an (unresolvable) post id.
  const match = /^#(post|at)=([A-Za-z0-9-]+)$/.exec(hash);
  if (!match) return null;
  return { kind: match[1] as PostHashKind, postId: match[2] };
}

/** Build the fragment for a kind and post id. */
export function buildPostHash(kind: PostHashKind, postId: string): string {
  return `#${kind}=${postId}`;
}

/**
 * Id of the topmost visible card: the FIRST card in display order still
 * intersecting the viewport. Enter/exit events are always delivered by the
 * observer, so a visibility set is never stale — unlike cached intersection
 * ratios, which freeze between threshold crossings and can rank a card below
 * the real top. Null when nothing is visible.
 */
export function pickTopVisibleCard(
  orderedIds: readonly string[],
  visible: ReadonlySet<string>,
): string | null {
  for (const id of orderedIds) {
    if (visible.has(id)) return id;
  }
  return null;
}
