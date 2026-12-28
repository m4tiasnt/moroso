let lockCount = 0;

interface SavedScrollStyles {
  htmlOverflow: string;
  htmlOverscrollBehavior: string;
  bodyOverflow: string;
  bodyOverscrollBehavior: string;
  bodyPaddingRight: string;
}

let previousStyles: SavedScrollStyles | null = null;

/**
 * Bloquea el scroll del documento sin usar `body { position: fixed; top: -scrollY }`,
 * que en iOS/mobile y al scrollear abajo desalinea hit-testing (botón X de modals)
 * y deja bandas de fondo visibles debajo del viewport.
 * Usa conteo de referencias para soportar overlays anidados (p. ej. ConfirmDialog sobre BottomSheet).
 */
export function acquireScrollLock(): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => {};
  }

  if (lockCount === 0) {
    const html = document.documentElement;
    const body = document.body;

    previousStyles = {
      htmlOverflow: html.style.overflow,
      htmlOverscrollBehavior: html.style.overscrollBehavior,
      bodyOverflow: body.style.overflow,
      bodyOverscrollBehavior: body.style.overscrollBehavior,
      bodyPaddingRight: body.style.paddingRight,
    };

    const scrollbarWidth = window.innerWidth - html.clientWidth;

    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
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
      const html = document.documentElement;
      const body = document.body;
      html.style.overflow = previousStyles.htmlOverflow;
      html.style.overscrollBehavior = previousStyles.htmlOverscrollBehavior;
      body.style.overflow = previousStyles.bodyOverflow;
      body.style.overscrollBehavior = previousStyles.bodyOverscrollBehavior;
      body.style.paddingRight = previousStyles.bodyPaddingRight;
      previousStyles = null;
    }
  };
}
