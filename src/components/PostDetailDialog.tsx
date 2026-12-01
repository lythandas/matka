"use client";

import React, { useState, useRef, useEffect } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, ChevronDown, MapPin } from 'lucide-react';
import { format } from 'date-fns';
import MapComponent from './MapComponent';
import { showError } from '@/utils/toast';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getAvatarInitials } from '@/lib/utils';
import { Post, Journey } from '@/types';
import { useTranslation } from 'react-i18next';
import { getDateFnsLocale } from '@/utils/date-locales';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  thumbnailUrl,
  currentDialogThumbWidth,
  fullSizeUrl,
} from '@/utils/mediaUrls';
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
}

/* ── Photo crossfade ──────────────────────────────────────────────────
 * The stage keeps two stacked layers: the outgoing photo stays put while
 * the incoming one fades in over it (380 ms, slight entry zoom), then the
 * old layer is pruned. Keys force separate <img> elements per photo so the
 * browser keeps both decoded bitmaps during the transition. */
interface PhotoLayer {
  key: number;
  src: string;
}

const CROSSFADE_MS = 380;
const CROSSFADE_PRUNE_MS = 460;
const SCENE_SLIDE_MS = 360;

const StagePhoto: React.FC<{
  src: string;
  alt: string;
  /** Original URL for the failed-thumbnail retry chain. */
  originalUrl: string;
}> = ({ src, alt, originalUrl }) => {
  const { t } = useTranslation();
  const [layers, setLayers] = useState<PhotoLayer[]>([{ key: 0, src }]);
  const nextKeyRef = useRef(1);
  const pruneTimerRef = useRef<number | null>(null);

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
    // new crossfade, the layer list itself is managed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  useEffect(() => {
    return () => {
      if (pruneTimerRef.current !== null) window.clearTimeout(pruneTimerRef.current);
    };
  }, []);

  return (
    <>
      {layers.map((l, i) => (
        <img
          key={l.key}
          src={l.src}
          alt={alt}
          className={cn(
            "[grid-area:1/1] justify-self-center w-auto h-auto max-w-[78vw] max-h-[64vh] object-contain rounded-lg shadow-2xl",
            i === layers.length - 1 && "adv-photo-enter",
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
      ))}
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
  // Scene entrance animation after an article navigation: which side the
  // new scene slid in from ("in-next" = entered from the right).
  const [sceneAnim, setSceneAnim] = useState<"in-next" | "in-prev" | null>(null);
  // Direction of the article navigation currently in flight (read by the
  // [post.id] effect, set right before calling onNext/onPrevious).
  const pendingDirRef = useRef<1 | -1 | null>(null);
  const sceneTimerRef = useRef<number | null>(null);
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

  // Blurred fixed backdrop: the current photo, covering the whole screen.
  const backdropUrl = currentImage ? `url(${originalUrl})` : "";

  const authorDisplayName = post.author_name && post.author_surname
    ? `${post.author_name} ${post.author_surname}`
    : post.author_name || post.author_username;

  useEffect(() => {
    // Reset media index and scene animation when the dialog opens/closes.
    if (isOpen) {
      setCurrentMediaIndex(0);
      setSceneAnim(null);
      pendingDirRef.current = null;
    }
  }, [isOpen]);

  // Article change while open: slide the new scene in from the side the
  // navigation came from, and rewind the scroller to the immersive screen.
  useEffect(() => {
    if (!isOpen) return;
    if (pendingDirRef.current !== null) {
      setSceneAnim(pendingDirRef.current > 0 ? "in-next" : "in-prev");
      pendingDirRef.current = null;
      if (sceneTimerRef.current !== null) window.clearTimeout(sceneTimerRef.current);
      sceneTimerRef.current = window.setTimeout(() => {
        sceneTimerRef.current = null;
        setSceneAnim(null);
      }, SCENE_SLIDE_MS);
    }
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
    // isOpen is in the deps only to skip closed-state churn: the effect
    // must primarily react to post.id (the navigated-to article).
  }, [isOpen, post.id]);

  // Clear a pending scene timer on unmount.
  useEffect(() => {
    return () => {
      if (sceneTimerRef.current !== null) window.clearTimeout(sceneTimerRef.current);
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
      setCurrentMediaIndex((prev) => prev + 1);
    }
  };

  const handlePreviousMedia = () => {
    if (currentMediaIndex > 0) {
      setCurrentMediaIndex((prev) => prev - 1);
    }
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
            sceneAnim === "in-next" && "adv-scene-in-next",
            sceneAnim === "in-prev" && "adv-scene-in-prev",
          )}
        >
          {/* Screen 1 — immersive: photo in scene, title/date veil. */}
          <section
            className={cn(
              "h-full relative flex flex-col items-center justify-center",
              "[scroll-snap-align:start]",
            )}
          >
            {hasMedia && (
              // Stage: grid rows 1 (photo, stacked crossfade layers) and 2
              // (navrow → exactly the photo's width). Hidden navrow on
              // single-photo articles.
              <div className="grid [grid-template-columns:minmax(0,1fr)] w-fit mt-7">
                <div className="[grid-area:1/1] relative">
                  {currentImage ? (
                    <StagePhoto src={displaySrc} alt={post.title || t('common.postImage')} originalUrl={originalUrl} />
                  ) : null}
                  {currentMedia?.type === 'video' && currentMedia.url && (
                    <video
                      src={currentMedia.url}
                      controls
                      className="[grid-area:1/1] justify-self-center w-auto h-auto max-w-[78vw] max-h-[64vh] rounded-lg shadow-2xl"
                    />
                  )}
                </div>

                {items.length > 1 && (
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
                      {items.map((_, idx) => (
                        <button
                          key={idx}
                          aria-label={t('postDetailDialog.postDetails') + ' ' + (idx + 1)}
                          onClick={() => setCurrentMediaIndex(idx)}
                          className={cn(
                            "h-[3px] rounded-full transition-colors",
                            // Wider segments when the carousel is short.
                            items.length > 8 ? "w-4" : "w-8",
                            idx === currentMediaIndex ? "bg-white" : "bg-white/30 hover:bg-white/50",
                          )}
                        />
                      ))}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={handleNextMedia}
                      disabled={currentMediaIndex >= items.length - 1}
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
                {post.author_profile_image_url ? (
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={post.author_profile_image_url} alt={authorDisplayName} />
                  </Avatar>
                ) : (
                  <Avatar className="h-8 w-8">
                    <AvatarFallback className="bg-primary text-primary-foreground text-sm">
                      {getAvatarInitials(post.author_name, post.author_username)}
                    </AvatarFallback>
                  </Avatar>
                )}
                <span className="text-sm text-slate-200 [text-shadow:0_1px_8px_rgba(0,0,0,.6)]">
                  {authorDisplayName} · {format(new Date(post.created_at), 'PPP p', { locale: currentLocale })}
                </span>
                {post.coordinates && (
                  <span className="inline-flex items-center gap-1 text-sm text-slate-200 [text-shadow:0_1px_8px_rgba(0,0,0,.6)]">
                    <MapPin className="h-3 w-3" />
                    {t('mobileArticleView.place')}
                  </span>
                )}
              </div>
              {post.title && (
                <h2 className="mt-2 text-2xl font-bold text-foreground [text-shadow:0_2px_12px_rgba(0,0,0,.6)]">
                  {post.title}
                </h2>
              )}
              <div className="mt-5 text-muted-foreground animate-bounce flex justify-center">
                <ChevronDown className="h-5 w-5" />
              </div>
            </div>
          </section>

          {/* Screen 2 — reading: map and text rise over the same blur,
              single 660px column (the text chases the images away). */}
          <section className="relative min-h-full">
            <div className="w-[660px] max-w-full mx-auto px-6 pb-24 pt-2">
              {post.coordinates && (
                <div className="relative h-[240px] rounded-2xl overflow-hidden border border-border mb-5 shadow-xl">
                  <MapComponent
                    coordinates={post.coordinates}
                    zoom={13}
                    className="w-full h-full rounded-none"
                  />
                  <span className="absolute top-3 left-3 z-[400] pointer-events-none flex items-center gap-1.5 text-xs text-foreground bg-card/85 border border-border rounded-lg px-2.5 py-1.5 backdrop-blur-sm">
                    <MapPin className="h-3 w-3 text-primary" />
                    {t('mobileArticleView.place')}
                  </span>
                </div>
              )}
              {!post.coordinates && post.title && (
                <h2 className="text-3xl font-bold mb-4 text-foreground [text-shadow:0_2px_16px_rgba(0,0,0,.55)]">
                  {post.title}
                </h2>
              )}
              <p className="text-base leading-relaxed text-slate-200 whitespace-pre-wrap text-justify [text-shadow:0_1px_10px_rgba(0,0,0,.5)]">
                {post.message}
              </p>
            </div>
          </section>
        </div>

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
      </DialogContent>
    </Dialog>
  );
};

export default PostDetailDialog;
