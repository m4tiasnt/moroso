import type { ReactNode } from 'react';

interface CollapsibleProps {
  open: boolean;
  children: ReactNode;
  id?: string;
  className?: string;
  innerClassName?: string;
  unmountWhenClosed?: boolean;
}

/**
 * Contenedor colapsable con transición suave de altura vía `grid-template-rows`.
 * Mantiene el contenido inaccesible (`aria-hidden` + `inert`) cuando está cerrado.
 */
export function Collapsible({
  open,
  children,
  id,
  className = '',
  innerClassName = '',
  unmountWhenClosed = false,
}: CollapsibleProps) {
  if (unmountWhenClosed && !open) {
    return null;
  }

  return (
    <div
      id={id}
      data-open={open ? 'true' : 'false'}
      aria-hidden={!open}
      inert={!open}
      className={`collapsible-grid ${className}`.trim()}
    >
      <div className={`collapsible-inner ${innerClassName}`.trim()}>
        {children}
      </div>
    </div>
  );
}
