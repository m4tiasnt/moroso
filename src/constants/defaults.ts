import type { Category, CurrencyCode, PaymentMethod } from '../types/domain';

export interface CurrencyMeta {
  code: CurrencyCode;
  name: string;
  symbol: string;
  minorUnitDigits: number;
}

export const DEFAULT_CATEGORIES: ReadonlyArray<Category> = [
  { id: 'cat_food', name: 'Comida', icon: 'Utensils', isDefault: true },
  { id: 'cat_groceries', name: 'Supermercado', icon: 'ShoppingCart', isDefault: true },
  { id: 'cat_transport', name: 'Transporte', icon: 'Car', isDefault: true },
  { id: 'cat_nightlife', name: 'Salidas', icon: 'Wine', isDefault: true },
  { id: 'cat_shopping', name: 'Compras', icon: 'ShoppingBag', isDefault: true },
  { id: 'cat_lodging', name: 'Alojamiento', icon: 'BedDouble', isDefault: true },
  { id: 'cat_other', name: 'Otros', icon: 'Tag', isDefault: true },
];

const CATEGORY_PRIORITY_INDEX = new Map<string, number>(
  DEFAULT_CATEGORIES.map((category, index) => [category.id, index])
);
const OTHER_CATEGORY_ID = 'cat_other';

export function sortCategoriesByPriority(
  categories: ReadonlyArray<Category>
): Category[] {
  const otherIndex =
    CATEGORY_PRIORITY_INDEX.get(OTHER_CATEGORY_ID) ?? DEFAULT_CATEGORIES.length - 1;
  return [...categories].sort((a, b) => {
    const idxA = CATEGORY_PRIORITY_INDEX.get(a.id);
    const idxB = CATEGORY_PRIORITY_INDEX.get(b.id);
    const rankA = idxA === undefined ? otherIndex - 0.5 : idxA;
    const rankB = idxB === undefined ? otherIndex - 0.5 : idxB;
    return rankA - rankB;
  });
}

export function getDefaultCategoryId(
  categories: ReadonlyArray<Category>
): string {
  if (categories.some((c) => c.id === 'cat_food')) {
    return 'cat_food';
  }
  return sortCategoriesByPriority(categories)[0]?.id ?? OTHER_CATEGORY_ID;
}

export const DEFAULT_GLOBAL_PAYMENT_METHODS: ReadonlyArray<PaymentMethod> = [
  {
    id: 'pm_cash',
    name: 'Efectivo',
    liquidityTier: 'IMMEDIATE',
    isGlobal: true,
    ownerParticipantId: null,
    isCustom: false,
  },
  {
    id: 'pm_debit',
    name: 'Débito',
    liquidityTier: 'IMMEDIATE',
    isGlobal: true,
    ownerParticipantId: null,
    isCustom: false,
  },
  {
    id: 'pm_transfer',
    name: 'Transferencia',
    liquidityTier: 'IMMEDIATE',
    isGlobal: true,
    ownerParticipantId: null,
    isCustom: false,
  },
  {
    id: 'pm_pix',
    name: 'Pix',
    liquidityTier: 'IMMEDIATE',
    isGlobal: true,
    ownerParticipantId: null,
    isCustom: false,
  },
  {
    id: 'pm_wallet',
    name: 'Billetera Virtual',
    liquidityTier: 'IMMEDIATE',
    isGlobal: true,
    ownerParticipantId: null,
    isCustom: false,
  },
  {
    id: 'pm_credit_default',
    name: 'Tarjeta de crédito',
    liquidityTier: 'DEFERRED',
    isGlobal: true,
    ownerParticipantId: null,
    isCustom: false,
  },
];

export const FREQUENT_CURRENCIES: ReadonlyArray<CurrencyMeta> = [
  { code: 'USD', name: 'Dólar estadounidense', symbol: 'US$', minorUnitDigits: 2 },
  { code: 'ARS', name: 'Peso argentino', symbol: '$', minorUnitDigits: 2 },
  { code: 'BRL', name: 'Real brasileño', symbol: 'R$', minorUnitDigits: 2 },
  { code: 'EUR', name: 'Euro', symbol: '€', minorUnitDigits: 2 },
  { code: 'CLP', name: 'Peso chileno', symbol: 'CLP$', minorUnitDigits: 2 },
  { code: 'UYU', name: 'Peso uruguayo', symbol: '$U', minorUnitDigits: 2 },
  { code: 'MXN', name: 'Peso mexicano', symbol: 'MX$', minorUnitDigits: 2 },
];

export const LIQUIDITY_LABELS = {
  IMMEDIATE: 'Contado',
  DEFERRED: 'Tarjeta',
} as const;

export const LIQUIDITY_DESCRIPTIONS = {
  IMMEDIATE: 'Efectivo o transferencia',
  DEFERRED: 'Al cierre de tarjeta',
} as const;
