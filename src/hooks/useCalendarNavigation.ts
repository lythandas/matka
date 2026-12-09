import { useCallback, useEffect, useState } from 'react';
import { Post } from '@/types';
import { dateKey } from '@/utils/postDates';
import { postAnchorId } from '@/utils/postHash';

/**
 * Calendar navigation wiring: one shared hook for Index (authenticated) and
 * PublicJourneyPage (visitor) — identical behaviour on both by construction.
 *
 *  - `currentDateKey`: day of the topmost visible post (follows the wall
 *    scroll), driving the calendar's "current day" marker. Tracked only in
 *    list view (list cards carry the `post-<id>` anchors), throttled with
 *    requestAnimationFrame.
 *  - `handleCalendarDateSelect`: day click — switch to list view if needed,
 *    set the current-day ring immediately, then scroll to the day's first
 *    post (scrollToCard from usePostHashLinks: measured-header smooth
 *    scroll) with the highlight ring (owned by usePostHashLinks, shared
 *    with deep links).
 */
export interface UseCalendarNavigationOptions {
  /** Display-ordered posts (displayedPosts on Index, posts on public). */
  displayedPosts: Post[];
  /** Current view mode — the spy and the jump only act on the list view. */
  viewMode: 'list' | 'grid' | 'map';
  setViewMode: (mode: 'list' | 'grid' | 'map') => void;
  /** Highlight ring setter from usePostHashLinks (shared calendar/deep-link flow). */
  highlightPost: (postId: string) => void;
  /**
   * Card scroller from usePostHashLinks (measured sticky header + smooth
   * computed scrollTo). The scrollIntoView+scrollBy combo previously used
   * here never scrolled: the instant scrollBy cancels the smooth
   * scrollIntoView in Chrome. One implementation, shared with deep links.
   */
  scrollToCard: (postId: string) => void;
}

export function useCalendarNavigation({ displayedPosts, viewMode, setViewMode, highlightPost, scrollToCard }: UseCalendarNavigationOptions) {
  const [currentDateKey, setCurrentDateKey] = useState<string | null>(null);
  const [postIdToScrollTo, setPostIdToScrollTo] = useState<string | null>(null);

  // ---- Scroll to the clicked day's first post (list view) ----
  useEffect(() => {
    if (postIdToScrollTo && viewMode === 'list') {
      const timer = setTimeout(() => {
        scrollToCard(postIdToScrollTo);
        setPostIdToScrollTo(null); // Clear after scrolling
      }, 100); // Small delay: a view switch (grid/map -> list) must remount the cards first
      return () => clearTimeout(timer);
    }
  }, [postIdToScrollTo, viewMode, displayedPosts, scrollToCard]); // Depend on posts to ensure they are rendered

  // ---- Track the topmost visible post for the calendar's "current day" marker ----
  // The first card (in display order) whose bottom passes below the reading
  // line — header (~72px: py-4 + h-10 content) + ~24px margin, cf. mockup.
  // Window scroll is throttled with requestAnimationFrame (spec, Decisions).
  const READ_LINE_PX = 96;

  useEffect(() => {
    if (viewMode !== 'list') return; // list cards carry the `post-<id>` anchors
    const compute = () => {
      for (const post of displayedPosts) {
        const element = document.getElementById(postAnchorId(post.id));
        if (element && element.getBoundingClientRect().bottom > READ_LINE_PX) {
          setCurrentDateKey(dateKey(post.created_at));
          return;
        }
      }
    };
    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        compute();
      });
    };
    compute(); // initial position: topmost post on load
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [displayedPosts, viewMode]);

  // ---- Day click: switch to list view if needed, then reuse the
  // postIdToScrollTo effect above (scrollIntoView + header compensation).
  // The current-day ring is set immediately; the confirmation scroll follows.
  const handleCalendarDateSelect = useCallback((key: string, postId: string) => {
    if (viewMode !== 'list') setViewMode('list');
    setCurrentDateKey(key);
    setPostIdToScrollTo(postId);
    highlightPost(postId);
  }, [viewMode, setViewMode, highlightPost]);

  /** Jump the feed to a post card (list view) — mobile grid tap on Index. */
  const jumpToPost = useCallback((postId: string) => {
    setPostIdToScrollTo(postId);
  }, []);

  return { currentDateKey, handleCalendarDateSelect, jumpToPost };
}
