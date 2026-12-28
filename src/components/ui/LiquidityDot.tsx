import { LIQUIDITY_LABELS } from '../../constants/defaults';
import type { LiquidityTier } from '../../types/domain';

interface LiquidityDotProps {
  tier: LiquidityTier;
  size?: 'sm' | 'md';
  className?: string;
}

export function LiquidityDot({ tier, size = 'sm', className = '' }: LiquidityDotProps) {
  const sizeClass = size === 'md' ? 'h-2.5 w-2.5' : 'h-2 w-2';
  const colorClass =
    tier === 'IMMEDIATE' ? 'bg-[var(--now-accent)]' : 'bg-[var(--later-accent)]';
  return (
    <span
      className={`inline-block shrink-0 rounded-full ${sizeClass} ${colorClass} ${className}`}
      aria-hidden="true"
    />
  );
}

interface LiquidityBadgeProps {
  tier: LiquidityTier;
  label?: string;
  compact?: boolean;
}

export function LiquidityBadge({ tier, label, compact = false }: LiquidityBadgeProps) {
  const isImmediate = tier === 'IMMEDIATE';
  const text = label ?? LIQUIDITY_LABELS[tier];
  const colorClasses = isImmediate
    ? 'bg-[var(--now-bg)] text-[var(--now-fg)]'
    : 'bg-[var(--later-bg)] text-[var(--later-fg)]';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-bold ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      } ${colorClasses}`}
    >
      <LiquidityDot tier={tier} size="sm" />
      <span className="truncate">{text}</span>
    </span>
  );
}
