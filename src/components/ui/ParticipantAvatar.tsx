import {
  Bike,
  Car,
  Compass,
  Home,
  Luggage,
  Mountain,
  Music,
  Palmtree,
  Plane,
  Sparkles,
  Tent,
  Utensils,
  type LucideIcon,
} from 'lucide-react';

const AVATAR_TONES = [
  'bg-[#EFECE6] text-[#35332E] dark:bg-[#27272B] dark:text-[#E5E3DC]',
  'bg-[#EAECEF] text-[#2F3640] dark:bg-[#24272E] dark:text-[#D9DFE8]',
  'bg-[#EFEBE7] text-[#4A3B31] dark:bg-[#2B2623] dark:text-[#E2D6CC]',
  'bg-[#E9EFEA] text-[#2B3E31] dark:bg-[#222B25] dark:text-[#D2E2D7]',
  'bg-[#ECEAF0] text-[#3B3347] dark:bg-[#28252E] dark:text-[#DCD6E6]',
  'bg-[#F1EEE5] text-[#4B432C] dark:bg-[#2B2921] dark:text-[#E3DEC9]',
] as const;

function hashKey(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  return hash >>> 0;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

interface ParticipantAvatarProps {
  name: string;
  id?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ParticipantAvatarProps['size']>, string> = {
  xs: 'h-6 w-6 rounded-full text-[10px]',
  sm: 'h-8 w-8 rounded-full text-[11px]',
  md: 'h-10 w-10 rounded-full text-xs',
  lg: 'h-11 w-11 rounded-full text-sm',
};

/**
 * Avatar minimalista con iniciales limpias sobre tono suave determinístico.
 */
export function ParticipantAvatar({
  name,
  id,
  size = 'md',
  className = '',
}: ParticipantAvatarProps) {
  const seed = hashKey(`${id ?? ''}:${name}`.trim().toLowerCase() || 'user');
  const tone = AVATAR_TONES[seed % AVATAR_TONES.length]!;
  const initials = getInitials(name);

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center font-extrabold tracking-tight select-none ring-1 ring-inset ring-black/5 dark:ring-white/8 ${SIZE_CLASSES[size]} ${tone} ${className}`}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export interface GroupIconOption {
  id: string;
  label: string;
  Icon: LucideIcon;
}

export const GROUP_ICON_OPTIONS: ReadonlyArray<GroupIconOption> = [
  { id: 'Mountain', label: 'Montaña', Icon: Mountain },
  { id: 'Palmtree', label: 'Playa', Icon: Palmtree },
  { id: 'Plane', label: 'Viaje', Icon: Plane },
  { id: 'Luggage', label: 'Valija', Icon: Luggage },
  { id: 'Home', label: 'Casa', Icon: Home },
  { id: 'Utensils', label: 'Comida', Icon: Utensils },
  { id: 'Tent', label: 'Camping', Icon: Tent },
  { id: 'Car', label: 'Ruta', Icon: Car },
  { id: 'Compass', label: 'Aventura', Icon: Compass },
  { id: 'Music', label: 'Salida', Icon: Music },
  { id: 'Bike', label: 'Bici', Icon: Bike },
  { id: 'Sparkles', label: 'Evento', Icon: Sparkles },
];

const GROUP_ICON_MAP = new Map<string, LucideIcon>(
  GROUP_ICON_OPTIONS.map((opt) => [opt.id, opt.Icon])
);

const GROUP_BADGE_TONES = [
  'bg-[#141416] text-[#F7F6F2] dark:bg-[#F5F4F0] dark:text-[#111113]',
] as const;

const FALLBACK_GROUP_ICONS: ReadonlyArray<LucideIcon> = [
  Luggage,
  Compass,
  Plane,
  Mountain,
  Palmtree,
];

function pickGroupIcon(name: string, seed: number, explicitIcon?: string): LucideIcon {
  if (explicitIcon && GROUP_ICON_MAP.has(explicitIcon)) {
    return GROUP_ICON_MAP.get(explicitIcon)!;
  }
  const lower = name.toLowerCase();
  if (/bariloche|patagonia|nieve|cerro|monta|mendoza|salta|ushuaia|esqu/.test(lower)) {
    return Mountain;
  }
  if (/playa|brasil|rio|buzios|florian|cancun|caribe|mar|costa|verano|isla/.test(lower)) {
    return Palmtree;
  }
  if (/europa|viaje|vuelo|avion|madrid|roma|paris|miami|ny|trip/.test(lower)) {
    return Plane;
  }
  if (/casa|depto|alquiler|piso|roomie|hogar|expensa/.test(lower)) {
    return Home;
  }
  if (/cena|asado|comida|birra|bar|salida|previa|cumple/.test(lower)) {
    return Utensils;
  }
  if (/camp|carpa|lago|bosque/.test(lower)) {
    return Tent;
  }
  if (/ruta|auto|nafta|road/.test(lower)) {
    return Car;
  }
  return FALLBACK_GROUP_ICONS[seed % FALLBACK_GROUP_ICONS.length]!;
}

interface GroupIconBadgeProps {
  name: string;
  id?: string;
  icon?: string;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Ícono de grupo temático (configurable desde Ajustes o inferido por nombre).
 */
export function GroupIconBadge({
  name,
  id,
  icon,
  size = 'sm',
  className = '',
}: GroupIconBadgeProps) {
  const seed = hashKey((id ?? name).toLowerCase());
  const tone = GROUP_BADGE_TONES[seed % GROUP_BADGE_TONES.length]!;
  const Icon = pickGroupIcon(name, seed, icon);
  const boxClass = size === 'md' ? 'h-10 w-10 rounded-2xl' : 'h-9 w-9 rounded-xl';
  const iconClass = size === 'md' ? 'h-5 w-5' : 'h-4.5 w-4.5';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ring-1 ring-inset ring-black/5 dark:ring-white/8 ${boxClass} ${tone} ${className}`}
      aria-hidden="true"
    >
      <Icon className={iconClass} strokeWidth={2.2} />
    </span>
  );
}
