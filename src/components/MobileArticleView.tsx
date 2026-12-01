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
import { thumbnailUrl, currentDialogThumbWidth } from "@/utils/mediaUrls";
import { resolveArticleSwipe } from "@/utils/articleGestures";

export interface MobileArticleViewProps {
  post: Post;
  isOpen: boolean;
  onClose: () => void;
  currentIndex: number;
  totalPosts: number;
  onNext: () => void;
  onPrevious: () => void;
  journey: Journey | null;
  /**
   * Index delta (±1) that moves toward a MORE RECENT post — the list order
   * differs per page (newest-first lists use -1, oldest-first use +1).
   * Pulling down navigates toward newer, pulling up toward older.
   * @default -1
   */
  newerDirection?: 1 | -1;
}

type ImageInfo = Extract<MediaInfo, { type: "image" }>;

/**
 * Full-resolution URL of an image media item, in PostDetailDialog's
 * preference order — what the zoom layer shows and what a failed
 * thumbnail retries. Same helper as PostMediaFrame's private one (kept
 * local here: mediaUrls.ts does not export it).
 */
function fullSizeUrl(image: ImageInfo): string {
  return image.urls.large ?? image.urls.original ?? image.urls.medium ?? "";
}

/* ── Gesture tuning ─────────────────────────────────────────────────
 * Native scrolling wins wherever the article text can still scroll in
 * the drag direction. A vertical pull arms ONLY outside the text zone
 * (photo, header, map stand-in), on text shorter than its container, or
 * at the text's scroll boundary in the drag direction (Gmail-style
 * pull-to-refresh arming). An armed pull fills the progress ring; a
 * full ring at release navigates: pull down → more recent article,
 * pull up → older article. Horizontal swipes on the photo zone keep
 * switching photos. */
const PULL_THRESHOLD = 110; // px of pull for a full ring
const GESTURE_ARM = 10;     // px before an undecided gesture commits to a mode
const RING_TRAVEL = 26;     // max px the ring drifts with the finger
const RING_RADIUS = 22;
const RING_CIRC = 2 * Math.PI * RING_RADIUS;
const SLIDE_MS = 340;       // article slide transition duration

type GestureMode = "undecided" | "scroll" | "pull" | "horizontal";

interface GestureState {
  mode: GestureMode | null;
  startX: number;
  startY: number;
  /** The gesture started inside the scrollable text zone. */
  inText: boolean;
  dir: 1 | -1;
}

