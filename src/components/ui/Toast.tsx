import { useEffect, useRef, useState } from 'react';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastProps {
  message: string | null;
  action?: ToastAction | null;
  onDismiss?: () => void;
}

const TOAST_EXIT_MS = 200;

export function Toast({ message, action, onDismiss }: ToastProps) {
  const [renderedMessage, setRenderedMessage] = useState<string | null>(message);
  const [renderedAction, setRenderedAction] = useState<ToastAction | null>(action ?? null);
  const [closing, setClosing] = useState(false);
  const renderedMessageRef = useRef<string | null>(message);
  const actionRef = useRef<ToastAction | null>(action ?? null);
  actionRef.current = action ?? null;
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (message) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      renderedMessageRef.current = message;
      setRenderedMessage(message);
      setRenderedAction(actionRef.current);
      setClosing(false);
      return;
    }

    if (renderedMessageRef.current !== null && timerRef.current === null) {
      setClosing(true);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        renderedMessageRef.current = null;
        setRenderedMessage(null);
        setRenderedAction(null);
        setClosing(false);
      }, TOAST_EXIT_MS);
    }
  }, [message]);

  useEffect(() => {
    if (message) {
      setRenderedAction(action ?? null);
    }
  }, [message, action]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!renderedMessage) return null;

  const normalizedMessage = renderedMessage.toLowerCase();
  const isError =
    normalizedMessage.startsWith('no se pudo') ||
    normalizedMessage.includes('error');

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4"
    >
      <div
        className={`${closing ? 'animate-toast-out' : 'animate-toast-in'} ${renderedAction && !closing ? 'pointer-events-auto' : ''} inline-flex items-center gap-2 rounded-full bg-[var(--bg-shell)] px-4 py-2.5 text-sm font-semibold text-[var(--fg-shell)] shadow-[0_10px_28px_rgba(16,18,22,0.28)] dark:border dark:border-[var(--border-strong)]`}
      >
        {!isError && (
          <span
            key={renderedMessage}
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--fg-shell)] text-[var(--bg-shell)] animate-check-pop"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M5 12.5l4.5 4.5L19 7.5"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="animate-svg-check-draw"
              />
            </svg>
          </span>
        )}
        <span>{renderedMessage}</span>
        {renderedAction && (
          <button
            type="button"
            onClick={() => {
              renderedAction.onClick();
              onDismiss?.();
            }}
            className="pressable ml-1 -mr-1.5 inline-flex min-h-[32px] items-center rounded-full bg-white/15 px-3 text-xs font-bold text-[var(--fg-shell)] transition-colors hover:bg-white/25 dark:bg-black/15 dark:hover:bg-black/25"
          >
            {renderedAction.label}
          </button>
        )}
      </div>
    </div>
  );
}
