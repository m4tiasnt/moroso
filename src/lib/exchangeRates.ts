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
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
const FETCH_TIMEOUT_MS = 8000;

async function fetchWithTimeout(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

function readCache(cacheKey: string): LiveRatesResult | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LiveRatesResult;
    if (
      !parsed ||
      typeof parsed.fetchedAt !== 'string' ||
      typeof parsed.ratesToBase !== 'object'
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

async function fetchArgDollarVenta(dollarType: ArgDollarType): Promise<number | null> {
  try {
    const res = await fetchWithTimeout(`https://dolarapi.com/v1/dolares/${dollarType}`);
    if (!res.ok) return null;
    const data = (await res.json()) as { venta?: number; compra?: number };
    const value = typeof data.venta === 'number' && data.venta > 0 ? data.venta : data.compra;
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * Consulta cotizaciones reales gratuitas sin API key:
 * - Global: fawazahmed0/currency-api (jsDelivr CDN, CORS abierto, actualización diaria)
 * - Argentina (ARS/USD): DolarApi.com (MEP / Blue / Oficial)
 *
 * Cachea automáticamente por 24 horas en localStorage (offline-first).
 */
export async function fetchLiveExchangeRates(
  baseCurrency: CurrencyCode,
  currenciesToInclude: ReadonlyArray<CurrencyCode>,
  options?: {
    argDollarType?: ArgDollarType;
    forceRefresh?: boolean;
    ttlMs?: number;
  }
): Promise<LiveRatesResult> {
  const base = baseCurrency.toUpperCase();
  const argDollarType: ArgDollarType = options?.argDollarType ?? 'bolsa';
  const ttlMs = options?.ttlMs ?? DEFAULT_TTL_MS;
  const cacheKey = `${CACHE_KEY_PREFIX}${base}_${argDollarType}`;

  if (!options?.forceRefresh) {
    const cached = readCache(cacheKey);
    if (cached) {
      const age = Date.now() - Date.parse(cached.fetchedAt);
      const hasAllRequested = currenciesToInclude.every(
        (c) => c.toUpperCase() === base || typeof cached.ratesToBase[c.toUpperCase()] === 'number'
      );
      if (Number.isFinite(age) && age < ttlMs && hasAllRequested) {
        return cached;
      }
    }
  }

  const baseLower = base.toLowerCase();
  const url = `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${baseLower}.json`;

  let response: Response;
  try {
    response = await fetchWithTimeout(url);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('La consulta de cotizaciones tardó demasiado. Intentá de nuevo.');
    }
    throw err;
  }
  if (!response.ok) {
    throw new Error('No pudimos consultar las cotizaciones en este momento.');
  }

  const json = (await response.json()) as Record<string, Record<string, number>>;
  const rawPerBase = json[baseLower];
  if (!rawPerBase || typeof rawPerBase !== 'object') {
    throw new Error('La respuesta de cotizaciones no tuvo el formato esperado.');
  }

  // rawPerBase[code] significa: 1 baseCurrency = rawPerBase[code] unidades de code
  // Nuestro formato interno es: 1 code = (1 / rawPerBase[code]) unidades de baseCurrency
  const ratesToBase: Record<CurrencyCode, number> = { [base]: 1 };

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

  for (const code of allWanted) {
    if (code === base) {
      ratesToBase[code] = 1;
      continue;
    }
    const unitsPerBase = rawPerBase[code.toLowerCase()];
    if (typeof unitsPerBase === 'number' && Number.isFinite(unitsPerBase) && unitsPerBase > 0) {
      ratesToBase[code] = Number((1 / unitsPerBase).toFixed(8));
    }
  }

  // Si involucra ARS y USD, enriquecemos con DolarApi (MEP / Blue / Oficial)
  let source = 'Currency API (diaria)';
  if (base === 'USD' && allWanted.has('ARS')) {
    const arsPerUsd = await fetchArgDollarVenta(argDollarType);
    if (arsPerUsd) {
      ratesToBase.ARS = Number((1 / arsPerUsd).toFixed(8));
      const label =
        argDollarType === 'bolsa'
          ? 'Dólar MEP'
          : argDollarType === 'blue'
            ? 'Dólar Blue'
            : 'Dólar Oficial';
      source = `Currency API + ${label}`;
    }
  } else if (base === 'ARS' && allWanted.has('USD')) {
    const arsPerUsd = await fetchArgDollarVenta(argDollarType);
    if (arsPerUsd) {
      ratesToBase.USD = Number(arsPerUsd.toFixed(4));
      const label =
        argDollarType === 'bolsa'
          ? 'Dólar MEP'
          : argDollarType === 'blue'
            ? 'Dólar Blue'
            : 'Dólar Oficial';
      source = `Currency API + ${label}`;
    }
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
