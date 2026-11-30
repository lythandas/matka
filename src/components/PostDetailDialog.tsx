"use client";

import React, { useState, useRef, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Maximize, Minimize, ChevronLeft, ChevronRight, ChevronUp, ChevronDown } from 'lucide-react';
import { format } from 'date-fns';
import MapComponent from './MapComponent';
import { showError } from '@/utils/toast';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getAvatarInitials } from '@/lib/utils';
import { Post, MediaInfo, Journey } from '@/types';
import { useTranslation } from 'react-i18next';
import { getDateFnsLocale } from '@/utils/date-locales';
import { useIsMobile } from '@/hooks/use-mobile';
import { thumbnailUrl, currentDialogThumbWidth } from '@/utils/mediaUrls';
import MobileArticleView from './MobileArticleView';

interface PostDetailDialogProps {
  post: Post;
  isOpen: boolean;
  onClose: () => void;
  currentIndex: number;
  totalPosts: number;
  onNext: () => void;
  onPrevious: () => void;
  journey: Journey | null;
  /** Index delta (±1) toward a more recent post, for the mobile view's
   *  pull-to-navigate (list order differs per page). @default -1 */
  newerDirection?: 1 | -1;
}

const PostDetailDialog: React.FC<PostDetailDialogProps> = ({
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
  const isMobile = useIsMobile();

  const [isFullScreen, setIsFullScreen] = useState(false);
  const mediaRef = useRef<HTMLDivElement>(null); // This ref will now be on the media column
  const [currentMediaIndex, setCurrentMediaIndex] = useState(0);
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    // Reset full screen and media index when dialog opens/closes
    if (isOpen) {
      setIsFullScreen(false);
      setCurrentMediaIndex(0);
    }
  }, [isOpen]);

  const toggleFullScreen = () => {
    if (!mediaRef.current) {
      showError(t('postDetailDialog.failedToEnterFullscreen'));
      return;
    }

    if (!document.fullscreenElement) {
      if (mediaRef.current.requestFullscreen) {
        mediaRef.current.requestFullscreen().catch(() => {
          showError(t('postDetailDialog.failedToEnterFullscreen'));
        });
      } else {
        showError(t('postDetailDialog.fullscreenNotSupported'));
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  useEffect(() => {
    const handleFullScreenChange = () => {
      setIsFullScreen(!!document.fullscreenElement);
    };

    document.addEventListener('fullscreenchange', handleFullScreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullScreenChange);
    };
  }, []);

  // Mobile: the whole render is delegated to the fullscreen article view
  // (photo-first layout, touch gestures). Returned after every hook above so
  // no hook becomes conditional. Desktop keeps the dialog below untouched.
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
        newerDirection={newerDirection}
      />
    );
  }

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
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartY.current === null) return;
    const deltaY = touchStartY.current - e.changedTouches[0].clientY;
    const SWIPE_THRESHOLD = 80;
    if (deltaY > SWIPE_THRESHOLD) {
      // Swipe up → next post
      onNext();
    } else if (deltaY < -SWIPE_THRESHOLD) {
      // Swipe down → previous post
      onPrevious();
    }
    touchStartY.current = null;
  };

  const authorDisplayName = post.author_name && post.author_surname
    ? `${post.author_name} ${post.author_surname}`
    : post.author_name || post.author_username;

  const currentMedia = post.media_items?.[currentMediaIndex];

  // A post with media (photo or video) or a location keeps the two-column
  // media+details layout — the map stands in for the photo. A text-only post
  // has no media column at all: the article takes the full width and the
  // dialog's height follows its text instead of the fixed 90vh media frame.
  const hasMedia = Boolean(post.media_items && post.media_items.length > 0);
  const showMediaColumn = hasMedia || Boolean(post.coordinates);

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className={cn(
        "flex flex-col p-0", // Base is column, no padding on content itself
        isFullScreen ? "w-screen h-screen max-w-none max-h-none" : "sm:max-w-[90vw] max-w-[98vw]",
        !isFullScreen && !showMediaColumn && "sm:max-w-2xl max-h-[90vh]", // text-only: sized by the text
        !isFullScreen && showMediaColumn && "h-[90vh]",
        "lg:flex-row" // On large screens, make it a row
      )}>
        {/* Post Navigation Buttons (desktop only — mobile uses swipe) */}
        {totalPosts > 1 && !isMobile && (
          <>
            <Button
              variant="ghost"
              size="icon"
              onClick={onPrevious}
              disabled={currentIndex <= 0}
              className="absolute top-2 left-1/2 -translate-x-1/2 bg-background/70 rounded-full hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit z-20"
            >
              <ChevronUp className="h-5 w-5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={onNext}
              disabled={currentIndex >= totalPosts - 1}
              className="absolute bottom-2 left-1/2 -translate-x-1/2 bg-background/70 rounded-full hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit z-20"
            >
              <ChevronDown className="h-5 w-5" />
            </Button>
          </>
        )}
        {/* Media Column (Left on large screens, top on small screens) —
            only when there is something to show: media, or the map standing
            in for the photo on a located text post. */}
        {showMediaColumn && (
        <div
          ref={mediaRef}
          onTouchStart={isMobile ? handleTouchStart : undefined}
          onTouchEnd={isMobile ? handleTouchEnd : undefined}
          className={cn(
            "relative flex items-center justify-center bg-black rounded-t-md lg:rounded-l-md lg:rounded-tr-none overflow-hidden",
            "flex-grow lg:w-3/4", // Take 3/4 width on large screens, grow to fill height
            "min-h-[50vh] lg:min-h-full" // Ensure it has height on mobile, fills parent height on large screens
          )}
        >
          {post.media_items && post.media_items.length > 0 ? (
            <>
              {currentMedia?.type === 'image' && currentMedia.urls.large && (
                <img
                  // Article view shows the sharpest WebP variant that fills
                  // the media column for this screen (w800 or w1600); only
                  // the fullscreen view fetches the original full-resolution
                  // file (src swaps when isFullScreen toggles).
                  src={isFullScreen
                    ? currentMedia.urls.large
                    : thumbnailUrl(currentMedia.urls.large, currentDialogThumbWidth()) ?? currentMedia.urls.large}
                  alt={post.title || t('common.postImage')}
                  className="max-w-full max-h-full object-contain"
                  onError={(e) => {
                    // Failed w800 variant: retry the original before giving
                    // up on the placeholder (attribute read back: element.src
                    // is absolute). In fullscreen the src already is the
                    // original, so it goes straight to the placeholder.
                    const img = e.currentTarget;
                    if (!isFullScreen && img.getAttribute('src')?.startsWith('/thumbs/')) {
                      img.onerror = () => {
                        img.onerror = null;
                        img.src = '/placeholder.svg';
                        showError(t('postDetailDialog.failedToLoadImage'));
                      };
                      img.src = currentMedia.urls.large ?? '/placeholder.svg';
                      return;
                    }
                    img.src = '/placeholder.svg';
                    img.onerror = null;
                    showError(t('postDetailDialog.failedToLoadImage'));
                  }}
                />
              )}
              {currentMedia?.type === 'video' && currentMedia.url && (
                <video
                  src={currentMedia.url}
                  controls
                  className="max-w-full max-h-full object-contain"
                />
              )}

              {post.media_items.length > 1 && (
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
                          idx === currentMediaIndex && "bg-white"
                        )}
                      />
                    ))}
                  </div>
                </>
              )}

              <Button
                variant="ghost"
                size="icon"
                onClick={toggleFullScreen}
                className="absolute top-2 right-2 bg-background/70 rounded-full hover:ring-2 hover:ring-ring hover:bg-transparent hover:text-inherit"
              >
                {isFullScreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
              </Button>
            </>
          ) : ( // No media but located: the map stands in for the photo
            post.coordinates && <MapComponent coordinates={post.coordinates} className="w-full h-full" zoom={12} />
          )}
        </div>
        )}

        {/* Details Column (Right on large screens, bottom on small screens) —
            full width when there is no media column to sit next to. */}
        <div
          onTouchStart={isMobile && !showMediaColumn ? handleTouchStart : undefined}
          onTouchEnd={isMobile && !showMediaColumn ? handleTouchEnd : undefined}
          className={cn(
          "flex flex-col p-4 overflow-y-auto",
          showMediaColumn
            ? "lg:w-1/4 border-t lg:border-t-0 lg:border-l border-border" // Border between sections
            : "w-full" // Text-only article: the article is the dialog
        )}>
          <DialogHeader className="pb-4">
            {/* Removed DialogTitle and DialogDescription */}
          </DialogHeader>

          <div className="flex items-center mb-4">
            {post.author_profile_image_url ? (
              <Avatar className="h-10 w-10 mr-3">
                <AvatarImage src={post.author_profile_image_url} alt={authorDisplayName} />
              </Avatar>
            ) : (
              <Avatar className="h-10 w-10 mr-3">
                <AvatarFallback className="bg-primary text-primary-foreground text-lg">
                  {getAvatarInitials(post.author_name, post.author_username)}
                </AvatarFallback>
              </Avatar>
            )}
            <div>
              <p className="font-semibold text-foreground">
                {authorDisplayName}
              </p>
              <p className="text-sm text-muted-foreground">
                {format(new Date(post.created_at), 'PPP p', { locale: currentLocale })}
              </p>
            </div>
          </div>

          {/* Only show minimap if there are media items AND coordinates
              (a post with coordinates but no media shows the map in the media column) */}
          {post.coordinates && post.media_items && post.media_items.length > 0 && (
            <div className="mb-4">
              <h4 className="text-lg font-semibold mb-2">{t('editPostDialog.location')}</h4>
              <MapComponent coordinates={post.coordinates} className="h-64" />
            </div>
          )}

          {post.title && (
            <h3 className="text-2xl font-bold mb-2 text-foreground">{post.title}</h3>
          )}
          <p className="text-lg text-foreground whitespace-pre-wrap mb-4 text-justify">
            {post.message}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PostDetailDialog;