import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { acquireScrollLock } from '../../lib/scrollLock';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    return acquireScrollLock();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !loading) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, loading, onCancel]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div
        className="animate-backdrop-in fixed inset-0 bg-[#101216]/55 backdrop-blur-[2px] dark:bg-black/72"
        onClick={() => {
          if (!loading) onCancel();
        }}
        aria-hidden="true"
      />
      <div className="animate-dialog-in relative z-10 w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[0_20px_50px_rgba(16,18,22,0.22)]">
        <h3
          id="confirm-dialog-title"
          className="text-base font-bold tracking-[-0.02em] text-[var(--fg-primary)]"
        >
          {title}
        </h3>
        <div className="mt-2 text-sm leading-relaxed text-[var(--fg-secondary)]">
          {description}
        </div>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="pressable hover-surface min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--fg-primary)] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`pressable min-h-[44px] rounded-xl px-4 text-sm font-bold disabled:opacity-50 ${
              destructive
                ? 'bg-[var(--now-accent)] text-white'
                : 'bg-[var(--action-bg)] text-[var(--action-fg)]'
            }`}
          >
            {loading ? 'Procesando…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
