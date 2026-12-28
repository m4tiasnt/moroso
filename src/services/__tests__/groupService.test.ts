import { describe, expect, it } from 'vitest';
import type { Movement } from '../../types/domain';
import {
  GROUP_ID_ALPHABET,
  GROUP_ID_LENGTH,
  chunkArray,
  generateGroupId,
  normalizeExchangeRates,
  recalculateMovementsForBaseCurrency,
  stripUndefined,
} from '../groupService';

describe('generateGroupId', () => {
  it('genera códigos de 12 caracteres alfanuméricos URL-safe sin caracteres ambiguos', () => {
    const allowed = new Set(GROUP_ID_ALPHABET.split(''));
    const ambiguous = new Set(['0', 'O', 'o', '1', 'l', 'I']);
    const seen = new Set<string>();

    for (let i = 0; i < 200; i += 1) {
      const id = generateGroupId();
      expect(id).toHaveLength(GROUP_ID_LENGTH);
      expect(/^[A-Za-z0-9]{12}$/.test(id)).toBe(true);
      for (const ch of id) {
        expect(allowed.has(ch)).toBe(true);
        expect(ambiguous.has(ch)).toBe(false);
      }
      seen.add(id);
    }

    expect(seen.size).toBe(200);
  });
});

describe('chunkArray', () => {
  it('divide arreglos grandes en chunks del tamaño pedido sin perder elementos', () => {
    const items = Array.from({ length: 850 }, (_, i) => i);
    const chunks = chunkArray(items, 400);

    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(400);
    expect(chunks[1]).toHaveLength(400);
    expect(chunks[2]).toHaveLength(50);
    expect(chunks.flat()).toEqual(items);
  });

  it('devuelve arreglo vacío si la entrada está vacía', () => {
    expect(chunkArray([], 400)).toEqual([]);
  });
});

describe('normalizeExchangeRates', () => {
  it('normaliza códigos a mayúscula y fuerza baseCurrency a 1', () => {
    const rates = normalizeExchangeRates('ars', { usd: 1200, brl: 210, ars: 999 });
    expect(rates).toEqual({
      ARS: 1,
      USD: 1200,
      BRL: 210,
    });
  });

  it('rechaza tasas no positivas', () => {
    expect(() => normalizeExchangeRates('ARS', { USD: 0 })).toThrow();
    expect(() => normalizeExchangeRates('ARS', { USD: -5 })).toThrow();
  });
});

describe('recalculateMovementsForBaseCurrency', () => {
  const sampleMovements: Movement[] = [
    {
      id: 'mov_1',
      type: 'EXPENSE',
      title: 'Hotel',
      date: '2026-01-10',
      originalAmountMinor: 10_000, // US$100.00
      originalCurrency: 'USD',
      exchangeRate: 1000,
      baseAmountMinor: 10_000_000,
      categoryId: 'cat_lodging',
      payers: [
        {
          participantId: 'p1',
          paymentMethodId: 'pm_debit',
          liquidityTier: 'IMMEDIATE',
          amountMinor: 10_000,
        },
      ],
      splitMode: 'EQUAL',
      beneficiaries: [{ participantId: 'p1' }, { participantId: 'p2' }],
      createdAt: '2026-01-10T10:00:00.000Z',
      createdBy: 'p1',
      updatedAt: '2026-01-10T10:00:00.000Z',
    },
    {
      id: 'mov_2',
      type: 'EXPENSE',
      title: 'Cena',
      date: '2026-01-11',
      originalAmountMinor: 50_000, // ARS 500.00
      originalCurrency: 'ARS',
      exchangeRate: 1,
      baseAmountMinor: 50_000,
      categoryId: 'cat_food',
      payers: [
        {
          participantId: 'p2',
          paymentMethodId: 'pm_cash',
          liquidityTier: 'IMMEDIATE',
          amountMinor: 50_000,
        },
      ],
      splitMode: 'EQUAL',
      beneficiaries: [{ participantId: 'p1' }, { participantId: 'p2' }],
      createdAt: '2026-01-11T10:00:00.000Z',
      createdBy: 'p2',
      updatedAt: '2026-01-11T10:00:00.000Z',
    },
    {
      id: 'mov_deleted',
      type: 'TRANSFER',
      title: 'Borrado',
      date: '2026-01-12',
      originalAmountMinor: 1000,
      originalCurrency: 'EUR',
      exchangeRate: 1100,
      baseAmountMinor: 1_100_000,
      fromParticipantId: 'p1',
      toParticipantId: 'p2',
      allocation: 'IMMEDIATE',
      createdAt: '2026-01-12T10:00:00.000Z',
      createdBy: 'p1',
      updatedAt: '2026-01-12T10:00:00.000Z',
      deletedAt: '2026-01-12T12:00:00.000Z',
      deletedBy: 'p1',
    },
  ];

  it('recalcula baseAmountMinor usando las nuevas tasas e ignora movimientos eliminados', () => {
    const patches = recalculateMovementsForBaseCurrency(sampleMovements, 'USD', {
      USD: 1,
      ARS: 0.001,
    });

    expect(patches).toEqual([
      { id: 'mov_1', exchangeRate: 1, baseAmountMinor: 10_000 },
      { id: 'mov_2', exchangeRate: 0.001, baseAmountMinor: 50 },
    ]);
  });

  it('lanza error claro si falta la cotización de una moneda activa', () => {
    expect(() =>
      recalculateMovementsForBaseCurrency(sampleMovements, 'EUR', { EUR: 1, USD: 0.92 })
    ).toThrow(/ARS/);
  });
});

describe('stripUndefined', () => {
  it('elimina propiedades undefined recursivamente preservando null y arrays', () => {
    const cleaned = stripUndefined({
      a: 1,
      b: undefined,
      c: null,
      nested: { x: 'ok', y: undefined },
      list: [{ id: '1', opt: undefined }, { id: '2', opt: null }],
    });

    expect(cleaned).toEqual({
      a: 1,
      c: null,
      nested: { x: 'ok' },
      list: [{ id: '1' }, { id: '2', opt: null }],
    });
    expect('b' in cleaned).toBe(false);
  });
});
