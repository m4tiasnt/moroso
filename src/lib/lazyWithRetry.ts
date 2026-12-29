import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const CHUNK_RELOAD_STORAGE_KEY = 'moroso_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

const CHUNK_ERROR_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /importing a module script failed/i,
  /error loading dynamically imported module/i,
  /loading chunk [\d]+ failed/i,
  /chunkloaderror/i,
  /unable to preload css/i,
  /expected a javascript(?:-or-wasm)? module script/i,
];

/**
 * Detecta errores típicos de carga de chunks tras un deploy nuevo del PWA
 * (cuando el navegador intenta importar un hash viejo que ya no existe).
 */
export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name = error instanceof Error ? error.name : '';
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';
  const combined = `${name} ${message}`;
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(combined));
}

/**
 * Recarga la página como máximo una vez cada 30 segundos para recuperarse
 * de un chunk desactualizado sin riesgo de caer en un bucle de recargas.
 */
export function trySafeChunkReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const lastReloadAt = raw ? Number(raw) : 0;
    const now = Date.now();
    if (Number.isFinite(lastReloadAt) && now - lastReloadAt < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
  } catch {
    // Sin sessionStorage no forzamos recarga automática para evitar bucles;
    // el ErrorBoundary mostrará el botón manual de "Recargar".
    return false;
  }
  window.location.reload();
  return true;
}

export function clearChunkReloadGuard(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(CHUNK_RELOAD_STORAGE_KEY);
  } catch {
    // Ignorar
  }
}

/**
 * Listener global para errores de precarga de Vite (`vite:preloadError`)
 * cuando cambia el hash de los bundles tras una actualización.
 */
export function installVitePreloadErrorHandler(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    trySafeChunkReload();
  });
}

/**
 * Envuelve `React.lazy` con recuperación automática ante errores de chunks
 * desactualizados después de un deploy del PWA.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      const mod = await factory();
      clearChunkReloadGuard();
      return mod;
    } catch (error) {
      if (isChunkLoadError(error) && trySafeChunkReload()) {
        // Mantener la promesa pendiente mientras el navegador recarga la página
        return new Promise<{ default: T }>(() => {});
      }
      throw error;
    }
  });
}
