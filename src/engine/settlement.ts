import type {
  BeneficiarySplit,
  CurrencyCode,
  CurrencyViewMode,
  ExpenseMovement,
  IncomeMovement,
  LiquidityTier,
  Movement,
  Participant,
  SettlementMode,
  SplitMode,
  TransferMovement,
} from '../types/domain';
import { allocateMinorUnits, type AllocationWeight } from './money';

export interface ParticipantBalance {
  participantId: string;
  totalPaidMinor: number;
  totalConsumedMinor: number;
  netBalanceMinor: number;
  immediatePaidMinor: number;
  immediateConsumedMinor: number;
  immediateNetMinor: number;
  deferredPaidMinor: number;
  deferredConsumedMinor: number;
  deferredNetMinor: number;
}

export interface SuggestedTransfer {
  fromParticipantId: string;
  toParticipantId: string;
  amountMinor: number;
  currency: CurrencyCode;
  liquidityTier: LiquidityTier | 'GLOBAL';
}

export interface CurrencySettlementBucket {
  currency: CurrencyCode;
  totalExpensesMinor: number;
  totalIncomeMinor: number;
  netGroupSpendMinor: number;
  balances: ParticipantBalance[];
  transfers: SuggestedTransfer[];
  immediateTransfers: SuggestedTransfer[];
  deferredTransfers: SuggestedTransfer[];
}

export interface SettlementOptions {
  mode: SettlementMode;
  currencyView: CurrencyViewMode;
  baseCurrency: CurrencyCode;
}

export interface SettlementResult {
  mode: SettlementMode;
  currencyView: CurrencyViewMode;
  baseCurrency: CurrencyCode;
  buckets: CurrencySettlementBucket[];
}

interface MutableLedger {
  participantId: string;
  totalPaidMinor: number;
  totalConsumedMinor: number;
  immediatePaidMinor: number;
  immediateConsumedMinor: number;
  immediateNetMinor: number;
  deferredPaidMinor: number;
  deferredConsumedMinor: number;
  deferredNetMinor: number;
}

