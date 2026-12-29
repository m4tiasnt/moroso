import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ChevronDown,
  Paperclip,
  Plus,
  Search,
  SlidersHorizontal,
  Wallet,
  X,
} from 'lucide-react';
import { formatMoney } from '../../engine/money';
import { formatShortDate } from '../../lib/format';
import type {
  Group,
  Movement,
} from '../../types/domain';
import { Collapsible } from '../ui/Collapsible';
import { ParticipantAvatar } from '../ui/ParticipantAvatar';

export interface ExpensesTabProps {
  group: Group;
  movements: Movement[];
  myParticipantId: string | null;
  highlightedMovementIds?: Set<string>;
  requestedParticipantFilter?: { participantId: string; nonce: number } | null;
  onSelectMovement: (movement: Movement) => void;
  onQuickAdd: () => void;
}

function getMovementPaymentMethodIds(movement: Movement): string[] {
  if (movement.type === 'EXPENSE') {
    return Array.from(new Set(movement.payers.map((p) => p.paymentMethodId)));
  }
  if (movement.paymentMethodId) {
    return [movement.paymentMethodId];
  }
  return [];
}

function getMovementParticipantIds(movement: Movement): Set<string> {
  const ids = new Set<string>();
  if (movement.type === 'EXPENSE') {
    for (const p of movement.payers) ids.add(p.participantId);
    for (const b of movement.beneficiaries) ids.add(b.participantId);
  } else if (movement.type === 'TRANSFER') {
    ids.add(movement.fromParticipantId);
    ids.add(movement.toParticipantId);
  } else {
    ids.add(movement.receivedByParticipantId);
    for (const b of movement.beneficiaries) ids.add(b.participantId);
  }
  return ids;
}

function formatPayersPhrase(names: string[]): string {
  const unique = Array.from(new Set(names));
  if (unique.length === 0) return 'Pagó alguien';
  if (unique.length === 1) return `Pagó ${unique[0]}`;
  if (unique.length === 2) return `Pagaron ${unique[0]} y ${unique[1]}`;
  return `Pagaron ${unique[0]}, ${unique[1]} +${unique.length - 2}`;
}

