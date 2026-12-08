"use client";

import React, { useState, useRef, useEffect } from 'react';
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
 * On a photo change the stage keeps two layers for the transition: the
 * outgoing photo fades OUT while the incoming one fades in over the
 * blurred backdrop — a sequential dissolve, never both photos stacked
 * at full opacity. The entering layer is hidden (opacity-0) until its
 * bitmap is decoded, so the fade always plays on a loaded image. Keys
 * force separate <img> elements so the browser keeps both decoded
 * bitmaps; the old layer is pruned once fully covered. On article change
 * the component remounts (key={post.id} in the dialog): single layer,
 * NO entrance animation of its own — the article transition (ghost
 * dissolve) carries it; a second zoom/fade on top of it is what read as
 * a late "pop in". */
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
}> = ({ src, alt, originalUrl }) => {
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
              if (img && img.complete && img.naturalWidth > 0) markLoaded(l.key);
            }}
            onLoad={() => markLoaded(l.key)}
            className={cn(
              "rounded-lg object-contain",
              isLast
                ? // In flow: sizes the cell. Photo change → sequential
                  // fade-in once decoded; article change (fresh mount) →
                  // no animation at all, the article transition carries
                  // it (a second zoom/fade on top of it read as a late
                  // "pop in").
                  cn(
                    "[grid-area:1/1] justify-self-center w-auto h-auto max-w-[78vw] max-h-[64vh]",
                    isPhotoChange && newestLoaded && "adv-photo-fade-in",
                    !newestLoaded && "opacity-0",
                  )
                : // Outgoing: fades out (the incoming one fades in over
                  // the blurred backdrop once decoded — never both photos
                  // stacked at full opacity).
                  cn(
                    "absolute inset-0 m-auto w-auto h-auto max-w-[78vw] max-h-[64vh]",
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
 * rupture. Photos: navrow (white chevrons + story-like segments) as grid
 * row 2 of the stage → exactly the photo's width; crossfade 380 ms; next
 * photo preloaded; the whole row disappears on single-photo articles. NO
 * counters (photo or article). Articles: visible side buttons mid-height
 * (click on the button ONLY — no hot zones) + keyboard ← →; the scene
 * slides in from the side on change.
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
    // Reset media index and transition state when the dialog opens/closes.
    if (isOpen) {
      setCurrentMediaIndex(0);
      setSlide(null);
      setIsPhotoZoom(false);
      pendingDirRef.current = null;
      prevPostRef.current = null;
    }
  }, [isOpen]);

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

  // Keyboard ← → navigates articles (button-only on screen: no hot zones).
  useEffect(() => {
    if (!isOpen || isMobile) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && currentIndex > 0) {
        pendingDirRef.current = -1;
        onPrevious();
      } else if (e.key === 'ArrowRight' && currentIndex < totalPosts - 1) {
        pendingDirRef.current = 1;
        onNext();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isMobile, currentIndex, totalPosts, onNext, onPrevious]);

  // Preload the next photo of the carousel so the chevron/segment click is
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

  const handleNextMedia = () => {
    if (items.length > 0 && currentMediaIndex < items.length - 1) {
      setCurrentMediaIndex(currentMediaIndex + 1);
    }
  };

  const handlePreviousMedia = () => {
    if (currentMediaIndex > 0) {
      setCurrentMediaIndex(currentMediaIndex - 1);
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
            // Stage: grid rows 1 (photo + transition layers) and 2 (navrow
            // → exactly the photo's width). Hidden navrow on single-photo
            // articles. The photo cell clips the push (slides stay within
            // the photo's frame).
            <div className="grid [grid-template-columns:minmax(0,1fr)] w-fit mt-7">
              <div className="[grid-area:1/1] relative overflow-hidden rounded-lg">
                {image ? (
                  ghost ? (
                    // Static first photo — it was on screen a moment ago,
                    // its bitmap is cached and renders instantly.
                    <img
                      src={pDisplaySrc}
                      alt={p.title || t('common.postImage')}
                      className="[grid-area:1/1] relative z-10 justify-self-center w-auto h-auto max-w-[78vw] max-h-[64vh] rounded-lg object-contain"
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
                    />
                  )
                ) : null}
                {!ghost && image && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('mobileArticleView.photoFullscreen')}
                    onClick={() => setIsPhotoZoom(true)}
                    className="absolute top-2 right-2 z-10 h-9 w-9 rounded-full bg-black/40 text-white hover:bg-black/60 hover:ring-2 hover:ring-ring hover:text-inherit"
                  >
                    <Maximize className="h-5 w-5" />
                  </Button>
                )}
                {!ghost && media?.type === 'video' && media.url && (
                  <video
                    src={media.url}
                    controls
                    className="[grid-area:1/1] justify-self-center w-auto h-auto max-w-[78vw] max-h-[64vh] rounded-lg"
                  />
                )}
              </div>

              {!ghost && pItems.length > 1 && (
                <div className="[grid-area:2/1] w-full flex items-center justify-between mt-3.5 px-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={handlePreviousMedia}
                    disabled={currentMediaIndex <= 0}
                    aria-label={t('postDetailDialog.previousPost')}
                    className="h-8 w-8 rounded-full text-white hover:bg-primary hover:text-primary-foreground"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </Button>
                  {/* Story-like segments, centered between the chevrons. */}
                  <div className="flex gap-1.5 items-center">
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
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={handleNextMedia}
                    disabled={currentMediaIndex >= pItems.length - 1}
                    aria-label={t('postDetailDialog.nextPost')}
                    className="h-8 w-8 rounded-full text-white hover:bg-primary hover:text-primary-foreground"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </Button>
                </div>
              )}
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
              <ChevronDown className="h-5 w-5" />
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
            pinch/scroll zoom. Click the backdrop to close. */}
        {isPhotoZoom && currentImage && (
          <div
            className="fixed inset-0 z-[60] bg-black flex items-center justify-center overflow-auto"
            onClick={() => setIsPhotoZoom(false)}
          >
            <img
              src={originalUrl || '/placeholder.svg'}
              alt={post.title || t('common.postImage')}
              className="max-w-full max-h-full object-contain"
              onClick={(e) => e.stopPropagation()}
              onError={(e) => {
                const img = e.currentTarget;
                img.onerror = null;
                img.src = '/placeholder.svg';
                showError(t('postDetailDialog.failedToLoadImage'));
              }}
            />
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
