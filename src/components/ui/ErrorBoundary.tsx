import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import {
  clearChunkReloadGuard,
  isChunkLoadError,
  trySafeChunkReload,
} from '../../lib/lazyWithRetry';

interface ErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string | number | boolean | null;
  onReset?: () => void;
  compact?: boolean;
  overlay?: boolean;
}

interface ErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    isChunkError: false,
  };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      isChunkError: isChunkLoadError(error),
    };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('ErrorBoundary atrapó un error de render:', error, info.componentStack);
    if (isChunkLoadError(error)) {
      trySafeChunkReload();
    }
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, isChunkError: false });
    }
  }

  private handleReload = () => {
    clearChunkReloadGuard();
    window.location.reload();
  };

  private handleRetry = () => {
    this.setState({ hasError: false, isChunkError: false });
    this.props.onReset?.();
  };

  private handleGoHome = () => {
    clearChunkReloadGuard();
    window.location.assign('/?choose=1');
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.state.isChunkError
      ? 'Hay una versión nueva disponible'
      : 'Algo no salió bien';
    const description = this.state.isChunkError
      ? 'Recargá la pantalla para actualizar la app. Tus datos guardados siguen a salvo.'
      : 'Ocurrió un problema inesperado al mostrar esta pantalla. Tus datos guardados siguen a salvo.';

    if (this.props.overlay) {
      return (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#101216]/55 p-4 backdrop-blur-[2px] dark:bg-black/72"
          role="alertdialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-center shadow-[0_20px_50px_rgba(16,18,22,0.22)]">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--now-bg)] text-[var(--now-fg)]">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-bold tracking-[-0.02em] text-[var(--fg-primary)]">
              {title}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--fg-secondary)]">
              {description}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              {this.props.onReset && (
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="pressable inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-bold text-[var(--fg-primary)]"
                >
                  Cerrar
                </button>
              )}
              <button
                type="button"
                onClick={this.handleReload}
                className="pressable inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--action-bg)] px-4 text-sm font-bold text-[var(--action-fg)]"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Recargar
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (this.props.compact) {
      return (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-center"
        >
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--now-bg)] text-[var(--now-fg)]">
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="mt-3 text-base font-bold tracking-[-0.02em] text-[var(--fg-primary)]">
            {title}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--fg-secondary)]">
            {description}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            {this.props.onReset && !this.state.isChunkError && (
              <button
                type="button"
                onClick={this.handleRetry}
                className="pressable inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--action-bg)] px-4 text-sm font-bold text-[var(--action-fg)]"
              >
                Reintentar
              </button>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              className="pressable hover-surface inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-bold text-[var(--fg-primary)]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Recargar
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
        <main
          role="alert"
          className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5 py-10 pb-[calc(2.5rem+env(safe-area-inset-bottom))] text-center"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--now-bg)] text-[var(--now-fg)]">
            <AlertCircle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-bold tracking-[-0.02em]">{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--fg-secondary)]">
            {description}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={this.handleReload}
              className="pressable inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[var(--action-bg)] px-5 text-sm font-bold text-[var(--action-fg)]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Recargar
            </button>
            <button
              type="button"
              onClick={this.handleGoHome}
              className="pressable hover-surface inline-flex min-h-[48px] items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 text-sm font-bold text-[var(--fg-primary)]"
            >
              Ver mis grupos
            </button>
          </div>
        </main>
      </div>
    );
  }
}
