import { useCallback, useEffect, useRef, useState } from 'react';
import { Post } from '@/types';
import { buildPostHash, parsePostHash, postAnchorId, pickTopVisibleCard } from '@/utils/postHash';

/**
 * Article deep links: one shared hook for Index (authenticated) and
 * PublicJourneyPage (visitor) — identical behaviour on both by construction.
 *
 *  - Arrival: `#post=<uuid>` opens the article and positions the feed on its
 *    card; `#at=<uuid>` scrolls to the card with the highlight ring. The hash
 *    is consumed once per page load; an unknown or malformed hash is cleared
 *    silently.
 *  - Scroll-spy: while cards are visible and no article is open, the hash
 *    follows the topmost visible card (`#at=<uuid>`), by replaceState only —
 *    no history entries, so back never replays scrolls.
 *
 * The `#post=` write while an article is open lives in PostDetailDialog, not
 * here (shared component, both pages, both viewports).
 */
export interface UsePostHashLinksOptions {
  /** Display-ordered posts (displayedPosts on Index, posts on public). */
  posts: Post[];
  /** Posts fetched AND access gate passed (auth on Index, passphrase on public). */
  ready: boolean;
  /** Cards visible (list/grid view) AND no article open. */
  spyActive: boolean;
  /**
   * Changes when the observed cards are REPLACED without spyActive flipping
   * (list <-> grid remounts the cards; both keep spyActive true). The
   * observer must be rebuilt or it keeps watching detached elements.
   * Pass the view mode; omitted on pages with a single card layout.
   */
  spyScope?: string;
  /** Force-open an article (any view, any viewport) — resolution by id, never index. */
  onOpenPost: (post: Post, index: number) => void;
}

export function usePostHashLinks({ posts, ready, spyActive, spyScope, onOpenPost }: UsePostHashLinksOptions) {
  const [highlightedPostId, setHighlightedPostId] = useState<string | null>(null);
  // Arrival consumed: a STATE (not a ref) so the spy effect re-runs when it
  // flips — an `#at=` arrival opens no dialog, so nothing else re-renders and
  // a ref alone would leave the spy suspended forever.
  const [arrivalResolved, setArrivalResolved] = useState(false);

  // onOpenPost's identity changes on every parent render (fresh closure):
  // keep a ref so the arrival effect's [ready, posts] deps stay meaningful.
  const onOpenPostRef = useRef(onOpenPost);
  onOpenPostRef.current = onOpenPost;

  /** Scroll the feed so the card sits just under the sticky header. */
  const scrollToCard = useCallback((postId: string) => {
    const element = document.getElementById(postAnchorId(postId));
    if (!element) return; // card absent (map view, unmounted tab): no-op
    // Both layouts render <header … sticky top-0 z-30> (TopBar /
    // PublicPageLayout) — measure it instead of hardcoding its height.
    const header = document.querySelector('header');
    const headerHeight = header ? header.getBoundingClientRect().height : 64;
    const top = element.getBoundingClientRect().top + window.scrollY - headerHeight - 16;
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }, []);

  /** Highlight ring on a card — auto-clears after 1.6 s (calendar pattern). */
  const highlightPost = useCallback((postId: string) => {
    setHighlightedPostId(postId);
  }, []);

  useEffect(() => {
    if (!highlightedPostId) return;
    const timer = setTimeout(() => setHighlightedPostId(null), 1600);
    return () => clearTimeout(timer);
  }, [highlightedPostId]);

  // ---- Arrival: consume the hash once, after the gate and posts are in ----
  useEffect(() => {
    if (!ready || arrivalResolved) return;
    setArrivalResolved(true);

    const parsed = parsePostHash(window.location.hash);
    if (!parsed) return; // no hash or foreign fragment: leave it alone

    const index = posts.findIndex((p) => p.id === parsed.postId);
    if (index === -1) {
      // Unknown id (deleted post, another journey): clear silently.
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      return;
    }

    if (parsed.kind === 'post') {
      onOpenPostRef.current(posts[index], index);
      // Position the feed on the card (no ring: the article opens on top).
      scrollToCard(parsed.postId);
    } else {
      scrollToCard(parsed.postId);
      highlightPost(parsed.postId);
    }
  }, [ready, posts, arrivalResolved, scrollToCard, highlightPost]);

  // ---- Scroll-spy: hash follows the topmost visible card ----
  const postsIdsKey = posts.map((p) => p.id).join(',');
  useEffect(() => {
    // Active only with cards visible, no article open, and AFTER the arrival
    // hash was consumed — the spy must never overwrite an unread `#post=`.
    if (!spyActive || !arrivalResolved) return;

    const header = document.querySelector('header');
    const headerHeight = header ? header.getBoundingClientRect().height : 64;
    // Topmost card = first in display order still intersecting the viewport.
    // Enter/exit events are always delivered, so the set is never stale —
    // unlike cached ratios, which freeze between threshold crossings and
    // made the spy pick a card below the real top. rootMargin covers the
    // sticky header (+ breathing room): a sliver peeking under it does not
    // count as visible, so the card the reader is actually on wins.
    const visible = new Set<string>();
    const orderedIds = posts.map((p) => p.id);
    let topId: string | null = null;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.id.slice('post-'.length);
          if (entry.isIntersecting) visible.add(id);
          else visible.delete(id);
        }
        const next = pickTopVisibleCard(orderedIds, visible);
        if (next !== topId) {
          topId = next;
          if (next) {
            // replaceState only: no history entry, back never replays scrolls.
            window.history.replaceState(null, '', buildPostHash('at', next));
          }
        }
      },
      { rootMargin: `-${Math.round(headerHeight + 20)}px 0px 0px 0px` },
    );

    for (const post of posts) {
      const element = document.getElementById(postAnchorId(post.id));
      if (element) observer.observe(element); // absent (map view, drafts tab): skip
    }

    return () => observer.disconnect();
    // postsIdsKey, not posts: re-observe only when the id set changes;
    // spyScope: rebuild when the cards are replaced (list <-> grid).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spyActive, postsIdsKey, spyScope, arrivalResolved]);

  return { highlightedPostId, highlightPost, scrollToCard };
}
