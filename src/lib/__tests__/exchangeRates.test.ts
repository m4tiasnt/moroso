import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SOFT_CURRENCIES,
  fetchLiveExchangeRates,
  formatDisplayRateInput,
  formatRatePairLabel,
  fromDisplayRate,
  getCachedExchangeRates,
  shouldInvertRateDisplay,
  toDisplayRate,
  type LiveRatesResult,
} from '../exchangeRates';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('exchangeRates display helpers', () => {
  describe('shouldInvertRateDisplay', () => {
    it('returns false when code equals baseCurrency (case-insensitive)', () => {
      expect(shouldInvertRateDisplay('USD', 'USD')).toBe(false);
      expect(shouldInvertRateDisplay('usd', 'USD', 0.5)).toBe(false);
      expect(shouldInvertRateDisplay('ARS', 'ars', 1)).toBe(false);
    });

    it('inverts USD/EUR against soft currencies even without a rate', () => {
      for (const soft of SOFT_CURRENCIES) {
        expect(shouldInvertRateDisplay('USD', soft)).toBe(true);
        expect(shouldInvertRateDisplay('EUR', soft)).toBe(true);
      }
    });

    it('does not invert ARS -> USD when rate >= 1', () => {
      expect(shouldInvertRateDisplay('ARS', 'USD', 1200)).toBe(false);
      expect(shouldInvertRateDisplay('ARS', 'USD')).toBe(false);
    });

    it('does not invert USD -> EUR when rate >= 1', () => {
      expect(shouldInvertRateDisplay('USD', 'EUR', 1.09)).toBe(false);
      expect(shouldInvertRateDisplay('USD', 'EUR')).toBe(false);
    });

    it('inverts any pair when rateToBase is strictly between 0 and 1', () => {
      expect(shouldInvertRateDisplay('USD', 'JPY', 0.0065)).toBe(true);
      expect(shouldInvertRateDisplay('EUR', 'USD', 0.92)).toBe(true);
      expect(shouldInvertRateDisplay('BRL', 'ARS', 0.0048)).toBe(true);
    });
  });

  describe('toDisplayRate & fromDisplayRate', () => {
    it('round-trips inverted rates accurately', () => {
      const display = 1659.5;
      const internal = fromDisplayRate(display, true);
      expect(internal).toBeCloseTo(1 / 1659.5, 8);

      const back = toDisplayRate(internal, true);
      expect(back).toBeCloseTo(display, 1);
    });

    it('round-trips non-inverted rates identically', () => {
      const display = 1.09;
      const internal = fromDisplayRate(display, false);
      expect(internal).toBe(1.09);
      expect(toDisplayRate(internal, false)).toBe(1.09);
    });

    it('returns NaN for zero, negative, or non-finite inputs', () => {
      expect(Number.isNaN(fromDisplayRate(0, true))).toBe(true);
      expect(Number.isNaN(fromDisplayRate(-10, false))).toBe(true);
      expect(Number.isNaN(fromDisplayRate(Infinity, true))).toBe(true);
      expect(Number.isNaN(toDisplayRate(0, true))).toBe(true);
      expect(Number.isNaN(toDisplayRate(-5, false))).toBe(true);
    });

    it('never rounds very large positive inverted rates down to 0', () => {
      const tiny = fromDisplayRate(500_000_000, true);
      expect(Number.isFinite(tiny)).toBe(true);
      expect(tiny).toBeGreaterThan(0);
    });
  });

  describe('formatDisplayRateInput', () => {
    it('formats inverted high rates with es-AR comma and no inversion noise', () => {
      const internal = fromDisplayRate(1659.5, true); // 0.00060259
      expect(formatDisplayRateInput(internal, true)).toBe('1659,5');

      const whole = fromDisplayRate(1200, true); // 0.00083333
      expect(formatDisplayRateInput(whole, true)).toBe('1200');
    });

    it('formats inverted medium rates cleanly', () => {
      const internal = fromDisplayRate(5.75, true);
      expect(formatDisplayRateInput(internal, true)).toBe('5,75');
    });

    it('formats non-inverted rates with comma and trimmed decimals', () => {
      expect(formatDisplayRateInput(1.09, false)).toBe('1,09');
      expect(formatDisplayRateInput(0.000625, false)).toBe('0,000625');
      expect(formatDisplayRateInput(1450, false)).toBe('1450');
    });

    it('returns empty string for invalid rates', () => {
      expect(formatDisplayRateInput(0, true)).toBe('');
      expect(formatDisplayRateInput(-1, false)).toBe('');
      expect(formatDisplayRateInput(NaN, true)).toBe('');
    });
  });

  describe('formatRatePairLabel', () => {
    it('formats inverted pair as "1 BASE = X CURRENCY"', () => {
      const internal = fromDisplayRate(1659.5, true);
      expect(formatRatePairLabel(internal, 'USD', 'ARS')).toBe('1 USD = 1.659,5 ARS');
    });

    it('formats non-inverted pair as "1 CURRENCY = X BASE"', () => {
      expect(formatRatePairLabel(1.09, 'USD', 'EUR')).toBe('1 EUR = 1,09 USD');
      expect(formatRatePairLabel(1450.5, 'ARS', 'USD')).toBe('1 USD = 1.450,5 ARS');
    });

    it('returns empty string for invalid rates', () => {
      expect(formatRatePairLabel(0, 'USD', 'ARS')).toBe('');
    });
  });
});

