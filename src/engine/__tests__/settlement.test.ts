import { describe, expect, it } from 'vitest';
import {
  GroupSchema,
  MovementSchema,
  type ExpenseMovement,
  type IncomeMovement,
  type Movement,
  type Participant,
  type TransferMovement,
} from '../../types/domain';
import { allocateMinorUnits, convertToBaseMinor, formatMoney } from '../money';
import {
  computeGreedyTransfers,
  computeSettlement,
  type CurrencySettlementBucket,
  type SuggestedTransfer,
} from '../settlement';

const participants: Participant[] = [
  { id: 'p_ana', name: 'Ana', active: true, createdAt: '2026-01-01T00:00:00Z' },
  { id: 'p_bruno', name: 'Bruno', active: true, createdAt: '2026-01-01T00:00:00Z' },
  { id: 'p_carla', name: 'Carla', active: true, createdAt: '2026-01-01T00:00:00Z' },
];

function makeExpense(overrides: Partial<ExpenseMovement>): ExpenseMovement {
  return {
    id: 'm_exp_1',
    type: 'EXPENSE',
    title: 'Gasto test',
    date: '2026-01-10',
    categoryId: 'cat_food',
    originalAmountMinor: 1000,
    originalCurrency: 'ARS',
    exchangeRate: 1,
    baseAmountMinor: 1000,
    payers: [
      {
        participantId: 'p_ana',
        paymentMethodId: 'pm_debit',
        liquidityTier: 'IMMEDIATE',
        amountMinor: 1000,
      },
    ],
    splitMode: 'EQUAL',
    beneficiaries: [
      { participantId: 'p_ana' },
      { participantId: 'p_bruno' },
      { participantId: 'p_carla' },
    ],
    createdAt: '2026-01-10T12:00:00Z',
    createdBy: 'p_ana',
    updatedAt: '2026-01-10T12:00:00Z',
    ...overrides,
  };
}

function makeTransfer(overrides: Partial<TransferMovement>): TransferMovement {
  return {
    id: 'm_tr_1',
    type: 'TRANSFER',
    title: 'Reembolso',
    date: '2026-01-11',
    originalAmountMinor: 500,
    originalCurrency: 'ARS',
    exchangeRate: 1,
    baseAmountMinor: 500,
    fromParticipantId: 'p_bruno',
    toParticipantId: 'p_ana',
    allocation: 'AUTO',
    paymentMethodId: 'pm_transfer',
    createdAt: '2026-01-11T12:00:00Z',
    createdBy: 'p_bruno',
    updatedAt: '2026-01-11T12:00:00Z',
    ...overrides,
  };
}

function makeIncome(overrides: Partial<IncomeMovement>): IncomeMovement {
  return {
    id: 'm_inc_1',
    type: 'INCOME',
    title: 'Reintegro promo',
    date: '2026-01-12',
    categoryId: 'cat_other',
    originalAmountMinor: 900,
    originalCurrency: 'ARS',
    exchangeRate: 1,
    baseAmountMinor: 900,
    receivedByParticipantId: 'p_ana',
    paymentMethodId: 'pm_wallet',
    liquidityTier: 'IMMEDIATE',
    splitMode: 'EQUAL',
    beneficiaries: [
      { participantId: 'p_ana' },
      { participantId: 'p_bruno' },
      { participantId: 'p_carla' },
    ],
    createdAt: '2026-01-12T12:00:00Z',
    createdBy: 'p_ana',
    updatedAt: '2026-01-12T12:00:00Z',
    ...overrides,
  };
}

function assertZeroSumInvariants(bucket: CurrencySettlementBucket): void {
  const sumGlobal = bucket.balances.reduce((acc, b) => acc + b.netBalanceMinor, 0);
  const sumImmediate = bucket.balances.reduce((acc, b) => acc + b.immediateNetMinor, 0);
  const sumDeferred = bucket.balances.reduce((acc, b) => acc + b.deferredNetMinor, 0);

  expect(sumGlobal).toBe(0);
  expect(sumImmediate).toBe(0);
  expect(sumDeferred).toBe(0);
}

