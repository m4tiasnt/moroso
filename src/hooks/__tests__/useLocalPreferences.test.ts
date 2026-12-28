import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LOCAL_PREFERENCES,
  THEME_COLORS,
  applyThemeToDocument,
  parseLocalPreferences,
  resolveTheme,
  upsertRecentGroupList,
} from '../useLocalPreferences';

describe('parseLocalPreferences', () => {
  it('devuelve defaults ante null o JSON corrupto', () => {
    expect(parseLocalPreferences(null)).toEqual(DEFAULT_LOCAL_PREFERENCES);
    expect(parseLocalPreferences('{json roto')).toEqual(DEFAULT_LOCAL_PREFERENCES);
  });

  it('parsea preferencias válidas y ordena recentGroups por visita descendente', () => {
    const raw = JSON.stringify({
      theme: 'dark',
      groupPreferences: {
        abc123456789: { myParticipantId: 'p1', lastPaymentMethodId: 'pm_debit' },
      },
      recentGroups: [
        {
          id: 'old123456789',
          name: 'Viejo',
          baseCurrency: 'ARS',
          lastVisitedAt: '2026-01-01T10:00:00.000Z',
        },
        {
          id: 'new123456789',
          name: 'Nuevo',
          baseCurrency: 'USD',
          lastVisitedAt: '2026-01-05T10:00:00.000Z',
        },
      ],
    });

    const parsed = parseLocalPreferences(raw);
    expect(parsed.theme).toBe('dark');
    expect(parsed.groupPreferences['abc123456789']).toEqual({
      myParticipantId: 'p1',
      lastPaymentMethodId: 'pm_debit',
    });
    expect(parsed.recentGroups.map((g) => g.id)).toEqual(['new123456789', 'old123456789']);
  });
});

describe('upsertRecentGroupList', () => {
  it('mueve el grupo visitado al principio y evita duplicados', () => {
    const initial = [
      {
        id: 'g1',
        name: 'Viaje 1',
        baseCurrency: 'ARS',
        lastVisitedAt: '2026-01-02T00:00:00.000Z',
      },
      {
        id: 'g2',
        name: 'Viaje 2',
        baseCurrency: 'USD',
        lastVisitedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    const updated = upsertRecentGroupList(
      initial,
      { id: 'g2', name: 'Viaje 2 Editado', baseCurrency: 'EUR' },
      '2026-01-03T00:00:00.000Z'
    );

    expect(updated).toEqual([
      {
        id: 'g2',
        name: 'Viaje 2 Editado',
        baseCurrency: 'EUR',
        lastVisitedAt: '2026-01-03T00:00:00.000Z',
      },
      {
        id: 'g1',
        name: 'Viaje 1',
        baseCurrency: 'ARS',
        lastVisitedAt: '2026-01-02T00:00:00.000Z',
      },
    ]);
  });
});

describe('resolveTheme', () => {
  it('resuelve correctamente light, dark y system', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });
});

describe('applyThemeToDocument', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reemplaza todos los meta theme-color por uno sin media y actualiza colorScheme y backgroundColor', () => {
    const removedMetas: unknown[] = [];
    const existingMeta1 = {
      attributes: new Map<string, string>([
        ['name', 'theme-color'],
        ['content', '#FFFFFF'],
        ['media', '(prefers-color-scheme: light)'],
      ]),
      remove: () => {
        removedMetas.push(existingMeta1);
      },
    };
    const existingMeta2 = {
      attributes: new Map<string, string>([
        ['name', 'theme-color'],
        ['content', '#000000'],
        ['media', '(prefers-color-scheme: dark)'],
      ]),
      remove: () => {
        removedMetas.push(existingMeta2);
      },
    };

    const appendedMetas: Array<{ attributes: Map<string, string> }> = [];
    const classToggleCalls: Array<[string, boolean]> = [];
    const documentElement = {
      classList: {
        toggle: (token: string, force: boolean) => {
          classToggleCalls.push([token, force]);
        },
      },
      style: {
        colorScheme: '',
        backgroundColor: '',
      },
    };
    const body = {
      style: {
        backgroundColor: '',
      },
    };

    vi.stubGlobal('document', {
      documentElement,
      body,
      head: {
        appendChild: (node: { attributes: Map<string, string> }) => {
          appendedMetas.push(node);
        },
      },
      querySelectorAll: (selector: string) => {
        expect(selector).toBe('meta[name="theme-color"]');
        return [existingMeta1, existingMeta2];
      },
      createElement: (tag: string) => {
        expect(tag).toBe('meta');
        const attributes = new Map<string, string>();
        return {
          attributes,
          setAttribute: (name: string, value: string) => {
            attributes.set(name, value);
          },
        };
      },
    });

    const resolvedDark = applyThemeToDocument('dark');
    expect(resolvedDark).toBe('dark');
    expect(removedMetas).toEqual([existingMeta1, existingMeta2]);
    expect(appendedMetas).toHaveLength(1);
    expect(appendedMetas[0]!.attributes.get('name')).toBe('theme-color');
    expect(appendedMetas[0]!.attributes.get('content')).toBe(THEME_COLORS.dark);
    expect(appendedMetas[0]!.attributes.has('media')).toBe(false);
    expect(classToggleCalls).toEqual([['dark', true]]);
    expect(documentElement.style.colorScheme).toBe('dark');
    expect(documentElement.style.backgroundColor).toBe(THEME_COLORS.dark);
    expect(body.style.backgroundColor).toBe(THEME_COLORS.dark);

    const resolvedLight = applyThemeToDocument('light');
    expect(resolvedLight).toBe('light');
    expect(appendedMetas).toHaveLength(2);
    expect(appendedMetas[1]!.attributes.get('content')).toBe(THEME_COLORS.light);
    expect(appendedMetas[1]!.attributes.has('media')).toBe(false);
    expect(documentElement.style.colorScheme).toBe('light');
    expect(documentElement.style.backgroundColor).toBe(THEME_COLORS.light);
    expect(body.style.backgroundColor).toBe(THEME_COLORS.light);
  });
});