describe('exchangeRates 12h TTL cache and offline fallback', () => {
  const originalWindow = globalThis.window;
  const originalFetch = globalThis.fetch;
  let storage: Storage;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T12:00:00.000Z'));
    storage = createMemoryStorage();
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage: storage },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (originalWindow === undefined) {
      // @ts-expect-error restoring undefined window in node env
      delete globalThis.window;
    } else {
      Object.defineProperty(globalThis, 'window', {
        value: originalWindow,
        configurable: true,
        writable: true,
      });
    }
    globalThis.fetch = originalFetch;
  });

  it('returns fresh cache within 12h TTL and null after 12h unless allowStale is true', () => {
    const entry: LiveRatesResult = {
      baseCurrency: 'USD',
      ratesToBase: { USD: 1, ARS: 0.0008, EUR: 1.09 },
      fetchedAt: new Date('2026-06-01T12:00:00.000Z').toISOString(),
      source: 'Currency API + Dólar MEP',
      argDollarType: 'bolsa',
    };
    storage.setItem('moroso_fx_v1_USD_bolsa', JSON.stringify(entry));

    // 11h 59m later -> still fresh
    vi.advanceTimersByTime(11 * 60 * 60 * 1000 + 59 * 60 * 1000);
    expect(getCachedExchangeRates('USD', 'bolsa')).toEqual(entry);

    // 2 minutes later (12h 01m total) -> expired
    vi.advanceTimersByTime(2 * 60 * 1000);
    expect(getCachedExchangeRates('USD', 'bolsa')).toBeNull();
    expect(getCachedExchangeRates('USD', 'bolsa', { allowStale: true })).toEqual(entry);
  });

  it('uses fresh 12h cache without calling fetch, and refreshes after 12h', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('dolarapi.com')) {
        return new Response(JSON.stringify({ venta: 1500 }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          usd: { ars: 1400, eur: 0.92, brl: 5.5, clp: 950, uyu: 40, mxn: 17 },
        }),
        { status: 200 }
      );
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const first = await fetchLiveExchangeRates('USD', ['ARS', 'EUR']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(first.ratesToBase.ARS).toBe(Number((1 / 1500).toFixed(8)));

    // 6 hours later -> served from cache (no new fetch)
    vi.advanceTimersByTime(6 * 60 * 60 * 1000);
    const second = await fetchLiveExchangeRates('USD', ['ARS', 'EUR']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(second).toEqual(first);

    // 6h 01m later (12h 01m total) -> cache expired, fetches again
    vi.advanceTimersByTime(6 * 60 * 60 * 1000 + 60 * 1000);
    await fetchLiveExchangeRates('USD', ['ARS', 'EUR']);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('falls back to stale cache when fetch fails (offline)', async () => {
    const staleEntry: LiveRatesResult = {
      baseCurrency: 'USD',
      ratesToBase: { USD: 1, ARS: 0.00075, EUR: 1.08 },
      fetchedAt: new Date('2026-05-30T12:00:00.000Z').toISOString(), // 48h old
      source: 'Currency API + Dólar MEP',
      argDollarType: 'bolsa',
    };
    storage.setItem('moroso_fx_v1_USD_bolsa', JSON.stringify(staleEntry));

    globalThis.fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;

    const result = await fetchLiveExchangeRates('USD', ['ARS']);
    expect(result).toEqual(staleEntry);
  });

  it('throws when fetch fails and no stale cache exists', async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;

    await expect(fetchLiveExchangeRates('USD', ['ARS'])).rejects.toThrow('Failed to fetch');
  });

  it('ignores corrupted cache entries with ratesToBase: null', () => {
    storage.setItem(
      'moroso_fx_v1_USD_bolsa',
      JSON.stringify({
        baseCurrency: 'USD',
        ratesToBase: null,
        fetchedAt: new Date('2026-06-01T12:00:00.000Z').toISOString(),
        source: 'corrupt',
      })
    );
    expect(getCachedExchangeRates('USD', 'bolsa', { allowStale: true })).toBeNull();
  });
});
