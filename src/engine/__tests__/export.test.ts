import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_GLOBAL_PAYMENT_METHODS,
} from '../../constants/defaults';
import type { Movement, Participant, PaymentMethod } from '../../types/domain';
import { buildExpensesCsv, buildWhatsAppSummary } from '../export';
import { computeSettlement } from '../settlement';

const participants: Participant[] = [
  { id: 'p_ana', name: 'Ana', active: true, createdAt: '2026-01-01T00:00:00Z' },
  { id: 'p_bruno', name: 'Bruno', active: true, createdAt: '2026-01-01T00:00:00Z' },
];

const paymentMethods: PaymentMethod[] = [
  ...DEFAULT_GLOBAL_PAYMENT_METHODS,
  {
    id: 'pm_visa_ana',
    name: 'Visa Galicia',
    liquidityTier: 'DEFERRED',
    isGlobal: false,
    ownerParticipantId: 'p_ana',
    isCustom: true,
  },
];

const sampleMovements: Movement[] = [
  {
    id: 'm_1',
    type: 'EXPENSE',
    title: 'Cena, pizza y "birras"',
    date: '2026-02-01',
    categoryId: 'cat_food',
    originalAmountMinor: 10000,
    originalCurrency: 'ARS',
    exchangeRate: 1,
    baseAmountMinor: 10000,
    payers: [
      {
        participantId: 'p_ana',
        paymentMethodId: 'pm_debit',
        liquidityTier: 'IMMEDIATE',
        amountMinor: 6000,
      },
      {
        participantId: 'p_ana',
        paymentMethodId: 'pm_visa_ana',
        liquidityTier: 'DEFERRED',
        amountMinor: 4000,
      },
    ],
    splitMode: 'EQUAL',
    beneficiaries: [{ participantId: 'p_ana' }, { participantId: 'p_bruno' }],
    notes: 'Incluyó propina,\nmesa afuera',
    createdAt: '2026-02-01T21:00:00Z',
    createdBy: 'p_ana',
    updatedAt: '2026-02-01T21:00:00Z',
  },
  {
    id: 'm_deleted',
    type: 'EXPENSE',
    title: 'Gasto borrado',
    date: '2026-02-02',
    categoryId: 'cat_other',
    originalAmountMinor: 5000,
    originalCurrency: 'ARS',
    exchangeRate: 1,
    baseAmountMinor: 5000,
    payers: [
      {
        participantId: 'p_bruno',
        paymentMethodId: 'pm_cash',
        liquidityTier: 'IMMEDIATE',
        amountMinor: 5000,
      },
    ],
    splitMode: 'EQUAL',
    beneficiaries: [{ participantId: 'p_ana' }, { participantId: 'p_bruno' }],
    deletedAt: '2026-02-02T10:00:00Z',
    deletedBy: 'p_bruno',
    createdAt: '2026-02-02T09:00:00Z',
    createdBy: 'p_bruno',
    updatedAt: '2026-02-02T10:00:00Z',
  },
];

describe('export engine', () => {
  it('builds a clean WhatsApp summary separated by 🔴 Contado and 🟢 Tarjeta', () => {
    const settlement = computeSettlement(sampleMovements, participants, {
      mode: 'BY_LIQUIDITY',
      currencyView: 'UNIFIED',
      baseCurrency: 'ARS',
    });

    const text = buildWhatsAppSummary(settlement, {
      groupName: 'Viaje a Bariloche',
      participants,
    });

    expect(text).toContain('*Viaje a Bariloche*');
    expect(text).toContain('Unificado en ARS');
    expect(text).toContain('*Balances:*');
    expect(text).toContain('*🔴 Contado:*');
    expect(text).toContain('*🟢 Tarjeta:*');
    expect(text).toContain('Bruno → Ana');
  });

  it('builds a WhatsApp summary with per-currency sections in BY_CURRENCY mode', () => {
    const multiCurrencyMovements: Movement[] = [
      ...sampleMovements,
      {
        id: 'm_usd',
        type: 'EXPENSE',
        title: 'Hotel',
        date: '2026-02-03',
        categoryId: 'cat_lodging',
        originalAmountMinor: 20000,
        originalCurrency: 'USD',
        exchangeRate: 1200,
        baseAmountMinor: 24_000_000,
        payers: [
          {
            participantId: 'p_bruno',
            paymentMethodId: 'pm_cash',
            liquidityTier: 'IMMEDIATE',
            amountMinor: 20000,
          },
        ],
        splitMode: 'EQUAL',
        beneficiaries: [{ participantId: 'p_ana' }, { participantId: 'p_bruno' }],
        createdAt: '2026-02-03T10:00:00Z',
        createdBy: 'p_bruno',
        updatedAt: '2026-02-03T10:00:00Z',
      },
    ];

    const settlement = computeSettlement(multiCurrencyMovements, participants, {
      mode: 'BY_LIQUIDITY',
      currencyView: 'BY_CURRENCY',
      baseCurrency: 'ARS',
    });

    const text = buildWhatsAppSummary(settlement, {
      groupName: 'Viaje a Bariloche',
      participants,
    });

    expect(text).toContain('Separado por moneda');
    expect(text).toContain('*Moneda: ARS*');
    expect(text).toContain('*Moneda: USD*');
  });

  it('builds RFC-4180 CSV with UTF-8 BOM, proper escaping of commas/quotes/newlines, and excludes soft-deleted items', () => {
    const csv = buildExpensesCsv(sampleMovements, {
      participants,
      categories: DEFAULT_CATEGORIES,
      paymentMethods,
      baseCurrency: 'ARS',
    });

    // Debe comenzar con UTF-8 BOM para compatibilidad con Excel en español
    expect(csv.startsWith('\uFEFF')).toBe(true);

    // Encabezados del PRD
    expect(csv).toContain(
      'Fecha,Tipo,Título,Categoría,Pagadores,Medios/Liquidez,Beneficiarios,Moneda original,Monto original,Tasa,Moneda base,Monto base,Notas'
    );

    // Escape de comas y comillas dobles en título
    expect(csv).toContain('"Cena, pizza y ""birras"""');

    // Escape de comas y saltos de línea en notas
    expect(csv).toContain('"Incluyó propina,\nmesa afuera"');

    // Etiquetas humanas de liquidez
    expect(csv).toContain('Débito (Contado); Visa Galicia (Tarjeta)');

    // Excluye borrado lógico
    expect(csv).not.toContain('Gasto borrado');
  });
});
