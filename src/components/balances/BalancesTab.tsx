import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronDown,
  Copy,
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
import { BottomSheet } from '../ui/BottomSheet';
import { CategoryIcon } from '../ui/CategoryIcon';
import { Collapsible } from '../ui/Collapsible';
import { ParticipantAvatar } from '../ui/ParticipantAvatar';

export interface BalancesTabProps {
  group: Group;
  movements: Movement[];
  myParticipantId: string | null;
  onMarkAsPaid: (transfer: SuggestedTransfer) => void;
  onToast: (message: string) => void;
  onOpenExpenses?: () => void;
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
  onMarkAsPaid,
  onToast,
  onOpenExpenses,
  onSelectMovement,
}: BalancesTabProps) {
  const [scope, setScope] = useState<'MINE' | 'GROUP'>(myParticipantId ? 'MINE' : 'GROUP');
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode | 'ALL'>('ALL');

  const effectiveScope: 'MINE' | 'GROUP' = myParticipantId ? scope : 'GROUP';

  // Fila expandida en Balances del grupo
  const [expandedParticipantKey, setExpandedParticipantKey] = useState<string | null>(null);

  // Sheet rápido de pago para transferencias salientes
  const [payingTransfer, setPayingTransfer] = useState<SuggestedTransfer | null>(null);

  // Desglose visual discreto y colapsable
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [breakdownView, setBreakdownView] = useState<BreakdownView>('CATEGORY');
  const [breakdownDirection, setBreakdownDirection] = useState<'left' | 'right' | null>(null);
  const [breakdownCurrencyState, setBreakdownCurrencyState] = useState<CurrencyCode | null>(null);

  const breakdownIndex = BREAKDOWN_TABS.findIndex((t) => t.id === breakdownView);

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
        const dateCmp = b.date.localeCompare(a.date);
        if (dateCmp !== 0) return dateCmp;
        return b.createdAt.localeCompare(a.createdAt);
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

  const recentMovements = useMemo(() => activeMovements.slice(0, 3), [activeMovements]);

  const hasMultipleBuckets = settlement.buckets.length > 1;
  const effectiveSelectedCurrency: CurrencyCode | 'ALL' =
    selectedCurrency !== 'ALL' &&
    settlement.buckets.some((b) => b.currency === selectedCurrency)
      ? selectedCurrency
      : 'ALL';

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

  // Estadísticas para el desglose visual (solo gastos activos, estrictamente por moneda sin fusionar)
  const breakdown = useMemo(() => {
    const visibleCurrencies = new Set(visibleBuckets.map((b) => b.currency));
    const activeExpenses = movements.filter(
      (m): m is ExpenseMovement =>
        m.deletedAt == null &&
        m.type === 'EXPENSE' &&
        (visibleCurrencies.size === 0 || visibleCurrencies.has(m.originalCurrency))
    );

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
  }, [movements, categoryById, group.paymentMethods, visibleBuckets, breakdownCurrency]);

  const ambiguousDollarCurrencies = useMemo(() => {
    const allList = visibleBuckets.map((b) => b.currency);
    const result = new Set<CurrencyCode>();
    if (allList.length <= 1) return result;

    const symbolByCurrency = new Map<CurrencyCode, string>();
    for (const currency of allList) {
      const formatted = formatMoney(0, currency);
      if (currency === 'USD' && formatted.includes('US$')) continue;
      symbolByCurrency.set(currency, formatted.replace(/[\d.,\s-]/g, ''));
    }

    for (const [currency, symbol] of symbolByCurrency.entries()) {
      for (const other of allList) {
        if (other === currency) continue;
        const otherSymbol = formatMoney(0, other).replace(/[\d.,\s-]/g, '');
        if (otherSymbol === symbol) {
          result.add(currency);
          break;
        }
      }
    }
    return result;
  }, [visibleBuckets]);

  const sortedBalancesByCurrency = useMemo(() => {
    const map = new Map<CurrencyCode, CurrencySettlementBucket['balances']>();
    for (const bucket of settlement.buckets) {
      map.set(
        bucket.currency,
        [...bucket.balances].sort((a, b) => b.netBalanceMinor - a.netBalanceMinor)
      );
    }
    return map;
  }, [settlement.buckets]);

  const orderedGroupTransfers = useMemo(() => {
    return visibleBuckets.flatMap((b) => b.transfers);
  }, [visibleBuckets]);

  const { myOutgoing, myIncoming, myTotalPending, otherCount } = useMemo(() => {
    const isMine = (t: SuggestedTransfer) =>
      myParticipantId != null &&
      (t.fromParticipantId === myParticipantId || t.toParticipantId === myParticipantId);

    const allTransfers = visibleBuckets.flatMap((b) => b.transfers);
    const myAll = allTransfers.filter(isMine);

    return {
      myOutgoing: myAll.filter((t) => t.fromParticipantId === myParticipantId),
      myIncoming: myAll.filter((t) => t.toParticipantId === myParticipantId),
      myTotalPending: myAll.length,
      otherCount: allTransfers.length - myAll.length,
    };
  }, [visibleBuckets, myParticipantId]);

  const hasAmbiguousDollarSymbol = (currency: CurrencyCode) =>
    ambiguousDollarCurrencies.has(currency);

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
      if (isPaying) {
        setPayingTransfer(transfer);
      } else {
        onMarkAsPaid(transfer);
      }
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
            <div className="mt-0.5 flex flex-col">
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
              <span className="inline-flex items-center rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-[var(--fg-primary)] ring-1 ring-[var(--border-subtle)]">
                {currency}
              </span>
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

    return (
      <div
        className={`flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border p-3.5 sm:p-4 ${cardSurface}`}
      >
        <div className="min-w-0">
          <p className={`text-xs font-extrabold ${titleColor}`}>
            {isOwe ? 'Debés' : 'Te deben'}
          </p>
          <div className={isSingle ? 'mt-1' : 'mt-1.5 space-y-1'}>
            {entries.map((entry) => {
              const isZero = entry.totalMinor === 0;
              const showCode = hasAmbiguousDollarSymbol(entry.currency);
              return (
                <div key={entry.currency} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-x-1.5">
                    <p
                      className={`truncate leading-tight tracking-[-0.025em] tabular-nums ${
                        isSingle
                          ? 'text-[20px] sm:text-[26px]'
                          : 'text-[17px] sm:text-[21px]'
                      } ${isZero ? 'font-bold text-[var(--fg-muted)]/60' : `font-extrabold ${activeAmountColor}`}`}
                    >
                      {formatMoney(entry.totalMinor, entry.currency)}
                    </p>
                    {showCode && (
                      <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-wide text-[var(--fg-muted)]">
                        {entry.currency}
                      </span>
                    )}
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

    if (onSelectMovement) {
      return (
        <button
          key={movement.id}
          type="button"
          onClick={() => onSelectMovement(movement)}
          className="pressable hover-surface flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left"
        >
          {rowContent}
        </button>
      );
    }

    return (
      <div
        key={movement.id}
        className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-3"
      >
        {rowContent}
      </div>
    );
  };

  const renderTopHeader = () => {
    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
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
                onClick={() => setScope('MINE')}
                aria-pressed={effectiveScope === 'MINE'}
                className={`pressable relative z-10 min-h-[44px] whitespace-nowrap rounded-full px-3.5 text-xs font-bold transition-colors duration-150 ${
                  effectiveScope === 'MINE'
                    ? 'text-[var(--fg-primary)]'
                    : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
                }`}
              >
                Lo mío
              </button>
              <button
                type="button"
                onClick={() => setScope('GROUP')}
                aria-pressed={effectiveScope === 'GROUP'}
                className={`pressable relative z-10 min-h-[44px] whitespace-nowrap rounded-full px-3.5 text-xs font-bold transition-colors duration-150 ${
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
        </div>

        {hasMultipleBuckets && (
          <div
            role="group"
            aria-label="Filtrar por moneda"
            className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
          >
            <button
              type="button"
              onClick={() => setSelectedCurrency('ALL')}
              aria-pressed={effectiveSelectedCurrency === 'ALL'}
              className={`pressable min-h-[44px] shrink-0 rounded-full border px-4 text-xs font-bold transition-colors ${
                effectiveSelectedCurrency === 'ALL'
                  ? 'border-[var(--action-bg)] bg-[var(--action-bg)] text-[var(--action-fg)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
              }`}
            >
              Todas
            </button>
            {settlement.buckets.map((bucket) => {
              const isSelected = effectiveSelectedCurrency === bucket.currency;
              return (
                <button
                  key={bucket.currency}
                  type="button"
                  onClick={() => setSelectedCurrency(bucket.currency)}
                  aria-pressed={isSelected}
                  className={`pressable min-h-[44px] shrink-0 rounded-full border px-4 text-xs font-bold transition-colors ${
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

        {myTotalPending === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-6 text-center">
            <p className="text-sm font-extrabold text-[var(--later-fg)]">
              Estás al día en este grupo
            </p>
            <p className="mt-1 text-xs font-medium text-[var(--fg-muted)]">
              No tenés pagos ni cobros pendientes.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {myOutgoing.length > 0 && (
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
            )}
            {myIncoming.length > 0 && (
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
            )}
          </div>
        )}

        {otherCount > 0 && (
          <div className="pt-0.5 text-center">
            <button
              type="button"
              onClick={() => setScope('GROUP')}
              className="pressable inline-flex min-h-[44px] items-center rounded-xl px-3 text-xs font-bold text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
            >
              Ver también los pagos del resto del grupo →
            </button>
          </div>
        )}
      </section>
    );
  };

  const renderMineDashboard = (buckets: CurrencySettlementBucket[]) => {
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
    );
  };

  const renderGroupDashboard = (buckets: CurrencySettlementBucket[]) => {
    const totalGroupTransfers = orderedGroupTransfers.length;

    return (
      <div className="space-y-5">
        {/* 1. Tarjeta compacta de Total del grupo */}
        <section
          aria-label="Total del grupo"
          className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5"
        >
          <div className="min-w-0">
            <p className="text-xs font-bold text-[var(--fg-secondary)]">Total del grupo</p>
            <p className="mt-0.5 text-[11px] font-medium text-[var(--fg-muted)] tabular-nums">
              {group.participants.length}{' '}
              {group.participants.length === 1 ? 'integrante' : 'integrantes'} ·{' '}
              {activeMovements.length}{' '}
              {activeMovements.length === 1 ? 'movimiento' : 'movimientos'}
            </p>
          </div>
          <div className="shrink-0 space-y-1 text-right tabular-nums">
            {buckets.map((bucket) => (
              <div key={bucket.currency}>
                <div className="flex items-baseline justify-end gap-1.5">
                  <p className="shrink-0 whitespace-nowrap text-lg sm:text-xl font-extrabold tracking-tight text-[var(--fg-primary)] tabular-nums">
                    {formatMoney(bucket.totalExpensesMinor, bucket.currency)}
                  </p>
                  {hasAmbiguousDollarSymbol(bucket.currency) && (
                    <span className="text-[10px] font-extrabold tracking-wide text-[var(--fg-secondary)]">
                      {bucket.currency}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Balances del grupo ordenados por moneda */}
        <section className="space-y-3" aria-label="Balances del grupo">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-base font-extrabold tracking-tight text-[var(--fg-primary)]">
              Balances del grupo
            </h3>
            <span className="text-xs font-medium text-[var(--fg-muted)] tabular-nums">
              {group.participants.length}{' '}
              {group.participants.length === 1 ? 'persona' : 'personas'}
            </span>
          </div>

          <div className="space-y-3">
            {buckets.map((bucket) => {
              const sortedBalances =
                sortedBalancesByCurrency.get(bucket.currency) ?? bucket.balances;

              return (
                <div
                  key={bucket.currency}
                  className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                >
                  {hasMultipleVisibleBuckets && (
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 px-4 py-2">
                      <span className="inline-flex items-center rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-[var(--fg-primary)] ring-1 ring-[var(--border-subtle)]">
                        {bucket.currency}
                      </span>
                      <span className="text-[11px] font-semibold text-[var(--fg-secondary)] tabular-nums">
                        Total: {formatMoney(bucket.totalExpensesMinor, bucket.currency)}
                      </span>
                    </div>
                  )}

                  <div className="divide-y divide-[var(--border-subtle)]">
                    {sortedBalances.map((row) => {
                      const isMe = row.participantId === myParticipantId;
                      const name = getParticipantName(row.participantId);
                      const rowKey = `${bucket.currency}:${row.participantId}`;
                      const isExpanded = expandedParticipantKey === rowKey;
                      const statusText =
                        row.netBalanceMinor > 0
                          ? 'Le deben'
                          : row.netBalanceMinor < 0
                            ? 'Debe'
                            : 'Al día';

                      return (
                        <div
                          key={row.participantId}
                          className={isMe ? 'bg-[var(--bg-subtle)]' : ''}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedParticipantKey((prev) =>
                                prev === rowKey ? null : rowKey
                              )
                            }
                            aria-expanded={isExpanded}
                            className="pressable hover-surface flex min-h-[44px] w-full items-center justify-between gap-3 px-4 py-3 text-left"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <ParticipantAvatar name={name} id={row.participantId} size="md" />
                              <p className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-[var(--fg-primary)]">
                                <span className="truncate">{name}</span>
                                {isMe && (
                                  <span className="shrink-0 rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--fg-secondary)]">
                                    Vos
                                  </span>
                                )}
                              </p>
                            </div>
                            <div className="shrink-0 text-right tabular-nums">
                              <p
                                className={`text-[11px] font-bold ${
                                  row.netBalanceMinor > 0
                                    ? 'text-[var(--later-fg)]'
                                    : row.netBalanceMinor < 0
                                      ? 'text-[var(--now-fg)]'
                                      : 'text-[var(--fg-muted)]'
                                }`}
                              >
                                {statusText}
                              </p>
                              <p
                                className={`shrink-0 whitespace-nowrap text-sm sm:text-base font-extrabold tracking-tight tabular-nums ${
                                  row.netBalanceMinor > 0
                                    ? 'text-[var(--later-fg)]'
                                    : row.netBalanceMinor < 0
                                      ? 'text-[var(--now-fg)]'
                                      : 'text-[var(--fg-secondary)]'
                                }`}
                              >
                                {formatSignedMoney(row.netBalanceMinor, bucket.currency)}
                              </p>
                            </div>
                          </button>
                          <Collapsible open={isExpanded}>
                            <div className="border-t border-[var(--border-subtle)]/60 px-4 py-2 text-xs font-medium text-[var(--fg-secondary)] tabular-nums">
                              Puso {formatMoney(row.totalPaidMinor, bucket.currency)} · Consumió{' '}
                              {formatMoney(row.totalConsumedMinor, bucket.currency)}
                            </div>
                          </Collapsible>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 3. Todos los pagos del grupo unificados */}
        <section className="space-y-3" aria-label="Todos los pagos del grupo">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-extrabold tracking-tight text-[var(--fg-primary)]">
              Todos los pagos del grupo
            </h3>
            <span className="text-xs font-medium text-[var(--fg-muted)] tabular-nums">
              {totalGroupTransfers === 0
                ? 'Al día'
                : `${totalGroupTransfers} ${totalGroupTransfers === 1 ? 'pago' : 'pagos'}`}
            </span>
          </div>

          {orderedGroupTransfers.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-5 text-center">
              <p className="text-sm font-bold text-[var(--later-fg)]">Todo saldado</p>
              <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                No quedan transferencias pendientes.
              </p>
            </div>
          ) : hasMultipleVisibleBuckets ? (
            <div className="space-y-3">
              {buckets
                .filter((bucket) => bucket.transfers.length > 0)
                .map((bucket) => (
                  <div
                    key={bucket.currency}
                    className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 px-4 py-2">
                      <span className="inline-flex items-center rounded-md bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-[var(--fg-primary)] ring-1 ring-[var(--border-subtle)]">
                        {bucket.currency}
                      </span>
                      <span className="text-[11px] font-semibold text-[var(--fg-secondary)] tabular-nums">
                        {bucket.transfers.length}{' '}
                        {bucket.transfers.length === 1 ? 'pago' : 'pagos'}
                      </span>
                    </div>
                    {renderTransferList(
                      bucket.transfers,
                      'No quedan transferencias pendientes.'
                    )}
                  </div>
                ))}
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              {renderTransferList(
                orderedGroupTransfers,
                'No quedan transferencias pendientes.'
              )}
            </div>
          )}
        </section>
      </div>
    );
  };

  return (
    <div className="space-y-5 pb-6 lg:pb-0">
      {/* Selector superior limpio: Lo mío | Del grupo + controles de vista */}
      {renderTopHeader()}

      <div
        key={effectiveScope}
        className={`${
          effectiveScope === 'MINE' ? 'animate-view-from-left' : 'animate-view-from-right'
        } space-y-5`}
      >
        {/* Dashboard unificado */}
        {effectiveScope === 'MINE'
          ? renderMineDashboard(visibleBuckets)
          : renderGroupDashboard(visibleBuckets)}

        {/* Últimos movimientos (en vista Lo mío; oculto en desktop porque Movimientos vive al lado) */}
        {effectiveScope === 'MINE' && recentMovements.length > 0 && (
          <section
            aria-label="Últimos movimientos"
            className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:hidden"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
              <h3 className="text-sm font-extrabold tracking-tight text-[var(--fg-primary)]">
                Últimos movimientos
              </h3>
              {onOpenExpenses && (
                <button
                  type="button"
                  onClick={onOpenExpenses}
                  className="pressable min-h-[44px] -my-2 -mr-2 rounded-xl px-2.5 text-xs font-bold text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
                >
                  Ver todos ({activeMovements.length}) →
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
                }
                setBreakdownOpen((prev) => !prev);
              }}
              aria-expanded={breakdownOpen}
              className="pressable hover-surface flex min-h-[52px] w-full items-center justify-between gap-2 px-4 py-3 text-left"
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
                          onClick={() => setBreakdownCurrencyState(bucket.currency)}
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
                  key={breakdownView}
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
      {/* Sheet rápido de pago */}
      <BottomSheet
        open={payingTransfer !== null}
        onClose={() => setPayingTransfer(null)}
        title={
          payingTransfer
            ? `Pagar a ${getParticipantName(payingTransfer.toParticipantId)}`
            : 'Pagar'
        }
        footer={
          payingTransfer ? (
            <button
              type="button"
              onClick={() => {
                const transfer = payingTransfer;
                setPayingTransfer(null);
                onMarkAsPaid(transfer);
              }}
              className="pressable min-h-[50px] w-full rounded-2xl bg-[var(--action-bg)] text-sm font-bold text-[var(--action-fg)]"
            >
              Ya transferí · Marcar como pagado
            </button>
          ) : undefined
        }
      >
        {payingTransfer && (() => {
          const toParticipant = participantById.get(payingTransfer.toParticipantId);
          const toName = getParticipantName(payingTransfer.toParticipantId);
          const arsAlias = toParticipant?.paymentAlias?.trim() || '';
          const usdAlias = toParticipant?.paymentAliasUsd?.trim() || '';
          const hasBothAliases = Boolean(arsAlias && usdAlias);
          const isUsd = payingTransfer.currency === 'USD';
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
                    {formatMoney(payingTransfer.amountMinor, payingTransfer.currency)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyAmount(payingTransfer.amountMinor)}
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
      </BottomSheet>
    </div>
  );
}
