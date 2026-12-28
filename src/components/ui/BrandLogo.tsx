interface BrandLogoProps {
  variant?: 'symbol' | 'lockup';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  decorative?: boolean;
  monochrome?: boolean;
}

const SYMBOL_SIZES = {
  sm: 'h-5 w-5',
  md: 'h-6 w-6',
  lg: 'h-8 w-8',
} as const;

const LOCKUP_SIZES = {
  sm: 'h-6 w-auto',
  md: 'h-7 w-auto',
  lg: 'h-9 w-auto',
} as const;

/**
 * Marca oficial de Moroso ("El Recibo Partido").
 * Usa `currentColor` en la tinta principal y `var(--now-accent, #C83226)`
 * en la mitad carmesí para adaptarse a modo claro y oscuro.
 */
export function BrandLogo({
  variant = 'symbol',
  size = 'md',
  className = '',
  decorative = false,
  monochrome = false,
}: BrandLogoProps) {
  if (variant === 'lockup') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="48 24 846 208"
        className={`shrink-0 text-[var(--fg-primary)] ${LOCKUP_SIZES[size]} ${className}`}
        aria-hidden={decorative ? true : undefined}
        role={!decorative ? 'img' : undefined}
        aria-label={!decorative ? 'Moroso' : undefined}
      >
        <g transform="translate(16, 16) scale(0.875)">
          <path
            fill="currentColor"
            fillRule="evenodd"
            d="M 47 22 L 71 46 L 95 22 L 119 46 L 143 22 L 167 46 L 191 22 V 47 L 47 191 Z M 71 76 H 123 A 9 9 0 0 1 123 94 H 71 A 9 9 0 0 1 71 76 Z"
          />
          <path
            fill={monochrome ? 'currentColor' : 'var(--now-accent, #C83226)'}
            fillRule="evenodd"
            d="M 209 65 V 234 L 185 210 L 161 234 L 137 210 L 113 234 L 89 210 L 65 234 V 209 Z M 143 162 H 185 A 9 9 0 0 1 185 180 H 143 A 9 9 0 0 1 143 162 Z"
          />
        </g>
        <g transform="translate(248, 50) scale(1.3)" fill="currentColor" fillRule="evenodd">
          <path d="M 18 28 H 34 V 38 C 39 30 47 26 57 26 C 67 26 75 31 79 39 C 84 31 93 26 103 26 C 119 26 128 37 128 54 V 92 H 111 V 56 C 111 45 106 40 98 40 C 89 40 82 47 82 58 V 92 H 65 V 56 C 65 45 60 40 52 40 C 43 40 35 47 35 58 V 92 H 18 Z" />
          <path d="M 174 26 C 194 26 208 40 208 60 C 208 80 194 94 174 94 C 154 94 140 80 140 60 C 140 40 154 26 174 26 Z M 174 41 C 163 41 157 49 157 60 C 157 71 163 79 174 79 C 185 79 191 71 191 60 C 191 49 185 41 174 41 Z" />
          <path d="M 222 28 H 238 V 39 C 242 30 250 26 260 26 C 264 26 268 27 271 28 V 44 C 267 43 264 42 260 42 C 247 42 239 50 239 64 V 92 H 222 Z" />
          <path d="M 306 26 C 326 26 340 40 340 60 C 340 80 326 94 306 94 C 286 94 272 80 272 60 C 272 40 286 26 306 26 Z M 306 41 C 295 41 289 49 289 60 C 289 71 295 79 306 79 C 317 79 323 71 323 60 C 323 49 317 41 306 41 Z" />
          <path d="M 351 73 L 366 70 C 368 77 374 81 382 81 C 390 81 395 78 395 73 C 395 68 390 66 381 64 L 372 62 C 358 59 352 53 352 43 C 352 32 363 26 379 26 C 394 26 404 32 407 42 L 392 45 C 390 40 386 38 379 38 C 372 38 368 40 368 44 C 368 48 372 50 380 51 L 389 53 C 403 56 410 62 410 72 C 410 86 398 94 381 94 C 364 94 353 86 351 73 Z" />
          <path d="M 454 26 C 474 26 488 40 488 60 C 488 80 474 94 454 94 C 434 94 420 80 420 60 C 420 40 434 26 454 26 Z M 454 41 C 443 41 437 49 437 60 C 437 71 443 79 454 79 C 465 79 471 71 471 60 C 471 49 465 41 454 41 Z" />
        </g>
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      fill="currentColor"
      className={`shrink-0 ${className} ${SYMBOL_SIZES[size]}`}
      aria-hidden={decorative ? true : undefined}
      role={!decorative ? 'img' : undefined}
      aria-label={!decorative ? 'Moroso' : undefined}
    >
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M 47 22 L 71 46 L 95 22 L 119 46 L 143 22 L 167 46 L 191 22 V 47 L 47 191 Z M 71 76 H 123 A 9 9 0 0 1 123 94 H 71 A 9 9 0 0 1 71 76 Z"
      />
      <path
        fill={monochrome ? 'currentColor' : 'var(--now-accent, #C83226)'}
        fillRule="evenodd"
        d="M 209 65 V 234 L 185 210 L 161 234 L 137 210 L 113 234 L 89 210 L 65 234 V 209 Z M 143 162 H 185 A 9 9 0 0 1 185 180 H 143 A 9 9 0 0 1 143 162 Z"
      />
    </svg>
  );
}
