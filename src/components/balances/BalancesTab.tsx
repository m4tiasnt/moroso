import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Loader2,
} from 'lucide-react';
import { formatMoney } from '../../engine/money';
import {
  computeSettlement,
  type CurrencySettlementBucket,
  type SuggestedTransfer,
} from '../../engine/settlement';
import {
  copyTextToClipboard,
  formatShortDate,
  formatSignedMoney,
} from '../../lib/format';
import type {
  CurrencyCode,
  CurrencyViewMode,
  ExpenseMovement,
  Group,
  Movement,
  SettlementMode,
} from '../../types/domain';
import { BottomSheet, type BottomSheetHandle } from '../ui/BottomSheet';
import { CategoryIcon } from '../ui/CategoryIcon';
import { Collapsible } from '../ui/Collapsible';
import { ParticipantAvatar } from '../ui/ParticipantAvatar';

export interface BalancesTabProps {
  group: Group;
  movements: Movement[];
  myParticipantId: string | null;
  highlightedMovementIds?: Set<string>;
  onMarkAsPaid: (transfer: SuggestedTransfer) => void;
  onQuickSettleTransfer: (transfer: SuggestedTransfer) => Promise<void>;
  onToast: (message: string) => void;
  onOpenExpenses?: (options?: { filterByMe?: boolean }) => void;
  onSelectMovement?: (movement: Movement) => void;
}

type BreakdownView = 'CATEGORY' | 'PAYMENT' | 'CURRENCY';

const BREAKDOWN_TABS: ReadonlyArray<{ id: BreakdownView; label: string }> = [
  { id: 'CATEGORY', label: 'Categoría' },
  { id: 'PAYMENT', label: 'Medios' },
  { id: 'CURRENCY', label: 'Moneda' },
];

