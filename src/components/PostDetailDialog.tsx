"use client";

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, ChevronDown, MapPin, Maximize, Minimize } from 'lucide-react';
import { format } from 'date-fns';
import MapComponent from './MapComponent';
import { showError } from '@/utils/toast';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getAvatarInitials } from '@/lib/utils';
import { Post, Journey } from '@/types';
import { useTranslation } from 'react-i18next';
import { getDateFnsLocale } from '@/utils/date-locales';
import { buildPostHash } from '@/utils/postHash';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  thumbnailUrl,
  currentDialogThumbWidth,
  fullSizeUrl,
} from '@/utils/mediaUrls';
import MobileArticleView from './MobileArticleView';
import { usePlaceName } from '@/utils/placeName';

interface PostDetailDialogProps {
  post: Post;
  isOpen: boolean;
  onClose: () => void;
  currentIndex: number;
  totalPosts: number;
  onNext: () => void;
  onPrevious: () => void;
  journey: Journey | null;
}

/* ── Photo stage ──────────────────────────────────────────────────────
 * The stage is a FIXED frame (min(90vw,1720px) × 72vh): the photo is
 * object-contain inside it, so the overlays (click zone, segments,
 * zoom button — positioned by the dialog on the photo's real contained
 * rect) never move when the photo's aspect ratio changes — empty frame
 * area shows the blurred backdrop. On a photo change the stage
 * keeps two layers for the transition: the outgoing photo fades OUT
 * while the incoming one fades in over the blurred backdrop — a
 * sequential dissolve, never both photos stacked at full opacity. The
 * entering layer is hidden (opacity-0) until its bitmap is decoded, so
 * the fade always plays on a loaded image. Keys force separate <img>
 * elements so the browser keeps both decoded bitmaps; the old layer is
 * pruned once fully covered. On article change the component remounts
 * (key={post.id} in the dialog): single layer, NO entrance animation of
 * its own — the article transition (ghost dissolve) carries it; a second
 * zoom/fade on top of it is what read as a late "pop in". */
interface PhotoLayer {
  key: number;
  src: string;
}

const CROSSFADE_PRUNE_MS = 460;
const DISSOLVE_MS = 420;