function compareIds(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function buildSplitWeights(
  splitMode: SplitMode,
  beneficiaries: ReadonlyArray<BeneficiarySplit>
): AllocationWeight[] {
  return beneficiaries.map((b) => {
    switch (splitMode) {
      case 'EQUAL':
        return { participantId: b.participantId, weight: 1 };
      case 'EXACT':
        return { participantId: b.participantId, weight: b.amountMinor ?? 0 };
      case 'PERCENT':
        return { participantId: b.participantId, weight: b.percent ?? 0 };
      case 'SHARES':
        return { participantId: b.participantId, weight: b.shares ?? 0 };
      default:
        return { participantId: b.participantId, weight: 1 };
    }
  });
}

function createEmptyLedger(participantId: string): MutableLedger {
  return {
    participantId,
    totalPaidMinor: 0,
    totalConsumedMinor: 0,
    immediatePaidMinor: 0,
    immediateConsumedMinor: 0,
    immediateNetMinor: 0,
    deferredPaidMinor: 0,
    deferredConsumedMinor: 0,
    deferredNetMinor: 0,
  };
}

function getOrCreateLedger(
  map: Map<string, MutableLedger>,
  participantId: string
): MutableLedger {
  let ledger = map.get(participantId);
  if (!ledger) {
    ledger = createEmptyLedger(participantId);
    map.set(participantId, ledger);
  }
  return ledger;
}

function applyExpense(
  movement: ExpenseMovement,
  effectiveAmountMinor: number,
  ledgers: Map<string, MutableLedger>
): void {
  // 1. Repartir el monto efectivo proporcionalmente entre las líneas de pago
  const indexedPayerWeights: AllocationWeight[] = movement.payers.map((payer, index) => ({
    participantId: `${index}:${payer.participantId}`,
    weight: payer.amountMinor,
  }));
  const payerAllocations = allocateMinorUnits(effectiveAmountMinor, indexedPayerWeights);

  let immediatePaidTotal = 0;
  let deferredPaidTotal = 0;

  movement.payers.forEach((payer, index) => {
    const key = `${index}:${payer.participantId}`;
    const amount = payerAllocations[key] ?? 0;
    const ledger = getOrCreateLedger(ledgers, payer.participantId);

    ledger.totalPaidMinor += amount;
    if (payer.liquidityTier === 'IMMEDIATE') {
      ledger.immediatePaidMinor += amount;
      ledger.immediateNetMinor += amount;
      immediatePaidTotal += amount;
    } else {
      ledger.deferredPaidMinor += amount;
      ledger.deferredNetMinor += amount;
      deferredPaidTotal += amount;
    }
  });

  // 2. Calcular consumo total por beneficiario (sum === effectiveAmountMinor)
  const beneficiaryWeights = buildSplitWeights(movement.splitMode, movement.beneficiaries);
  const consumedTotalByParticipant = allocateMinorUnits(
    effectiveAmountMinor,
    beneficiaryWeights
  );

  // 3. Prorratear consumo entre IMMEDIATE y DEFERRED preservando sum === 0 en cada tramo
  const consumedImmediateByParticipant: Record<string, number> = {};
  const consumedDeferredByParticipant: Record<string, number> = {};

  if (deferredPaidTotal === 0) {
    for (const [participantId, amount] of Object.entries(consumedTotalByParticipant)) {
      consumedImmediateByParticipant[participantId] = amount;
      consumedDeferredByParticipant[participantId] = 0;
    }
  } else if (immediatePaidTotal === 0) {
    for (const [participantId, amount] of Object.entries(consumedTotalByParticipant)) {
      consumedImmediateByParticipant[participantId] = 0;
      consumedDeferredByParticipant[participantId] = amount;
    }
  } else {
    const tierWeights: AllocationWeight[] = Object.entries(consumedTotalByParticipant).map(
      ([participantId, amount]) => ({
        participantId,
        weight: amount,
      })
    );
    const immediatePart = allocateMinorUnits(immediatePaidTotal, tierWeights);
    for (const [participantId, totalAmount] of Object.entries(consumedTotalByParticipant)) {
      const immAmount = immediatePart[participantId] ?? 0;
      consumedImmediateByParticipant[participantId] = immAmount;
      consumedDeferredByParticipant[participantId] = totalAmount - immAmount;
    }
  }

  for (const [participantId, totalConsumed] of Object.entries(consumedTotalByParticipant)) {
    const immConsumed = consumedImmediateByParticipant[participantId] ?? 0;
    const defConsumed = consumedDeferredByParticipant[participantId] ?? 0;
    const ledger = getOrCreateLedger(ledgers, participantId);

    ledger.totalConsumedMinor += totalConsumed;
    ledger.immediateConsumedMinor += immConsumed;
    ledger.immediateNetMinor -= immConsumed;
    ledger.deferredConsumedMinor += defConsumed;
    ledger.deferredNetMinor -= defConsumed;
  }
}

function applyIncome(
  movement: IncomeMovement,
  effectiveAmountMinor: number,
  ledgers: Map<string, MutableLedger>
): void {
  const tier: LiquidityTier = movement.liquidityTier ?? 'IMMEDIATE';
  const receiverLedger = getOrCreateLedger(ledgers, movement.receivedByParticipantId);

  // Quien recibe el dinero del grupo reduce su aporte neto y asume ese saldo a devolver en su tramo
  receiverLedger.totalPaidMinor -= effectiveAmountMinor;
  if (tier === 'IMMEDIATE') {
    receiverLedger.immediatePaidMinor -= effectiveAmountMinor;
    receiverLedger.immediateNetMinor -= effectiveAmountMinor;
  } else {
    receiverLedger.deferredPaidMinor -= effectiveAmountMinor;
    receiverLedger.deferredNetMinor -= effectiveAmountMinor;
  }

  // El beneficio se reparte reduciendo el consumo de los beneficiarios y acreditando su saldo
  const beneficiaryWeights = buildSplitWeights(movement.splitMode, movement.beneficiaries);
  const benefitByParticipant = allocateMinorUnits(effectiveAmountMinor, beneficiaryWeights);

  for (const [participantId, benefit] of Object.entries(benefitByParticipant)) {
    const ledger = getOrCreateLedger(ledgers, participantId);
    ledger.totalConsumedMinor -= benefit;
    if (tier === 'IMMEDIATE') {
      ledger.immediateConsumedMinor -= benefit;
      ledger.immediateNetMinor += benefit;
    } else {
      ledger.deferredConsumedMinor -= benefit;
      ledger.deferredNetMinor += benefit;
    }
  }
}

function applyFixedTransfer(
  movement: TransferMovement,
  effectiveAmountMinor: number,
  tier: LiquidityTier,
  ledgers: Map<string, MutableLedger>
): void {
  const fromLedger = getOrCreateLedger(ledgers, movement.fromParticipantId);
  const toLedger = getOrCreateLedger(ledgers, movement.toParticipantId);

  if (tier === 'IMMEDIATE') {
    fromLedger.immediateNetMinor += effectiveAmountMinor;
    toLedger.immediateNetMinor -= effectiveAmountMinor;
  } else {
    fromLedger.deferredNetMinor += effectiveAmountMinor;
    toLedger.deferredNetMinor -= effectiveAmountMinor;
  }
}

function applyAutoTransfer(
  movement: TransferMovement,
  effectiveAmountMinor: number,
  ledgers: Map<string, MutableLedger>
): void {
  const fromLedger = getOrCreateLedger(ledgers, movement.fromParticipantId);
  const toLedger = getOrCreateLedger(ledgers, movement.toParticipantId);

  // En AUTO: primero cancela la deuda inmediata disponible entre pagador y receptor,
  // luego cancela deuda diferida si existe, y cualquier sobrepago excedente queda en IMMEDIATE.
  const fromOwesImmediate = Math.max(0, -fromLedger.immediateNetMinor);
  const toIsOwedImmediate = Math.max(0, toLedger.immediateNetMinor);
  const fromOwesDeferred = Math.max(0, -fromLedger.deferredNetMinor);
  const toIsOwedDeferred = Math.max(0, toLedger.deferredNetMinor);

  let immediatePortion = 0;
  if (fromOwesImmediate > 0 && toIsOwedImmediate > 0) {
    immediatePortion = Math.min(effectiveAmountMinor, fromOwesImmediate, toIsOwedImmediate);
  } else if (fromOwesImmediate > 0 && toIsOwedDeferred === 0) {
    // Si el receptor no tiene saldo a favor en diferido, reduce la deuda inmediata del pagador
    immediatePortion = Math.min(effectiveAmountMinor, fromOwesImmediate);
  }

  const remaining = effectiveAmountMinor - immediatePortion;
  let deferredPortion = 0;
  if (remaining > 0) {
    if (fromOwesDeferred > 0 && toIsOwedDeferred > 0) {
      deferredPortion = Math.min(remaining, fromOwesDeferred, toIsOwedDeferred);
    } else if (fromOwesDeferred > 0 || toIsOwedDeferred > 0) {
      deferredPortion = Math.min(remaining, Math.max(fromOwesDeferred, toIsOwedDeferred));
    }
  }

  // Si sobra monto después de cancelar deuda inmediata y diferida, queda en IMMEDIATE (liquidez real)
  const overpayment = remaining - deferredPortion;
  immediatePortion += overpayment;

  if (immediatePortion > 0) {
    fromLedger.immediateNetMinor += immediatePortion;
    toLedger.immediateNetMinor -= immediatePortion;
  }
  if (deferredPortion > 0) {
    fromLedger.deferredNetMinor += deferredPortion;
    toLedger.deferredNetMinor -= deferredPortion;
  }
}

/**
 * Algoritmo Greedy determinista para minimizar cantidad de transferencias.
 * Garantiza que al aplicar las transferencias sugeridas todos los saldos cierran en 0.
 */
export function computeGreedyTransfers(
  balances: ReadonlyArray<{ participantId: string; netMinor: number }>,
  currency: CurrencyCode,
  liquidityTier: LiquidityTier | 'GLOBAL'
): SuggestedTransfer[] {
  const debtors: Array<{ participantId: string; amount: number }> = [];
  const creditors: Array<{ participantId: string; amount: number }> = [];

  for (const entry of balances) {
    if (!Number.isFinite(entry.netMinor) || entry.netMinor === 0) continue;
    if (entry.netMinor < 0) {
      debtors.push({ participantId: entry.participantId, amount: -entry.netMinor });
    } else if (entry.netMinor > 0) {
      creditors.push({ participantId: entry.participantId, amount: entry.netMinor });
    }
  }

  const sortByAmountDescThenId = (
    a: { participantId: string; amount: number },
    b: { participantId: string; amount: number }
  ) => {
    if (b.amount !== a.amount) return b.amount - a.amount;
    return compareIds(a.participantId, b.participantId);
  };

  // Reposiciona únicamente el primer elemento tras reducir su monto (O(N) vs O(N log N))
  const repositionHead = (list: Array<{ participantId: string; amount: number }>) => {
    if (list.length <= 1) return;
    const head = list[0]!;
    let idx = 1;
    while (idx < list.length && sortByAmountDescThenId(head, list[idx]!) > 0) {
      list[idx - 1] = list[idx]!;
      idx += 1;
    }
    list[idx - 1] = head;
  };

  debtors.sort(sortByAmountDescThenId);
  creditors.sort(sortByAmountDescThenId);

  const transfers: SuggestedTransfer[] = [];
  const maxIterations = (debtors.length + creditors.length) * 2 + 10;
  let iterations = 0;

  while (debtors.length > 0 && creditors.length > 0 && iterations < maxIterations) {
    iterations += 1;

    const debtor = debtors[0]!;
    const creditor = creditors[0]!;
    const settleAmount = Math.min(debtor.amount, creditor.amount);

    if (!Number.isFinite(settleAmount) || settleAmount <= 0) {
      break;
    }

    transfers.push({
      fromParticipantId: debtor.participantId,
      toParticipantId: creditor.participantId,
      amountMinor: settleAmount,
      currency,
      liquidityTier,
    });

    debtor.amount -= settleAmount;
    creditor.amount -= settleAmount;

    if (debtor.amount <= 0 || !Number.isFinite(debtor.amount)) {
      debtors.shift();
    } else {
      repositionHead(debtors);
    }

    if (creditor.amount <= 0 || !Number.isFinite(creditor.amount)) {
      creditors.shift();
    } else {
      repositionHead(creditors);
    }
  }

  return transfers;
}

function sortMovementsChronologically(movements: ReadonlyArray<Movement>): Movement[] {
  return [...movements].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
    return compareIds(a.id, b.id);
  });
}

