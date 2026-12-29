import type { CurrencyCode } from '../types/domain';

export type ArgDollarType = 'bolsa' | 'blue' | 'oficial';

export interface LiveRatesResult {
  baseCurrency: CurrencyCode;
  /** Formato interno de la app: 1 [currency] = X [baseCurrency] */
  ratesToBase: Record<CurrencyCode, number>;
  fetchedAt: string;
  source: string;
  argDollarType?: ArgDollarType;
}

const CACHE_KEY_PREFIX = 'moroso_fx_v1_';
const DEFAULT_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas
const FETCH_TIMEOUT_MS = 8000;

export const SOFT_CURRENCIES = new Set<CurrencyCode>(['ARS', 'CLP', 'UYU', 'MXN', 'BRL']);

/**
 * Determina si una cotización debe mostrarse invertida para lectura humana
 * (ej. "1 USD = 1.659,5 ARS" en lugar de "1 ARS = 0,000602 USD").
 */
export function shouldInvertRateDisplay(
  baseCurrency: CurrencyCode,
  code: CurrencyCode,
  rateToBase?: number
): boolean {
  const base = baseCurrency.toUpperCase();
  const target = code.toUpperCase();
  if (target === base) return false;
  if (
    typeof rateToBase === 'number' &&
    Number.isFinite(rateToBase) &&
    rateToBase > 0 &&
    rateToBase < 1
  ) {
    return true;
  }
  if ((base === 'USD' || base === 'EUR') && SOFT_CURRENCIES.has(target)) {
    return true;
  }
  return false;
}

/**
 * Convierte una tasa interna (`1 [currency] = rateToBase [baseCurrency]`)
 * al valor visible según si el par se muestra invertido o no.
 */
export function toDisplayRate(rateToBase: number, inverted: boolean): number {
  if (!Number.isFinite(rateToBase) || rateToBase <= 0) return NaN;
  return inverted ? 1 / rateToBase : rateToBase;
}

/**
 * Convierte un valor visible ingresado por el usuario al formato interno
 * `rateToBase` (`1 [currency] = X [baseCurrency]`).
 */
export function fromDisplayRate(displayRate: number, inverted: boolean): number {
  if (!Number.isFinite(displayRate) || displayRate <= 0) return NaN;
  if (!inverted) return displayRate;
  const raw = 1 / displayRate;
  if (!Number.isFinite(raw) || raw <= 0) return NaN;
  const rounded = Number(raw.toFixed(8));
  if (rounded > 0) return rounded;
  return Number(raw.toPrecision(6));
}

/**
 * Formatea una tasa interna `rateToBase` para un campo de texto editable
 * usando coma decimal (es-AR) y redondeo limpio sin ruido de inversión.
 */
export function formatDisplayRateInput(rateToBase: number, inverted: boolean): string {
  const display = toDisplayRate(rateToBase, inverted);
  if (!Number.isFinite(display) || display <= 0) return '';

  let decimals: number;
  if (display >= 100) {
    decimals = 2;
  } else if (display >= 1 || inverted) {
    decimals = 4;
  } else {
    decimals = 6;
  }

  return String(Number(display.toFixed(decimals))).replace('.', ',');
}

/**
 * Devuelve una etiqueta legible del par de monedas, ej.:
 * - "1 USD = 1.659,5 ARS" (cuando está invertido)
 * - "1 EUR = 1,09 USD" (cuando no está invertido)
 */
const rateFormatterInverted = new Intl.NumberFormat('es-AR', {
  maximumFractionDigits: 2,
});
const rateFormatterDirect = new Intl.NumberFormat('es-AR', {
  maximumFractionDigits: 4,
});

