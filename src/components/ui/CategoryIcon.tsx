import {
  BedDouble,
  Briefcase,
  Car,
  Coffee,
  Fuel,
  Gift,
  HeartPulse,
  Home,
  Music,
  Plane,
  ShoppingBag,
  ShoppingCart,
  Smile,
  Smartphone,
  Tag,
  Ticket,
  Utensils,
  Wine,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export const CATEGORY_ICON_MAP: Record<string, LucideIcon> = {
  BedDouble,
  Utensils,
  Car,
  Wine,
  ShoppingCart,
  ShoppingBag,
  Tag,
  Coffee,
  Plane,
  Ticket,
  HeartPulse,
  Fuel,
  Gift,
  Home,
  Music,
  Smartphone,
  Zap,
  Briefcase,
  Smile,
};

export const AVAILABLE_CATEGORY_ICONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'Tag', label: 'Etiqueta' },
  { id: 'Utensils', label: 'Comida' },
  { id: 'Coffee', label: 'Café' },
  { id: 'ShoppingCart', label: 'Super' },
  { id: 'ShoppingBag', label: 'Compras' },
  { id: 'BedDouble', label: 'Alojamiento' },
  { id: 'Home', label: 'Casa' },
  { id: 'Car', label: 'Auto' },
  { id: 'Fuel', label: 'Nafta' },
  { id: 'Plane', label: 'Vuelo' },
  { id: 'Wine', label: 'Salidas' },
  { id: 'Ticket', label: 'Entradas' },
  { id: 'Music', label: 'Música' },
  { id: 'HeartPulse', label: 'Salud' },
  { id: 'Gift', label: 'Regalo' },
  { id: 'Zap', label: 'Servicios' },
  { id: 'Smartphone', label: 'Tech' },
  { id: 'Briefcase', label: 'Trabajo' },
  { id: 'Smile', label: 'Varios' },
];

interface CategoryIconProps {
  name: string;
  className?: string;
  strokeWidth?: number;
}

export function CategoryIcon({
  name,
  className = 'h-4 w-4',
  strokeWidth = 2,
}: CategoryIconProps) {
  const Icon = Object.hasOwn(CATEGORY_ICON_MAP, name)
    ? CATEGORY_ICON_MAP[name]!
    : Tag;
  return <Icon className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
}