function computeBucket(
  currency: CurrencyCode,
  movements: ReadonlyArray<Movement>,
  participants: ReadonlyArray<Participant>,
  useBaseAmount: boolean,
  mode: SettlementMode
): CurrencySettlementBucket {
  const ledgers = new Map<string, MutableLedger>();
  for (const p of participants) {
    ledgers.set(p.id, createEmptyLedger(p.id));
  }

  const ordered = sortMovementsChronologically(movements);
  const autoTransfers: Array<{ movement: TransferMovement; amount: number }> = [];

  let totalExpensesMinor = 0;
  let totalIncomeMinor = 0;

  for (const movement of ordered) {
    const effectiveAmount = useBaseAmount
      ? movement.baseAmountMinor
      : movement.originalAmountMinor;

    if (movement.type === 'EXPENSE') {
      totalExpensesMinor += effectiveAmount;
      applyExpense(movement, effectiveAmount, ledgers);
    } else if (movement.type === 'INCOME') {
      totalIncomeMinor += effectiveAmount;
      applyIncome(movement, effectiveAmount, ledgers);
    } else if (movement.type === 'TRANSFER') {
      if (movement.allocation === 'AUTO') {
        autoTransfers.push({ movement, amount: effectiveAmount });
      } else {
        applyFixedTransfer(movement, effectiveAmount, movement.allocation, ledgers);
      }
    }
  }

  // Aplicamos los reembolsos AUTO al final para conocer la deuda inmediata neta real
  for (const { movement, amount } of autoTransfers) {
    applyAutoTransfer(movement, amount, ledgers);
  }

  const participantOrder = new Map<string, number>();
  participants.forEach((p, idx) => participantOrder.set(p.id, idx));

  const balances: ParticipantBalance[] = Array.from(ledgers.values())
    .sort((a, b) => {
      const idxA = participantOrder.get(a.participantId) ?? Number.MAX_SAFE_INTEGER;
      const idxB = participantOrder.get(b.participantId) ?? Number.MAX_SAFE_INTEGER;
      if (idxA !== idxB) return idxA - idxB;
      return compareIds(a.participantId, b.participantId);
    })
    .map((l) => ({
      participantId: l.participantId,
      totalPaidMinor: l.totalPaidMinor,
      totalConsumedMinor: l.totalConsumedMinor,
      netBalanceMinor: l.immediateNetMinor + l.deferredNetMinor,
      immediatePaidMinor: l.immediatePaidMinor,
      immediateConsumedMinor: l.immediateConsumedMinor,
      immediateNetMinor: l.immediateNetMinor,
      deferredPaidMinor: l.deferredPaidMinor,
      deferredConsumedMinor: l.deferredConsumedMinor,
      deferredNetMinor: l.deferredNetMinor,
    }));

  const immediateTransfers = computeGreedyTransfers(
    balances.map((b) => ({ participantId: b.participantId, netMinor: b.immediateNetMinor })),
    currency,
    'IMMEDIATE'
  );

  const deferredTransfers = computeGreedyTransfers(
    balances.map((b) => ({ participantId: b.participantId, netMinor: b.deferredNetMinor })),
    currency,
    'DEFERRED'
  );

  const transfers =
    mode === 'BY_LIQUIDITY'
      ? [...immediateTransfers, ...deferredTransfers]
      : computeGreedyTransfers(
          balances.map((b) => ({
            participantId: b.participantId,
            netMinor: b.netBalanceMinor,
          })),
          currency,
          'GLOBAL'
        );

  return {
    currency,
    totalExpensesMinor,
    totalIncomeMinor,
    netGroupSpendMinor: totalExpensesMinor - totalIncomeMinor,
    balances,
    transfers,
    immediateTransfers,
    deferredTransfers,
  };
}