export function BalancesTab({
  group,
  movements,
  myParticipantId,
  highlightedMovementIds,
  onMarkAsPaid,
  onQuickSettleTransfer,
  onToast,
  onOpenExpenses,
  onSelectMovement,
}: BalancesTabProps) {
  const [scope, setScope] = useState<'MINE' | 'GROUP'>(myParticipantId ? 'MINE' : 'GROUP');
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode | 'ALL'>('ALL');
  const [viewDirection, setViewDirection] = useState<'left' | 'right' | null>(null);

  const effectiveScope: 'MINE' | 'GROUP' = myParticipantId ? scope : 'GROUP';

  // Filas expandidas independientes en Balances del grupo y lista colapsable de personas al día
  const [expandedParticipantIds, setExpandedParticipantIds] = useState<Set<string>>(
    () => new Set()
  );
  const [settledListExpanded, setSettledListExpanded] = useState(false);
  const lastTransfersByParticipantRef = useRef<Map<string, SuggestedTransfer[]>>(new Map());

  // Sheet rápido de confirmación de pago (Pagar / Recibido / Marcar)
  const [settlingAction, setSettlingAction] = useState<{
    transfer: SuggestedTransfer;
    mode: 'PAY' | 'RECEIVE' | 'MARK';
  } | null>(null);
  const [isClosingSettleSheet, setIsClosingSettleSheet] = useState(false);
  const settleSheetRef = useRef<BottomSheetHandle | null>(null);
  const pendingQuickSettleRef = useRef<SuggestedTransfer | null>(null);

  useEffect(() => {
    setIsClosingSettleSheet(false);
  }, [settlingAction]);

  useEffect(() => {
    setSettlingAction(null);
    setExpandedParticipantIds(new Set());
    setSettledListExpanded(false);
    setSelectedCurrency('ALL');
    setBreakdownOpen(false);
    setHasOpenedBreakdown(false);
    pendingQuickSettleRef.current = null;
  }, [group.id]);

  const handleConfirmQuickSettle = () => {
    if (!settlingAction || isClosingSettleSheet) {
      return;
    }
    const { transfer } = settlingAction;
    setIsClosingSettleSheet(true);
    if (settleSheetRef.current) {
      pendingQuickSettleRef.current = transfer;
      settleSheetRef.current.close();
    } else {
      setSettlingAction(null);
      void onQuickSettleTransfer(transfer).catch(() =>
        onToast('No se pudo registrar el pago')
      );
    }
  };

  const handleCloseSettleSheet = () => {
    setSettlingAction(null);
    const toSettle = pendingQuickSettleRef.current;
    if (toSettle) {
      pendingQuickSettleRef.current = null;
      void onQuickSettleTransfer(toSettle).catch(() =>
        onToast('No se pudo registrar el pago')
      );
    }
  };

  // Desglose visual discreto y colapsable
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [hasOpenedBreakdown, setHasOpenedBreakdown] = useState(false);
  const [breakdownView, setBreakdownView] = useState<BreakdownView>('CATEGORY');
  const [breakdownDirection, setBreakdownDirection] = useState<'left' | 'right' | null>(null);
  const [breakdownCurrencyState, setBreakdownCurrencyState] = useState<CurrencyCode | null>(null);

  const breakdownIndex = BREAKDOWN_TABS.findIndex((t) => t.id === breakdownView);

  const handleSelectScope = (nextScope: 'MINE' | 'GROUP') => {
    if (nextScope === effectiveScope) return;
    setViewDirection(nextScope === 'GROUP' ? 'right' : 'left');
    setScope(nextScope);
  };

  const handleSelectBreakdownView = (nextView: BreakdownView) => {
    if (nextView === breakdownView) return;
    const nextIndex = BREAKDOWN_TABS.findIndex((t) => t.id === nextView);
    setBreakdownDirection(nextIndex > breakdownIndex ? 'right' : 'left');
    setBreakdownView(nextView);
  };

  const participantById = useMemo(() => {
    const map = new Map<string, Group['participants'][number]>();
    for (const p of group.participants) {
      map.set(p.id, p);
    }
    return map;
  }, [group.participants]);

  const categoryById = useMemo(
    () => new Map(group.categories.map((c) => [c.id, c])),
    [group.categories]
  );

  const getParticipantName = (id: string) => participantById.get(id)?.name ?? 'Participante';

  // Movimientos activos ordenados del más reciente al más antiguo
  const activeMovements = useMemo(() => {
    return movements
      .filter((m) => m.deletedAt == null)
      .sort((a, b) => {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
        return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
      });
  }, [movements]);

  const currencyView: CurrencyViewMode = 'BY_CURRENCY';
  const mode: SettlementMode = 'GLOBAL';

  const settlement = useMemo(
    () =>
      computeSettlement(movements, group.participants, {
        mode,
        currencyView,
        baseCurrency: group.baseCurrency,
      }),
    [movements, group.participants, mode, currencyView, group.baseCurrency]
  );

  const myActiveMovements = useMemo(() => {
    if (!myParticipantId) return [];
    return activeMovements.filter((m) => {
      if (m.type === 'EXPENSE') {
        return (
          m.payers.some((p) => p.participantId === myParticipantId) ||
          m.beneficiaries.some((b) => b.participantId === myParticipantId)
        );
      }
      if (m.type === 'TRANSFER') {
        return (
          m.fromParticipantId === myParticipantId ||
          m.toParticipantId === myParticipantId
        );
      }
      return (
        m.receivedByParticipantId === myParticipantId ||
        m.beneficiaries.some((b) => b.participantId === myParticipantId)
      );
    });
  }, [activeMovements, myParticipantId]);

  const recentMovements = useMemo(
    () => myActiveMovements.slice(0, 3),
    [myActiveMovements]
  );

  const bucketCurrencies = useMemo(
    () => settlement.buckets.map((b) => b.currency),
    [settlement.buckets]
  );

  const currencyOptions = useMemo<Array<CurrencyCode | 'ALL'>>(
    () => ['ALL', ...bucketCurrencies],
    [bucketCurrencies]
  );

  const hasMultipleBuckets = settlement.buckets.length > 1;
  const effectiveSelectedCurrency: CurrencyCode | 'ALL' =
    selectedCurrency === 'ALL'
      ? 'ALL'
      : settlement.buckets.some((b) => b.currency === selectedCurrency)
        ? selectedCurrency
        : 'ALL';

  const handleSelectCurrency = (nextCurrency: CurrencyCode | 'ALL') => {
    if (nextCurrency === effectiveSelectedCurrency) return;
    const currentIndex = currencyOptions.indexOf(effectiveSelectedCurrency);
    const nextIndex = currencyOptions.indexOf(nextCurrency);
    setViewDirection(nextIndex > currentIndex ? 'right' : 'left');
    setSelectedCurrency(nextCurrency);
  };

  const visibleBuckets = useMemo(
    () =>
      effectiveSelectedCurrency === 'ALL'
        ? settlement.buckets
        : settlement.buckets.filter((b) => b.currency === effectiveSelectedCurrency),
    [settlement.buckets, effectiveSelectedCurrency]
  );

  const hasMultipleVisibleBuckets = visibleBuckets.length > 1;

  const fallbackCurrency =
    visibleBuckets.find((b) => b.currency === group.baseCurrency)?.currency ??
    visibleBuckets[0]?.currency ??
    settlement.buckets[0]?.currency ??
    group.baseCurrency;

  const breakdownCurrency: CurrencyCode =
    visibleBuckets.length === 1
      ? (visibleBuckets[0]?.currency ?? fallbackCurrency)
      : breakdownCurrencyState &&
          visibleBuckets.some((b) => b.currency === breakdownCurrencyState)
        ? breakdownCurrencyState
        : (visibleBuckets[0]?.currency ?? fallbackCurrency);

  const handleSelectBreakdownCurrency = (nextCurrency: CurrencyCode) => {
    if (nextCurrency === breakdownCurrency) return;
    const visibleCurrencies = visibleBuckets.map((b) => b.currency);
    const currentIndex = visibleCurrencies.indexOf(breakdownCurrency);
    const nextIndex = visibleCurrencies.indexOf(nextCurrency);
    setBreakdownDirection(nextIndex > currentIndex ? 'right' : 'left');
    setBreakdownCurrencyState(nextCurrency);
  };

  // Estadísticas para el desglose visual (solo gastos activos, estrictamente por moneda sin fusionar)
  const breakdown = useMemo(() => {
    if (effectiveScope !== 'GROUP') {
      return {
        totalExpenseCount: 0,
        currencyExpenseCount: 0,
        totalOriginalMinor: 0,
        categories: [],
        paymentMethods: [],
        currencies: [],
      };
    }

    const visibleCurrencies = new Set(visibleBuckets.map((b) => b.currency));
    const activeExpenses = movements.filter(
      (m): m is ExpenseMovement =>
        m.deletedAt == null &&
        m.type === 'EXPENSE' &&
        (visibleCurrencies.size === 0 || visibleCurrencies.has(m.originalCurrency))
    );

    if (!hasOpenedBreakdown) {
      let totalOriginalMinor = 0;
      let currencyExpenseCount = 0;
      for (const exp of activeExpenses) {
        if (exp.originalCurrency === breakdownCurrency) {
          totalOriginalMinor += exp.originalAmountMinor;
          currencyExpenseCount += 1;
        }
      }
      return {
        totalExpenseCount: activeExpenses.length,
        currencyExpenseCount,
        totalOriginalMinor,
        categories: [],
        paymentMethods: [],
        currencies: [],
      };
    }

    const methodById = new Map(group.paymentMethods.map((pm) => [pm.id, pm]));

    const byCurrency = new Map<
      CurrencyCode,
      { originalTotalMinor: number; expenseCount: number }
    >();

    for (const exp of activeExpenses) {
      const currEntry = byCurrency.get(exp.originalCurrency) ?? {
        originalTotalMinor: 0,
        expenseCount: 0,
      };
      currEntry.originalTotalMinor += exp.originalAmountMinor;
      currEntry.expenseCount += 1;
      byCurrency.set(exp.originalCurrency, currEntry);
    }

    const currencyExpenses = activeExpenses.filter(
      (m) => m.originalCurrency === breakdownCurrency
    );
    const totalOriginalMinor = currencyExpenses.reduce(
      (sum, m) => sum + m.originalAmountMinor,
      0
    );

    const byCategory = new Map<string, number>();
    const byPaymentMethod = new Map<
      string,
      { label: string; amountMinor: number }
    >();

    for (const exp of currencyExpenses) {
      byCategory.set(
        exp.categoryId,
        (byCategory.get(exp.categoryId) ?? 0) + exp.originalAmountMinor
      );

      const payersOriginalSum = exp.payers.reduce((s, p) => s + p.amountMinor, 0);
      if (payersOriginalSum > 0) {
        let allocatedOriginalSoFar = 0;
        exp.payers.forEach((payer, idx) => {
          const isLast = idx === exp.payers.length - 1;
          const shareOriginal =
            payersOriginalSum === exp.originalAmountMinor
              ? payer.amountMinor
              : isLast
                ? exp.originalAmountMinor - allocatedOriginalSoFar
                : Math.round(
                    (exp.originalAmountMinor * payer.amountMinor) / payersOriginalSum
                  );
          allocatedOriginalSoFar += shareOriginal;

          const pm = methodById.get(payer.paymentMethodId);
          const pmKey = payer.paymentMethodId || payer.liquidityTier;
          const existing = byPaymentMethod.get(pmKey) ?? {
            label: pm?.name ?? (payer.liquidityTier === 'DEFERRED' ? 'Tarjeta' : 'Contado'),
            amountMinor: 0,
          };
          existing.amountMinor += shareOriginal;
          byPaymentMethod.set(pmKey, existing);
        });
      }
    }

    const categories = Array.from(byCategory.entries())
      .map(([catId, amountMinor]) => {
        const cat = categoryById.get(catId);
        return {
          id: catId,
          name: cat?.name ?? 'Otros',
          icon: cat?.icon ?? 'Tag',
          amountMinor,
          percent: totalOriginalMinor > 0 ? (amountMinor / totalOriginalMinor) * 100 : 0,
        };
      })
      .sort((a, b) => b.amountMinor - a.amountMinor);

    const paymentMethods = Array.from(byPaymentMethod.entries())
      .map(([id, data]) => ({
        id,
        ...data,
        percent: totalOriginalMinor > 0 ? (data.amountMinor / totalOriginalMinor) * 100 : 0,
      }))
      .sort((a, b) => b.amountMinor - a.amountMinor)
      .slice(0, 6);

    const currencies = Array.from(byCurrency.entries())
      .map(([code, data]) => ({
        code,
        ...data,
      }))
      .sort((a, b) => b.expenseCount - a.expenseCount || a.code.localeCompare(b.code));

    return {
      totalExpenseCount: activeExpenses.length,
      currencyExpenseCount: currencyExpenses.length,
      totalOriginalMinor,
      categories,
      paymentMethods,
      currencies,
    };
  }, [
    effectiveScope,
    hasOpenedBreakdown,
    movements,
    categoryById,
    group.paymentMethods,
    visibleBuckets,
    breakdownCurrency,
  ]);

  const orderedGroupTransfers = useMemo(() => {
    return visibleBuckets.flatMap((b) => b.transfers);
  }, [visibleBuckets]);

  const { myOutgoing, myIncoming, myTotalPending } = useMemo(() => {
    const isMine = (t: SuggestedTransfer) =>
      myParticipantId != null &&
      (t.fromParticipantId === myParticipantId || t.toParticipantId === myParticipantId);

    const allTransfers = visibleBuckets.flatMap((b) => b.transfers);
    const myAll = allTransfers.filter(isMine);

    return {
      myOutgoing: myAll.filter((t) => t.fromParticipantId === myParticipantId),
      myIncoming: myAll.filter((t) => t.toParticipantId === myParticipantId),
      myTotalPending: myAll.length,
    };
  }, [visibleBuckets, myParticipantId]);

  const isMySettled = myOutgoing.length === 0 && myIncoming.length === 0;
  const prevMyPendingRef = useRef<boolean | null>(null);
  const prevSettledContextRef = useRef<string>(`${group.id}:${effectiveSelectedCurrency}`);
  const [justSettled, setJustSettled] = useState(false);

  const myNetByCurrency = useMemo(() => {
    const map: Record<string, number> = {};
    if (!myParticipantId) return map;
    for (const bucket of settlement.buckets) {
      const bal = bucket.balances.find((b) => b.participantId === myParticipantId);
      map[bucket.currency] = bal?.netBalanceMinor ?? 0;
    }
    return map;
  }, [settlement.buckets, myParticipantId]);

  const prevMyNetByCurrencyRef = useRef<Record<string, number> | null>(null);
  const prevPulseContextRef = useRef<string>(`${group.id}:${myParticipantId ?? ''}`);
  const pulseTimersRef = useRef<Map<string, number>>(new Map());
  const highlightDirectionTimersRef = useRef<Map<'OWE' | 'OWED', number>>(new Map());
  const [pulsingCurrencies, setPulsingCurrencies] = useState<Set<string>>(() => new Set());
  const [highlightedDirections, setHighlightedDirections] = useState<Set<'OWE' | 'OWED'>>(
    () => new Set()
  );

  useEffect(() => {
    setExpandedParticipantIds(new Set());
    lastTransfersByParticipantRef.current.clear();
  }, [group.id, effectiveSelectedCurrency]);

  useEffect(() => {
    const map = lastTransfersByParticipantRef.current;
    for (const participant of group.participants) {
      const transfers = visibleBuckets
        .flatMap((bucket) =>
          bucket.transfers.filter(
            (t) =>
              t.fromParticipantId === participant.id ||
              t.toParticipantId === participant.id
          )
        )
        .sort((a, b) => {
          const aIsDebtor = a.fromParticipantId === participant.id ? 0 : 1;
          const bIsDebtor = b.fromParticipantId === participant.id ? 0 : 1;
          return aIsDebtor - bIsDebtor;
        });
      if (transfers.length > 0) {
        map.set(participant.id, transfers);
      }
    }
  }, [group.participants, visibleBuckets]);

  useEffect(() => {
    const pulseTimers = pulseTimersRef.current;
    const directionTimers = highlightDirectionTimersRef.current;
    return () => {
      for (const timer of pulseTimers.values()) {
        window.clearTimeout(timer);
      }
      pulseTimers.clear();
      for (const timer of directionTimers.values()) {
        window.clearTimeout(timer);
      }
      directionTimers.clear();
    };
  }, []);

  useEffect(() => {
    const contextKey = `${group.id}:${myParticipantId ?? ''}`;
    if (prevPulseContextRef.current !== contextKey) {
      prevPulseContextRef.current = contextKey;
      prevMyNetByCurrencyRef.current = null;
      for (const timer of pulseTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      pulseTimersRef.current.clear();
      for (const timer of highlightDirectionTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      highlightDirectionTimersRef.current.clear();
      setPulsingCurrencies(new Set());
      setHighlightedDirections(new Set());
    }

    const prev = prevMyNetByCurrencyRef.current;
    prevMyNetByCurrencyRef.current = myNetByCurrency;

    if (prev === null) return;

    const allCurrencies = new Set([
      ...Object.keys(prev),
      ...Object.keys(myNetByCurrency),
    ]);
    const changedCurrencies: string[] = [];
    const changedDirections = new Set<'OWE' | 'OWED'>();

    for (const currency of allCurrencies) {
      const prevNet = prev[currency] ?? 0;
      const nextNet = myNetByCurrency[currency] ?? 0;
      if (prevNet !== nextNet) {
        changedCurrencies.push(currency);
      }
      const prevOwe = prevNet < 0 ? Math.abs(prevNet) : 0;
      const nextOwe = nextNet < 0 ? Math.abs(nextNet) : 0;
      if (prevOwe !== nextOwe) {
        changedDirections.add('OWE');
      }
      const prevOwed = prevNet > 0 ? prevNet : 0;
      const nextOwed = nextNet > 0 ? nextNet : 0;
      if (prevOwed !== nextOwed) {
        changedDirections.add('OWED');
      }
    }

    if (changedCurrencies.length === 0 && changedDirections.size === 0) return;

    for (const currency of changedCurrencies) {
      const existing = pulseTimersRef.current.get(currency);
      if (existing !== undefined) {
        window.clearTimeout(existing);
      }
      const delayTimer = window.setTimeout(() => {
        setPulsingCurrencies((current) => {
          const next = new Set(current);
          next.add(currency);
          return next;
        });
        const clearTimer = window.setTimeout(() => {
          pulseTimersRef.current.delete(currency);
          setPulsingCurrencies((current) => {
            if (!current.has(currency)) return current;
            const next = new Set(current);
            next.delete(currency);
            return next;
          });
        }, 320);
        pulseTimersRef.current.set(currency, clearTimer);
      }, 240);
      pulseTimersRef.current.set(currency, delayTimer);
    }

    for (const direction of changedDirections) {
      const existing = highlightDirectionTimersRef.current.get(direction);
      if (existing !== undefined) {
        window.clearTimeout(existing);
      }
      const delayTimer = window.setTimeout(() => {
        setHighlightedDirections((current) => {
          const next = new Set(current);
          next.add(direction);
          return next;
        });
        const clearTimer = window.setTimeout(() => {
          highlightDirectionTimersRef.current.delete(direction);
          setHighlightedDirections((current) => {
            if (!current.has(direction)) return current;
            const next = new Set(current);
            next.delete(direction);
            return next;
          });
        }, 1150);
        highlightDirectionTimersRef.current.set(direction, clearTimer);
      }, 240);
      highlightDirectionTimersRef.current.set(direction, delayTimer);
    }
  }, [group.id, myParticipantId, myNetByCurrency]);

  useEffect(() => {
    const contextKey = `${group.id}:${effectiveSelectedCurrency}`;
    const hasPending = !isMySettled;

    if (prevSettledContextRef.current !== contextKey) {
      prevSettledContextRef.current = contextKey;
      prevMyPendingRef.current = hasPending;
      setJustSettled(false);
      return;
    }

    if (prevMyPendingRef.current === true && !hasPending) {
      setJustSettled(true);
    } else if (hasPending) {
      setJustSettled(false);
    }

    prevMyPendingRef.current = hasPending;
  }, [group.id, effectiveSelectedCurrency, isMySettled]);

  const formatCurrencyList = (codes: CurrencyCode[]) =>
    codes.length <= 2
      ? codes.join(' y ')
      : `${codes.slice(0, -1).join(', ')} y ${codes[codes.length - 1]}`;

  const renderCurrencyPill = (currency: CurrencyCode) => {
    const colorClass =
      currency === 'ARS'
        ? 'bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300'
        : currency === 'USD'
          ? 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300'
          : currency === 'BRL'
            ? 'bg-amber-500/12 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300'
            : currency === 'EUR'
              ? 'bg-indigo-500/12 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300'
              : 'bg-[var(--bg-subtle)] text-[var(--fg-secondary)] ring-1 ring-[var(--border-subtle)]';

    return (
      <span
        className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide ${colorClass}`}
      >
        {currency}
      </span>
    );
  };

  const handleCopyAlias = async (alias: string) => {
    const ok = await copyTextToClipboard(alias);
    if (ok) {
      onToast(`Alias copiado: ${alias}`);
    }
  };

  const handleCopyAmount = async (amountMinor: number) => {
    const cleanNumber = (amountMinor / 100).toFixed(2).replace(/\.00$/, '');
    const ok = await copyTextToClipboard(cleanNumber);
    if (ok) {
      onToast('Monto copiado');
    }
  };

  const renderTransferRow = (
    transfer: SuggestedTransfer,
    index: number
  ) => {
    const fromName = getParticipantName(transfer.fromParticipantId);
    const toName = getParticipantName(transfer.toParticipantId);
    const isPaying =
      myParticipantId != null && transfer.fromParticipantId === myParticipantId;
    const isReceiving =
      myParticipantId != null && transfer.toParticipantId === myParticipantId;

    const avatarId = isPaying ? transfer.toParticipantId : transfer.fromParticipantId;
    const avatarName = isPaying ? toName : fromName;

    const buttonLabel = isPaying ? 'Pagar' : isReceiving ? 'Recibido' : 'Marcar';
    const buttonClass = isPaying
      ? 'hover-pay-btn border-[var(--pay-btn-border)] bg-[var(--pay-btn-bg)] text-[var(--pay-btn-fg)] shadow-[0_1px_2px_rgba(20,20,22,0.14)]'
      : isReceiving
        ? 'hover-receive-btn border-[var(--receive-btn-border)] bg-[var(--receive-btn-bg)] text-[var(--receive-btn-fg)] shadow-[0_1px_2px_rgba(20,20,22,0.05)]'
        : 'hover-receive-btn border-[var(--receive-btn-border)] bg-[var(--receive-btn-bg)] text-[var(--receive-btn-fg)] shadow-[0_1px_2px_rgba(20,20,22,0.05)]';

    const handleAction = () => {
      const mode = isPaying ? 'PAY' : isReceiving ? 'RECEIVE' : 'MARK';
      setSettlingAction({ transfer, mode });
    };

    return (
      <div
        key={`${transfer.liquidityTier}-${transfer.currency}-${transfer.fromParticipantId}-${transfer.toParticipantId}-${index}`}
        className="flex items-center justify-between gap-3 px-4 py-3.5"
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <ParticipantAvatar name={avatarName} id={avatarId} size="md" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold leading-snug text-[var(--fg-primary)]">
              {isPaying ? (
                <>
                  <span className="font-medium text-[var(--fg-secondary)]">Le pagás a </span>
                  <span className="font-extrabold">{toName}</span>
                </>
              ) : isReceiving ? (
                <>
                  <span className="font-extrabold">{fromName}</span>
                  <span className="font-medium text-[var(--fg-secondary)]"> te paga</span>
                </>
              ) : (
                <>
                  <span>{fromName}</span>
                  <span className="font-medium text-[var(--fg-secondary)]"> le paga a </span>
                  <span>{toName}</span>
                </>
              )}
            </p>
            <div className="mt-0.5 flex items-center gap-1.5">
              {hasMultipleBuckets && renderCurrencyPill(transfer.currency)}
              <p
                className={`shrink-0 whitespace-nowrap text-sm sm:text-base font-extrabold tracking-tight tabular-nums ${
                  isPaying
                    ? 'text-[var(--now-fg)]'
                    : isReceiving
                      ? 'text-[var(--later-fg)]'
                      : 'text-[var(--fg-primary)]'
                }`}
              >
                {formatMoney(transfer.amountMinor, transfer.currency)}
              </p>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleAction}
          className={`pressable min-h-[44px] shrink-0 rounded-xl border px-4 text-[13px] font-bold tracking-[-0.01em] ${buttonClass}`}
        >
          {buttonLabel}
        </button>
      </div>
    );
  };

  const renderTransferList = (
    transfers: SuggestedTransfer[],
    emptyMessage: string,
    showCurrencyHeaders = false
  ) => {
    if (transfers.length === 0) {
      return (
        <p className="px-4 py-4 text-xs font-medium text-[var(--fg-muted)]">
          {emptyMessage}
        </p>
      );
    }

    if (!showCurrencyHeaders) {
      return (
        <div className="divide-y divide-[var(--border-subtle)]">
          {transfers.map((t, i) => renderTransferRow(t, i))}
        </div>
      );
    }

    const groupedByCurrency = new Map<CurrencyCode, SuggestedTransfer[]>();
    for (const transfer of transfers) {
      const list = groupedByCurrency.get(transfer.currency) ?? [];
      list.push(transfer);
      groupedByCurrency.set(transfer.currency, list);
    }

    return (
      <div className="divide-y divide-[var(--border-subtle)]">
        {Array.from(groupedByCurrency.entries()).map(([currency, currencyTransfers]) => (
          <div key={currency}>
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 px-4 py-1.5">
              {renderCurrencyPill(currency)}
              <span className="text-[11px] font-semibold text-[var(--fg-muted)] tabular-nums">
                {currencyTransfers.length}{' '}
                {currencyTransfers.length === 1 ? 'pago' : 'pagos'}
              </span>
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {currencyTransfers.map((t, i) => renderTransferRow(t, i))}
            </div>
          </div>
        ))}
      </div>
    );
  };

  type DirectionCurrencyEntry = {
    currency: CurrencyCode;
    totalMinor: number;
  };

  const renderDirectionCard = (
    direction: 'OWE' | 'OWED',
    entries: DirectionCurrencyEntry[]
  ) => {
    const isOwe = direction === 'OWE';
    const hasBalance = entries.some((e) => e.totalMinor > 0);
    const isSingle = entries.length <= 1;

    const cardSurface = 'border-[var(--border-subtle)] bg-[var(--bg-surface)]';

    const titleColor = !hasBalance
      ? 'text-[var(--fg-secondary)]'
      : isOwe
        ? 'text-[var(--now-fg)]'
        : 'text-[var(--later-fg)]';

    const activeAmountColor = isOwe ? 'text-[var(--now-fg)]' : 'text-[var(--later-fg)]';
    const isCardHighlighted = highlightedDirections.has(direction);

    return (
      <div
        className={`flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border p-3.5 sm:p-4 ${cardSurface} ${
          isCardHighlighted ? 'animate-card-updated' : ''
        }`}
      >
        <div className="min-w-0">
          <p className={`text-xs font-extrabold ${titleColor}`}>
            {isOwe ? 'Debés' : 'Te deben'}
          </p>
          <div className={isSingle ? 'mt-1' : 'mt-1.5 space-y-1'}>
            {entries.map((entry) => {
              const isZero = entry.totalMinor === 0;
              return (
                <div key={entry.currency} className="min-w-0">
                  <div className="flex items-center justify-between gap-x-1.5">
                    <p
                      className={`truncate leading-tight tracking-[-0.025em] tabular-nums ${
                        isSingle
                          ? 'text-[20px] sm:text-[26px]'
                          : 'text-[17px] sm:text-[21px]'
                      } ${isZero ? 'font-bold text-[var(--fg-muted)]/60' : `font-extrabold ${activeAmountColor}`} ${
                        pulsingCurrencies.has(entry.currency) ? 'animate-balance-pulse' : ''
                      }`}
                    >
                      {formatMoney(entry.totalMinor, entry.currency)}
                    </p>
                    {hasMultipleBuckets && renderCurrencyPill(entry.currency)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderRecentMovementRow = (movement: Movement) => {
    const dateLabel = formatShortDate(movement.date);
    let subtitle = dateLabel;
    let leadingNode: React.ReactNode = (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--fg-secondary)]">
        <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
      </div>
    );

    if (movement.type === 'EXPENSE') {
      const cat = categoryById.get(movement.categoryId);
      const catName = cat?.name ?? 'Otros';
      const firstPayer = movement.payers[0];
      const payerName = firstPayer ? getParticipantName(firstPayer.participantId) : 'Grupo';
      const payerSummary =
        movement.payers.length > 1
          ? `${payerName} +${movement.payers.length - 1}`
          : payerName;
      subtitle = `${catName} · Pagó ${payerSummary} · ${dateLabel}`;

      if (firstPayer) {
        leadingNode = (
          <ParticipantAvatar
            name={payerName}
            id={firstPayer.participantId}
            size="md"
          />
        );
      }
    } else if (movement.type === 'TRANSFER') {
      subtitle = `${getParticipantName(movement.fromParticipantId)} a ${getParticipantName(
        movement.toParticipantId
      )} · ${dateLabel}`;
    } else {
      leadingNode = (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--later-bg)] text-[var(--later-fg)]">
          <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
        </div>
      );
      subtitle = `Cobró ${getParticipantName(movement.receivedByParticipantId)} · ${dateLabel}`;
    }

    const rowContent = (
      <>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {leadingNode}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-[var(--fg-primary)]">
              {movement.title}
            </p>
            <p className="mt-0.5 truncate text-xs font-medium text-[var(--fg-secondary)]">
              {subtitle}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right tabular-nums">
          <p className="shrink-0 whitespace-nowrap text-sm sm:text-base font-extrabold tracking-tight text-[var(--fg-primary)] tabular-nums">
            {formatMoney(movement.originalAmountMinor, movement.originalCurrency)}
          </p>
        </div>
      </>
    );

    const isHighlighted = highlightedMovementIds?.has(movement.id) ?? false;

    if (onSelectMovement) {
      return (
        <button
          key={movement.id}
          type="button"
          onClick={() => onSelectMovement(movement)}
          className={`hover-surface flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 active:bg-[var(--bg-subtle)] ${
            isHighlighted ? 'animate-movement-new' : ''
          }`}
        >
          {rowContent}
        </button>
      );
    }

    return (
      <div
        key={movement.id}
        className={`flex min-h-[56px] items-center justify-between gap-3 px-4 py-3 ${
          isHighlighted ? 'animate-movement-new' : ''
        }`}
      >
        {rowContent}
      </div>
    );
  };

  const renderTopHeader = () => {
    return (
      <div className="flex items-center justify-between gap-2">
        {myParticipantId ? (
          <div
            role="group"
            aria-label="Alcance del resumen"
            className="relative inline-grid shrink-0 grid-cols-2 items-center rounded-full bg-[var(--bg-subtle)] p-1"
          >
            <span
              aria-hidden="true"
              className="segmented-indicator pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-[var(--bg-surface)] shadow-[0_1px_2px_rgba(20,20,22,0.08)] ring-1 ring-black/[0.04] dark:ring-white/[0.08]"
              style={{
                transform:
                  effectiveScope === 'GROUP' ? 'translateX(100%)' : 'translateX(0%)',
              }}
            />
            <button
              type="button"
              onClick={() => handleSelectScope('MINE')}
              aria-pressed={effectiveScope === 'MINE'}
              className={`pressable relative z-10 min-h-[44px] whitespace-nowrap rounded-full px-3 text-xs font-bold transition-colors duration-150 ${
                effectiveScope === 'MINE'
                  ? 'text-[var(--fg-primary)]'
                  : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
              }`}
            >
              Lo mío
            </button>
            <button
              type="button"
              onClick={() => handleSelectScope('GROUP')}
              aria-pressed={effectiveScope === 'GROUP'}
              className={`pressable relative z-10 min-h-[44px] whitespace-nowrap rounded-full px-3 text-xs font-bold transition-colors duration-150 ${
                effectiveScope === 'GROUP'
                  ? 'text-[var(--fg-primary)]'
                  : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
              }`}
            >
              Del grupo
            </button>
          </div>
        ) : (
          <span className="text-sm font-extrabold tracking-tight text-[var(--fg-primary)]">
            Resumen del grupo
          </span>
        )}

        {hasMultipleBuckets && (
          <div className="relative shrink-0">
            <select
              aria-label="Filtrar por moneda"
              value={effectiveSelectedCurrency}
              onChange={(e) =>
                handleSelectCurrency(e.target.value as CurrencyCode | 'ALL')
              }
              className={`min-h-[44px] appearance-none rounded-full border pl-3.5 pr-8 text-xs font-bold transition-colors duration-150 focus:outline-none ${
                effectiveSelectedCurrency !== 'ALL'
                  ? 'border-[var(--action-bg)] bg-[var(--action-bg)] text-[var(--action-fg)] focus-visible:ring-2 focus-visible:ring-[var(--action-bg)]/30'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-primary)] focus-visible:border-[var(--fg-primary)] focus-visible:ring-2 focus-visible:ring-[var(--fg-primary)]/15'
              }`}
            >
              <option
                value="ALL"
                className="bg-[var(--bg-surface)] text-[var(--fg-primary)]"
              >
                Todas
              </option>
              {bucketCurrencies.map((code) => (
                <option
                  key={code}
                  value={code}
                  className="bg-[var(--bg-surface)] text-[var(--fg-primary)]"
                >
                  Solo {code}
                </option>
              ))}
            </select>
            <ChevronDown
              className={`pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
                effectiveSelectedCurrency !== 'ALL'
                  ? 'text-[var(--action-fg)]/80'
                  : 'text-[var(--fg-muted)]'
              }`}
              aria-hidden="true"
            />
          </div>
        )}
      </div>
    );
  };

  const renderMyPendingSection = () => {
    return (
      <section className="space-y-3" aria-label="Tus pendientes">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-extrabold tracking-tight text-[var(--fg-primary)]">
            Tus pendientes
          </h3>
          {myTotalPending > 0 && (
            <span className="text-xs font-medium text-[var(--fg-muted)] tabular-nums">
              {myTotalPending} {myTotalPending === 1 ? 'pendiente' : 'pendientes'}
            </span>
          )}
        </div>

        <div className="space-y-0">
          <Collapsible open={myOutgoing.length > 0}>
            <div className={myIncoming.length > 0 ? 'pb-3' : ''}>
              <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--fg-primary)]">
                    <ArrowUpRight className="h-3.5 w-3.5 text-[var(--now-accent)]" aria-hidden="true" />
                    Tenés que pagar
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--fg-muted)] tabular-nums">
                    {myOutgoing.length}
                  </span>
                </div>
                {renderTransferList(
                  myOutgoing,
                  'No tenés pagos pendientes.',
                  hasMultipleVisibleBuckets
                )}
              </div>
            </div>
          </Collapsible>
          <Collapsible open={myIncoming.length > 0}>
            <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--fg-primary)]">
                  <ArrowDownLeft className="h-3.5 w-3.5 text-[var(--later-accent)]" aria-hidden="true" />
                  Te deben pagar
                </span>
                <span className="text-[11px] font-semibold text-[var(--fg-muted)] tabular-nums">
                  {myIncoming.length}
                </span>
              </div>
              {renderTransferList(
                myIncoming,
                'No tenés cobros pendientes.',
                hasMultipleVisibleBuckets
              )}
            </div>
          </Collapsible>
        </div>
      </section>
    );
  };

  const renderMineDashboard = (buckets: CurrencySettlementBucket[]) => {
    const isSettledMine = isMySettled;
    const isCurrencyFiltered = effectiveSelectedCurrency !== 'ALL';
    const otherPendingCurrencies = isCurrencyFiltered
      ? settlement.buckets
          .filter(
            (b) =>
              b.currency !== effectiveSelectedCurrency &&
              myParticipantId != null &&
              b.transfers.some(
                (t) =>
                  t.fromParticipantId === myParticipantId ||
                  t.toParticipantId === myParticipantId
              )
          )
          .map((b) => b.currency)
      : [];

    const allCurrencies: CurrencyCode[] =
      buckets.length > 0
        ? Array.from(new Set(buckets.map((b) => b.currency))).sort((a, b) => {
            if (a === 'USD' && b !== 'USD') return -1;
            if (b === 'USD' && a !== 'USD') return 1;
            return a.localeCompare(b);
          })
        : [fallbackCurrency];

    const bucketByCurrency = new Map<CurrencyCode, CurrencySettlementBucket>();
    for (const bucket of buckets) {
      bucketByCurrency.set(bucket.currency, bucket);
    }

    const oweEntries: DirectionCurrencyEntry[] = [];
    const owedEntries: DirectionCurrencyEntry[] = [];

    for (const currency of allCurrencies) {
      const bucket = bucketByCurrency.get(currency);
      const myBalance =
        bucket && myParticipantId
          ? bucket.balances.find((b) => b.participantId === myParticipantId)
          : undefined;

      const net = myBalance?.netBalanceMinor ?? 0;
      oweEntries.push({
        currency,
        totalMinor: net < 0 ? Math.abs(net) : 0,
      });
      owedEntries.push({
        currency,
        totalMinor: net > 0 ? net : 0,
      });
    }

    return (
      <div>
        <Collapsible open={isSettledMine}>
          <section
            aria-label="Tu resumen personal"
            className="flex flex-col items-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-7 text-center"
          >
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-full bg-[var(--later-bg)] text-[var(--later-fg)] ring-1 ring-[var(--later-border)] ${
                justSettled ? 'animate-settled-pop' : ''
              }`}
            >
              <Check className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-base font-extrabold tracking-tight text-[var(--fg-primary)]">
              {isCurrencyFiltered
                ? `Estás al día en ${effectiveSelectedCurrency}`
                : 'Estás al día'}
            </h3>
            <p className="mt-1 text-xs font-medium text-[var(--fg-secondary)]">
              {otherPendingCurrencies.length > 0
                ? `Todavía tenés pendientes en ${formatCurrencyList(otherPendingCurrencies)}.`
                : 'No debés ni te deben plata.'}
            </p>
            {otherPendingCurrencies.length > 0 && (
              <button
                type="button"
                onClick={() => handleSelectCurrency('ALL')}
                className="pressable mt-4 inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 text-xs font-bold text-[var(--fg-primary)] transition-colors hover:bg-[var(--bg-canvas)]"
              >
                Ver todas las monedas
              </button>
            )}
          </section>
        </Collapsible>

        <Collapsible open={!isSettledMine}>
          <div className="space-y-5">
            {/* 1. Dos tarjetas protagonistas lado a lado: Debés / Te deben */}
            <section aria-label="Tu resumen personal">
              <div className="grid grid-cols-2 gap-3">
                {renderDirectionCard('OWE', oweEntries)}
                {renderDirectionCard('OWED', owedEntries)}
              </div>
            </section>

            {/* 2. Tus pendientes unificados */}
            {renderMyPendingSection()}
          </div>
        </Collapsible>
      </div>
    );
  };

  type UnifiedParticipantCurrencyEntry = {
    currency: CurrencyCode;
    balance: CurrencySettlementBucket['balances'][number];
    transfers: SuggestedTransfer[];
  };

  type UnifiedParticipantRow = {
    participantId: string;
    name: string;
    entries: UnifiedParticipantCurrencyEntry[];
    nonZeroEntries: UnifiedParticipantCurrencyEntry[];
    activityEntries: UnifiedParticipantCurrencyEntry[];
    isAllSettled: boolean;
    maxAbsNetMinor: number;
    totalActivityMinor: number;
  };

  const renderBalanceRow = (item: UnifiedParticipantRow) => {
    const isMe = item.participantId === myParticipantId;
    const allTransfers = item.activityEntries
      .flatMap((entry) => entry.transfers)
      .sort((a, b) => {
        const aIsDebtor = a.fromParticipantId === item.participantId ? 0 : 1;
        const bIsDebtor = b.fromParticipantId === item.participantId ? 0 : 1;
        return aIsDebtor - bIsDebtor;
      });
    const hasExpandableDetails = allTransfers.length > 0;
    const isExpanded =
      hasExpandableDetails && expandedParticipantIds.has(item.participantId);
    const displayedTransfers =
      allTransfers.length > 0
        ? allTransfers
        : (lastTransfersByParticipantRef.current.get(item.participantId) ?? []);

    const rowContent = (
      <>
        <div className="flex min-w-0 items-center gap-2.5">
          <ParticipantAvatar name={item.name} id={item.participantId} size="sm" />
          <p className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-[var(--fg-primary)]">
            <span className="truncate">{item.name}</span>
            {isMe && (
              <span className="shrink-0 rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--fg-secondary)]">
                Vos
              </span>
            )}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {item.isAllSettled ? (
            <span className="whitespace-nowrap text-sm font-semibold text-[var(--fg-muted)]">
              Al día
            </span>
          ) : (
            <div className="space-y-1 text-right">
              {item.nonZeroEntries.map((entry) => (
                <div
                  key={entry.currency}
                  className="flex items-center justify-end gap-1.5"
                >
                  {hasMultipleBuckets && renderCurrencyPill(entry.currency)}
                  <span
                    className={`whitespace-nowrap text-sm font-extrabold tracking-tight tabular-nums ${
                      entry.balance.netBalanceMinor > 0
                        ? 'text-[var(--later-fg)]'
                        : 'text-[var(--now-fg)]'
                    }`}
                  >
                    {formatSignedMoney(entry.balance.netBalanceMinor, entry.currency)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {hasExpandableDetails && (
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[var(--fg-muted)] transition-transform duration-200 ${
                isExpanded ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          )}
        </div>
      </>
    );

    return (
      <div
        key={item.participantId}
        className={isMe ? 'bg-[var(--bg-subtle)]' : ''}
      >
        {hasExpandableDetails ? (
          <button
            type="button"
            onClick={() =>
              setExpandedParticipantIds((prev) => {
                const next = new Set(prev);
                if (next.has(item.participantId)) {
                  next.delete(item.participantId);
                } else {
                  next.add(item.participantId);
                }
                return next;
              })
            }
            aria-expanded={isExpanded}
            className="hover-surface flex min-h-[48px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors duration-150 active:bg-[var(--bg-subtle)]"
          >
            {rowContent}
          </button>
        ) : (
          <div className="flex min-h-[48px] w-full items-center justify-between gap-3 px-3.5 py-2.5">
            {rowContent}
          </div>
        )}

        <Collapsible open={isExpanded}>
          {displayedTransfers.length > 0 && (
            <div className="border-t border-[var(--border-subtle)]/60 bg-[var(--bg-canvas)]/50 px-3.5 py-2.5">
              <div className="divide-y divide-[var(--border-subtle)]/60 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                {displayedTransfers.map((t, idx) => {
                  const isRowDebtor = t.fromParticipantId === item.participantId;
                  const counterpartyName = isRowDebtor
                    ? getParticipantName(t.toParticipantId)
                    : getParticipantName(t.fromParticipantId);
                  const isMyOutgoing =
                    myParticipantId != null && t.fromParticipantId === myParticipantId;
                  const isMyIncoming =
                    myParticipantId != null && t.toParticipantId === myParticipantId;

                  const ctaLabel = isMyOutgoing
                    ? 'Pagar'
                    : isMyIncoming
                      ? 'Recibido'
                      : 'Marcar';
                  const ctaClass = isMyOutgoing
                    ? 'hover-pay-btn border-[var(--pay-btn-border)] bg-[var(--pay-btn-bg)] text-[var(--pay-btn-fg)] shadow-[0_1px_2px_rgba(20,20,22,0.14)]'
                    : 'hover-receive-btn border-[var(--receive-btn-border)] bg-[var(--receive-btn-bg)] text-[var(--receive-btn-fg)] shadow-[0_1px_2px_rgba(20,20,22,0.05)]';

                  return (
                    <div
                      key={`${t.liquidityTier}-${t.currency}-${t.fromParticipantId}-${t.toParticipantId}-${idx}`}
                      className="flex items-center justify-between gap-2.5 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-[var(--fg-secondary)]">
                          {isMe ? (
                            isRowDebtor ? (
                              <>
                                Le pagás a{' '}
                                <span className="font-bold text-[var(--fg-primary)]">
                                  {counterpartyName}
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="font-bold text-[var(--fg-primary)]">
                                  {counterpartyName}
                                </span>{' '}
                                te debe
                              </>
                            )
                          ) : isRowDebtor ? (
                            isMyIncoming ? (
                              <span className="font-bold text-[var(--fg-primary)]">
                                Te paga a vos
                              </span>
                            ) : (
                              <>
                                Le paga a{' '}
                                <span className="font-bold text-[var(--fg-primary)]">
                                  {counterpartyName}
                                </span>
                              </>
                            )
                          ) : isMyOutgoing ? (
                            <span className="font-bold text-[var(--fg-primary)]">
                              Le debés vos
                            </span>
                          ) : (
                            <>
                              <span className="font-bold text-[var(--fg-primary)]">
                                {counterpartyName}
                              </span>{' '}
                              le debe
                            </>
                          )}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          {hasMultipleBuckets && renderCurrencyPill(t.currency)}
                          <p
                            className={`text-sm font-extrabold tracking-tight tabular-nums ${
                              isRowDebtor
                                ? 'text-[var(--now-fg)]'
                                : 'text-[var(--later-fg)]'
                            }`}
                          >
                            {formatMoney(t.amountMinor, t.currency)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const mode = isMyOutgoing
                            ? 'PAY'
                            : isMyIncoming
                              ? 'RECEIVE'
                              : 'MARK';
                          setSettlingAction({ transfer: t, mode });
                        }}
                        className={`pressable min-h-[44px] shrink-0 rounded-xl border px-3.5 text-xs font-bold tracking-[-0.01em] ${ctaClass}`}
                      >
                        {ctaLabel}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Collapsible>
      </div>
    );
  };

  const unifiedParticipants: UnifiedParticipantRow[] = useMemo(() => {
    const balanceIndexByBucket = visibleBuckets.map((bucket) => {
      const balanceByParticipant = new Map(
        bucket.balances.map((b) => [b.participantId, b])
      );
      const transfersByParticipant = new Map<string, SuggestedTransfer[]>();
      for (const t of bucket.transfers) {
        const fromList = transfersByParticipant.get(t.fromParticipantId);
        if (fromList) fromList.push(t);
        else transfersByParticipant.set(t.fromParticipantId, [t]);

        if (t.toParticipantId !== t.fromParticipantId) {
          const toList = transfersByParticipant.get(t.toParticipantId);
          if (toList) toList.push(t);
          else transfersByParticipant.set(t.toParticipantId, [t]);
        }
      }
      return { currency: bucket.currency, balanceByParticipant, transfersByParticipant };
    });

    return group.participants
      .map((participant) => {
        const entries: UnifiedParticipantCurrencyEntry[] = [];
        for (const idx of balanceIndexByBucket) {
          const balance = idx.balanceByParticipant.get(participant.id);
          if (!balance) continue;
          entries.push({
            currency: idx.currency,
            balance,
            transfers: idx.transfersByParticipant.get(participant.id) ?? [],
          });
        }

        const nonZeroEntries = entries.filter(
          (e) => e.balance.netBalanceMinor !== 0
        );
        const activityEntries = entries.filter(
          (e) =>
            e.balance.totalPaidMinor > 0 ||
            e.balance.totalConsumedMinor > 0 ||
            e.transfers.length > 0
        );
        const maxAbsNetMinor = nonZeroEntries.reduce(
          (max, e) => Math.max(max, Math.abs(e.balance.netBalanceMinor)),
          0
        );
        const totalActivityMinor = entries.reduce(
          (sum, e) => sum + e.balance.totalPaidMinor + e.balance.totalConsumedMinor,
          0
        );

        return {
          participantId: participant.id,
          name: participant.name,
          entries,
          nonZeroEntries,
          activityEntries,
          isAllSettled: nonZeroEntries.length === 0,
          maxAbsNetMinor,
          totalActivityMinor,
        };
      })
      .sort((a, b) => {
        const aIsMe = a.participantId === myParticipantId ? 1 : 0;
        const bIsMe = b.participantId === myParticipantId ? 1 : 0;
        if (aIsMe !== bIsMe) return bIsMe - aIsMe;

        if (a.isAllSettled !== b.isAllSettled) {
          return a.isAllSettled ? 1 : -1;
        }
        if (b.maxAbsNetMinor !== a.maxAbsNetMinor) {
          return b.maxAbsNetMinor - a.maxAbsNetMinor;
        }
        if (b.totalActivityMinor !== a.totalActivityMinor) {
          return b.totalActivityMinor - a.totalActivityMinor;
        }
        return a.name.localeCompare(b.name, 'es');
      });
  }, [group.participants, visibleBuckets, myParticipantId]);

  const renderGroupDashboard = (buckets: CurrencySettlementBucket[]) => {
    const isAllSettled = orderedGroupTransfers.length === 0;
    const isCurrencyFiltered = effectiveSelectedCurrency !== 'ALL';
    const otherGroupPendingCurrencies =
      isAllSettled && isCurrencyFiltered
        ? settlement.buckets
            .filter(
              (b) =>
                b.currency !== effectiveSelectedCurrency && b.transfers.length > 0
            )
            .map((b) => b.currency)
        : [];

    const activeParticipantsList = unifiedParticipants.filter(
      (u) => !u.isAllSettled || u.participantId === myParticipantId
    );
    const settledParticipantsList = unifiedParticipants.filter(
      (u) => u.isAllSettled && u.participantId !== myParticipantId
    );
    const shouldCollapseSettled =
      activeParticipantsList.length > 0 && settledParticipantsList.length >= 2;

    return (
      <div className="space-y-4">
        {/* 1. Tarjeta compacta de Total del grupo */}
        <section
          aria-label="Total del grupo"
          className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5"
        >
          <div className="min-w-0">
            <p className="text-xs font-bold text-[var(--fg-secondary)]">Total del grupo</p>
          </div>
          <div className="shrink-0 space-y-1 text-right tabular-nums">
            {buckets.map((bucket) => (
              <div key={bucket.currency} className="flex items-center justify-end gap-1.5">
                {hasMultipleBuckets && renderCurrencyPill(bucket.currency)}
                <p className="shrink-0 whitespace-nowrap text-lg sm:text-xl font-extrabold tracking-tight text-[var(--fg-primary)] tabular-nums">
                  {formatMoney(bucket.totalExpensesMinor, bucket.currency)}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Balances del grupo unificados con pagos sugeridos expandibles por persona */}
        <section className="space-y-2.5" aria-label="Balances del grupo">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-extrabold tracking-tight text-[var(--fg-primary)]">
              Balances del grupo
            </h3>
            {isAllSettled && (
              <span className="animate-view-in inline-flex items-center gap-1 rounded-full border border-[var(--later-border)] bg-[var(--later-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--later-fg)]">
                <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
                {isCurrencyFiltered
                  ? `Saldado en ${effectiveSelectedCurrency}`
                  : 'Todo saldado'}
              </span>
            )}
          </div>

          {otherGroupPendingCurrencies.length > 0 && (
            <div
              role="status"
              className="animate-view-in flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3.5 py-2"
            >
              <p className="text-xs font-medium text-[var(--fg-secondary)]">
                Quedan pagos pendientes en{' '}
                <span className="font-bold text-[var(--fg-primary)]">
                  {formatCurrencyList(otherGroupPendingCurrencies)}
                </span>
              </p>
              <button
                type="button"
                onClick={() => handleSelectCurrency('ALL')}
                className="pressable inline-flex min-h-[44px] shrink-0 items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--fg-primary)] transition-colors hover:bg-[var(--bg-canvas)]"
              >
                Ver todas
              </button>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="divide-y divide-[var(--border-subtle)]">
              {(shouldCollapseSettled ? activeParticipantsList : unifiedParticipants).map(
                renderBalanceRow
              )}

              {shouldCollapseSettled && (
                <div>
                  <button
                    type="button"
                    onClick={() => setSettledListExpanded((prev) => !prev)}
                    aria-expanded={settledListExpanded}
                    className="hover-surface flex min-h-[44px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-bold text-[var(--fg-secondary)] transition-colors duration-150 hover:text-[var(--fg-primary)] active:bg-[var(--bg-subtle)]"
                  >
                    <span>{settledParticipantsList.length} personas al día</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[var(--fg-muted)] transition-transform duration-200 ${
                        settledListExpanded ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  <Collapsible open={settledListExpanded}>
                    <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                      {settledParticipantsList.map(renderBalanceRow)}
                    </div>
                  </Collapsible>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    );
  };

  return (
    <div className="space-y-5 pb-6 lg:pb-0">
      {/* Selector superior limpio: Lo mío | Del grupo + controles de vista */}
      {renderTopHeader()}

      <div
        key={`${effectiveScope}:${effectiveSelectedCurrency}`}
        className={`${
          viewDirection === 'right'
            ? 'animate-view-from-right'
            : viewDirection === 'left'
              ? 'animate-view-from-left'
              : ''
        } space-y-5`}
      >
        {/* Dashboard unificado */}
        {effectiveScope === 'MINE'
          ? renderMineDashboard(visibleBuckets)
          : renderGroupDashboard(visibleBuckets)}

        {/* Tus últimos movimientos (en vista Lo mío; oculto en desktop porque Movimientos vive al lado) */}
        {effectiveScope === 'MINE' && recentMovements.length > 0 && (
          <section
            aria-label="Tus últimos movimientos"
            className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:hidden"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
              <h3 className="text-sm font-extrabold tracking-tight text-[var(--fg-primary)]">
                Tus últimos movimientos
              </h3>
              {onOpenExpenses && (
                <button
                  type="button"
                  onClick={() => onOpenExpenses({ filterByMe: true })}
                  className="pressable min-h-[44px] -my-2 -mr-2 rounded-xl px-2.5 text-xs font-bold text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
                >
                  Ver todos ({myActiveMovements.length}) →
                </button>
              )}
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {recentMovements.map(renderRecentMovementRow)}
            </div>
          </section>
        )}

        {/* Desglose de gastos (en vista Del grupo) */}
        {effectiveScope === 'GROUP' && breakdown.totalExpenseCount > 0 && (
          <section
            className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
            aria-label="Desglose de gastos"
          >
            <button
              type="button"
              onClick={() => {
                if (breakdownOpen) {
                  setBreakdownDirection(null);
                } else {
                  setHasOpenedBreakdown(true);
                }
                setBreakdownOpen((prev) => !prev);
              }}
              aria-expanded={breakdownOpen}
              className="hover-surface flex min-h-[52px] w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors duration-150 active:bg-[var(--bg-subtle)]"
            >
              <span className="text-sm font-extrabold tracking-tight text-[var(--fg-primary)]">
                Desglose de gastos
              </span>
              <span className="flex shrink-0 items-center gap-2 whitespace-nowrap text-xs font-bold text-[var(--fg-secondary)] tabular-nums">
                {visibleBuckets.length === 1
                  ? formatMoney(breakdown.totalOriginalMinor, breakdownCurrency)
                  : `${breakdown.totalExpenseCount} ${
                      breakdown.totalExpenseCount === 1 ? 'gasto' : 'gastos'
                    }`}
                <ChevronDown
                  className={`h-4 w-4 text-[var(--fg-muted)] transition-transform duration-200 ${
                    breakdownOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </span>
            </button>

            <Collapsible open={breakdownOpen}>
              <div className="border-t border-[var(--border-subtle)] px-4 py-4">
                <div
                  role="tablist"
                  aria-label="Desglose de gastos"
                  className="relative mb-4 grid grid-cols-3 rounded-2xl bg-[var(--bg-subtle)] p-1"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-xl bg-[var(--bg-surface)] shadow-sm segmented-indicator"
                    style={{ transform: `translateX(${breakdownIndex * 100}%)` }}
                  />
                  {BREAKDOWN_TABS.map((tab) => {
                    const isSelected = breakdownView === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => handleSelectBreakdownView(tab.id)}
                        className={`pressable relative z-10 min-h-[44px] rounded-xl px-2 text-xs font-bold transition-colors duration-150 ${
                          isSelected
                            ? 'text-[var(--fg-primary)]'
                            : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <Collapsible open={visibleBuckets.length > 1 && breakdownView !== 'CURRENCY'}>
                  <div
                    role="group"
                    aria-label="Moneda del desglose"
                    className="no-scrollbar mb-4 flex items-center gap-1.5 overflow-x-auto pb-0.5"
                  >
                    {visibleBuckets.map((bucket) => {
                      const isSelected = breakdownCurrency === bucket.currency;
                      return (
                        <button
                          key={bucket.currency}
                          type="button"
                          onClick={() => handleSelectBreakdownCurrency(bucket.currency)}
                          aria-pressed={isSelected}
                          className={`pressable min-h-[44px] shrink-0 rounded-full border px-3.5 text-xs font-bold transition-colors ${
                            isSelected
                              ? 'border-[var(--action-bg)] bg-[var(--action-bg)] text-[var(--action-fg)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
                          }`}
                        >
                          {bucket.currency}
                        </button>
                      );
                    })}
                  </div>
                </Collapsible>

                <div
                  key={`${breakdownView}:${breakdownCurrency}`}
                  role="tabpanel"
                  className={
                    breakdownDirection === 'right'
                      ? 'animate-view-from-right'
                      : breakdownDirection === 'left'
                        ? 'animate-view-from-left'
                        : undefined
                  }
                >
                  {breakdownView === 'CATEGORY' && (
                    <div className="space-y-3">
                      {breakdown.categories.length === 0 ? (
                        <p className="py-2 text-center text-xs font-medium text-[var(--fg-muted)]">
                          Sin gastos en {breakdownCurrency}
                        </p>
                      ) : (
                        breakdown.categories.map((cat) => (
                          <div key={cat.id} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="flex min-w-0 items-center gap-2 font-semibold text-[var(--fg-primary)]">
                                <CategoryIcon
                                  name={cat.icon}
                                  className="h-3.5 w-3.5 shrink-0 text-[var(--fg-muted)]"
                                />
                                <span className="truncate">{cat.name}</span>
                              </span>
                              <span className="shrink-0 font-bold text-[var(--fg-primary)] tabular-nums">
                                {formatMoney(cat.amountMinor, breakdownCurrency)}{' '}
                                <span className="font-medium text-[var(--fg-muted)]">
                                  ({cat.percent.toFixed(0)}%)
                                </span>
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                              <div
                                className="h-full rounded-full bg-[var(--action-bg)]"
                                style={{ width: `${Math.max(2, cat.percent)}%` }}
                              />
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {breakdownView === 'PAYMENT' && (
                    <div className="space-y-3">
                      {breakdown.paymentMethods.length === 0 ? (
                        <p className="py-2 text-center text-xs font-medium text-[var(--fg-muted)]">
                          Sin gastos en {breakdownCurrency}
                        </p>
                      ) : (
                        breakdown.paymentMethods.map((pm) => (
                          <div key={pm.id} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="min-w-0 truncate font-semibold text-[var(--fg-primary)]">
                                {pm.label}
                              </span>
                              <span className="shrink-0 font-bold text-[var(--fg-primary)] tabular-nums">
                                {formatMoney(pm.amountMinor, breakdownCurrency)}{' '}
                                <span className="font-medium text-[var(--fg-muted)]">
                                  ({pm.percent.toFixed(0)}%)
                                </span>
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                              <div
                                className="h-full rounded-full bg-[var(--action-bg)]"
                                style={{ width: `${Math.max(2, pm.percent)}%` }}
                              />
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {breakdownView === 'CURRENCY' && (
                    <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                      {breakdown.currencies.map((curr) => (
                        <div
                          key={curr.code}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="font-extrabold text-[var(--fg-primary)]">
                              {curr.code}
                            </span>
                            <span className="font-medium text-[var(--fg-muted)] tabular-nums">
                              {curr.expenseCount}{' '}
                              {curr.expenseCount === 1 ? 'gasto' : 'gastos'}
                            </span>
                          </div>
                          <span className="shrink-0 font-bold text-[var(--fg-primary)] tabular-nums">
                            {formatMoney(curr.originalTotalMinor, curr.code)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </Collapsible>
          </section>
        )}
      </div>
      {/* Sheet rápido de confirmación de pago (Pagar / Recibido / Marcar) */}
      <BottomSheet
        ref={settleSheetRef}
        open={settlingAction !== null}
        onClose={handleCloseSettleSheet}
        title={
          settlingAction
            ? settlingAction.mode === 'PAY'
              ? `Pagar a ${getParticipantName(settlingAction.transfer.toParticipantId)}`
              : settlingAction.mode === 'RECEIVE'
                ? `Cobro de ${getParticipantName(settlingAction.transfer.fromParticipantId)}`
                : 'Registrar pago'
            : 'Registrar pago'
        }
        footer={
          settlingAction ? (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={handleConfirmQuickSettle}
                disabled={isClosingSettleSheet}
                className="pressable flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--action-bg)] px-4 text-sm font-bold text-[var(--action-fg)] transition-colors duration-200 disabled:opacity-50"
              >
                {isClosingSettleSheet && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>
                  {isClosingSettleSheet
                    ? 'Registrando…'
                    : settlingAction.mode === 'PAY'
                      ? 'Ya transferí · Marcar como pagado'
                      : settlingAction.mode === 'RECEIVE'
                        ? 'Confirmar que recibí este pago'
                        : 'Marcar como pagado'}
                </span>
              </button>
              <button
                type="button"
                disabled={isClosingSettleSheet}
                onClick={() => {
                  const transfer = settlingAction.transfer;
                  pendingQuickSettleRef.current = null;
                  setSettlingAction(null);
                  onMarkAsPaid(transfer);
                }}
                className="pressable flex min-h-[44px] w-full items-center justify-center rounded-xl text-xs font-semibold text-[var(--fg-secondary)] transition-colors hover:text-[var(--fg-primary)] disabled:opacity-40"
              >
                {settlingAction.mode === 'PAY'
                  ? 'Pagar otro monto'
                  : 'Registrar otro monto'}
              </button>
            </div>
          ) : undefined
        }
      >
        <fieldset
          disabled={isClosingSettleSheet}
          className={`min-w-0 border-0 p-0 m-0 transition-opacity duration-150 ${
            isClosingSettleSheet ? 'pointer-events-none opacity-65' : ''
          }`}
        >
          {settlingAction &&
          (() => {
            const { transfer, mode } = settlingAction;
            const fromName = getParticipantName(transfer.fromParticipantId);
            const toName = getParticipantName(transfer.toParticipantId);

            if (mode !== 'PAY') {
              return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                    <div className="min-w-0 flex-1 space-y-1">
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-[var(--fg-muted)]">
                        De
                      </span>
                      <div className="flex min-w-0 items-center gap-2">
                        <ParticipantAvatar
                          name={fromName}
                          id={transfer.fromParticipantId}
                          size="sm"
                        />
                        <span className="truncate text-sm font-bold text-[var(--fg-primary)]">
                          {fromName}
                        </span>
                      </div>
                    </div>

                    <span
                      aria-hidden="true"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-sm font-bold text-[var(--fg-secondary)]"
                    >
                      →
                    </span>

                    <div className="min-w-0 flex-1 space-y-1 text-right">
                      <span className="block text-[11px] font-bold uppercase tracking-wide text-[var(--fg-muted)]">
                        Para
                      </span>
                      <div className="flex min-w-0 items-center justify-end gap-2">
                        <span className="truncate text-sm font-bold text-[var(--fg-primary)]">
                          {toName}
                        </span>
                        <ParticipantAvatar
                          name={toName}
                          id={transfer.toParticipantId}
                          size="sm"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 text-center">
                    <p className="text-xs font-bold text-[var(--fg-secondary)]">
                      {mode === 'RECEIVE' ? 'Monto recibido' : 'Monto del pago'}
                    </p>
                    <p className="mt-0.5 truncate text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--fg-primary)] tabular-nums">
                      {formatMoney(transfer.amountMinor, transfer.currency)}
                    </p>
                  </div>
                </div>
              );
            }

            const toParticipant = participantById.get(transfer.toParticipantId);
            const arsAlias = toParticipant?.paymentAlias?.trim() || '';
            const usdAlias = toParticipant?.paymentAliasUsd?.trim() || '';
            const hasBothAliases = Boolean(arsAlias && usdAlias);
            const isUsd = transfer.currency === 'USD';
            const selectedAlias = isUsd ? usdAlias || arsAlias : arsAlias || usdAlias;
            const selectedIsUsd = isUsd ? Boolean(usdAlias) : !arsAlias && Boolean(usdAlias);
            const aliasLabel = hasBothAliases
              ? selectedIsUsd
                ? 'Alias en USD'
                : 'Alias'
              : selectedIsUsd
                ? 'Alias en USD'
                : 'Alias';

            return (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[var(--fg-secondary)]">
                      Monto a transferir
                    </p>
                    <p className="mt-0.5 min-w-0 truncate text-xl sm:text-3xl font-extrabold tracking-tight text-[var(--fg-primary)] tabular-nums">
                      {formatMoney(transfer.amountMinor, transfer.currency)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyAmount(transfer.amountMinor)}
                    className="pressable inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--fg-primary)]"
                  >
                    <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Copiar monto</span>
                  </button>
                </div>

                {selectedAlias ? (
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[var(--fg-secondary)]">
                        {aliasLabel}
                      </p>
                      <p className="mt-0.5 truncate text-base font-extrabold text-[var(--fg-primary)]">
                        {selectedAlias}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyAlias(selectedAlias)}
                      className="pressable inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--fg-primary)]"
                    >
                      <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Copiar alias</span>
                    </button>
                  </div>
                ) : (
                  <p className="px-1 text-center text-xs font-medium text-[var(--fg-muted)]">
                    {toName} todavía no cargó su alias en Mi perfil
                  </p>
                )}
              </div>
            );
          })()}
        </fieldset>
      </BottomSheet>
    </div>
  );
}
