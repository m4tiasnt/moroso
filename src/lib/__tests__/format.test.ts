import { describe, expect, it } from 'vitest';
import { formatShortDate } from '../format';
import { isChunkLoadError } from '../lazyWithRetry';

describe('formatShortDate', () => {
  it('never throws on out-of-range or malformed dates', () => {
    expect(() => formatShortDate('300000-01-01')).not.toThrow();
    expect(formatShortDate('300000-01-01')).toBe('300000-01-01');
    expect(formatShortDate('invalid-date')).toBe('invalid-date');
    expect(formatShortDate('')).toBe('');
  });

  it('formats standard YYYY-MM-DD dates cleanly', () => {
    const formatted = formatShortDate('2025-07-15');
    expect(formatted.length).toBeGreaterThan(0);
    expect(formatted).not.toBe('2025-07-15');
  });
});

describe('isChunkLoadError', () => {
  it('detects dynamic import and chunk load errors', () => {
    expect(
      isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: /assets/SettingsTab.js'))
    ).toBe(true);
    expect(
      isChunkLoadError(new Error('Importing a module script failed.'))
    ).toBe(true);
    const chunkErr = new Error('Loading chunk 4 failed');
    chunkErr.name = 'ChunkLoadError';
    expect(isChunkLoadError(chunkErr)).toBe(true);
  });

  it('does not misclassify ordinary application errors', () => {
    expect(isChunkLoadError(new Error('Invalid participant'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });
});
