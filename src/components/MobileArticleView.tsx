"use client";

import React, { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Maximize,
  Minimize,
  ChevronLeft,
  ChevronRight,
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

/**
 * Fullscreen mobile article view (photo-first, Google-Photos style):
 * an aspect-adaptive photo zone on top (portrait capped at 62vh,
 * landscape only as tall as its natural height — no letterboxing),
 * the article text scrolling below, swipes navigating photos
 * (horizontal) and articles (vertical). No fullscreen API; the Android
 * back button and the ✕ both close it, via a pushed history entry.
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
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  // True while a history entry pushed by this view is still unconsumed:
  // the ✕ must go through history.back() (consuming the entry, the
  // popstate listener then closes the view) instead of calling onClose
  // directly, or the entry would stay orphaned behind the app.
  const pushedHistoryRef = useRef(false);

  useEffect(() => {
    // Reset media index and zoom state when the view opens/closes, and
    // when the swiped-to post changes while it stays open: an index
    // carried over from a longer media list could point past the new
    // post's end (empty photo zone with chevrons still rendered).
    setCurrentMediaIndex(0);
    setIsPhotoZoom(false);
  }, [isOpen, post.id]);

  useEffect(() => {
    // Android back button support: on open, push one history entry and
    // close the view when it is popped. Pushed ONLY on open — swiping to
    // another post keeps the view open (same entry) and must not stack
    // new ones. Known accepted: back while the photo zoom layer is open
    // closes the whole view (the zoom is a plain CSS layer, not a
    // history step), and a programmatic close by the parent leaves the
    // pushed entry orphaned (one dead back press later).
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
    if (post.media_items && post.media_items.length > 0) {
      setCurrentMediaIndex((prev) => (prev === post.media_items!.length - 1 ? 0 : prev + 1));
    }
  };

  const handlePreviousMedia = () => {
    if (post.media_items && post.media_items.length > 0) {
      setCurrentMediaIndex((prev) => (prev === 0 ? post.media_items!.length - 1 : prev - 1));
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    // Record the start point only for a single-finger touch: a second
    // finger landing (pinch) must not overwrite it, or the first finger's
    // touchend would compute its delta against the other finger's start.
    if (e.touches.length !== 1) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    // A finger still down means not a completed swipe (end of a pinch):
    // bail and clear the start point so the remaining finger's touchend
    // cannot resolve against it either.
    if (e.touches.length > 0) {
      touchStartX.current = null;
      touchStartY.current = null;
      return;
    }
    // Deltas computed as start − end (positive = finger up/left = next),
    // per resolveArticleSwipe's convention.
    const dx = touchStartX.current - e.changedTouches[0].clientX;
    const dy = touchStartY.current - e.changedTouches[0].clientY;
    touchStartX.current = null;
    touchStartY.current = null;
    const swipe = resolveArticleSwipe(dx, dy);
    if (swipe === "article-next") {
      onNext();
    } else if (swipe === "article-previous") {
      onPrevious();
    } else if (swipe === "photo-next") {
      handleNextMedia();
    } else if (swipe === "photo-previous") {
      handlePreviousMedia();
    }
  };

  const authorDisplayName = post.author_name && post.author_surname
    ? `${post.author_name} ${post.author_surname}`
    : post.author_name || post.author_username;

  // Effective media index, clamped at render: the [isOpen, post.id]
  // reset runs after paint, so a post-changing swipe must not render
  // even one frame pointing past the new post's (shorter) media list.
  const effectiveMediaIndex = Math.min(
    currentMediaIndex,
    Math.max((post.media_items?.length ?? 0) - 1, 0),
  );
  const currentMedia = post.media_items?.[effectiveMediaIndex];
  const currentImage = currentMedia?.type === "image" ? currentMedia : undefined;

  const hasMedia = Boolean(post.media_items && post.media_items.length > 0);
  // Photo-first zone: the post's media (photo or video), or the map
  // standing in for the photo on a located text post. A text-only post
  // has no dark zone at all — the article takes the whole screen.
  const showPhotoZone = hasMedia || Boolean(post.coordinates);

  // The zoom layer alone loads the original full-resolution file; the
  // article view shows the dialog thumbnail variant (w800 or w1600).
  const originalUrl = currentImage ? fullSizeUrl(currentImage) : "";
  const displaySrc = currentImage
    ? (thumbnailUrl(originalUrl, currentDialogThumbWidth()) ?? originalUrl) || "/placeholder.svg"
    : "";

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-background flex flex-col">
        {/* Header: author + date, location pin (no label), post counter, ✕ */}
        <div className="flex items-center gap-3 p-4 flex-none">
          {post.author_profile_image_url ? (
            <Avatar className="h-10 w-10 flex-none">
              <AvatarImage src={post.author_profile_image_url} alt={authorDisplayName} />
            </Avatar>
          ) : (
            <Avatar className="h-10 w-10 flex-none">
              <AvatarFallback className="bg-primary text-primary-foreground text-lg">
                {getAvatarInitials(post.author_name, post.author_username)}
              </AvatarFallback>
            </Avatar>
          )}
          <div className="min-w-0">
            <p className="font-semibold text-foreground truncate">
              {authorDisplayName}
            </p>
            <p className="text-sm text-muted-foreground">
              {format(new Date(post.created_at), "PPP p", { locale: currentLocale })}
            </p>
          </div>
          {post.coordinates && (
            <MapPin className="h-4 w-4 text-muted-foreground flex-none" />
          )}
          {totalPosts > 1 && (
            <span className="ml-auto text-xs text-muted-foreground flex-none">
              {currentIndex + 1} / {totalPosts}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={handleCloseFromButton}
            className="flex-none"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        {showPhotoZone && (
          <div
            // Gestures live on the photo zone (and on the text zone only
            // for text-only posts), not on the root: a finger drag that
            // scrolls the article text must never resolve as an article
            // swipe. Same scoping as PostDetailDialog's touch handling.
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className={cn(
              // Height follows the media: no fixed height here — the img/
              // video caps itself at 62vh (max-h-[62vh] w-auto h-auto
              // object-contain), so a landscape photo only takes its
              // natural height and the text below gets the room back.
              // The map stand-in (no media) is the one fixed case: 40vh.
              "relative flex-none bg-black flex items-center justify-center overflow-hidden",
              !hasMedia && "h-[40vh]",
            )}
          >
            {hasMedia ? (
              <>
                {currentImage && (
                  <img
                    // Article view: the sharpest WebP variant that fills the
                    // photo zone for this screen (w800 or w1600); only the
                    // zoom layer below fetches the original full-resolution
                    // file.
                    src={displaySrc}
                    alt={post.title || t("common.postImage")}
                    className="max-w-full max-h-[62vh] w-auto h-auto object-contain"
                    onError={(e) => {
                      // Failed variant: retry the original before giving up
                      // on the placeholder (attribute read back: element.src
                      // is absolute). This img is never the zoom layer's, so
                      // a non-/thumbs/ src is already the original and goes
                      // straight to the placeholder.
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
                {currentMedia?.type === "video" && currentMedia.url && (
                  <video
                    src={currentMedia.url}
                    controls
                    className="max-w-full max-h-[62vh] w-auto h-auto object-contain"
                    // Touches on the native controls (scrubbing) must not
                    // bubble to the photo zone's swipe handlers.
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => e.stopPropagation()}
                  />
                )}

                {post.media_items && post.media_items.length > 1 && (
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
                      {post.media_items.map((_, idx) => (
                        <span
                          key={idx}
                          className={cn(
                            "h-2 w-2 rounded-full bg-white/50",
                            idx === effectiveMediaIndex && "bg-white"
                          )}
                        />
                      ))}
                    </div>
                  </>
                )}

                {currentImage && (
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
              // (zone fixed at 40vh — the map is the stand-in, not the
              // hero; the text gets the room a portrait photo would not)
              post.coordinates && <MapComponent coordinates={post.coordinates} className="w-full h-full" zoom={12} />
            )}
          </div>
        )}

        {/* Article text: title + scrollable message, minimap after the
            text when the post is both located and has media. */}
        <div
          // Swipes reach the text zone only when it is the whole screen
          // (text-only post): otherwise the photo zone above owns them,
          // so scrolling the text never navigates.
          onTouchStart={!showPhotoZone ? handleTouchStart : undefined}
          onTouchEnd={!showPhotoZone ? handleTouchEnd : undefined}
          className="flex-1 overflow-y-auto p-4"
        >
          {post.title && (
            <h3 className="text-2xl font-bold mb-2 text-foreground">{post.title}</h3>
          )}
          <p className="text-lg text-foreground whitespace-pre-wrap mb-4 text-justify">
            {post.message}
          </p>
          {post.coordinates && hasMedia && (
            <div className="mb-4">
              <MapComponent coordinates={post.coordinates} className="h-48 w-full" />
            </div>
          )}
        </div>
      </div>

      {/* Photo zoom layer: mounted only while zoomed, so the original
          URL is fetched only in this state. Sits above (and outside) the
          gesture root on purpose — no swipe navigation here, the browser's
          native pinch handles the image. */}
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