const StagePhoto: React.FC<{
  src: string;
  alt: string;
  /** Original URL for the failed-thumbnail retry chain. */
  originalUrl: string;
  /** Reports the current photo's natural size once decoded — the dialog
   *  positions the click zone, segments and zoom button on the
   *  photo's real contained rect (object-contain letterboxes inside the
   *  fixed frame), not on the frame. */
  onImageRect?: (naturalWidth: number, naturalHeight: number) => void;
}> = ({ src, alt, originalUrl, onImageRect }) => {
  const { t } = useTranslation();
  const [layers, setLayers] = useState<PhotoLayer[]>([{ key: 0, src }]);
  // Layers whose bitmap is decoded — the push starts only then.
  const [loadedKeys, setLoadedKeys] = useState<ReadonlySet<number>>(new Set());
  const nextKeyRef = useRef(1);
  const pruneTimerRef = useRef<number | null>(null);

  const markLoaded = (key: number) => {
    setLoadedKeys((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  useEffect(() => {
    if (layers.length === 0 || layers[layers.length - 1].src !== src) {
      const key = nextKeyRef.current++;
      setLayers((prev) => [...prev, { key, src }]);
      if (pruneTimerRef.current !== null) window.clearTimeout(pruneTimerRef.current);
      pruneTimerRef.current = window.setTimeout(() => {
        pruneTimerRef.current = null;
        // Keep the newest layer and any layer matching the current src
        // (the state may have moved on during the timer).
        setLayers((prev) => prev.filter((l) => l.key === key || l.src === src));
      }, CROSSFADE_PRUNE_MS);
    }
    // layers deliberately excluded: only an actual src change starts a
    // new push, the layer list itself is managed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  useEffect(() => {
    return () => {
      if (pruneTimerRef.current !== null) window.clearTimeout(pruneTimerRef.current);
    };
  }, []);

  const newestLoaded = layers.length > 0 && loadedKeys.has(layers[layers.length - 1].key);
  const isPhotoChange = layers.length > 1;

  return (
    <>
      {layers.map((l, i) => {
        const isLast = i === layers.length - 1;
        return (
          <img
            key={l.key}
            src={l.src}
            alt={alt}
            // Cached images can complete before React attaches onLoad —
            // the ref callback catches that case.
            ref={(img) => {
              if (img && img.complete && img.naturalWidth > 0) {
                markLoaded(l.key);
                if (isLast) onImageRect?.(img.naturalWidth, img.naturalHeight);
              }
            }}
            onLoad={(e) => {
              markLoaded(l.key);
              if (isLast) onImageRect?.(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight);
            }}
            className={cn(
              "rounded-lg object-contain",
              isLast
                ? // In flow: fills the fixed frame. Photo change → sequential
                  // fade-in once decoded; article change (fresh mount) →
                  // no animation at all, the article transition carries
                  // it (a second zoom/fade on top of it read as a late
                  // "pop in").
                  cn(
                    "absolute inset-0 w-full h-full",
                    isPhotoChange && newestLoaded && "adv-photo-fade-in",
                    !newestLoaded && "opacity-0",
                  )
                : // Outgoing: fades out (the incoming one fades in over
                  // the blurred backdrop once decoded — never both photos
                  // stacked at full opacity).
                  cn(
                    "absolute inset-0 w-full h-full",
                    newestLoaded && "adv-photo-fade-out",
                  ),
            )}
            onError={(e) => {
              // Failed variant: retry the original before giving up on the
              // placeholder (attribute read back: element.src is absolute).
              const img = e.currentTarget;
              if (img.getAttribute('src')?.startsWith('/thumbs/')) {
                img.onerror = () => {
                  img.onerror = null;
                  img.src = '/placeholder.svg';
                  showError(t('postDetailDialog.failedToLoadImage'));
                };
                img.src = originalUrl || '/placeholder.svg';
                return;
              }
              img.src = '/placeholder.svg';
              img.onerror = null;
              showError(t('postDetailDialog.failedToLoadImage'));
            }}
          />
        );
      })}
    </>
  );
};

/**
 * Desktop article dialog — immersive mix (design locked in
 * docs/mockups/desktop-article-mix.html): one fixed blurred backdrop (the
 * current photo) behind the whole screen; screen 1 is the immersive stage
 * (photo in scene + title/date veil), then, as the single column scrolls,
 * map and text rise over the SAME blur — no opaque sheet, no theatre/text
 * rupture. Photos: FIXED stage frame (min(90vw,1720px) × 72vh, photo
 * object-contain inside); navigation without chevrons: clicking the
 * RIGHT half of the photo goes to the next photo, the LEFT half to the
 * previous one — past the carousel's ends the same click continues to
 * the adjacent article (keyboard-identical semantics). Story-like
 * segments at the bottom of the photo; nothing moves between photos of
 * different aspect ratios; dissolve 380 ms; next photo preloaded; NO
 * counters (photo or article). The zoom layer (CSS fullscreen) keeps the
 * carousel alive: same halves-click navigation + segments at the bottom.
 * Articles: visible side buttons mid-height (click on the button ONLY —
 * no hot zones on the reading column). Keyboard ← → runs the photo
 * carousel, then continues to the next/previous article past its ends
 * (same semantics as the mobile swipe on the photo zone); the scene
 * slides in from the side on change. Keyboard ↑ ↓ alternate between the
 * immersive screen and the reading column (ignored in the zoom layer);
 * on the reading column ← → no longer run the carousel.
 */
const PostDetailDialog: React.FC<PostDetailDialogProps> = ({
  post,
  isOpen,
  onClose,
  currentIndex,
  totalPosts,
  onNext,
  onPrevious,
  journey,
}) => {
  const { t } = useTranslation();
  const currentLocale = getDateFnsLocale();
  const isMobile = useIsMobile();

  const [currentMediaIndex, setCurrentMediaIndex] = useState(0);
  // Desktop photo zoom layer (CSS fullscreen — same model as the mobile
  // view; the requestFullscreen API stays abandoned, iOS-incompatible).
  const [isPhotoZoom, setIsPhotoZoom] = useState(false);
  // Article transition in flight: the leaving article (rendered as a
  // ghost layer) + which side the navigation came from. Null once the
  // transition is done.
  const [slide, setSlide] = useState<{ dir: 1 | -1; prevPost: Post } | null>(null);
  // Direction of the article navigation currently in flight (read by the
  // [post.id] effect, set right before calling onNext/onPrevious).
  const pendingDirRef = useRef<1 | -1 | null>(null);
  // Previous article, kept to render the ghost layer on navigation.
  const prevPostRef = useRef<Post | null>(null);
  const slideTimerRef = useRef<number | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  // Rect of the photo actually painted inside the fixed stage frame —
  // object-contain letterboxes, so the overlays (click zone, segments,
  // zoom button) are positioned on the PHOTO, not on the frame. Null until
  // the current
  // media reports its natural size.
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [photoRect, setPhotoRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const lastNaturalRef = useRef<{ w: number; h: number } | null>(null);
  // Identity guard: the img ref callbacks re-run on every render (inline
  // identity), so reportImageRect must no-op on an unchanged rect or it
  // loops setPhotoRect → render → ref callback → … (React error #185).
  const photoRectRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);

  const reportImageRect = useCallback((naturalWidth: number, naturalHeight: number) => {
    lastNaturalRef.current = { w: naturalWidth, h: naturalHeight };
    const stage = stageRef.current;
    if (!stage || !naturalWidth || !naturalHeight) return;
    const fw = stage.clientWidth;
    const fh = stage.clientHeight;
    let w = fw;
    let h = fw / (naturalWidth / naturalHeight);
    if (h > fh) {
      h = fh;
      w = fh * (naturalWidth / naturalHeight);
    }
    const x = (fw - w) / 2;
    const y = (fh - h) / 2;
    const prev = photoRectRef.current;
    if (prev && prev.w === w && prev.h === h && prev.x === x && prev.y === y) return;
    const next = { w, h, x, y };
    photoRectRef.current = next;
    setPhotoRect(next);
  }, []);

  // Keep the overlays on the photo across window resizes.
  useEffect(() => {
    if (!isOpen) return;
    const onResize = () => {
      const n = lastNaturalRef.current;
      if (n) reportImageRect(n.w, n.h);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [isOpen, reportImageRect]);

  const items = post.media_items ?? [];
  const hasMedia = items.length > 0;

  const currentMedia = items[currentMediaIndex];
  const currentImage = currentMedia?.type === 'image' ? currentMedia : undefined;
  const originalUrl = currentImage ? fullSizeUrl(currentImage) : "";
  // Displayed variant: the dialog thumbnail (w800/w1600) — same invariant
  // as the mobile view and the idle preloader.
  const displaySrc = currentImage
    ? (thumbnailUrl(originalUrl, currentDialogThumbWidth()) ?? originalUrl)
    : "";

  // Blurred fixed backdrop: the current photo's DIALOG VARIANT, not the
  // 6 MB original — under a 30px blur the difference is invisible, and
  // the variant (a few dozen kB, same file as the stage photo) arrives
  // without the dark flash the original caused on every article change.
  const backdropUrl = currentImage
    ? `url(${thumbnailUrl(originalUrl, currentDialogThumbWidth()) ?? originalUrl})`
    : "";

  // Short place name for the location chips (reverse geocoding of the post's
  // coordinates; icon always, text only when resolved).
  const placeName = usePlaceName(post.coordinates);

  const authorDisplayName = post.author_name && post.author_surname
    ? `${post.author_name} ${post.author_surname}`
    : post.author_name || post.author_username;

  useEffect(() => {
    // Reset transition state when the dialog opens/closes.
    if (isOpen) {
      setSlide(null);
      pendingDirRef.current = null;
      prevPostRef.current = null;
    } else {
      // Drop the stale photo rect so the next opening never shows the
      // overlays positioned for the previous article's aspect ratio.
      setPhotoRect(null);
      photoRectRef.current = null;
      lastNaturalRef.current = null;
    }
  }, [isOpen]);

  // Reset media index and zoom when the dialog opens/closes AND when the
  // navigated-to article changes while open (an index carried over from a
  // longer carousel would point past a shorter article's items, and the
  // overflow navigation now often arrives at a non-zero index). Same
  // reset as the mobile view ([isOpen, post.id]).
  useEffect(() => {
    if (isOpen) {
      setCurrentMediaIndex(0);
      setIsPhotoZoom(false);
    }
  }, [isOpen, post.id]);

  // Article change while open: run the transition (ghost layer of the
  // leaving article + entrance animation of the new one, per the current
  // style) and rewind the scroller to the immersive screen.
  useEffect(() => {
    if (!isOpen) return;
    if (pendingDirRef.current !== null) {
      const dir: 1 | -1 = pendingDirRef.current > 0 ? 1 : -1;
      pendingDirRef.current = null;
      const prev = prevPostRef.current;
      if (prev && prev.id !== post.id) {
        if (slideTimerRef.current !== null) window.clearTimeout(slideTimerRef.current);
        setSlide({ dir, prevPost: prev });
        slideTimerRef.current = window.setTimeout(() => {
          slideTimerRef.current = null;
          setSlide(null);
        }, DISSOLVE_MS);
      }
    }
    prevPostRef.current = post;
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
    // isOpen is in the deps only to skip closed-state churn: the effect
    // must primarily react to post.id (the navigated-to article); the
    // post object itself is only memoized into prevPostRef here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, post.id]);

  // Clear a pending slide timer on unmount.
  useEffect(() => {
    return () => {
      if (slideTimerRef.current !== null) window.clearTimeout(slideTimerRef.current);
    };
  }, []);

  // Keyboard ← → runs the photo carousel; past its ends the same key
  // continues to the next/previous article (same semantics as the mobile
  // swipe on the photo zone). Rewinds to the immersive screen so the
  // photo change is always visible. The photo halves-click and the zoom
  // layer reuse the same semantics through handleNext/PreviousMedia.
  // ↑ ↓ alternate between the two screens of the mix: ↓ jumps to the
  // reading column (same target as the bouncing down arrow — screen 1 is
  // exactly one viewport tall), ↑ rewinds to the immersive screen; both
  // no-op when already there, and both are ignored while the photo zoom
  // layer is open (its own overflow owns the axis there).
  useEffect(() => {
    if (!isOpen || isMobile) return;
    const handleKey = (e: KeyboardEvent) => {
      const sc = scrollerRef.current;
      if (e.key === 'ArrowDown') {
        // Zoom layer open: swallow the key — the native scroll would move
        // the article hidden behind the black layer.
        if (isPhotoZoom) { e.preventDefault(); return; }
        if (sc && sc.scrollTop < sc.clientHeight) {
          // preventDefault: the native arrow scroll (~40px on the focused
          // scroller) would cancel this smooth scroll. Only when we act —
          // mid-text the arrows keep their native scroll.
          e.preventDefault();
          sc.scrollTo({ top: sc.clientHeight, behavior: 'smooth' });
        }
        return;
      }
      if (e.key === 'ArrowUp') {
        if (isPhotoZoom) { e.preventDefault(); return; }
        if (sc && sc.scrollTop > 0) {
          e.preventDefault();
          sc.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      // The carousel keys belong to the immersive screen only. The
      // reading column starts at exactly one viewport of scroll, so it
      // is visible as soon as scrollTop > 0 — from there the user is
      // reading, and the arrows must neither change the photo nor yank
      // the scroll back to the top. Scroll-snap (proximity, screen 1 is
      // the only snap point) pulls small accidental scrolls back to 0,
      // so the photo state rests at exactly scrollTop === 0.
      if (sc && sc.scrollTop > 0) return;
      if (e.key === 'ArrowRight') {
        if (currentMediaIndex < items.length - 1) {
          setCurrentMediaIndex(currentMediaIndex + 1);
        } else if (currentIndex < totalPosts - 1) {
          pendingDirRef.current = 1;
          onNext();
        }
      } else {
        if (currentMediaIndex > 0) {
          setCurrentMediaIndex(currentMediaIndex - 1);
        } else if (currentIndex > 0) {
          pendingDirRef.current = -1;
          onPrevious();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isMobile, isPhotoZoom, currentMediaIndex, items.length, currentIndex, totalPosts, onNext, onPrevious]);

  // Preload the next photo of the carousel so the halves/segment click is
  // a crossfade, never a loading gap.
  useEffect(() => {
    if (!isOpen || items.length < 2) return;
    const next = items[currentMediaIndex + 1];
    if (!next || next.type !== 'image') return;
    const url = thumbnailUrl(fullSizeUrl(next), currentDialogThumbWidth());
    if (!url) return;
    const img = new Image();
    img.src = url;
    // items is recreated on every render; the effect must react to the
    // media actually being viewed, not to the array identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, post.id, currentMediaIndex]);

  // Deep link: while an article is open the URL carries #post=<uuid>,
  // following article-to-article navigation — replaceState only, never a
  // new history entry. Mobile: MobileArticleView's own [isOpen] effect (a
  // child) runs before this one, so its single pushed entry exists by the
  // time we rewrite the URL — the fragment rides that existing entry, and
  // its history.back() on close falls back to the pre-open hash. The
  // equality guard in the cleanup is what protects that pre-open hash:
  // by unmount time the URL has already moved on (back navigation), so we
  // only strip a hash that is still ours (programmatic close).
  useEffect(() => {
    if (!isOpen) return;
    window.history.replaceState(null, '', buildPostHash('post', post.id));
    return () => {
      if (window.location.hash === buildPostHash('post', post.id)) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    };
  }, [isOpen, post.id]);

  // Mobile: the whole render is delegated to the fullscreen article view
  // (horizontal reader). Returned after every hook above so no hook
  // becomes conditional. Desktop keeps the dialog below untouched.
  if (isMobile) {
    return (
      <MobileArticleView
        post={post}
        isOpen={isOpen}
        onClose={onClose}
        currentIndex={currentIndex}
        totalPosts={totalPosts}
        onNext={onNext}
        onPrevious={onPrevious}
        journey={journey}
      />
    );
  }

  const goNextArticle = () => {
    if (currentIndex < totalPosts - 1) {
      pendingDirRef.current = 1;
      onNext();
    }
  };

  const goPreviousArticle = () => {
    if (currentIndex > 0) {
      pendingDirRef.current = -1;
      onPrevious();
    }
  };

  // Halves-click semantics mirror the keyboard: run the carousel, then
  // continue to the adjacent article past its ends (linear strip — the
  // mobile view's navigation wraps instead; desktop matches its keyboard).
  const handleNextMedia = () => {
    if (items.length > 0 && currentMediaIndex < items.length - 1) {
      setCurrentMediaIndex(currentMediaIndex + 1);
    } else {
      goNextArticle();
    }
  };

  const handlePreviousMedia = () => {
    if (currentMediaIndex > 0) {
      setCurrentMediaIndex(currentMediaIndex - 1);
    } else {
      goPreviousArticle();
    }
  };

  // Ghost layer data (leaving article): its own blurred backdrop + a
  // static render of its screens (media 0, no controls).
  const ghostImage = slide
    ? (slide.prevPost.media_items ?? []).find((m) => m.type === 'image')
    : undefined;
  const ghostBackdropUrl = ghostImage
    ? `url(${thumbnailUrl(fullSizeUrl(ghostImage), currentDialogThumbWidth()) ?? fullSizeUrl(ghostImage)})`
    : '';

  // Both layers of the article transition render through this: the live
  // scroller (p = post, ghost = false, fully interactive) and the
  // leaving-article ghost layer (p = slide.prevPost, ghost = true —
  // media 0, no interactive controls, no place-name resolution: icon
  // only, it lives ~400 ms).
  const renderScreens = (p: Post, ghost: boolean) => {
    const pItems = p.media_items ?? [];
    const media = pItems[ghost ? 0 : currentMediaIndex];
    const image = media?.type === 'image' ? media : undefined;
    const pOriginalUrl = image ? fullSizeUrl(image) : '';
    const pDisplaySrc = image ? (thumbnailUrl(pOriginalUrl, currentDialogThumbWidth()) ?? pOriginalUrl) : '';
    const pAuthor = p.author_name && p.author_surname
      ? `${p.author_name} ${p.author_surname}`
      : p.author_name || p.author_username;
    return (
      <>
        {/* Screen 1 — immersive: photo in scene, title/date veil. */}
        <section
          className={cn(
            "h-full relative flex flex-col items-center justify-center",
            "[scroll-snap-align:start]",
          )}
        >
          {pItems.length > 0 && (
            // Stage: FIXED frame (min(90vw,1720px) × 72vh) — the photo is
            // object-contain inside it, the empty frame area shows the
            // blurred backdrop. Photo navigation WITHOUT chevrons: a
            // transparent click zone over the photo's REAL rect — right
            // half = next photo, left half = previous; past the carousel's
            // ends the same click continues to the adjacent article
            // (keyboard-identical semantics). Rendered BEFORE the zoom
            // button and the segments so those stay on top and keep their
            // own clicks. Story-like segments at the bottom of the photo
            // (hidden on single-photo articles). NO counters.
            <div className="w-[min(90vw,1720px)] mt-7">
              <div ref={stageRef} className="relative h-[78vh] rounded-lg">
                {image ? (
                  ghost ? (
                    // Static first photo — it was on screen a moment ago,
                    // its bitmap is cached and renders instantly. It must
                    // NOT report its rect: during the dissolve the LIVE
                    // layer reports the new article's rect too, and with
                    // two cached reporters of DIFFERENT aspect ratios each
                    // render flips photoRect between the two values — an
                    // infinite setState loop (React #185, prod incident
                    // 2026-12-10). The ghost's overlays are static anyway;
                    // photoRect keeps the old article's rect until the new
                    // photo decodes, exactly like before the fixed frame.
                    <img
                      src={pDisplaySrc}
                      alt={p.title || t('common.postImage')}
                      className="absolute inset-0 w-full h-full object-contain rounded-lg"
                    />
                  ) : (
                    // key={post.id}: remounted on article change so the
                    // previous article's photo never lingers as a layer
                    // under the new one — and it carries NO entrance
                    // animation of its own (the article transition is the
                    // only movement; a second one reads as a late pop).
                    <StagePhoto
                      key={post.id}
                      src={pDisplaySrc}
                      alt={p.title || t('common.postImage')}
                      originalUrl={pOriginalUrl}
                      onImageRect={reportImageRect}
                    />
                  )
                ) : null}
                {!ghost && image && photoRect && (
                  // Halves click zone: right half of the photo = next,
                  // left half = previous (photo first, then the adjacent
                  // article). Sits under the zoom button and the segments
                  // (rendered after it) so they keep their clicks.
                  <div
                    aria-hidden
                    onClick={(e) => {
                      // Rewind to the immersive screen so the photo change
                      // is always visible (same as the keyboard handler).
                      if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
                      const r = e.currentTarget.getBoundingClientRect();
                      if (e.clientX >= r.x + r.width / 2) {
                        handleNextMedia();
                      } else {
                        handlePreviousMedia();
                      }
                    }}
                    className="absolute z-10 cursor-pointer"
                    style={{ top: photoRect.y, height: photoRect.h, left: photoRect.x, width: photoRect.w }}
                  />
                )}
                {!ghost && image && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('mobileArticleView.photoFullscreen')}
                    onClick={() => setIsPhotoZoom(true)}
                    // On the photo's top-right corner (not the frame's) —
                    // the photo letterboxes inside the fixed frame.
                    style={photoRect ? { left: photoRect.x + photoRect.w - 46, top: photoRect.y + 10 } : undefined}
                    className="absolute z-10 h-9 w-9 rounded-full bg-black/40 text-white hover:bg-black/60 hover:ring-2 hover:ring-ring hover:text-inherit"
                  >
                    <Maximize className="h-5 w-5" />
                  </Button>
                )}
                {!ghost && media?.type === 'video' && media.url && (
                  <video
                    src={media.url}
                    controls
                    className="absolute inset-0 w-full h-full object-contain rounded-lg bg-black"
                    onLoadedMetadata={(e) =>
                      reportImageRect(e.currentTarget.videoWidth, e.currentTarget.videoHeight)
                    }
                  />
                )}

                {!ghost && pItems.length > 1 && photoRect && (
                  <>
                    {/* Story-like segments at the bottom of the photo. */}
                    <div
                      className="absolute z-10 flex -translate-x-1/2 items-center gap-1.5"
                      style={{ left: photoRect.x + photoRect.w / 2, top: photoRect.y + photoRect.h - 18 }}
                    >
                      {pItems.map((_, idx) => (
                        <button
                          key={idx}
                          aria-label={t('postDetailDialog.postDetails') + ' ' + (idx + 1)}
                          onClick={() => setCurrentMediaIndex(idx)}
                          className={cn(
                            "h-[3px] rounded-full transition-colors",
                            // Wider segments when the carousel is short.
                            pItems.length > 8 ? "w-4" : "w-8",
                            idx === currentMediaIndex ? "bg-white" : "bg-white/30 hover:bg-white/50",
                          )}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Veil: author + title + date under the scene. */}
          <div className="mt-5 mb-6 max-w-[660px] px-6 text-center">
            <div className="flex items-center justify-center gap-3">
              {p.author_profile_image_url ? (
                <Avatar className="h-8 w-8">
                  <AvatarImage src={p.author_profile_image_url} alt={pAuthor} />
                </Avatar>
              ) : (
                <Avatar className="h-8 w-8">
                  <AvatarFallback className="bg-primary text-primary-foreground text-sm">
                    {getAvatarInitials(p.author_name, p.author_username)}
                  </AvatarFallback>
                </Avatar>
              )}
              <span className="text-sm text-slate-200 [text-shadow:0_1px_8px_rgba(0,0,0,.6)]">
                {pAuthor} · {format(new Date(p.created_at), 'PPP p', { locale: currentLocale })}
              </span>
              {p.coordinates && (
                <span className="inline-flex items-center gap-1 text-sm text-slate-200 [text-shadow:0_1px_8px_rgba(0,0,0,.6)]">
                  <MapPin className="h-3 w-3" />
                  {!ghost && placeName}
                </span>
              )}
            </div>
            {p.title && (
              <h2 className="mt-2 text-2xl font-bold text-foreground [text-shadow:0_2px_12px_rgba(0,0,0,.6)]">
                {p.title}
              </h2>
            )}
            <div className={cn("mt-5 text-muted-foreground flex justify-center", !ghost && "animate-bounce")}>
              {!ghost ? (
                // Down arrow: jumps straight to the reading column —
                // screen 1 is exactly one scroller viewport tall, so one
                // smooth viewport of scroll lands on the text section.
                <button
                  aria-label={t('postDetailDialog.goToText')}
                  onClick={() => {
                    const sc = scrollerRef.current;
                    if (sc) sc.scrollTo({ top: sc.clientHeight, behavior: 'smooth' });
                  }}
                  className="cursor-pointer rounded-full p-2 hover:text-foreground"
                >
                  <ChevronDown className="h-5 w-5" />
                </button>
              ) : (
                <ChevronDown className="h-5 w-5" />
              )}
            </div>
          </div>
        </section>

        {/* Screen 2 — reading: map and text rise over the same blur,
            single 660px column (the text chases the images away). */}
        <section className="relative min-h-full">
          <div className="w-[660px] max-w-full mx-auto px-6 pb-24 pt-2">
            {p.coordinates && (
              <div
                className={cn(
                  "relative mx-auto w-full max-w-[440px] aspect-square rounded-2xl overflow-hidden border border-border mb-5 shadow-xl",
                  ghost && "pointer-events-none",
                )}
              >
                <MapComponent
                  coordinates={p.coordinates}
                  zoom={13}
                  className="w-full h-full rounded-none"
                />
                <span className="absolute top-3 left-3 z-[400] pointer-events-none flex items-center gap-1.5 text-sm text-foreground bg-card/85 border border-border rounded-lg px-3 py-2 backdrop-blur-sm">
                  <MapPin className="h-4 w-4 text-primary" />
                  {!ghost && placeName}
                </span>
              </div>
            )}
            {!p.coordinates && p.title && (
              <h2 className="text-3xl font-bold mb-4 text-foreground [text-shadow:0_2px_16px_rgba(0,0,0,.55)]">
                {p.title}
              </h2>
            )}
            <p className="text-base leading-relaxed text-slate-200 whitespace-pre-wrap text-justify [text-shadow:0_1px_10px_rgba(0,0,0,.5)]">
              {p.message}
            </p>
          </div>
        </section>
      </>
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        className={cn(
          "inset-0 translate-x-0 translate-y-0 h-screen w-screen max-w-none max-h-none",
          "gap-0 border-0 bg-transparent p-0 shadow-none sm:rounded-none",
          // Hide the built-in close on mobile-ish widths (the mobile view
          // renders its own ✕); visible on desktop.
          "[&>button]:hidden md:[&>button]:flex",
        )}
      >
        <DialogTitle className="sr-only">{post.title || t('postDetailDialog.postDetails')}</DialogTitle>
        <DialogDescription className="sr-only">{authorDisplayName}</DialogDescription>

        {/* Fixed blurred backdrop: the current photo behind the whole
            screen — the immersive scene and the reading column rise over
            the SAME blur, no opaque sheet. */}
        {backdropUrl && <div className="adv-bg" style={{ backgroundImage: backdropUrl }} />}
        {!backdropUrl && <div className="absolute inset-0 bg-background" />}
        {/* Slight darkening veil over the blur, for text legibility. */}
        <div className="absolute inset-0 bg-black/20" />

        {/* Single scroll container: immersive screen, then the reading
            column (map + text) rising over the same blur. */}
        <div
          ref={scrollerRef}
          className={cn(
            "absolute inset-0 overflow-y-auto overscroll-contain",
            "[scroll-snap-type:y_proximity]",
            slide && "adv-dissolve-in",
          )}
        >
          {renderScreens(post, false)}
        </div>

        {/* Leaving-article ghost layer (dissolve): self-contained — own
            blurred backdrop + static screens — fading out while the live
            scroller fades in. Sequential: the old article is mostly gone
            by the time the new one appears, never two photos at full
            opacity, and no photo ever re-animates on arrival. */}
        {slide && (
          <div className="absolute inset-0 z-20 overflow-hidden pointer-events-none adv-dissolve-out">
            {ghostBackdropUrl && <div className="adv-bg" style={{ backgroundImage: ghostBackdropUrl }} />}
            {!ghostBackdropUrl && <div className="absolute inset-0 bg-background" />}
            <div className="absolute inset-0 bg-black/20" />
            <div className="absolute inset-0 overflow-y-auto overscroll-contain [scroll-snap-type:y_proximity]">
              {renderScreens(slide.prevPost, true)}
            </div>
          </div>
        )}

        {/* Article navigation: visible side buttons, click on the button
            ONLY (hot zones were rejected — click conflicts). */}
        {totalPosts > 1 && (
          <>
            <Button
              variant="outline"
              size="icon"
              onClick={goPreviousArticle}
              disabled={currentIndex <= 0}
              aria-label={t('postDetailDialog.previousPost')}
              className="absolute left-5 top-1/2 -translate-y-1/2 z-30 h-10 w-10 rounded-full bg-background/70 border-border backdrop-blur-md hover:bg-primary hover:text-primary-foreground"
            >
              <ChevronLeft className="h-5 w-5" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={goNextArticle}
              disabled={currentIndex >= totalPosts - 1}
              aria-label={t('postDetailDialog.nextPost')}
              className="absolute right-5 top-1/2 -translate-y-1/2 z-30 h-10 w-10 rounded-full bg-background/70 border-border backdrop-blur-md hover:bg-primary hover:text-primary-foreground"
            >
              <ChevronRight className="h-5 w-5" />
            </Button>
          </>
        )}

        {/* Photo zoom layer (desktop equivalent of the mobile fullscreen):
            CSS fullscreen over everything, the ORIGINAL full-resolution file
            (the only place the desktop dialog loads it), native browser
            pinch/scroll zoom. Click the backdrop to close — halves click + segments below. */}
        {isPhotoZoom && currentImage && (
          <div
            className="fixed inset-0 z-[60] bg-black flex items-center justify-center overflow-auto"
            onClick={() => setIsPhotoZoom(false)}
          >
            <img
              src={originalUrl || '/placeholder.svg'}
              alt={post.title || t('common.postImage')}
              className="max-w-full max-h-full object-contain"
              onClick={(e) => {
                // Halves click: next/previous photo, keyboard-identical
                // semantics (past the ends: adjacent article; the zoom
                // then closes via the [isOpen, post.id] reset effect).
                // stopPropagation: the backdrop-close fires on the
                // backdrop only.
                e.stopPropagation();
                const r = e.currentTarget.getBoundingClientRect();
                if (e.clientX >= r.x + r.width / 2) {
                  handleNextMedia();
                } else {
                  handlePreviousMedia();
                }
              }}
              onError={(e) => {
                const img = e.currentTarget;
                img.onerror = null;
                img.src = '/placeholder.svg';
                showError(t('postDetailDialog.failedToLoadImage'));
              }}
            />
            {items.length > 1 && (
              // Story-like segments at the bottom of the zoom layer —
              // same look as the stage's; click jumps to the photo.
              // stopPropagation so the backdrop-close does not fire.
              <div
                className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5"
                onClick={(e) => e.stopPropagation()}
              >
                {items.map((_, idx) => (
                  <button
                    key={idx}
                    aria-label={t('postDetailDialog.postDetails') + ' ' + (idx + 1)}
                    onClick={() => setCurrentMediaIndex(idx)}
                    className={cn(
                      "h-[3px] rounded-full transition-colors",
                      items.length > 8 ? "w-4" : "w-8",
                      idx === currentMediaIndex ? "bg-white" : "bg-white/30 hover:bg-white/50",
                    )}
                  />
                ))}
              </div>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsPhotoZoom(false)}
              className="absolute top-2 right-2 bg-background/70 rounded-full hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit"
            >
              <Minimize className="h-5 w-5" />
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default PostDetailDialog;
