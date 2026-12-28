interface ToastProps {
  message: string | null;
}

export function Toast({ message }: ToastProps) {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4"
    >
      <div className="animate-toast-in rounded-full bg-[var(--bg-shell)] px-4 py-2.5 text-sm font-semibold text-[var(--fg-shell)] shadow-[0_10px_28px_rgba(16,18,22,0.28)] dark:border dark:border-[var(--border-strong)]">
        {message}
      </div>
    </div>
  );
}
