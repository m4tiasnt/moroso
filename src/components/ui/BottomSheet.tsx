import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type AnimationEvent,
  type ReactNode,
  type Ref,
  type TouchEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { acquireScrollLock } from '../../lib/scrollLock';

export interface BottomSheetHandle {
  close: () => void;
}

interface BottomSheetProps {
  ref?: Ref<BottomSheetHandle>;
  open: boolean;
  onClose: () => void;
  title?: string;
  headerRight?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  maxHeightClass?: string;
}

const DISMISS_THRESHOLD_PX = 110;
const CLOSE_DURATION_MS = 200;
const ENTER_FALLBACK_MS = 280;
const SNAP_BACK_MS = 200;
const DRAG_ACTIVATION_PX = 10;
const INTERACTIVE_SELECTOR =
  'button, a, input, select, textarea, label, [role="button"], [data-no-drag]';

interface DragState {
  tracking: boolean;
  active: boolean;
  fromBody: boolean;
  startX: number;
  startY: number;
  startTime: number;
  currentDy: number;
}

const INITIAL_DRAG_STATE: DragState = {
  tracking: false,
  active: false,
  fromBody: false,
  startX: 0,
  startY: 0,
  startTime: 0,
  currentDy: 0,
};

export function BottomSheet({
  ref,
  open,
  onClose,
  title,
  headerRight,
  children,
  footer,
  maxHeightClass = 'max-h-[92dvh]',
}: BottomSheetProps) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const [hasEntered, setHasEntered] = useState(false);

  const prevOpenRef = useRef(open);
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const closeTimerRef = useRef<number | null>(null);
  const snapBackTimerRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState>({ ...INITIAL_DRAG_STATE });

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const clearSnapBackTimer = () => {
    if (snapBackTimerRef.current !== null) {
      window.clearTimeout(snapBackTimerRef.current);
      snapBackTimerRef.current = null;
    }
  };

  const clearDragInlineStyles = () => {
    if (panelRef.current) {
      panelRef.current.style.transition = '';
      panelRef.current.style.transform = '';
    }
    if (backdropRef.current) {
      backdropRef.current.style.transition = '';
      backdropRef.current.style.opacity = '';
    }
  };

  const triggerAnimatedClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    dragRef.current = { ...INITIAL_DRAG_STATE };
    clearSnapBackTimer();
    setClosing(true);
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      closingRef.current = false;
      setRendered(false);
      setClosing(false);
      setHasEntered(false);
      onCloseRef.current();
    }, CLOSE_DURATION_MS);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      close: triggerAnimatedClose,
    }),
    [triggerAnimatedClose],
  );

  // Solo reaccionar a cambios reales de la prop `open` (false -> true o true -> false)
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;

    if (open && !wasOpen) {
      clearCloseTimer();
      clearSnapBackTimer();
      closingRef.current = false;
      dragRef.current = { ...INITIAL_DRAG_STATE };
      setRendered(true);
      setClosing(false);
      setHasEntered(false);
    } else if (!open && wasOpen) {
      if (!closingRef.current) {
        closingRef.current = true;
        dragRef.current = { ...INITIAL_DRAG_STATE };
        clearSnapBackTimer();
        setClosing(true);
        clearCloseTimer();
        closeTimerRef.current = window.setTimeout(() => {
          closeTimerRef.current = null;
          closingRef.current = false;
          setRendered(false);
          setClosing(false);
          setHasEntered(false);
        }, CLOSE_DURATION_MS);
      }
    }
  }, [open]);

  useEffect(() => {
    return () => {
      clearCloseTimer();
      clearSnapBackTimer();
    };
  }, []);

  // Respaldo para marcar hasEntered si onAnimationEnd no se dispara (p. ej. reduced motion o interrupción)
  useEffect(() => {
    if (!rendered || closing || hasEntered) return;
    const timer = window.setTimeout(() => {
      setHasEntered(true);
    }, ENTER_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [rendered, closing, hasEntered]);

  // Scroll lock compartido + cierre con Escape (estable gracias a onCloseRef)
  useEffect(() => {
    if (!rendered) return;

    const releaseScrollLock = acquireScrollLock();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const dialogs = document.querySelectorAll('[role="dialog"], [role="alertdialog"]');
      if (dialogs.length > 0 && dialogs[dialogs.length - 1] !== dialogRef.current) {
        return;
      }
      event.preventDefault();
      triggerAnimatedClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseScrollLock();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [rendered, triggerAnimatedClose]);

  // Listener nativo touchmove con { passive: false } para evitar competir con el rubber-band de iOS
  useEffect(() => {
    const panel = panelRef.current;
    if (!rendered || !panel) return;

    const handleNativeTouchMove = (event: globalThis.TouchEvent) => {
      const drag = dragRef.current;
      if (!drag.tracking || closingRef.current) return;

      const touch = event.touches[0];
      if (!touch) return;

      const dx = touch.clientX - drag.startX;
      const dy = touch.clientY - drag.startY;

      if (!drag.active) {
        if (drag.fromBody) {
          const scroller = scrollContainerRef.current;
          if (scroller && scroller.scrollTop > 0) {
            drag.tracking = false;
            return;
          }
        }

        if (dy < -DRAG_ACTIVATION_PX || (Math.abs(dx) > DRAG_ACTIVATION_PX && Math.abs(dx) > Math.abs(dy))) {
          drag.tracking = false;
          return;
        }

        if (dy <= DRAG_ACTIVATION_PX || Math.abs(dy) <= Math.abs(dx)) {
          return;
        }

        drag.active = true;
      }

      if (event.cancelable) {
        event.preventDefault();
      }

      const clampedDy = Math.max(0, dy);
      drag.currentDy = clampedDy;

      if (panelRef.current) {
        panelRef.current.style.transition = 'none';
        panelRef.current.style.transform = `translate3d(0, ${clampedDy}px, 0)`;
      }
      if (backdropRef.current) {
        backdropRef.current.style.transition = 'none';
        backdropRef.current.style.opacity = String(Math.max(0.2, 1 - clampedDy / 380));
      }
    };

    panel.addEventListener('touchmove', handleNativeTouchMove, { passive: false });
    return () => {
      panel.removeEventListener('touchmove', handleNativeTouchMove);
    };
  }, [rendered]);

  const beginTracking = (clientX: number, clientY: number, fromBody: boolean) => {
    if (closingRef.current) return;
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches) {
      return;
    }
    clearSnapBackTimer();
    dragRef.current = {
      tracking: true,
      active: false,
      fromBody,
      startX: clientX,
      startY: clientY,
      startTime: Date.now(),
      currentDy: 0,
    };
  };

  const handleHeaderTouchStart = (event: TouchEvent) => {
    if (event.touches.length !== 1) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest(INTERACTIVE_SELECTOR)) return;
    const touch = event.touches[0];
    if (!touch) return;
    beginTracking(touch.clientX, touch.clientY, false);
  };

  const handleBodyTouchStart = (event: TouchEvent) => {
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    if (!touch) return;
    const scroller = scrollContainerRef.current;
    if (!scroller || scroller.scrollTop <= 0) {
      beginTracking(touch.clientX, touch.clientY, true);
    }
  };

  const handleTouchEnd = () => {
    const drag = dragRef.current;
    if (!drag.tracking) return;

    const wasActive = drag.active;
    const dy = drag.currentDy;
    const elapsed = Math.max(1, Date.now() - drag.startTime);

    dragRef.current = { ...INITIAL_DRAG_STATE };

    if (!wasActive || closingRef.current) return;

    const velocity = dy / elapsed;
    if (dy > DISMISS_THRESHOLD_PX || (dy > 45 && velocity > 0.45)) {
      triggerAnimatedClose();
      return;
    }

    if (panelRef.current) {
      panelRef.current.style.transition = `transform ${SNAP_BACK_MS}ms var(--ease-drawer)`;
      panelRef.current.style.transform = 'translate3d(0, 0, 0)';
    }
    if (backdropRef.current) {
      backdropRef.current.style.transition = `opacity ${SNAP_BACK_MS}ms var(--ease-out)`;
      backdropRef.current.style.opacity = '1';
    }

    clearSnapBackTimer();
    snapBackTimerRef.current = window.setTimeout(() => {
      snapBackTimerRef.current = null;
      if (!closingRef.current) {
        clearDragInlineStyles();
      }
    }, SNAP_BACK_MS + 20);
  };

  const handlePanelAnimationEnd = (event: AnimationEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget && !closingRef.current) {
      setHasEntered(true);
    }
  };

  if (!rendered || typeof document === 'undefined') return null;

  const isDesktopModal =
    typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;

  const backdropStyle = closing
    ? { opacity: 0, transition: `opacity ${CLOSE_DURATION_MS}ms var(--ease-out)` }
    : undefined;

  const panelStyle =
    closing && !isDesktopModal
      ? {
          transform: 'translateY(105%)',
          transition: `transform ${CLOSE_DURATION_MS}ms var(--ease-drawer)`,
        }
      : undefined;

  return createPortal(
    <div
      ref={dialogRef}
      className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:justify-center md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Backdrop */}
      <div
        ref={backdropRef}
        className={`${!closing && !hasEntered ? 'animate-backdrop-in' : ''} fixed inset-0 touch-none bg-[#101216]/55 backdrop-blur-[2px] dark:bg-black/72`}
        style={backdropStyle}
        onClick={triggerAnimatedClose}
        aria-hidden="true"
      />

      {/* Panel con entrada única al abrir, swipe 60fps hacia abajo en mobile y modal centrado en md: */}
      <div
        ref={panelRef}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onAnimationEnd={handlePanelAnimationEnd}
        style={panelStyle}
        className={`${
          closing && isDesktopModal
            ? 'animate-sheet-out'
            : !closing && !hasEntered
              ? 'animate-sheet-in'
              : ''
        } relative z-10 flex w-full flex-col rounded-t-[24px] bg-[var(--bg-surface)] shadow-[0_-12px_40px_rgba(16,18,22,0.18)] dark:shadow-[0_-12px_40px_rgba(0,0,0,0.5)] md:max-w-lg md:rounded-3xl md:border md:border-[var(--border-subtle)] md:shadow-[0_24px_64px_-12px_rgba(16,18,22,0.22),0_4px_16px_rgba(16,18,22,0.08)] dark:md:shadow-[0_24px_64px_-12px_rgba(0,0,0,0.65)] ${maxHeightClass} md:max-h-[85dvh]`}
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-[24px] md:rounded-3xl">
          {/* Drag handle + header */}
          <div
            onTouchStart={handleHeaderTouchStart}
            className="shrink-0 touch-none select-none"
          >
            <div className="flex justify-center pt-2.5 pb-1 md:hidden" aria-hidden="true">
              <div className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
            </div>

            {(title || headerRight) && (
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
                <h2 className="truncate text-base font-bold tracking-[-0.02em] text-[var(--fg-primary)]">
                  {title}
                </h2>
                <div className="flex items-center gap-1">
                  {headerRight}
                  <button
                    type="button"
                    onClick={triggerAnimatedClose}
                    className="pressable hover-surface flex h-11 w-11 items-center justify-center rounded-full text-[var(--fg-secondary)]"
                    aria-label="Cerrar"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          <div
            ref={scrollContainerRef}
            onTouchStart={handleBodyTouchStart}
            className={`flex-1 overflow-y-auto overscroll-contain px-4 pt-4 ${
              footer ? 'pb-4' : 'pb-[calc(1rem+env(safe-area-inset-bottom,0px))]'
            }`}
          >
            {children}
          </div>

          {footer && (
            <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
              {footer}
            </div>
          )}
        </div>

        {/* Faldón inferior para iOS Safari: cubre la franja que queda al contraerse la barra inferior */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-full -mt-px h-[180px] bg-[var(--bg-surface)] md:hidden"
        />
      </div>
    </div>,
    document.body,
  );
}