/**
 * Fullscreen mobile article view (photo-first). Vertical navigation is a
 * pull-to-navigate ring (see constants above); the photo zoom layer is a
 * CSS fullscreen state (no fullscreen API — iOS), holding the only
 * original-resolution img in the DOM.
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
  newerDirection = -1,
}) => {
  const { t } = useTranslation();
  const currentLocale = getDateFnsLocale();

  const [currentMediaIndex, setCurrentMediaIndex] = useState(0);
  const [isPhotoZoom, setIsPhotoZoom] = useState(false);
  // Live ring state during a pull (dir: +1 = pulling up, -1 = pulling down).
  const [pull, setPull] = useState<{ dir: 1 | -1; prog: number; travel: number } | null>(null);
  // Slide transition: the leaving article (ghost layer) + its direction.
  const [slide, setSlide] = useState<{ fingerDir: 1 | -1; prevPost: Post } | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLDivElement | null>(null);
  const gesture = useRef<GestureState>({
    mode: null, startX: 0, startY: 0, inText: false, dir: 1,
  });
  const slideActiveRef = useRef(false);
  const slideTimerRef = useRef<number | null>(null);
  // True while a history entry pushed by this view is still unconsumed:
  // the ✕ must go through history.back() (consuming the entry, the
  // popstate listener then closes the view) instead of calling onClose
  // directly, or the entry would stay orphaned behind the app.
  const pushedHistoryRef = useRef(false);

  // Fresh-at-gesture-time values: native touch handlers live in an
  // [isOpen] effect, so everything they read must come through this ref,
  // not from the render closure (post/index change after commits).
  const latest = useRef({ post, currentIndex, totalPosts, newerDirection, onNext, onPrevious });
  latest.current = { post, currentIndex, totalPosts, newerDirection, onNext, onPrevious };

  useEffect(() => {
    // Reset media index, zoom, ring and slide state when the view
    // opens/closes and when the navigated-to post changes while open.
    setCurrentMediaIndex(0);
    setIsPhotoZoom(false);
    setPull(null);
    if (textRef.current) textRef.current.scrollTop = 0;
  }, [isOpen, post.id]);

  // Lock the background page (timeline) while the view is open: no scroll
  // chaining to the feed behind, fixing the "timeline scrolls behind the
  // article" bug regardless of the article text's own scroll state.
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

  // Native (non-passive) touch listeners: the pull must be able to
  // preventDefault native scrolling once armed, which React's synthetic
  // passive touchmove cannot do.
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

    const canGo = (dir: 1 | -1) => {
      const { currentIndex: ci, totalPosts: total, newerDirection: nd } = latest.current;
      const delta = dir < 0 ? nd : -nd; // pull down = newer, pull up = older
      const target = ci + delta;
      return total > 1 && target >= 0 && target < total;
    };

    const commit = (fingerDir: 1 | -1) => {
      const { post: current, onNext: next, onPrevious: prev, newerDirection: nd } = latest.current;
      const delta = fingerDir < 0 ? nd : -nd;
      slideActiveRef.current = true;
      setSlide({ fingerDir, prevPost: current });
      if (delta > 0) next();
      else prev();
      slideTimerRef.current = window.setTimeout(() => {
        slideTimerRef.current = null;
        slideActiveRef.current = false;
        setSlide(null);
      }, SLIDE_MS);
    };

    // Whether the text zone can still scroll natively in the finger's
    // direction (finger up = scrolling down toward the bottom).
    const canScrollText = (dir: 1 | -1) => {
      const el = textRef.current;
      if (!el) return false;
      return dir > 0
        ? el.scrollTop < el.scrollHeight - el.clientHeight - 1
        : el.scrollTop > 0;
    };

    const onTouchStart = (e: TouchEvent) => {
      const g = gesture.current;
      if (e.touches.length !== 1 || slideActiveRef.current || bail(e)) {
        g.mode = null;
        setPull(null);
        return;
      }
      g.mode = "undecided";
      g.startX = e.touches[0].clientX;
      g.startY = e.touches[0].clientY;
      // Native scrolling only engages for touches starting INSIDE the
      // text zone (it scrolls its ancestors, never a sibling below).
      g.inText = textRef.current?.contains(e.target as Node) ?? false;
      g.dir = 1;
    };

    const onTouchMove = (e: TouchEvent) => {
      const g = gesture.current;
      if (g.mode === null || e.touches.length !== 1) return;
      const dxTotal = g.startX - e.touches[0].clientX;
      const dyTotal = g.startY - e.touches[0].clientY; // + = finger moved up

      if (g.mode === "undecided") {
        if (Math.abs(dxTotal) > Math.abs(dyTotal) && Math.abs(dxTotal) > GESTURE_ARM) {
          g.mode = "horizontal"; // photo swipe; horizontal is never panned natively
          return;
        }
        if (Math.abs(dyTotal) > GESTURE_ARM) {
          const dir: 1 | -1 = dyTotal >= 0 ? 1 : -1;
          if (!g.inText || !canScrollText(dir)) {
            // Outside the text zone, or the text cannot scroll any
            // further that way: the drag is ours — reserve it before the
            // browser engages anything (preventDefault only works early).
            e.preventDefault();
            if (canGo(dir)) {
              g.mode = "pull";
              g.dir = dir;
            } else {
              g.mode = "scroll"; // nothing to navigate to that way either
            }
          } else {
            g.mode = "scroll"; // the text scrolls natively, with momentum
          }
        }
        return;
      }

      if (g.mode === "pull") {
        e.preventDefault();
        // Only displacement in the pull direction fills the ring;
        // reversing the finger drains it. The ring itself drifts with
        // the finger either way.
        const signed = (dyTotal * g.dir) / PULL_THRESHOLD;
        const prog = Math.max(0, signed);
        const travel = Math.max(-RING_TRAVEL, Math.min(RING_TRAVEL, -dyTotal * 0.25));
        setPull({ dir: g.dir, prog, travel });
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const g = gesture.current;
      if (g.mode === null) return;
      // A finger still down means an aborted gesture (pinch): drop it.
      if (e.touches.length > 0) {
        g.mode = null;
        setPull(null);
        return;
      }
      const mode = g.mode;
      g.mode = null;
      const endX = e.changedTouches[0]?.clientX ?? g.startX;
      const endY = e.changedTouches[0]?.clientY ?? g.startY;
      const dx = g.startX - endX;
      const dy = g.startY - endY;

      if (mode === "horizontal") {
        const swipe = resolveArticleSwipe(dx, dy);
        if (swipe === "photo-next") handleNextMedia();
        else if (swipe === "photo-previous") handlePreviousMedia();
        return;
      }
      if (mode === "pull") {
        const prog = Math.max(0, (dy * g.dir) / PULL_THRESHOLD);
        setPull(null);
        if (prog >= 1) commit(g.dir);
      }
    };

    root.addEventListener("touchstart", onTouchStart, { passive: true });
    root.addEventListener("touchmove", onTouchMove, { passive: false });
    root.addEventListener("touchend", onTouchEnd);
    root.addEventListener("touchcancel", onTouchEnd);
    return () => {
      root.removeEventListener("touchstart", onTouchStart);
      root.removeEventListener("touchmove", onTouchMove);
      root.removeEventListener("touchend", onTouchEnd);
      root.removeEventListener("touchcancel", onTouchEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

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
  }, [isOpen, post.id, currentMediaIndex]);

  // Effective media index, clamped at render: the [isOpen, post.id]
  // reset runs after paint, so a post-changing commit must not render
  // even one frame pointing past the new post's (shorter) media list.
  const effectiveMediaIndex = Math.min(
    currentMediaIndex,
    Math.max((post.media_items?.length ?? 0) - 1, 0),
  );

  /**
   * The article body (header, photo zone, text zone), shared by the live
   * layer and the leaving ghost layer of the slide transition. The ghost
   * renders the previous post with media index 0 and no interactive
   * chrome (it is pointer-events-none and lives for 340 ms).
   */
  const renderBody = (p: Post, ghost: boolean) => {
    const mediaIndex = ghost
      ? 0
      : Math.min(effectiveMediaIndex, Math.max((p.media_items?.length ?? 0) - 1, 0));
    const media = p.media_items?.[mediaIndex];
    const image = media?.type === "image" ? media : undefined;
    const hasMedia = Boolean(p.media_items && p.media_items.length > 0);
    const showPhotoZone = hasMedia || Boolean(p.coordinates);
    const originalUrl = image ? fullSizeUrl(image) : "";
    const displaySrc = image
      ? (thumbnailUrl(originalUrl, currentDialogThumbWidth()) ?? originalUrl) || "/placeholder.svg"
      : "";
    const authorDisplayName = p.author_name && p.author_surname
      ? `${p.author_name} ${p.author_surname}`
      : p.author_name || p.author_username;

    return (
      <>
        {/* Header: author + date, location pin (no label), post counter, ✕ */}
        <div className="flex items-center gap-3 p-4 flex-none">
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
          {!ghost && totalPosts > 1 && (
            <span className="ml-auto text-xs text-muted-foreground flex-none">
              {currentIndex + 1} / {totalPosts}
            </span>
          )}
          {!ghost && (
            <Button
              variant="ghost"
              size="icon"
              onClick={handleCloseFromButton}
              className="flex-none"
            >
              <X className="h-5 w-5" />
            </Button>
          )}
        </div>

        {showPhotoZone && (
          // Fixed-height zone (stabilises the article layout: the text
          // zone keeps its size whatever the photo's aspect ratio —
          // landscape photos letterbox with black bars instead).
          <div
            className={cn(
              "relative flex-none bg-black flex items-center justify-center overflow-hidden",
              hasMedia ? "h-[62vh]" : "h-[40vh]",
            )}
          >
            {hasMedia ? (
              <>
                {image && (
                  <img
                    // Article view: the dialog thumbnail variant (w800 or
                    // w1600); only the zoom layer below fetches the
                    // original full-resolution file.
                    src={displaySrc}
                    alt={p.title || t("common.postImage")}
                    className="max-w-full max-h-full w-auto h-auto object-contain"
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
                        img.src = originalUrl || "/placeholder.svg";
                        return;
                      }
                      img.src = "/placeholder.svg";
                      img.onerror = null;
                      showError(t("postDetailDialog.failedToLoadImage"));
                    }}
                  />
                )}
                {media?.type === "video" && media.url && (
                  <video
                    src={media.url}
                    controls
                    className="max-w-full max-h-full w-auto h-auto object-contain"
                    // Control scrubbing must not resolve as gestures: the
                    // touch handlers bail on video targets anyway, this
                    // keeps React's synthetic handlers out of the way too.
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => e.stopPropagation()}
                  />
                )}

                {!ghost && p.media_items && p.media_items.length > 1 && (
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
                      {p.media_items.map((_, idx) => (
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

                {!ghost && image && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setIsPhotoZoom(true)}
                    className="absolute top-2 right-2 bg-background/70 rounded-full hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit z-10"
                  >
                    <Maximize className="h-5 w-5" />
                  </Button>
                )}
              </>
            ) : (
              // No media but located: the map stands in for the photo
              p.coordinates && <MapComponent coordinates={p.coordinates} className="w-full h-full" zoom={12} />
            )}
          </div>
        )}

        {/* Article text: title + scrollable message, minimap after the
            text when the post is both located and has media. */}
        <div
          ref={ghost ? undefined : textRef}
          className={cn(
            "flex-1 min-h-0 overflow-y-auto overscroll-contain p-4",
            ghost && "pointer-events-none",
          )}
        >
          {p.title && (
            <h3 className="text-2xl font-bold mb-2 text-foreground">{p.title}</h3>
          )}
          <p className="text-lg text-foreground whitespace-pre-wrap mb-4 text-justify">
            {p.message}
          </p>
          {p.coordinates && hasMedia && (
            <div className="mb-4">
              <MapComponent coordinates={p.coordinates} className="h-48 w-full" />
            </div>
          )}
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
        // touch-action pan-y: the text zone scrolls natively (momentum
        // kept); horizontal swipes and boundary-armed pulls are ours.
        className="fixed inset-0 z-50 bg-background overflow-hidden"
        style={{ touchAction: "pan-y" }}
      >
        {/* Live layer: the current post. During a slide transition it
            enters from the side opposite the pull direction. */}
        <div
          className={cn(
            "absolute inset-0 flex flex-col",
            slide && (slide.fingerDir > 0 ? "mav-in-bottom" : "mav-in-top"),
          )}
        >
          {renderBody(post, false)}
        </div>

        {/* Ghost layer: the leaving post, sliding out in the pull
            direction. Non-interactive, unmounted after SLIDE_MS. */}
        {slide && (
          <div
            className={cn(
              "absolute inset-0 z-10 flex flex-col bg-background pointer-events-none",
              slide.fingerDir > 0 ? "mav-out-up" : "mav-out-down",
            )}
          >
            {renderBody(slide.prevPost, true)}
          </div>
        )}

        {/* Pull-to-navigate ring: fills with the pull (110 px), drifts
            with the finger; full ring at release navigates. */}
        {pull && (
          <div
            className="absolute z-20 pointer-events-none flex items-center justify-center"
            style={{
              left: "50%",
              top: pull.dir > 0 ? "calc(100% - 90px)" : "70px",
              width: 52,
              height: 52,
              transform: `translate(-50%, ${pull.travel}px)`,
            }}
          >
            <svg
              viewBox="0 0 52 52"
              className="absolute inset-0 h-full w-full"
              style={{ transform: "rotate(-90deg)" }}
            >
              <circle cx="26" cy="26" r={RING_RADIUS} fill="none" strokeWidth="4" className="stroke-border" />
              <circle
                cx="26" cy="26" r={RING_RADIUS} fill="none" strokeWidth="4" strokeLinecap="round"
                className={pull.prog >= 1 ? "stroke-primary" : "stroke-primary/70"}
                strokeDasharray={RING_CIRC}
                strokeDashoffset={RING_CIRC * (1 - Math.min(pull.prog, 1))}
              />
            </svg>
            {pull.dir > 0
              ? <ChevronUp className="h-5 w-5 text-foreground" />
              : <ChevronDown className="h-5 w-5 text-foreground" />}
          </div>
        )}
        {pull && pull.prog >= 1 && (
          <div
            className="absolute z-20 pointer-events-none text-xs font-semibold text-muted-foreground bg-card border border-border rounded-full px-2.5 py-1"
            style={{
              left: "50%",
              top: pull.dir > 0 ? "calc(100% - 150px)" : "132px",
              transform: "translateX(-50%)",
            }}
          >
            {pull.dir > 0
              ? t("mobileArticleView.olderArticle")
              : t("mobileArticleView.newerArticle")}
          </div>
        )}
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