export function formatRatePairLabel(
  rateToBase: number,
  baseCurrency: CurrencyCode,
  currency: CurrencyCode
): string {
  if (!Number.isFinite(rateToBase) || rateToBase <= 0) return '';
  const base = baseCurrency.toUpperCase();
  const target = currency.toUpperCase();
  const inverted = shouldInvertRateDisplay(base, target, rateToBase);
  const displayRate = toDisplayRate(rateToBase, inverted);
  if (!Number.isFinite(displayRate) || displayRate <= 0) return '';
  const formatted = (inverted ? rateFormatterInverted : rateFormatterDirect).format(displayRate);
  const leftCode = inverted ? base : target;
  const rightCode = inverted ? target : base;
  return `1 ${leftCode} = ${formatted} ${rightCode}`;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  options?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<{ ok: boolean; data: T | null }> {
  const timeoutMs = options?.timeoutMs ?? FETCH_TIMEOUT_MS;
  const controller = new AbortController();
  const externalSignal = options?.signal;

  if (externalSignal?.aborted) {
    controller.abort();
  }
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      return { ok: false, data: null };
    }
    const data = (await response.json()) as T;
    return { ok: true, data };
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

function readCache(cacheKey: string): LiveRatesResult | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LiveRatesResult | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.fetchedAt !== 'string' ||
      parsed.ratesToBase === null ||
      typeof parsed.ratesToBase !== 'object' ||
      Array.isArray(parsed.ratesToBase)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(cacheKey: string, value: LiveRatesResult): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(cacheKey, JSON.stringify(value));
  } catch {
    // Ignorar errores de cuota
  }
}

