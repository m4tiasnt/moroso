import { formatMoney } from '../engine/money';
import { GROUP_ID_LENGTH } from '../services/groupService';
import type { CurrencyCode, PaymentMethod } from '../types/domain';

export function formatSignedMoney(
  minorUnits: number,
  currency: CurrencyCode,
  locale = 'es-AR'
): string {
  if (minorUnits > 0) {
    return `+${formatMoney(minorUnits, currency, locale)}`;
  }
  return formatMoney(minorUnits, currency, locale);
}

/**
 * Devuelve la fecha local de hoy en formato YYYY-MM-DD.
 */
export function getTodayLocalDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const dateTimeFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getDateTimeFormatter(
  locale: string,
  key: string,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const cacheKey = `${locale}|${key}`;
  let formatter = dateTimeFormatterCache.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, options);
    dateTimeFormatterCache.set(cacheKey, formatter);
  }
  return formatter;
}

/**
 * Formatea YYYY-MM-DD en etiqueta corta legible en español ("Hoy", "Ayer", "27 dic").
 */
export function formatShortDate(isoDate: string): string {
  if (typeof isoDate !== 'string' || isoDate.length === 0) return '';

  const today = getTodayLocalDate();
  if (isoDate === today) return 'Hoy';

  const now = new Date();
  const yesterdayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterday = `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(2, '0')}-${String(yesterdayDate.getDate()).padStart(2, '0')}`;
  if (isoDate === yesterday) return 'Ayer';

  const parts = isoDate.split('-').map(Number);
  if (
    parts.length === 3 &&
    parts.every((n) => Number.isInteger(n)) &&
    parts[0]! >= 1900 &&
    parts[0]! <= 2200 &&
    parts[1]! >= 1 &&
    parts[1]! <= 12 &&
    parts[2]! >= 1 &&
    parts[2]! <= 31
  ) {
    const dateObj = new Date(parts[0]!, parts[1]! - 1, parts[2]!);
    if (!Number.isNaN(dateObj.getTime())) {
      const sameYear = parts[0] === now.getFullYear();
      const formatter = getDateTimeFormatter(
        'es-AR',
        sameYear ? 'shortDate:currentYear' : 'shortDate:withYear',
        {
          day: 'numeric',
          month: 'short',
          ...(sameYear ? {} : { year: 'numeric' }),
        }
      );
      try {
        return formatter.format(dateObj);
      } catch {
        return isoDate;
      }
    }
  }

  return isoDate;
}

export function formatDateTime(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;
  return getDateTimeFormatter('es-AR', 'dateTime', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Extrae un código de grupo de 12 caracteres desde una URL completa o un texto pegado.
 */
export function extractGroupCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Caso 1: URL con /g/<codigo>
  const urlMatch = trimmed.match(/\/g\/([A-Za-z0-9]{12})(?:[/?#]|$)/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  // Caso 2: código directo de 12 caracteres
  if (trimmed.length === GROUP_ID_LENGTH && /^[A-Za-z0-9]+$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function buildGroupShareUrl(groupId: string): string {
  if (typeof window === 'undefined') {
    return `/g/${groupId}`;
  }
  return `${window.location.origin}/g/${groupId}`;
}

/**
 * Ordena los medios de pago para un participante dado:
 * 1. Último medio usado (si se provee)
 * 2. Tarjetas personales de ese participante
 * 3. Medios globales inmediatos
 * 4. Otros medios personalizados o de otros participantes
 */
export function sortPaymentMethodsForParticipant(
  methods: ReadonlyArray<PaymentMethod>,
  participantId: string | null | undefined,
  lastUsedMethodId?: string | null
): PaymentMethod[] {
  const rank = (pm: PaymentMethod): number => {
    if (lastUsedMethodId && pm.id === lastUsedMethodId) return 0;
    if (participantId && pm.ownerParticipantId === participantId) return 1;
    if (pm.isGlobal && pm.liquidityTier === 'IMMEDIATE') return 2;
    if (pm.isGlobal) return 3;
    return 4;
  };

  return [...methods].sort((a, b) => {
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return a.name.localeCompare(b.name, 'es');
  });
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback debajo
    }
  }

  if (typeof document === 'undefined') return false;
  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}