function assertTransfersCloseBalances(
  initialBalances: ReadonlyArray<{ participantId: string; netMinor: number }>,
  transfers: ReadonlyArray<SuggestedTransfer>
): void {
  const map = new Map<string, number>();
  for (const b of initialBalances) {
    map.set(b.participantId, b.netMinor);
  }
  for (const t of transfers) {
    expect(t.amountMinor).toBeGreaterThan(0);
    map.set(t.fromParticipantId, (map.get(t.fromParticipantId) ?? 0) + t.amountMinor);
    map.set(t.toParticipantId, (map.get(t.toParticipantId) ?? 0) - t.amountMinor);
  }
  for (const residual of map.values()) {
    expect(residual).toBe(0);
  }
}

describe('settlement engine', () => {
  it('distributes remainders deterministically ($10.00 / 3 and $100.00 / 7) preserving sum === 0', () => {
    const exp10 = makeExpense({
      originalAmountMinor: 1000,
      baseAmountMinor: 1000,
      payers: [
        {
          participantId: 'p_ana',
          paymentMethodId: 'pm_cash',
          liquidityTier: 'IMMEDIATE',
          amountMinor: 1000,
        },
      ],
    });

    const res3 = computeSettlement([exp10], participants, {
      mode: 'BY_LIQUIDITY',
      currencyView: 'UNIFIED',
      baseCurrency: 'ARS',
    });

    const bucket3 = res3.buckets[0]!;
    assertZeroSumInvariants(bucket3);
    // $10.00 / 3 -> 334 (p_ana por orden alfabético), 333 (p_bruno), 333 (p_carla)
    const ana = bucket3.balances.find((b) => b.participantId === 'p_ana')!;
    const bruno = bucket3.balances.find((b) => b.participantId === 'p_bruno')!;
    const carla = bucket3.balances.find((b) => b.participantId === 'p_carla')!;
    expect(ana.totalConsumedMinor).toBe(334);
    expect(bruno.totalConsumedMinor).toBe(333);
    expect(carla.totalConsumedMinor).toBe(333);
    expect(ana.netBalanceMinor).toBe(666);

    assertTransfersCloseBalances(
      bucket3.balances.map((b) => ({
        participantId: b.participantId,
        netMinor: b.immediateNetMinor,
      })),
      bucket3.immediateTransfers
    );

    // $100.00 / 7 -> 10000 / 7 = 1428 * 7 + 4
    const sevenParticipants: Participant[] = Array.from({ length: 7 }, (_, i) => ({
      id: `p_${i + 1}`,
      name: `P${i + 1}`,
      active: true,
      createdAt: '2026-01-01T00:00:00Z',
    }));

    const exp100 = makeExpense({
      id: 'm_exp_7',
      originalAmountMinor: 10000,
      baseAmountMinor: 10000,
      payers: [
        {
          participantId: 'p_1',
          paymentMethodId: 'pm_debit',
          liquidityTier: 'IMMEDIATE',
          amountMinor: 10000,
        },
      ],
      beneficiaries: sevenParticipants.map((p) => ({ participantId: p.id })),
    });

    const res7 = computeSettlement([exp100], sevenParticipants, {
      mode: 'GLOBAL',
      currencyView: 'UNIFIED',
      baseCurrency: 'ARS',
    });
    const bucket7 = res7.buckets[0]!;
    assertZeroSumInvariants(bucket7);
    const totalConsumed7 = bucket7.balances.reduce(
      (sum, b) => sum + b.totalConsumedMinor,
      0
    );
    expect(totalConsumed7).toBe(10000);
    assertTransfersCloseBalances(
      bucket7.balances.map((b) => ({
        participantId: b.participantId,
        netMinor: b.netBalanceMinor,
      })),
      bucket7.transfers
    );
  });

  it('handles mixed multi-payer expenses (IMMEDIATE + DEFERRED in the same movement) closing every tier to 0', () => {
    // Ana paga $60 con débito (IMMEDIATE) y Bruno paga $40 con tarjeta (DEFERRED), repartido entre 3
    const mixed = makeExpense({
      id: 'm_mixed',
      originalAmountMinor: 10000,
      baseAmountMinor: 10000,
      payers: [
        {
          participantId: 'p_ana',
          paymentMethodId: 'pm_debit',
          liquidityTier: 'IMMEDIATE',
          amountMinor: 6000,
        },
        {
          participantId: 'p_bruno',
          paymentMethodId: 'pm_visa_bruno',
          liquidityTier: 'DEFERRED',
          amountMinor: 4000,
        },
      ],
      splitMode: 'EQUAL',
      beneficiaries: [
        { participantId: 'p_ana' },
        { participantId: 'p_bruno' },
        { participantId: 'p_carla' },
      ],
    });

    const res = computeSettlement([mixed], participants, {
      mode: 'BY_LIQUIDITY',
      currencyView: 'UNIFIED',
      baseCurrency: 'ARS',
    });

    const bucket = res.buckets[0]!;
    assertZeroSumInvariants(bucket);

    // Cada persona debe tener consumedImmediate + consumedDeferred === totalConsumed
    for (const b of bucket.balances) {
      expect(b.immediateConsumedMinor + b.deferredConsumedMinor).toBe(
        b.totalConsumedMinor
      );
      expect(b.immediateNetMinor + b.deferredNetMinor).toBe(b.netBalanceMinor);
    }

    // Inmediato suma 6000 consumidos; diferido suma 4000 consumidos
    expect(
      bucket.balances.reduce((sum, b) => sum + b.immediateConsumedMinor, 0)
    ).toBe(6000);
    expect(
      bucket.balances.reduce((sum, b) => sum + b.deferredConsumedMinor, 0)
    ).toBe(4000);

    // Las transferencias cierran cada tramo en 0 exactamente
    assertTransfersCloseBalances(
      bucket.balances.map((b) => ({
        participantId: b.participantId,
        netMinor: b.immediateNetMinor,
      })),
      bucket.immediateTransfers
    );
    assertTransfersCloseBalances(
      bucket.balances.map((b) => ({
        participantId: b.participantId,
        netMinor: b.deferredNetMinor,
      })),
      bucket.deferredTransfers
    );
  });

  it('supports all 4 split modes: EQUAL, EXACT, PERCENT, and SHARES (1x / 2x / 0.5x)', () => {
    const exactExp = makeExpense({
      id: 'm_exact',
      originalAmountMinor: 10000,
      baseAmountMinor: 10000,
      splitMode: 'EXACT',
      beneficiaries: [
        { participantId: 'p_ana', amountMinor: 5000 },
        { participantId: 'p_bruno', amountMinor: 3500 },
        { participantId: 'p_carla', amountMinor: 1500 },
      ],
    });

    const exactBucket = computeSettlement([exactExp], participants, {
      mode: 'GLOBAL',
      currencyView: 'UNIFIED',
      baseCurrency: 'ARS',
    }).buckets[0]!;
    assertZeroSumInvariants(exactBucket);
    expect(
      exactBucket.balances.find((b) => b.participantId === 'p_bruno')!.totalConsumedMinor
    ).toBe(3500);

    const percentExp = makeExpense({
      id: 'm_percent',
      originalAmountMinor: 10000,
      baseAmountMinor: 10000,
      splitMode: 'PERCENT',
      beneficiaries: [
        { participantId: 'p_ana', percent: 50 },
        { participantId: 'p_bruno', percent: 30 },
        { participantId: 'p_carla', percent: 20 },
      ],
    });
    const percentBucket = computeSettlement([percentExp], participants, {
      mode: 'GLOBAL',
      currencyView: 'UNIFIED',
      baseCurrency: 'ARS',
    }).buckets[0]!;
    assertZeroSumInvariants(percentBucket);
    expect(
      percentBucket.balances.find((b) => b.participantId === 'p_ana')!.totalConsumedMinor
    ).toBe(5000);
    expect(
      percentBucket.balances.find((b) => b.participantId === 'p_bruno')!.totalConsumedMinor
    ).toBe(3000);
    expect(
      percentBucket.balances.find((b) => b.participantId === 'p_carla')!.totalConsumedMinor
    ).toBe(2000);

    // SHARES: 1x / 2x / 0.5x -> total 3.5 shares sobre $70,00 (7000 minor) -> 2000 / 4000 / 1000
    const sharesExp = makeExpense({
      id: 'm_shares',
      originalAmountMinor: 7000,
      baseAmountMinor: 7000,
      payers: [
        {
          participantId: 'p_ana',
          paymentMethodId: 'pm_debit',
          liquidityTier: 'IMMEDIATE',
          amountMinor: 7000,
        },
      ],
      splitMode: 'SHARES',
      beneficiaries: [
        { participantId: 'p_ana', shares: 1 },
        { participantId: 'p_bruno', shares: 2 },
        { participantId: 'p_carla', shares: 0.5 },
      ],
    });
    const sharesBucket = computeSettlement([sharesExp], participants, {
      mode: 'GLOBAL',
      currencyView: 'UNIFIED',
      baseCurrency: 'ARS',
    }).buckets[0]!;
    assertZeroSumInvariants(sharesBucket);
    expect(
      sharesBucket.balances.find((b) => b.participantId === 'p_ana')!.totalConsumedMinor
    ).toBe(2000);
    expect(
      sharesBucket.balances.find((b) => b.participantId === 'p_bruno')!.totalConsumedMinor
    ).toBe(4000);
    expect(
      sharesBucket.balances.find((b) => b.participantId === 'p_carla')!.totalConsumedMinor
    ).toBe(1000);
  });

  it('handles TRANSFER allocations: IMMEDIATE, DEFERRED, and AUTO with overflow to DEFERRED without adding to total spend', () => {
    const twoPeople = participants.slice(0, 2);
    // Ana paga $100 inmediato y $100 diferido entre Ana y Bruno -> Bruno debe $50 imm y $50 def
    const expImm = makeExpense({
      id: 'e_imm',
      originalAmountMinor: 10000,
      baseAmountMinor: 10000,
      payers: [
        {
          participantId: 'p_ana',
          paymentMethodId: 'pm_cash',
          liquidityTier: 'IMMEDIATE',
          amountMinor: 10000,
        },
      ],
      beneficiaries: [{ participantId: 'p_ana' }, { participantId: 'p_bruno' }],
    });

    const expDef = makeExpense({
      id: 'e_def',
      originalAmountMinor: 10000,
      baseAmountMinor: 10000,
      payers: [
        {
          participantId: 'p_ana',
          paymentMethodId: 'pm_visa_ana',
          liquidityTier: 'DEFERRED',
          amountMinor: 10000,
        },
      ],
      beneficiaries: [{ participantId: 'p_ana' }, { participantId: 'p_bruno' }],
    });

    // 1. Transfer IMMEDIATE de $30
    const trImm = makeTransfer({
      id: 't_imm',
      originalAmountMinor: 3000,
      baseAmountMinor: 3000,
      allocation: 'IMMEDIATE',
    });

    const resImm = computeSettlement([expImm, expDef, trImm], twoPeople, {
      mode: 'BY_LIQUIDITY',
      currencyView: 'UNIFIED',
      baseCurrency: 'ARS',
    }).buckets[0]!;
    expect(resImm.totalExpensesMinor).toBe(20000); // TRANSFER no suma al gasto total
    const brunoImm = resImm.balances.find((b) => b.participantId === 'p_bruno')!;
    expect(brunoImm.immediateNetMinor).toBe(-2000);
    expect(brunoImm.deferredNetMinor).toBe(-5000);

    // 2. Transfer DEFERRED de $20
    const trDef = makeTransfer({
      id: 't_def',
      originalAmountMinor: 2000,
      baseAmountMinor: 2000,
      allocation: 'DEFERRED',
    });
    const resDef = computeSettlement([expImm, expDef, trDef], twoPeople, {
      mode: 'BY_LIQUIDITY',
      currencyView: 'UNIFIED',
      baseCurrency: 'ARS',
    }).buckets[0]!;
    const brunoDef = resDef.balances.find((b) => b.participantId === 'p_bruno')!;
    expect(brunoDef.immediateNetMinor).toBe(-5000);
    expect(brunoDef.deferredNetMinor).toBe(-3000);

    // 3. Transfer AUTO de $70 -> cancela $50 de IMMEDIATE y desborda $20 a DEFERRED
    const trAuto = makeTransfer({
      id: 't_auto',
      originalAmountMinor: 7000,
      baseAmountMinor: 7000,
      allocation: 'AUTO',
    });
    const resAuto = computeSettlement([expImm, expDef, trAuto], twoPeople, {
      mode: 'BY_LIQUIDITY',
      currencyView: 'UNIFIED',
      baseCurrency: 'ARS',
    }).buckets[0]!;
    assertZeroSumInvariants(resAuto);
    expect(resAuto.totalExpensesMinor).toBe(20000);

    const brunoAuto = resAuto.balances.find((b) => b.participantId === 'p_bruno')!;
    expect(brunoAuto.immediateNetMinor).toBe(0);
    expect(brunoAuto.deferredNetMinor).toBe(-3000);
    expect(resAuto.immediateTransfers).toHaveLength(0);
    expect(resAuto.deferredTransfers).toEqual([
      {
        fromParticipantId: 'p_bruno',
        toParticipantId: 'p_ana',
        amountMinor: 3000,
        currency: 'ARS',
        liquidityTier: 'DEFERRED',
      },
    ]);
  });

  it('handles group INCOME reducing group consumption and debiting the receiver', () => {
    const exp = makeExpense({
      id: 'e_1',
      originalAmountMinor: 3000,
      baseAmountMinor: 3000,
      payers: [
        {
          participantId: 'p_ana',
          paymentMethodId: 'pm_debit',
          liquidityTier: 'IMMEDIATE',
          amountMinor: 3000,
        },
      ],
    });

    // Ana recibe un reintegro de $900 para el grupo (repartido entre los 3 -> $300 c/u)
    const inc = makeIncome({
      id: 'i_1',
      originalAmountMinor: 900,
      baseAmountMinor: 900,
      receivedByParticipantId: 'p_ana',
      liquidityTier: 'IMMEDIATE',
    });

    const res = computeSettlement([exp, inc], participants, {
      mode: 'BY_LIQUIDITY',
      currencyView: 'UNIFIED',
      baseCurrency: 'ARS',
    });
    const bucket = res.buckets[0]!;
    assertZeroSumInvariants(bucket);

    expect(bucket.totalExpensesMinor).toBe(3000);
    expect(bucket.totalIncomeMinor).toBe(900);
    expect(bucket.netGroupSpendMinor).toBe(2100);

    // Cada uno consumió 1000 - 300 = 700. Ana puso 3000 y recibió 900 (neto puesto 2100) -> saldo +1400
    const ana = bucket.balances.find((b) => b.participantId === 'p_ana')!;
    const bruno = bucket.balances.find((b) => b.participantId === 'p_bruno')!;
    const carla = bucket.balances.find((b) => b.participantId === 'p_carla')!;
    expect(ana.totalPaidMinor).toBe(2100);
    expect(ana.totalConsumedMinor).toBe(700);
    expect(ana.totalPaidMinor - ana.totalConsumedMinor).toBe(ana.netBalanceMinor);
    expect(ana.netBalanceMinor).toBe(1400);
    expect(bruno.netBalanceMinor).toBe(-700);
    expect(carla.netBalanceMinor).toBe(-700);

    assertTransfersCloseBalances(
      bucket.balances.map((b) => ({
        participantId: b.participantId,
        netMinor: b.immediateNetMinor,
      })),
      bucket.immediateTransfers
    );
  });

  it('supports multi-currency in UNIFIED vs BY_CURRENCY modes (USD + BRL with ARS base)', () => {
    const usdExpense = makeExpense({
      id: 'e_usd',
      originalAmountMinor: 10000, // US$100.00
      originalCurrency: 'USD',
      exchangeRate: 1200,
      baseAmountMinor: convertToBaseMinor(10000, 1200), // ARS 120,000.00
      payers: [
        {
          participantId: 'p_ana',
          paymentMethodId: 'pm_visa_ana',
          liquidityTier: 'DEFERRED',
          amountMinor: 10000,
        },
      ],
      beneficiaries: [{ participantId: 'p_ana' }, { participantId: 'p_bruno' }],
    });

    const brlExpense = makeExpense({
      id: 'e_brl',
      originalAmountMinor: 20000, // R$200.00
      originalCurrency: 'BRL',
      exchangeRate: 200,
      baseAmountMinor: convertToBaseMinor(20000, 200), // ARS 40,000.00
      payers: [
        {
          participantId: 'p_bruno',
          paymentMethodId: 'pm_pix',
          liquidityTier: 'IMMEDIATE',
          amountMinor: 20000,
        },
      ],
      beneficiaries: [{ participantId: 'p_ana' }, { participantId: 'p_bruno' }],
    });

    const twoPeople = participants.slice(0, 2);

    // UNIFIED (GLOBAL): Ana +60k (USD) -20k (BRL) = +40k ARS
    const unified = computeSettlement([usdExpense, brlExpense], twoPeople, {
      mode: 'GLOBAL',
      currencyView: 'UNIFIED',
      baseCurrency: 'ARS',
    });
    expect(unified.buckets).toHaveLength(1);
    const uBucket = unified.buckets[0]!;
    expect(uBucket.currency).toBe('ARS');
    expect(uBucket.totalExpensesMinor).toBe(16_000_000);
    assertZeroSumInvariants(uBucket);
    expect(uBucket.transfers).toEqual([
      {
        fromParticipantId: 'p_bruno',
        toParticipantId: 'p_ana',
        amountMinor: 4_000_000,
        currency: 'ARS',
        liquidityTier: 'GLOBAL',
      },
    ]);

    // BY_CURRENCY (BY_LIQUIDITY): buckets independientes para BRL y USD
    const byCurrency = computeSettlement([usdExpense, brlExpense], twoPeople, {
      mode: 'BY_LIQUIDITY',
      currencyView: 'BY_CURRENCY',
      baseCurrency: 'ARS',
    });
    expect(byCurrency.buckets).toHaveLength(2);
    const brlBucket = byCurrency.buckets.find((b) => b.currency === 'BRL')!;
    const usdBucket = byCurrency.buckets.find((b) => b.currency === 'USD')!;

    assertZeroSumInvariants(brlBucket);
    assertZeroSumInvariants(usdBucket);

    expect(brlBucket.immediateTransfers).toEqual([
      {
        fromParticipantId: 'p_ana',
        toParticipantId: 'p_bruno',
        amountMinor: 10000,
        currency: 'BRL',
        liquidityTier: 'IMMEDIATE',
      },
    ]);
    expect(usdBucket.deferredTransfers).toEqual([
      {
        fromParticipantId: 'p_bruno',
        toParticipantId: 'p_ana',
        amountMinor: 5000,
        currency: 'USD',
        liquidityTier: 'DEFERRED',
      },
    ]);
  });

  it('excludes soft-deleted movements from balances, totals, and transfers', () => {
    const activeExp = makeExpense({
      id: 'e_active',
      originalAmountMinor: 2000,
      baseAmountMinor: 2000,
      beneficiaries: [{ participantId: 'p_ana' }, { participantId: 'p_bruno' }],
    });

    const deletedExp = makeExpense({
      id: 'e_deleted',
      originalAmountMinor: 99000,
      baseAmountMinor: 99000,
      deletedAt: '2026-01-15T10:00:00Z',
      deletedBy: 'p_ana',
      beneficiaries: [{ participantId: 'p_ana' }, { participantId: 'p_bruno' }],
    });

    const movements: Movement[] = [activeExp, deletedExp];
    const res = computeSettlement(movements, participants.slice(0, 2), {
      mode: 'GLOBAL',
      currencyView: 'UNIFIED',
      baseCurrency: 'ARS',
    });

    const bucket = res.buckets[0]!;
    expect(bucket.totalExpensesMinor).toBe(2000);
    expect(bucket.transfers).toHaveLength(1);
    expect(bucket.transfers[0]!.amountMinor).toBe(1000);
  });

  it('allocateMinorUnits is deterministic regardless of input array order', () => {
    const a = allocateMinorUnits(100, [
      { participantId: 'p_c', weight: 1 },
      { participantId: 'p_a', weight: 1 },
      { participantId: 'p_b', weight: 1 },
    ]);
    const b = allocateMinorUnits(100, [
      { participantId: 'p_b', weight: 1 },
      { participantId: 'p_c', weight: 1 },
      { participantId: 'p_a', weight: 1 },
    ]);
    expect(a).toEqual(b);
    expect(a).toEqual({ p_a: 34, p_b: 33, p_c: 33 });
  });

  it('keeps AUTO transfer overpayment in IMMEDIATE when there is no DEFERRED debt', () => {
    const twoPeople = participants.slice(0, 2);
    const expImm = makeExpense({
      id: 'e_only_imm',
      originalAmountMinor: 10000,
      baseAmountMinor: 10000,
      payers: [
        {
          participantId: 'p_ana',
          paymentMethodId: 'pm_cash',
          liquidityTier: 'IMMEDIATE',
          amountMinor: 10000,
        },
      ],
      beneficiaries: [{ participantId: 'p_ana' }, { participantId: 'p_bruno' }],
    });

    // Bruno debe $50 en IMMEDIATE y $0 en DEFERRED, pero transfiere $60 con AUTO
    const overpay = makeTransfer({
      id: 't_overpay',
      originalAmountMinor: 6000,
      baseAmountMinor: 6000,
      allocation: 'AUTO',
    });

    const bucket = computeSettlement([expImm, overpay], twoPeople, {
      mode: 'BY_LIQUIDITY',
      currencyView: 'UNIFIED',
      baseCurrency: 'ARS',
    }).buckets[0]!;

    assertZeroSumInvariants(bucket);
    const bruno = bucket.balances.find((b) => b.participantId === 'p_bruno')!;
    const ana = bucket.balances.find((b) => b.participantId === 'p_ana')!;
    expect(bruno.immediateNetMinor).toBe(1000);
    expect(bruno.deferredNetMinor).toBe(0);
    expect(ana.immediateNetMinor).toBe(-1000);
    expect(ana.deferredNetMinor).toBe(0);
    expect(bucket.deferredTransfers).toHaveLength(0);
  });

  it('convertToBaseMinor never collapses a positive amount to 0', () => {
    expect(convertToBaseMinor(100, 0.0008)).toBe(1);
    expect(convertToBaseMinor(0, 0.0008)).toBe(0);
  });

  it('MovementSchema rejects inconsistent payers, EXACT/PERCENT splits, and self-transfers', () => {
    const badPayers = makeExpense({
      originalAmountMinor: 1000,
      payers: [
        {
          participantId: 'p_ana',
          paymentMethodId: 'pm_debit',
          liquidityTier: 'IMMEDIATE',
          amountMinor: 500,
        },
      ],
    });
    expect(MovementSchema.safeParse(badPayers).success).toBe(false);

    const badExact = makeExpense({
      originalAmountMinor: 1000,
      splitMode: 'EXACT',
      beneficiaries: [
        { participantId: 'p_ana', amountMinor: 400 },
        { participantId: 'p_bruno', amountMinor: 400 },
      ],
    });
    expect(MovementSchema.safeParse(badExact).success).toBe(false);

    const badPercent = makeExpense({
      originalAmountMinor: 1000,
      splitMode: 'PERCENT',
      beneficiaries: [
        { participantId: 'p_ana', percent: 50 },
        { participantId: 'p_bruno', percent: 30 },
      ],
    });
    expect(MovementSchema.safeParse(badPercent).success).toBe(false);

    const selfTransfer = makeTransfer({
      fromParticipantId: 'p_ana',
      toParticipantId: 'p_ana',
    });
    expect(MovementSchema.safeParse(selfTransfer).success).toBe(false);

    // Valid movement still passes
    expect(MovementSchema.safeParse(makeExpense({})).success).toBe(true);
  });

  it('hardens allocateMinorUnits against huge weights and preserves exact sum === totalMinor', () => {
    // Pesos enormes que antes hacían overflow en (absTotal * weight) -> Infinity
    const hugeWeights = allocateMinorUnits(10_000, [
      { participantId: 'p_a', weight: 1e307 },
      { participantId: 'p_b', weight: 1e307 },
    ]);
    expect(hugeWeights).toEqual({ p_a: 5000, p_b: 5000 });

    // Caso de 50 participantes con 0.1 sobre monto grande (sin leftover negativo)
    const fiftyWeights = Array.from({ length: 50 }, (_, i) => ({
      participantId: `p_${String(i).padStart(2, '0')}`,
      weight: 0.1,
    }));
    const fiftyTotal = 4_999_999_999_999_999;
    const fiftyAlloc = allocateMinorUnits(fiftyTotal, fiftyWeights);
    const fiftySum = Object.values(fiftyAlloc).reduce((acc, v) => acc + v, 0);
    expect(fiftySum).toBe(fiftyTotal);

    // Exact fast-path con enteros grandes sin deriva flotante
    const largeExact = allocateMinorUnits(1_000_000_000_000_001, [
      { participantId: 'p_a', weight: 1_000_000_000_000_000 },
      { participantId: 'p_b', weight: 1 },
    ]);
    expect(largeExact).toEqual({
      p_a: 1_000_000_000_000_000,
      p_b: 1,
    });
  });

  it('computeGreedyTransfers ignores non-finite balances and never hangs', () => {
    const result = computeGreedyTransfers(
      [
        { participantId: 'p_a', netMinor: Infinity },
        { participantId: 'p_b', netMinor: -Infinity },
        { participantId: 'p_c', netMinor: Number.NaN },
        { participantId: 'p_d', netMinor: 500 },
        { participantId: 'p_e', netMinor: -500 },
      ],
      'ARS',
      'GLOBAL'
    );
    expect(result).toEqual([
      {
        fromParticipantId: 'p_e',
        toParticipantId: 'p_d',
        amountMinor: 500,
        currency: 'ARS',
        liquidityTier: 'GLOBAL',
      },
    ]);
  });

  it('formatMoney never throws on non-safe integers or NaN/Infinity', () => {
    expect(() => formatMoney(Number.NaN, 'ARS')).not.toThrow();
    expect(() => formatMoney(Infinity, 'USD')).not.toThrow();
    expect(() => formatMoney(Number.MAX_SAFE_INTEGER + 1000, 'ARS')).not.toThrow();
  });

  it('schemas reject unsafe integers / Infinity shares and tolerate null optional profile fields', () => {
    const unsafeAmount = makeExpense({
      originalAmountMinor: 1e20,
      baseAmountMinor: 1e20,
      payers: [
        {
          participantId: 'p_ana',
          paymentMethodId: 'pm_debit',
          liquidityTier: 'IMMEDIATE',
          amountMinor: 1e20,
        },
      ],
    });
    expect(MovementSchema.safeParse(unsafeAmount).success).toBe(false);

    const infiniteShares = makeExpense({
      splitMode: 'SHARES',
      beneficiaries: [{ participantId: 'p_ana', shares: Infinity }],
    });
    expect(MovementSchema.safeParse(infiniteShares).success).toBe(false);

    const groupWithNullOptionals = GroupSchema.safeParse({
      id: 'AbCdEf234567',
      name: 'Viaje',
      icon: null,
      baseCurrency: 'USD',
      exchangeRates: { USD: 1 },
      participants: [
        {
          id: 'p_ana',
          name: 'Ana',
          active: true,
          paymentAlias: null,
          paymentAliasUsd: null,
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
      paymentMethods: [],
      categories: [],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    });
    expect(groupWithNullOptionals.success).toBe(true);
    if (groupWithNullOptionals.success) {
      expect(groupWithNullOptionals.data.icon).toBeUndefined();
      expect(groupWithNullOptionals.data.participants[0]?.paymentAlias).toBeUndefined();
    }
  });
});