async function fetchArgDollarVenta(
  dollarType: ArgDollarType,
  signal?: AbortSignal
): Promise<number | null> {
  try {
    const res = await fetchJsonWithTimeout<{ venta?: number; compra?: number }>(
      `https://dolarapi.com/v1/dolares/${dollarType}`,
      { signal }
    );
    if (!res.ok || !res.data || typeof res.data !== 'object') return null;
    const value =
      typeof res.data.venta === 'number' && res.data.venta > 0
        ? res.data.venta
        : res.data.compra;
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * Lee las cotizaciones cacheadas en localStorage para una moneda base y tipo de dólar.
 * Por defecto solo devuelve entradas vigentes dentro del TTL (12 horas).
 * Con `allowStale: true` devuelve también entradas vencidas como respaldo offline.
 */
export function getCachedExchangeRates(
  baseCurrency: CurrencyCode,
  argDollarType: ArgDollarType = 'bolsa',
  options?: {
    allowStale?: boolean;
    ttlMs?: number;
  }
): LiveRatesResult | null {
  const base = baseCurrency.toUpperCase();
  const cacheKey = `${CACHE_KEY_PREFIX}${base}_${argDollarType}`;
  const cached = readCache(cacheKey);
  if (!cached) return null;
  if (options?.allowStale) return cached;

  const ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
  const age = Date.now() - Date.parse(cached.fetchedAt);
  return Number.isFinite(age) && age < ttlMs ? cached : null;
}

/**
 * Consulta cotizaciones reales gratuitas sin API key:
 * - Global: fawazahmed0/currency-api (jsDelivr CDN, CORS abierto, actualización diaria)
 * - Argentina (ARS/USD): DolarApi.com (MEP / Blue / Oficial)
 *
 * Cachea automáticamente por 12 horas en localStorage (offline-first) y,
 * si la red falla, hace fallback a la última caché vencida disponible.
 */
export async function fetchLiveExchangeRates(
  baseCurrency: CurrencyCode,
  currenciesToInclude: ReadonlyArray<CurrencyCode>,
  options?: {
    argDollarType?: ArgDollarType;
    forceRefresh?: boolean;
    ttlMs?: number;
    signal?: AbortSignal;
  }
): Promise<LiveRatesResult> {
  const base = baseCurrency.toUpperCase();
  const argDollarType: ArgDollarType = options?.argDollarType ?? 'bolsa';
  const ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
  const cacheKey = `${CACHE_KEY_PREFIX}${base}_${argDollarType}`;

  if (!options?.forceRefresh) {
    const cached = getCachedExchangeRates(base, argDollarType, { ttlMs });
    if (cached) {
      const hasAllRequested = currenciesToInclude.every(
        (c) => c.toUpperCase() === base || typeof cached.ratesToBase[c.toUpperCase()] === 'number'
      );
      if (hasAllRequested) {
        return cached;
      }
    }
  }

  const allWanted = new Set<string>([
    ...currenciesToInclude.map((c) => c.toUpperCase()),
    'USD',
    'ARS',
    'BRL',
    'EUR',
    'CLP',
    'UYU',
    'MXN',
  ]);
  const wantsArgDollar =
    (base === 'USD' && allWanted.has('ARS')) || (base === 'ARS' && allWanted.has('USD'));

  const baseLower = base.toLowerCase();
  const url = `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${baseLower}.json`;

  // Lanzar DolarApi en paralelo para reducir la latencia máxima a la mitad
  const argDollarPromise = wantsArgDollar
    ? fetchArgDollarVenta(argDollarType, options?.signal)
    : Promise.resolve(null);

  let rawPerBase: Record<string, number>;
  try {
    let response: { ok: boolean; data: Record<string, Record<string, number>> | null };
    try {
      response = await fetchJsonWithTimeout<Record<string, Record<string, number>>>(url, {
        signal: options?.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('La consulta de cotizaciones tardó demasiado. Intentá de nuevo.');
      }
      throw err;
    }
    if (!response.ok || !response.data) {
      throw new Error('No pudimos consultar las cotizaciones en este momento.');
    }

    const parsed = response.data[baseLower];
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('La respuesta de cotizaciones no tuvo el formato esperado.');
    }
    rawPerBase = parsed;
  } catch (err) {
    const stale = getCachedExchangeRates(base, argDollarType, { allowStale: true });
    if (stale) {
      return stale;
    }
    throw err;
  }

  // rawPerBase[code] significa: 1 baseCurrency = rawPerBase[code] unidades de code
  // Nuestro formato interno es: 1 code = (1 / rawPerBase[code]) unidades de baseCurrency
  const ratesToBase: Record<CurrencyCode, number> = { [base]: 1 };

  for (const code of allWanted) {
    if (code === base) {
      ratesToBase[code] = 1;
      continue;
    }
    const unitsPerBase = rawPerBase[code.toLowerCase()];
    if (typeof unitsPerBase === 'number' && Number.isFinite(unitsPerBase) && unitsPerBase > 0) {
      const converted = fromDisplayRate(unitsPerBase, true);
      if (Number.isFinite(converted) && converted > 0) {
        ratesToBase[code] = converted;
      }
    }
  }

  // Si involucra ARS y USD, enriquecemos con DolarApi (MEP / Blue / Oficial)
  let source = 'Currency API (diaria)';
  const arsPerUsd = await argDollarPromise;
  if (arsPerUsd && base === 'USD' && allWanted.has('ARS')) {
    ratesToBase.ARS = fromDisplayRate(arsPerUsd, true);
    const label =
      argDollarType === 'bolsa'
        ? 'Dólar MEP'
        : argDollarType === 'blue'
          ? 'Dólar Blue'
          : 'Dólar Oficial';
    source = `Currency API + ${label}`;
  } else if (arsPerUsd && base === 'ARS' && allWanted.has('USD')) {
    ratesToBase.USD = Number(arsPerUsd.toFixed(4));
    const label =
      argDollarType === 'bolsa'
        ? 'Dólar MEP'
        : argDollarType === 'blue'
          ? 'Dólar Blue'
          : 'Dólar Oficial';
    source = `Currency API + ${label}`;
  }

  const result: LiveRatesResult = {
    baseCurrency: base,
    ratesToBase,
    fetchedAt: new Date().toISOString(),
    source,
    argDollarType,
  };

  writeCache(cacheKey, result);
  return result;
}