export function ExpensesTab({
  group,
  movements,
  myParticipantId,
  highlightedMovementIds,
  requestedParticipantFilter,
  onSelectMovement,
  onQuickAdd,
}: ExpensesTabProps) {
  const [search, setSearch] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [participantFilter, setParticipantFilter] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [currencyFilter, setCurrencyFilter] = useState<string>('');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>('');

  useEffect(() => {
    setSearch('');
    setFiltersOpen(false);
    setParticipantFilter('');
    setCategoryFilter('');
    setCurrencyFilter('');
    setPaymentMethodFilter('');
  }, [group.id]);

  useEffect(() => {
    if (requestedParticipantFilter) {
      setParticipantFilter(requestedParticipantFilter.participantId);
    }
  }, [requestedParticipantFilter]);

  const participantMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of group.participants) {
      map.set(p.id, p.name);
    }
    return map;
  }, [group.participants]);

  const distinctCurrencies = useMemo(() => {
    const set = new Set<string>();
    for (const m of movements) {
      set.add(m.originalCurrency);
    }
    return Array.from(set).sort();
  }, [movements]);

  const secondaryFilterCount =
    (participantFilter !== '' ? 1 : 0) +
    (categoryFilter !== '' ? 1 : 0) +
    (currencyFilter !== '' ? 1 : 0) +
    (paymentMethodFilter !== '' ? 1 : 0);

  const hasActiveFilters =
    search.trim().length > 0 ||
    secondaryFilterCount > 0;

  const clearSecondaryFilters = () => {
    setParticipantFilter('');
    setCategoryFilter('');
    setCurrencyFilter('');
    setPaymentMethodFilter('');
  };

  const clearFilters = () => {
    setSearch('');
    clearSecondaryFilters();
  };

  const filteredMovements = useMemo(() => {
    const query = search.trim().toLowerCase();

    return movements.filter((movement) => {
      let cachedParticipantIds: Set<string> | null = null;
      const getIds = () => {
        if (!cachedParticipantIds) {
          cachedParticipantIds = getMovementParticipantIds(movement);
        }
        return cachedParticipantIds;
      };

      if (participantFilter && !getIds().has(participantFilter)) {
        return false;
      }

      if (categoryFilter) {
        if (movement.type === 'TRANSFER') return false;
        if (movement.categoryId !== categoryFilter) return false;
      }

      if (currencyFilter && movement.originalCurrency !== currencyFilter) {
        return false;
      }

      if (paymentMethodFilter) {
        const methodIds = getMovementPaymentMethodIds(movement);
        if (!methodIds.includes(paymentMethodFilter)) return false;
      }

      if (query) {
        const inTitle = movement.title.toLowerCase().includes(query);
        const inNotes = (movement.notes ?? '').toLowerCase().includes(query);
        let inParticipants = false;
        if (!inTitle && !inNotes) {
          for (const id of getIds()) {
            const name = participantMap.get(id) ?? '';
            if (name.toLowerCase().includes(query)) {
              inParticipants = true;
              break;
            }
          }
        }
        if (!inTitle && !inNotes && !inParticipants) return false;
      }

      return true;
    });
  }, [
    movements,
    search,
    participantFilter,
    categoryFilter,
    currencyFilter,
    paymentMethodFilter,
    participantMap,
  ]);

  const groupedByDate = useMemo(() => {
    const byDate = new Map<string, Movement[]>();
    for (const movement of filteredMovements) {
      const existing = byDate.get(movement.date);
      if (existing) {
        existing.push(movement);
      } else {
        byDate.set(movement.date, [movement]);
      }
    }
    return Array.from(byDate.entries()).map(([date, items]) => ({ date, items }));
  }, [filteredMovements]);

  const getParticipantName = (id: string) => participantMap.get(id) ?? 'Participante';

  if (movements.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-14 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--fg-secondary)]">
          <Wallet className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="mt-4 text-base font-bold tracking-tight text-[var(--fg-primary)]">
          Todavía no hay movimientos
        </p>
        <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-[var(--fg-secondary)]">
          Cargá el primer gasto del viaje o de la casa para empezar a llevar las cuentas al día.
        </p>
        <button
          type="button"
          onClick={onQuickAdd}
          className="pressable mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[var(--action-bg)] px-5 text-sm font-bold text-[var(--action-fg)]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Cargar primer gasto
        </button>
      </div>
    );
  }

  const selectClassName =
    'min-h-[44px] w-full appearance-none rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 pr-9 text-base sm:text-sm font-medium text-[var(--fg-primary)] focus:outline-none focus-visible:border-[var(--fg-primary)] focus-visible:ring-2 focus-visible:ring-[var(--fg-primary)]/15';

  const filtersButton = (
    <button
      type="button"
      onClick={() => setFiltersOpen((prev) => !prev)}
      aria-expanded={filtersOpen}
      aria-controls="expenses-advanced-filters"
      className={`pressable inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-2xl border px-3.5 text-sm font-semibold whitespace-nowrap ${
        filtersOpen || secondaryFilterCount > 0
          ? 'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--fg-primary)]'
          : 'hover-receive-btn border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-secondary)]'
      }`}
    >
      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
      <span>Filtros</span>
      {secondaryFilterCount > 0 && (
        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--action-bg)] px-1.5 text-[11px] font-bold text-[var(--action-fg)] tabular-nums">
          {secondaryFilterCount}
        </span>
      )}
    </button>
  );

  return (
    <div key="expenses-list" className="animate-view-in space-y-3">
      {/* Clean search bar with inline Filtros button + collapsible advanced filters */}
      <div>
        <div className="flex items-center gap-2">
          <div className="relative flex min-w-0 flex-1 items-center">
            <Search
              className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--fg-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar gasto o persona"
              aria-label="Buscar movimientos"
              className={`min-h-[44px] w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-10 text-base sm:text-sm text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] ${
                search.length > 0 ? 'pr-11' : 'pr-3.5'
              }`}
            />
            {search.length > 0 && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Limpiar búsqueda"
                className="pressable absolute right-0 flex h-11 w-11 items-center justify-center rounded-2xl text-[var(--fg-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {filtersButton}
        </div>

        {/* Always-visible active filter chips (1-tap removable even when filtersOpen is false) */}
        {secondaryFilterCount > 0 && (
          <div
            className="mt-2.5 flex flex-wrap items-center gap-1.5"
            role="region"
            aria-label="Filtros activos"
          >
            {participantFilter !== '' && (
              <button
                type="button"
                onClick={() => setParticipantFilter('')}
                aria-label="Quitar filtro de persona"
                className="pressable inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--action-bg)] px-3.5 text-xs font-bold text-[var(--action-fg)]"
              >
                <span>
                  {participantFilter === myParticipantId
                    ? 'Solo tus movimientos'
                    : `Solo de ${getParticipantName(participantFilter)}`}
                </span>
                <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
            )}

            {categoryFilter !== '' && (
              <button
                type="button"
                onClick={() => setCategoryFilter('')}
                aria-label="Quitar filtro de categoría"
                className="pressable hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 text-xs font-semibold text-[var(--fg-primary)]"
              >
                <span>
                  {group.categories.find((c) => c.id === categoryFilter)?.name ?? 'Categoría'}
                </span>
                <X className="h-3.5 w-3.5 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
              </button>
            )}

            {paymentMethodFilter !== '' && (
              <button
                type="button"
                onClick={() => setPaymentMethodFilter('')}
                aria-label="Quitar filtro de medio de pago"
                className="pressable hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 text-xs font-semibold text-[var(--fg-primary)]"
              >
                <span>
                  {group.paymentMethods.find((pm) => pm.id === paymentMethodFilter)?.name ??
                    'Medio de pago'}
                </span>
                <X className="h-3.5 w-3.5 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
              </button>
            )}

            {currencyFilter !== '' && (
              <button
                type="button"
                onClick={() => setCurrencyFilter('')}
                aria-label="Quitar filtro de moneda"
                className="pressable hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 text-xs font-semibold text-[var(--fg-primary)]"
              >
                <span>Solo {currencyFilter}</span>
                <X className="h-3.5 w-3.5 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Collapsible advanced filters panel */}
        <Collapsible open={filtersOpen} id="expenses-advanced-filters">
          <div className="pt-3">
            <div className="space-y-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold tracking-wide text-[var(--fg-muted)] uppercase">
                  Filtros avanzados
                </span>
                {secondaryFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={clearSecondaryFilters}
                    className="pressable inline-flex min-h-[44px] items-center gap-1 rounded-lg px-3 text-xs font-semibold text-[var(--fg-secondary)]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Limpiar
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1.5">
                  <span className="block text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
                    Persona
                  </span>
                  <div className="relative">
                    <select
                      value={participantFilter}
                      onChange={(e) => setParticipantFilter(e.target.value)}
                      aria-label="Filtrar por participante"
                      className={selectClassName}
                    >
                      <option value="">Todas</option>
                      {group.participants.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]"
                      aria-hidden="true"
                    />
                  </div>
                </label>

                <label className="space-y-1.5">
                  <span className="block text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
                    Categoría
                  </span>
                  <div className="relative">
                    <select
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      aria-label="Filtrar por categoría"
                      className={selectClassName}
                    >
                      <option value="">Todas</option>
                      {group.categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]"
                      aria-hidden="true"
                    />
                  </div>
                </label>

                <label className="space-y-1.5">
                  <span className="block text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
                    Medio de pago
                  </span>
                  <div className="relative">
                    <select
                      value={paymentMethodFilter}
                      onChange={(e) => setPaymentMethodFilter(e.target.value)}
                      aria-label="Filtrar por medio de pago"
                      className={selectClassName}
                    >
                      <option value="">Todos</option>
                      {group.paymentMethods.map((pm) => (
                        <option key={pm.id} value={pm.id}>
                          {pm.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]"
                      aria-hidden="true"
                    />
                  </div>
                </label>

                {distinctCurrencies.length > 1 && (
                  <label className="space-y-1.5">
                    <span className="block text-[11px] font-bold uppercase tracking-[0.05em] text-[var(--fg-muted)]">
                      Moneda
                    </span>
                    <div className="relative">
                      <select
                        value={currencyFilter}
                        onChange={(e) => setCurrencyFilter(e.target.value)}
                        aria-label="Filtrar por moneda"
                        className={selectClassName}
                      >
                        <option value="">Todas</option>
                        {distinctCurrencies.map((code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]"
                        aria-hidden="true"
                      />
                    </div>
                  </label>
                )}
              </div>
            </div>
          </div>
        </Collapsible>
      </div>

      {/* Feed or no-results empty state */}
      {filteredMovements.length === 0 ? (
        <div
          key="expenses-no-results"
          className="animate-view-in flex flex-col items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-12 text-center"
        >
          <p className="text-sm font-bold text-[var(--fg-primary)]">
            No encontramos movimientos con esos filtros
          </p>
          <p className="mt-1 text-sm text-[var(--fg-secondary)]">
            Probá cambiar la búsqueda o quitar algún filtro.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="pressable hover-surface mt-4 min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-sm font-semibold text-[var(--fg-primary)]"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map((section) => (
            <section key={section.date} className="space-y-1.5">
              <h3 className="px-1 text-xs font-bold tracking-wide text-[var(--fg-muted)] uppercase">
                {formatShortDate(section.date)}
              </h3>

              <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                {section.items.map((movement) => {
                  let subtitle = '';
                  let primaryPayerId: string | null = null;
                  let primaryPayerName = '';
                  let attribution: string | null = null;

                  const creatorId =
                    movement.createdBy && movement.createdBy !== 'anonymous'
                      ? movement.createdBy
                      : null;
                  const creatorName = creatorId ? participantMap.get(creatorId) ?? null : null;
                  const creatorLabel =
                    creatorId && creatorName
                      ? creatorId === myParticipantId
                        ? 'vos'
                        : creatorName
                      : null;

                  if (movement.type === 'EXPENSE') {
                    const firstPayer = movement.payers[0];
                    if (firstPayer) {
                      primaryPayerId = firstPayer.participantId;
                      primaryPayerName = getParticipantName(firstPayer.participantId);
                    }
                    subtitle = formatPayersPhrase(
                      movement.payers.map((p) => getParticipantName(p.participantId))
                    );
                    if (
                      creatorLabel &&
                      (movement.payers.length !== 1 ||
                        movement.payers[0]?.participantId !== creatorId)
                    ) {
                      attribution = `Cargado por ${creatorLabel}`;
                    }
                  } else if (movement.type === 'TRANSFER') {
                    subtitle = `${getParticipantName(movement.fromParticipantId)} → ${getParticipantName(movement.toParticipantId)}`;
                    if (creatorLabel) {
                      attribution = `Marcado por ${creatorLabel}`;
                    }
                  } else {
                    subtitle = `Recibió ${getParticipantName(movement.receivedByParticipantId)}`;
                    if (creatorLabel && movement.receivedByParticipantId !== creatorId) {
                      attribution = `Cargado por ${creatorLabel}`;
                    }
                  }

                  return (
                    <button
                      key={movement.id}
                      type="button"
                      onClick={() => onSelectMovement(movement)}
                      className={`hover-surface flex min-h-[68px] w-full items-center gap-3 px-3.5 py-3 text-left transition-colors duration-150 active:bg-[var(--bg-subtle)] ${
                        highlightedMovementIds?.has(movement.id) ? 'animate-movement-new' : ''
                      }`}
                    >
                      {/* Leading avatar / tinted icon */}
                      {movement.type === 'EXPENSE' && primaryPayerId ? (
                        <ParticipantAvatar
                          name={primaryPayerName}
                          id={primaryPayerId}
                          size="md"
                        />
                      ) : movement.type === 'INCOME' ? (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--later-bg)] text-[var(--later-fg)]">
                          <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
                        </div>
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--fg-secondary)]">
                          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                        </div>
                      )}

                      {/* Center content */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-[var(--fg-primary)]">
                            {movement.title}
                          </p>
                          {movement.hasReceipt && (
                            <Paperclip
                              className="h-3.5 w-3.5 shrink-0 text-[var(--fg-muted)]"
                              aria-label="Tiene ticket adjunto"
                            />
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs font-medium text-[var(--fg-secondary)]">
                          {subtitle}
                          {attribution && (
                            <span className="text-[var(--fg-muted)]"> · {attribution}</span>
                          )}
                        </p>
                      </div>

                      {/* Right amount */}
                      <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                        <p
                          className={`whitespace-nowrap text-sm font-extrabold tabular-nums ${
                            movement.type === 'INCOME'
                              ? 'text-[var(--later-fg)]'
                              : 'text-[var(--fg-primary)]'
                          }`}
                        >
                          {movement.type === 'INCOME' ? '+' : ''}
                          {formatMoney(
                            movement.originalAmountMinor,
                            movement.originalCurrency
                          )}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
          {filteredMovements.length >= 5 && (
            <p className="pt-2 pb-1 text-center text-xs font-medium tabular-nums text-[var(--fg-muted)]">
              {filteredMovements.length} movimientos
            </p>
          )}
        </div>
      )}
    </div>
  );
}
