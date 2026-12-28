let lockCount = 0;
let savedScrollY = 0;

interface SavedBodyStyles {
  position: string;
  top: string;
  left: string;
  right: string;
  overflow: string;
  paddingRight: string;
}

let previousStyles: SavedBodyStyles | null = null;

/**
 * Bloquea el scroll del documento de forma segura para iOS Safari / PWA standalone.
 * Usa conteo de referencias para soportar overlays anidados (p. ej. ConfirmDialog sobre BottomSheet).
 * Devuelve una función de limpieza idempotente.
 */
export function acquireScrollLock(): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => {};
  }

  if (lockCount === 0) {
    const body = document.body;
    savedScrollY = window.scrollY || window.pageYOffset || 0;
    previousStyles = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      overflow: body.style.overflow,
      paddingRight: body.style.paddingRight,
    };

    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    body.style.position = 'fixed';
    body.style.top = `-${savedScrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }
  }

  lockCount += 1;
  let released = false;

  return () => {
    if (released) return;
    released = true;

    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0 && previousStyles) {
      const body = document.body;
      body.style.position = previousStyles.position;
      body.style.top = previousStyles.top;
      body.style.left = previousStyles.left;
      body.style.right = previousStyles.right;
      body.style.overflow = previousStyles.overflow;
      body.style.paddingRight = previousStyles.paddingRight;
      previousStyles = null;
      window.scrollTo(0, savedScrollY);
    }
  };
}
