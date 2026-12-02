"use client";

import React, { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Maximize,
  Minimize,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  X,
  MapPin,
} from "lucide-react";
import { format } from "date-fns";
import MapComponent from "./MapComponent";
import { showError } from "@/utils/toast";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getAvatarInitials } from "@/lib/utils";
import { Post, MediaInfo, Journey } from "@/types";
import { useTranslation } from "react-i18next";
import { getDateFnsLocale } from "@/utils/date-locales";
import {
  thumbnailUrl,
  currentDialogThumbWidth,
  fullSizeUrl,
} from "@/utils/mediaUrls";
import { resolveArticleSwipe, SWIPE_THRESHOLD } from "@/utils/articleGestures";
import { usePlaceName } from "@/utils/placeName";

export interface MobileArticleViewProps {
  post: Post;
  isOpen: boolean;
  onClose: () => void;
  currentIndex: number;
  totalPosts: number;
  onNext: () => void;
  onPrevious: () => void;
  journey: Journey | null;
}

type ImageInfo = Extract<MediaInfo, { type: "image" }>;

/* ── Gesture tuning ─────────────────────────────────────────────────
 * Horizontal reader: the vertical axis is the article column's native
 * scroll (momentum, overscroll contained), the horizontal axis navigates —
 * photos inside the photo zone (continuing to the next article at the
 * carousel's ends), articles everywhere else (text included). No pull ring,
 * no vertical navigation: each axis does exactly one job. */
const GESTURE_ARM = 10; // px before an undecided gesture commits to a mode
const SLIDE_MS = 320;   // article slide transition duration

type GestureMode = "undecided" | "horizontal" | null;

interface GestureState {
  mode: GestureMode;
  startX: number;
  startY: number;
  /** The gesture started inside the photo carousel zone. */
  inPhoto: boolean;
}

/**
 * Fullscreen mobile article view — horizontal reader (design "A",
 * docs/mockups/mobile-article-redesign.html + I3 map band). Single
 * scrollable column: photo, map band and text scroll together, the images
 * leave the screen while reading. The photo zoom layer is a CSS fullscreen
 * state (no fullscreen API — iOS) holding the only original-resolution
 * img in the DOM.
 */