/**
 * Calcula balances y transferencias sugeridas para un grupo de movimientos.
 * Ignora automáticamente movimientos con borrado lógico (`deletedAt != null`).
 */
export function computeSettlement(
  movements: ReadonlyArray<Movement>,
  participants: ReadonlyArray<Participant>,
  options: SettlementOptions
): SettlementResult {
  const activeMovements = movements.filter((m) => m.deletedAt == null);

  if (options.currencyView === 'UNIFIED') {
    const bucket = computeBucket(
      options.baseCurrency,
      activeMovements,
      participants,
      true,
      options.mode
    );
    return {
      mode: options.mode,
      currencyView: options.currencyView,
      baseCurrency: options.baseCurrency,
      buckets: [bucket],
    };
  }

  // Modo BY_CURRENCY: un bucket por moneda original activa
  const byCurrency = new Map<CurrencyCode, Movement[]>();
  for (const m of activeMovements) {
    const list = byCurrency.get(m.originalCurrency) ?? [];
    list.push(m);
    byCurrency.set(m.originalCurrency, list);
  }

  if (byCurrency.size === 0) {
    byCurrency.set(options.baseCurrency, []);
  }

  const currencies = Array.from(byCurrency.keys()).sort((a, b) => {
    if (a === options.baseCurrency) return -1;
    if (b === options.baseCurrency) return 1;
    return compareIds(a, b);
  });

  const buckets = currencies.map((currency) =>
    computeBucket(currency, byCurrency.get(currency) ?? [], participants, false, options.mode)
  );

  return {
    mode: options.mode,
    currencyView: options.currencyView,
    baseCurrency: options.baseCurrency,
    buckets,
  };
}
