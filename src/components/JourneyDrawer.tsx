"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Compass, Loader2, Plus, Wrench, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type { Journey } from '@/types';

interface JourneyDrawerProps {
  journeys: Journey[];
  selectedJourney: Journey | null;
  onSelectJourney: (journey: Journey) => void;
  loadingJourneys: boolean;
  canManage: boolean;
  onManage: () => void;
  canCreate: boolean;
  onCreate: () => void;
  /** Right side of the title row (avatar dropdown). */
  right?: React.ReactNode;
  /**
   * Show the journey name in the bar? False while the in-page thread title
   * is visible (avoids displaying the name twice).
   */
  showJourneyName?: boolean;
}

/**
 * Mobile journey navigation drawer (design B, locked). The title row shows
 * compass + journey name with the avatar on the right, and the handle pill
 * sits at the BOTTOM of the title bar: tap it or pull it down to open. The
 * drawer slides from the very top of the screen, covers the title bar and
 * drops to ~60vh over a scrim. Closing tracks the finger: pulling the
 * bottom handle up moves the panel with the pointer; releasing past the
 * threshold animates it out, releasing early springs back. ✕, scrim tap and
 * Escape close too.
 */
const JourneyDrawer: React.FC<JourneyDrawerProps> = ({
  journeys,
  selectedJourney,
  onSelectJourney,
  loadingJourneys,
  canManage,
  onManage,
  canCreate,
  onCreate,
  right,
  showJourneyName = true,
}) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState<boolean>(false);
  // Open slide: the panel mounts translated up (-105%), then the transform
  // is dropped one frame later so the CSS transition slides it down — same
  // transition mechanism as the close, no CSS animation to restart.
  const [opening, setOpening] = useState<boolean>(false);
  // Finger tracking (closing drag): current translate in px, null when idle.
  const [dragY, setDragY] = useState<number | null>(null);
  const [isClosing, setIsClosing] = useState<boolean>(false);
  const openDragStartY = useRef<number | null>(null);
  const closeDragStartY = useRef<number | null>(null);
  const suppressClick = useRef<boolean>(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const open = useCallback(() => {
    setIsOpen(true);
    setOpening(true);
    setDragY(null);
    requestAnimationFrame(() => requestAnimationFrame(() => setOpening(false)));
  }, []);

  const reallyClose = useCallback(() => {
    setIsOpen(false);
    setIsClosing(false);
    setDragY(null);
  }, []);

  // Animated close from wherever the panel currently is.
  const close = useCallback(() => {
    closeDragStartY.current = null;
    setDragY(null);
    setIsClosing(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, close]);

  // --- Open gesture: tap or pull down (12px) on the title-bar handle. ---
  const onHandlePointerDown = (e: React.PointerEvent) => {
    openDragStartY.current = e.clientY;
    suppressClick.current = false;
  };
  const onHandlePointerMove = (e: React.PointerEvent) => {
    if (openDragStartY.current === null) return;
    if (e.clientY - openDragStartY.current > 12) {
      openDragStartY.current = null;
      suppressClick.current = true;
      open();
    }
  };
  const onHandlePointerUp = () => {
    openDragStartY.current = null;
  };
  const onHandleClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (isOpen) close();
    else open();
  };

  // --- Close gesture: the bottom handle follows the finger. ---
  const startCloseDrag = (e: React.PointerEvent) => {
    closeDragStartY.current = e.clientY;
    suppressClick.current = false;
    if (isOpen && !isClosing) setDragY(0);
  };
  const moveCloseDrag = (e: React.PointerEvent) => {
    if (closeDragStartY.current === null || !isOpen || isClosing) return;
    const dy = e.clientY - closeDragStartY.current;
    if (Math.abs(dy) > 6) suppressClick.current = true;
    if (dy >= 0) {
      setDragY(0);
      return;
    }
    const h = panelRef.current?.offsetHeight ?? 320;
    setDragY(Math.max(dy, -h + 8));
  };
  const endCloseDrag = (e: React.PointerEvent) => {
    if (closeDragStartY.current === null) return;
    const dy = e.clientY - closeDragStartY.current;
    closeDragStartY.current = null;
    if (isOpen && dy < -70) {
      // Far enough: animate out from the finger position.
      setIsClosing(true);
      setDragY(null);
    } else {
      // Too early: spring back (transition re-enabled).
      setDragY(null);
    }
  };
  const onPanelTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (isClosing && e.propertyName === 'transform') reallyClose();
  };

  const rowClass =
    'flex w-full items-center rounded-lg px-4 py-3 text-left text-base hover:bg-accent/50';

  const dragging = dragY !== null && !isClosing;

  return (
    <>
      {/* Title row: compass + journey name (tap toggles the drawer),
          avatar on the right. */}
      <div className="flex items-center justify-between gap-2 pt-2.5 px-4">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          onClick={onHandleClick}
          aria-expanded={isOpen}
          aria-label={t('topBar.selectJourney')}
        >
          <Compass className="h-6 w-6 shrink-0 text-foreground" />
          <span className="min-w-0 truncate text-lg font-bold text-foreground">
            {selectedJourney
              ? showJourneyName
                ? selectedJourney.name
                : '\u00A0'
              : t('topBar.selectJourney')}
          </span>
        </button>
        {right}
      </div>
      {/* Handle at the bottom of the title bar: tap or pull down to open. */}
      <div
        className="flex cursor-grab touch-none select-none justify-center pb-1 pt-0.5"
        onClick={onHandleClick}
        onPointerDown={onHandlePointerDown}
        onPointerMove={onHandlePointerMove}
        onPointerUp={onHandlePointerUp}
        onPointerCancel={onHandlePointerUp}
      >
        <span className="h-1.5 w-12 rounded-full bg-muted-foreground/40" />
      </div>

      {isOpen && (
        <>
          <div
            className={cn('fixed inset-0 z-40 bg-black/40 journey-drawer-scrim')}
            style={isClosing ? { opacity: 0 } : undefined}
            onClick={close}
          />
          <div
            ref={panelRef}
            className={cn(
              'fixed inset-x-0 top-0 z-50 flex max-h-[60vh] flex-col overflow-hidden rounded-b-2xl bg-background shadow-2xl journey-drawer-panel',
              dragging && 'journey-drawer-dragging'
            )}
            style={
              opening || isClosing
                ? { transform: 'translateY(-105%)' }
                : dragY !== null
                  ? { transform: `translateY(${dragY}px)` }
                  : undefined
            }
            onTransitionEnd={onPanelTransitionEnd}
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-2">
              <h2 className="text-xl font-bold">{t('topBar.journeys')}</h2>
              <Button variant="ghost" size="icon" onClick={close} aria-label={t('common.close')}>
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="flex-grow overflow-y-auto p-2">
              {loadingJourneys ? (
                <div className="flex items-center justify-center gap-2 py-6 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> {t('common.loadingJourneys')}
                </div>
              ) : (
                <>
                  {journeys.map((journey) => (
                    <button
                      key={journey.id}
                      type="button"
                      className={cn(
                        rowClass,
                        selectedJourney?.id === journey.id && 'bg-accent text-accent-foreground'
                      )}
                      onClick={() => {
                        onSelectJourney(journey);
                        close();
                      }}
                    >
                      <span className="min-w-0 truncate">{journey.name}</span>
                    </button>
                  ))}
                  {journeys.length === 0 && (
                    <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                      {t('topBar.noJourneys')}
                    </p>
                  )}
                </>
              )}
            </div>
            <div className="space-y-1 border-t border-border p-2">
              {canManage && (
                <button
                  type="button"
                  className={rowClass}
                  onClick={() => {
                    close();
                    onManage();
                  }}
                >
                  <Wrench className="mr-2 h-4 w-4" /> {t('topBar.manageJourney')}
                </button>
              )}
              {canCreate && (
                <button
                  type="button"
                  className={rowClass}
                  onClick={() => {
                    close();
                    onCreate();
                  }}
                >
                  <Plus className="mr-2 h-4 w-4" /> {t('topBar.createNewJourney')}
                </button>
              )}
            </div>
            {/* Bottom handle: pull up to close, follows the finger. */}
            <div
              className="flex cursor-grab touch-none select-none justify-center pb-2 pt-1"
              onClick={onHandleClick}
              onPointerDown={startCloseDrag}
              onPointerMove={moveCloseDrag}
              onPointerUp={endCloseDrag}
              onPointerCancel={endCloseDrag}
            >
              <span className="h-1.5 w-12 rounded-full bg-muted-foreground/40" />
            </div>
          </div>
        </>
      )}
    </>
  );
};

export default JourneyDrawer;