const MobileArticleView: React.FC<MobileArticleViewProps> = ({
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

  const [currentMediaIndex, setCurrentMediaIndex] = useState(0);
  const [isPhotoZoom, setIsPhotoZoom] = useState(false);
  // Expanded I3 map band (fine strip under the photo → full frame on tap).
  const [isMapExpanded, setIsMapExpanded] = useState(false);
  // Slide transition: the leaving article (ghost layer) + its direction
  // (fingerDir +1 = finger moved left = toward the next list item).
  const [slide, setSlide] = useState<{ fingerDir: 1 | -1; prevPost: Post } | null>(null);

  // Short place name for the location chip (reverse geocoding of the live
  // post's coordinates — the ghost layer shows the icon only, it lives for
  // the 320 ms of the slide).
  const placeName = usePlaceName(post.coordinates);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const gesture = useRef<GestureState>({ mode: null, startX: 0, startY: 0, inPhoto: false });
  const slideActiveRef = useRef(false);
  const slideTimerRef = useRef<number | null>(null);
  // Media index at gesture time: the touch handlers live in an [isOpen]
  // effect, the state they must read comes through this ref (stale
  // otherwise after the first photo change).
  const mediaIndexRef = useRef(0);
  // Timestamp of the last resolved swipe: a photo tap (zoom) right after a
  // swipe must not fire (browsers can send a trailing click).
  const lastSwipeAtRef = useRef(0);
  // True while a history entry pushed by this view is still unconsumed:
  // the ✕ must go through history.back() (consuming the entry, the
  // popstate listener then closes the view) instead of calling onClose
  // directly, or the entry would stay orphaned behind the app.
  const pushedHistoryRef = useRef(false);

  // Fresh-at-gesture-time values: native touch handlers live in an
  // [isOpen] effect, so everything they read must come through this ref,
  // not from the render closure (post/index change after commits).
  const latest = useRef({ post, currentIndex, totalPosts, onNext, onPrevious });
  latest.current = { post, currentIndex, totalPosts, onNext, onPrevious };

  useEffect(() => {
    // Reset media index, zoom, map band and slide state when the view
    // opens/closes and when the navigated-to post changes while open.
    setCurrentMediaIndex(0);
    setIsPhotoZoom(false);
    setIsMapExpanded(false);
  }, [isOpen, post.id]);

  // Lock the background page (timeline) while the view is open: no scroll
  // chaining to the feed behind.
  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isOpen]);

  // Clear a pending slide timer on unmount.
  useEffect(() => {
    return () => {
      if (slideTimerRef.current !== null) window.clearTimeout(slideTimerRef.current);
    };
  }, []);

  // Android back button support: on open, push one history entry and
  // close the view when it is popped. Pushed ONLY on open — navigating
  // to another post keeps the view open (same entry) and must not stack
  // new ones. Known accepted: back while the photo zoom layer is open
  // closes the whole view (the zoom is a plain CSS layer, not a history
  // step), and a programmatic close by the parent leaves the pushed
  // entry orphaned (one dead back press later).
  useEffect(() => {
    if (!isOpen) return;
    // Idempotent per open: React StrictMode double-invokes effects in
    // dev (run → cleanup → run on the same instance, refs retained) —
    // without the guard each open would stack two entries and leave one
    // orphaned (a dead back press).
    if (!pushedHistoryRef.current) {
      window.history.pushState({ matkaArticleView: true }, "");
      pushedHistoryRef.current = true;
    }
    const handlePopState = () => {
      pushedHistoryRef.current = false;
      onClose();
    };
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
    // onClose is deliberately excluded: its identity changes on every
    // parent render (Index/PublicJourneyPage pass a fresh closure), and
    // re-running this effect while open would push extra entries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  /**
   * ✕ button: consume the pushed history entry (history.back()) when we
   * pushed one — the popstate listener then performs the single onClose —
   * and fall back to a direct onClose when we didn't.
   */
  const handleCloseFromButton = () => {
    if (pushedHistoryRef.current) {
      window.history.back();
    } else {
      onClose();
    }
  };

  const handleNextMedia = () => {
    const items = latest.current.post.media_items;
    if (items && items.length > 0) {
      setCurrentMediaIndex((prev) => (prev === items.length - 1 ? 0 : prev + 1));
    }
  };

  const handlePreviousMedia = () => {
    const items = latest.current.post.media_items;
    if (items && items.length > 0) {
      setCurrentMediaIndex((prev) => (prev === 0 ? items.length - 1 : prev - 1));
    }
  };

  // Native touch listeners. touch-action: pan-y on the root keeps the
  // vertical axis entirely native (the column scrolls with momentum, we
  // never preventDefault it) while horizontal drags produce no native
  // behaviour at all — so the listeners can stay passive.
  useEffect(() => {
    if (!isOpen) return;
    const root = rootRef.current;
    if (!root) return;

    // Elements whose native touch behaviour must win over our gestures.
    const bail = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || typeof target.closest !== "function") return true;
      return !!target.closest("video, .leaflet-container");
    };

    const canGoArticle = (dir: 1 | -1) => {
      const { currentIndex: ci, totalPosts: total } = latest.current;
      const target = ci + dir;
      return total > 1 && target >= 0 && target < total;
    };

    const commitArticle = (fingerDir: 1 | -1) => {
      const { post: current, onNext: next, onPrevious: prev } = latest.current;
      slideActiveRef.current = true;
      setSlide({ fingerDir, prevPost: current });
      if (fingerDir > 0) next();
      else prev();
      slideTimerRef.current = window.setTimeout(() => {
        slideTimerRef.current = null;
        slideActiveRef.current = false;
        setSlide(null);
      }, SLIDE_MS);
    };

    const onTouchStart = (e: TouchEvent) => {
      const g = gesture.current;
      if (e.touches.length !== 1 || slideActiveRef.current || bail(e)) {
        g.mode = null;
        return;
      }
      g.mode = "undecided";
      g.startX = e.touches[0].clientX;
      g.startY = e.touches[0].clientY;
      g.inPhoto = !!(e.target as HTMLElement)?.closest?.("[data-photozone]");
    };

    const onTouchMove = (e: TouchEvent) => {
      const g = gesture.current;
      if (g.mode !== "undecided" || e.touches.length !== 1) return;
      const dxTotal = g.startX - e.touches[0].clientX;
      const dyTotal = g.startY - e.touches[0].clientY; // + = finger moved up
      if (Math.abs(dyTotal) > GESTURE_ARM && Math.abs(dyTotal) >= Math.abs(dxTotal)) {
        // Vertical first: native column scroll owns the gesture.
        g.mode = null;
        return;
      }
      if (Math.abs(dxTotal) > GESTURE_ARM) {
        g.mode = "horizontal";
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const g = gesture.current;
      // A finger still down means an aborted gesture (pinch): drop it.
      if (e.touches.length > 0) {
        g.mode = null;
        return;
      }
      if (g.mode !== "horizontal") {
        g.mode = null;
        return;
      }
      g.mode = null;

      const endX = e.changedTouches[0]?.clientX ?? g.startX;
      const endY = e.changedTouches[0]?.clientY ?? g.startY;
      const dx = g.startX - endX;
      const dy = g.startY - endY;
      lastSwipeAtRef.current = Date.now();

      if (g.inPhoto) {
        // Photo zone: horizontal swipes run the carousel; past its ends,
        // the same swipe continues to the next/previous article.
        const swipe = resolveArticleSwipe(dx, dy);
        const items = latest.current.post.media_items ?? [];
        const len = items.length;
        const idx = Math.min(mediaIndexRef.current, Math.max(len - 1, 0));
        if (swipe === "photo-next") {
          if (len > 0 && idx >= len - 1) {
            if (canGoArticle(1)) commitArticle(1);
          } else handleNextMedia();
          return;
        }
        if (swipe === "photo-previous") {
          if (idx <= 0) {
            if (canGoArticle(-1)) commitArticle(-1);
          } else handlePreviousMedia();
          return;
        }
        return;
      }

      // Everywhere else (text included): a horizontal swipe navigates
      // articles. Under the threshold or not dominant: a tap, ignore.
      if (Math.abs(dx) > SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) {
        const fingerDir: 1 | -1 = dx > 0 ? 1 : -1;
        if (canGoArticle(fingerDir)) commitArticle(fingerDir);
      }
    };

    root.addEventListener("touchstart", onTouchStart, { passive: true });
    root.addEventListener("touchmove", onTouchMove, { passive: true });
    root.addEventListener("touchend", onTouchEnd);
    root.addEventListener("touchcancel", onTouchEnd);
    return () => {
      root.removeEventListener("touchstart", onTouchStart);
      root.removeEventListener("touchmove", onTouchMove);
      root.removeEventListener("touchend", onTouchEnd);
      root.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [isOpen]);

  /** Media index at gesture time, clamped like the render below. Kept
   *  fresh on every render for the [isOpen]-scoped touch handlers. */
  useEffect(() => {
    mediaIndexRef.current = effectiveMediaIndex;
  });

  // Preload the next carousel image (the one after the currently viewed
  // media, wrap-around like the chevrons/dots) so swiping to it is
  // instant instead of showing a loading gap.
  useEffect(() => {
    const items = post.media_items;
    if (!isOpen || !items || items.length < 2) return;
    const next = items[(currentMediaIndex + 1) % items.length];
    if (!next || next.type !== "image") return;
    const url = thumbnailUrl(fullSizeUrl(next), currentDialogThumbWidth());
    if (!url) return;
    const img = new Image();
    img.src = url;
    // post.media_items is recreated on every render; the effect must
    // react to the media actually being viewed, not to the array identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, post.id, currentMediaIndex]);

  // Effective media index, clamped at render: the [isOpen, post.id]
  // reset runs after paint, so a post-changing commit must not render
  // even one frame pointing past the new post's (shorter) media list.
  const effectiveMediaIndex = Math.min(
    currentMediaIndex,
    Math.max((post.media_items?.length ?? 0) - 1, 0),
  );

  /** True when a recently resolved swipe makes a trailing click a zoom-risk. */
  const swipeJustHappened = () => Date.now() - lastSwipeAtRef.current < 350;

  /**
   * The article body (header, photo carousel, map band, text), shared by
   * the live layer and the leaving ghost layer of the slide transition.
   * The ghost renders the previous post with media index 0 and no
   * interactive chrome (it is pointer-events-none and lives for SLIDE_MS).
   */
  const renderBody = (p: Post, ghost: boolean) => {
    const mediaIndex = ghost
      ? 0
      : Math.min(effectiveMediaIndex, Math.max((p.media_items?.length ?? 0) - 1, 0));
    const items = p.media_items ?? [];
    const hasMedia = items.length > 0;
    const authorDisplayName = p.author_name && p.author_surname
      ? `${p.author_name} ${p.author_surname}`
      : p.author_name || p.author_username;

    return (
      <>
        {/* Header: author + date, location pin. No counters. The ✕ is
            anchored at the top-right corner of the view, outside this
            scrollable column (rendered at the root level). */}
        <div className="flex items-center gap-3 p-4 pr-14 flex-none">
          {p.author_profile_image_url ? (
            <Avatar className="h-10 w-10 flex-none">
              <AvatarImage src={p.author_profile_image_url} alt={authorDisplayName} />
            </Avatar>
          ) : (
            <Avatar className="h-10 w-10 flex-none">
              <AvatarFallback className="bg-primary text-primary-foreground text-lg">
                {getAvatarInitials(p.author_name, p.author_username)}
              </AvatarFallback>
            </Avatar>
          )}
          <div className="min-w-0">
            <p className="font-semibold text-foreground truncate">
              {authorDisplayName}
            </p>
            <p className="text-sm text-muted-foreground">
              {format(new Date(p.created_at), "PPP p", { locale: currentLocale })}
            </p>
          </div>
          {p.coordinates && (
            <MapPin className="h-4 w-4 text-muted-foreground flex-none" />
          )}
        </div>

        {hasMedia && (
          // Photo carousel: fixed-height zone, photos in FILL mode (slight
          // crop — object-cover), swipes change photos and continue to the
          // next article at the carousel's ends.
          <div
            data-photozone
            className="relative flex-none bg-black overflow-hidden h-[46vh]"
          >
            <div
              className="flex h-full transition-transform duration-[250ms] ease-out"
              style={{ transform: `translateX(${-mediaIndex * 100}%)` }}
            >
              {items.map((m, idx) => {
                if (m.type === "image") {
                  const original = fullSizeUrl(m);
                  const displaySrc = thumbnailUrl(original, currentDialogThumbWidth()) ?? original;
                  return (
                    <div key={idx} className="relative flex-[0_0_100%] h-full">
                      <img
                        // Article view: the dialog thumbnail variant (w800
                        // or w1600); only the zoom layer below fetches the
                        // original full-resolution file.
                        src={displaySrc}
                        alt={p.title || t("common.postImage")}
                        className="w-full h-full object-cover"
                        onClick={() => {
                          if (!ghost && !swipeJustHappened()) setIsPhotoZoom(true);
                        }}
                        onError={(e) => {
                          // Failed variant: retry the original before giving
                          // up on the placeholder (attribute read back:
                          // element.src is absolute). A non-/thumbs/ src is
                          // already the original and goes straight to the
                          // placeholder.
                          const img = e.currentTarget;
                          if (img.getAttribute("src")?.startsWith("/thumbs/")) {
                            img.onerror = () => {
                              img.onerror = null;
                              img.src = "/placeholder.svg";
                              showError(t("postDetailDialog.failedToLoadImage"));
                            };
                            img.src = original || "/placeholder.svg";
                            return;
                          }
                          img.src = "/placeholder.svg";
                          img.onerror = null;
                          showError(t("postDetailDialog.failedToLoadImage"));
                        }}
                      />
                    </div>
                  );
                }
                if (m.type === "video" && m.url) {
                  return (
                    <div key={idx} className="flex-[0_0_100%] h-full flex items-center justify-center">
                      <video
                        src={m.url}
                        controls
                        className="max-w-full max-h-full object-contain"
                        // Control scrubbing must not resolve as gestures: the
                        // touch handlers bail on video targets anyway, this
                        // keeps React's synthetic handlers out of the way too.
                        onTouchStart={(e) => e.stopPropagation()}
                        onTouchEnd={(e) => e.stopPropagation()}
                      />
                    </div>
                  );
                }
                return null;
              })}
            </div>

            {!ghost && items.length > 1 && (
              <>
                {/* Media Navigation Buttons */}
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handlePreviousMedia}
                  className="absolute left-2 top-1/2 -translate-y-1/2 bg-background/70 rounded-full hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit z-10"
                >
                  <ChevronLeft className="h-5 w-5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleNextMedia}
                  className="absolute right-2 top-1/2 -translate-y-1/2 bg-background/70 rounded-full hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit z-10"
                >
                  <ChevronRight className="h-5 w-5" />
                </Button>
                {/* Media Indicators */}
                <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex space-x-1 z-10">
                  {items.map((_, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        "h-2 w-2 rounded-full bg-white/50",
                        idx === mediaIndex && "bg-white"
                      )}
                    />
                  ))}
                </div>
              </>
            )}

            {!ghost && items[mediaIndex]?.type === "image" && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("mobileArticleView.photoFullscreen")}
                onClick={() => setIsPhotoZoom(true)}
                className="absolute top-2 right-2 bg-background/70 rounded-full hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit z-10"
              >
                <Maximize className="h-5 w-5" />
              </Button>
            )}
          </div>
        )}

        {/* Located post: I3 map band under the photo (fine strip, always a
            bit visible, tap = full frame, chip "place" — no coordinates).
            No media at all: the map zone stands in for the photo. */}
        {p.coordinates && (
          hasMedia ? (
            <div
              className={cn(
                "relative flex-none overflow-hidden transition-[height] duration-300 ease-out",
                isMapExpanded ? "h-[70vh]" : "h-[120px]",
              )}
              onClick={() => !ghost && setIsMapExpanded((v) => !v)}
            >
              <MapComponent
                coordinates={p.coordinates}
                zoom={13}
                className="w-full h-full rounded-none"
                mapRefreshKey={isMapExpanded ? 1 : 0}
              />
              <span className="absolute top-2 left-2 z-[400] pointer-events-none flex items-center gap-1.5 text-xs text-foreground bg-card/85 border border-border rounded-full px-2.5 py-1 backdrop-blur-sm">
                <MapPin className="h-3.5 w-3.5 text-primary" />
                {!ghost && placeName}
              </span>
              {/* Expand/collapse affordance: mirrors the tap-anywhere
                  toggle, visible so the map band doesn't read as static. */}
              {!ghost && (
                <span className="absolute top-2 right-2 z-[400] flex items-center justify-center h-8 w-8 text-foreground bg-card/85 border border-border rounded-full backdrop-blur-sm shadow-sm">
                  {isMapExpanded ? (
                    <ChevronDown className="h-5 w-5" />
                  ) : (
                    <ChevronUp className="h-5 w-5" />
                  )}
                </span>
              )}
            </div>
          ) : (
            <div className="flex-none h-[40vh]">
              <MapComponent
                coordinates={p.coordinates}
                zoom={12}
                className="w-full h-full rounded-none"
              />
            </div>
          )
        )}

        {/* Article text: title + message, in the same single scrollable
            column as the photo and the map (the reading principle: the
            text chases the images out of the screen). */}
        <div className={cn("p-4", ghost && "pointer-events-none")}>
          {p.title && (
            <h3 className="text-2xl font-bold mb-2 text-foreground">{p.title}</h3>
          )}
          <p className="text-lg text-foreground whitespace-pre-wrap mb-4 text-justify">
            {p.message}
          </p>
        </div>
      </>
    );
  };

  const currentMedia = post.media_items?.[effectiveMediaIndex];
  const currentImage = currentMedia?.type === "image" ? currentMedia : undefined;
  const originalUrl = currentImage ? fullSizeUrl(currentImage) : "";

  if (!isOpen) return null;

  return (
    <>
      <div
        ref={rootRef}
        // touch-action pan-y: the article column scrolls natively on the
        // vertical axis (momentum kept); horizontal swipes are ours.
        className="fixed inset-0 z-50 bg-background"
        style={{ touchAction: "pan-y" }}
      >
        {/* Live layer: the current post. During a slide transition it
            enters from the side opposite the swipe direction. */}
        <div
          className={cn(
            "absolute inset-0 flex flex-col overflow-y-auto overscroll-contain",
            slide && (slide.fingerDir > 0 ? "mav-h-in-next" : "mav-h-in-prev"),
          )}
        >
          {renderBody(post, false)}
        </div>

        {/* Ghost layer: the leaving post, sliding out in the swipe
            direction. Non-interactive, unmounted after SLIDE_MS. */}
        {slide && (
          <div
            className={cn(
              "absolute inset-0 z-10 flex flex-col bg-background pointer-events-none overflow-hidden",
              slide.fingerDir > 0 ? "mav-h-out-next" : "mav-h-out-prev",
            )}
          >
            {renderBody(slide.prevPost, true)}
          </div>
        )}

        {/* Close ✕: anchored at the top-right corner of the view, above
            the sliding layers, so it neither scrolls nor slides. */}
        <Button
          variant="ghost"
          size="icon"
          onClick={handleCloseFromButton}
          className="absolute top-1.5 right-1.5 z-20"
        >
          <X className="h-5 w-5" />
        </Button>
      </div>

      {/* Photo zoom layer: mounted only while zoomed, so the original
          URL is fetched only in this state. Sits outside the gesture
          root on purpose — no swipe navigation here, and the browser's
          native pinch (default touch-action) handles the image. */}
      {isPhotoZoom && currentImage && (
        <div className="fixed inset-0 z-[60] bg-black flex items-center justify-center">
          <img
            src={originalUrl || "/placeholder.svg"}
            alt={post.title || t("common.postImage")}
            className="max-w-full max-h-full object-contain"
            onError={(e) => {
              // The original (already the src here) failed: placeholder,
              // same fallback as the article-zone img.
              const img = e.currentTarget;
              img.onerror = null;
              img.src = "/placeholder.svg";
              showError(t("postDetailDialog.failedToLoadImage"));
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
    </>
  );
};

export default MobileArticleView;
