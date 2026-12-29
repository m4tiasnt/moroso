import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ImageOff,
  Loader2,
  Maximize2,
  Pencil,
  Receipt,
  Trash2,
  X,
} from 'lucide-react';
import { LIQUIDITY_LABELS } from '../../constants/defaults';
import {
  allocateMinorUnits,
  convertToBaseMinor,
  formatMoney,
} from '../../engine/money';
import { formatRatePairLabel } from '../../lib/exchangeRates';
import { formatShortDate } from '../../lib/format';
import { acquireScrollLock } from '../../lib/scrollLock';
import type {
  ExpenseMovement,
  Group,
  IncomeMovement,
  Movement,
  ReceiptDoc,
  SplitMode,
} from '../../types/domain';
import { BottomSheet } from '../ui/BottomSheet';
import { CategoryIcon } from '../ui/CategoryIcon';
import { Collapsible } from '../ui/Collapsible';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { LiquidityBadge } from '../ui/LiquidityDot';
import { ParticipantAvatar } from '../ui/ParticipantAvatar';

export interface MovementDetailSheetProps {
  movement: Movement | null;
  group: Group;
  myParticipantId?: string | null;
  onClose: () => void;
  onEditMovement: (movement: Movement) => void;
  onDeleteMovement: (movementId: string) => Promise<void>;
  onFetchReceipt: (movementId: string) => Promise<ReceiptDoc | null>;
  onToast: (message: string) => void;
}

const SPLIT_MODE_LABELS: Record<SplitMode, string> = {
  EQUAL: 'En partes iguales',
  EXACT: 'Montos exactos',
  PERCENT: 'Por porcentaje',
  SHARES: 'Por partes',
};

function getReceiptSrc(receipt: ReceiptDoc): string {
  if (receipt.dataBase64.startsWith('data:')) {
    return receipt.dataBase64;
  }
  return `data:${receipt.mimeType};base64,${receipt.dataBase64}`;
}

function computeSplitAllocations(
  movement: ExpenseMovement | IncomeMovement
): Record<string, number> {
  const { splitMode, beneficiaries, originalAmountMinor } = movement;
  if (beneficiaries.length === 0) return {};

  const weights = beneficiaries.map((b) => {
    if (splitMode === 'EQUAL') {
      return { participantId: b.participantId, weight: 1 };
    }
    if (splitMode === 'EXACT') {
      return { participantId: b.participantId, weight: b.amountMinor ?? 0 };
    }
    if (splitMode === 'PERCENT') {
      return { participantId: b.participantId, weight: b.percent ?? 0 };
    }
    return { participantId: b.participantId, weight: b.shares ?? 0 };
  });

  try {
    return allocateMinorUnits(originalAmountMinor, weights);
  } catch {
    return {};
  }
}

export function MovementDetailSheet({
  movement,
  group,
  myParticipantId = null,
  onClose,
  onEditMovement,
  onDeleteMovement,
  onFetchReceipt,
  onToast,
}: MovementDetailSheetProps) {
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptDoc | null>(null);
  const [receiptZoomed, setReceiptZoomed] = useState(false);
  const receiptRequestIdRef = useRef(0);

  const isZoomOpen = Boolean(receiptZoomed && receipt && movement);

  useEffect(() => {
    if (!isZoomOpen) return;
    const releaseScrollLock = acquireScrollLock();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setReceiptZoomed(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseScrollLock();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isZoomOpen]);

  useEffect(() => {
    receiptRequestIdRef.current += 1;
    setConfirmDeleteOpen(false);
    setDeleting(false);
    setReceiptOpen(false);
    setReceiptLoading(false);
    setReceiptError(null);
    setReceipt(null);
    setReceiptZoomed(false);
  }, [movement?.id]);

  const participantMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of group.participants) {
      map.set(p.id, p.name);
    }
    return map;
  }, [group.participants]);

  const paymentMethodMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const pm of group.paymentMethods) {
      map.set(pm.id, pm.name);
    }
    return map;
  }, [group.paymentMethods]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, { name: string; icon: string }>();
    for (const cat of group.categories) {
      map.set(cat.id, { name: cat.name, icon: cat.icon });
    }
    return map;
  }, [group.categories]);

  const splitAllocations = useMemo(() => {
    if (!movement || movement.type === 'TRANSFER') return {};
    return computeSplitAllocations(movement);
  }, [movement]);

  const getParticipantName = (id: string) => participantMap.get(id) ?? 'Participante';
  const getMethodName = (id: string | null | undefined) =>
    (id && paymentMethodMap.get(id)) || 'Otro medio';

  const handleLoadReceipt = async () => {
    if (!movement || receiptLoading) return;
    if (receipt) {
      setReceiptOpen((prev) => !prev);
      return;
    }

    const requestId = ++receiptRequestIdRef.current;
    setReceiptOpen(true);
    setReceiptLoading(true);
    setReceiptError(null);
    try {
      const doc = await onFetchReceipt(movement.id);
      if (receiptRequestIdRef.current !== requestId) return;
      if (!doc) {
        setReceiptError('No se encontró el ticket para este movimiento.');
      } else {
        setReceipt(doc);
      }
    } catch {
      if (receiptRequestIdRef.current !== requestId) return;
      setReceiptError('No pudimos cargar el ticket. Probá de nuevo.');
    } finally {
      if (receiptRequestIdRef.current === requestId) {
        setReceiptLoading(false);
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!movement) return;
    setDeleting(true);
    try {
      await onDeleteMovement(movement.id);
      setConfirmDeleteOpen(false);
      onClose();
      onToast('Movimiento eliminado');
    } catch {
      onToast('No se pudo eliminar el movimiento');
    } finally {
      setDeleting(false);
    }
  };

  const handleEdit = () => {
    if (!movement) return;
    onClose();
    onEditMovement(movement);
  };

  const typeLabel = !movement
    ? ''
    : movement.type === 'EXPENSE'
      ? 'Gasto'
      : movement.type === 'TRANSFER'
        ? 'Pago'
        : 'Ingreso';

  const category =
    movement && movement.type !== 'TRANSFER' && movement.categoryId
      ? categoryMap.get(movement.categoryId)
      : undefined;

  const isMultiCurrency =
    movement !== null && movement.originalCurrency !== group.baseCurrency;

  const referenceRate = useMemo(() => {
    if (!isMultiCurrency || !movement) return null;
    if (
      Number.isFinite(movement.exchangeRate) &&
      movement.exchangeRate > 0 &&
      movement.exchangeRate !== 1
    ) {
      return movement.exchangeRate;
    }
    const groupRate = group.exchangeRates[movement.originalCurrency];
    if (typeof groupRate === 'number' && Number.isFinite(groupRate) && groupRate > 0) {
      return groupRate;
    }
    return null;
  }, [isMultiCurrency, movement, group.exchangeRates]);

  const referenceBaseMinor = useMemo(() => {
    if (movement === null || referenceRate === null) return null;
    if (referenceRate === movement.exchangeRate) {
      return movement.baseAmountMinor;
    }
    try {
      return convertToBaseMinor(movement.originalAmountMinor, referenceRate);
    } catch {
      return null;
    }
  }, [movement, referenceRate]);

  const ratePairLabel = useMemo(() => {
    if (movement === null || referenceRate === null) return '';
    return formatRatePairLabel(
      referenceRate,
      group.baseCurrency,
      movement.originalCurrency
    );
  }, [movement, referenceRate, group.baseCurrency]);

  const creator = useMemo(() => {
    if (!movement || !movement.createdBy || movement.createdBy === 'anonymous') {
      return null;
    }
    return group.participants.find((p) => p.id === movement.createdBy) ?? null;
  }, [movement, group.participants]);

  return (
    <>
      <BottomSheet
        open={movement !== null}
        onClose={onClose}
        title={typeLabel}
        footer={
          movement ? (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="pressable hover-surface inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl border border-[var(--now-border)] bg-[var(--bg-surface)] px-4 text-sm font-bold text-[var(--now-fg)]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Eliminar
              </button>
              <button
                type="button"
                onClick={handleEdit}
                className="pressable inline-flex min-h-[44px] flex-[1.4] items-center justify-center gap-2 rounded-2xl bg-[var(--action-bg)] px-4 text-sm font-bold text-[var(--action-fg)]"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Editar
              </button>
            </div>
          ) : undefined
        }
      >
        {movement && (
          <div className="space-y-4">
            {/* Header summary */}
            <div className="flex flex-col items-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-5 text-center">
              <div
                className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                  movement.type === 'INCOME'
                    ? 'bg-[var(--later-bg)] text-[var(--later-fg)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--fg-primary)]'
                }`}
              >
                {movement.type === 'TRANSFER' ? (
                  <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
                ) : movement.type === 'INCOME' ? (
                  <ArrowDownLeft className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <CategoryIcon
                    name={category?.icon ?? 'Tag'}
                    className="h-5 w-5"
                  />
                )}
              </div>

              <h3 className="mt-3 text-lg font-bold tracking-tight text-[var(--fg-primary)]">
                {movement.title}
              </h3>

              <p className="mt-0.5 text-sm font-medium text-[var(--fg-secondary)]">
                {category ? `${category.name} · ` : ''}
                {formatShortDate(movement.date)}
              </p>

              <p
                className={`mt-3 text-3xl font-extrabold tracking-tight tabular-nums ${
                  movement.type === 'INCOME'
                    ? 'text-[var(--later-fg)]'
                    : 'text-[var(--fg-primary)]'
                }`}
              >
                {movement.type === 'INCOME' ? '+' : ''}
                {formatMoney(movement.originalAmountMinor, movement.originalCurrency)}
              </p>

              {referenceRate !== null && referenceBaseMinor !== null && (
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--fg-secondary)] tabular-nums">
                  Referencia aprox.:{' '}
                  <span className="whitespace-nowrap font-semibold text-[var(--fg-primary)]">
                    ≈ {formatMoney(referenceBaseMinor, group.baseCurrency)}
                  </span>
                  {ratePairLabel && (
                    <span className="whitespace-nowrap text-[var(--fg-muted)]">
                      {' '}· {ratePairLabel}
                    </span>
                  )}
                </p>
              )}
            </div>

            {/* Payers / Direction */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h4 className="text-xs font-bold tracking-wide text-[var(--fg-muted)] uppercase">
                {movement.type === 'EXPENSE'
                  ? 'Quién pagó'
                  : movement.type === 'TRANSFER'
                    ? 'Dirección'
                    : 'Quién recibió'}
              </h4>

              {movement.type === 'EXPENSE' && (
                <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
                  {movement.payers.map((payer, idx) => {
                    const payerName = getParticipantName(payer.participantId);
                    return (
                      <li
                        key={`${payer.participantId}-${payer.paymentMethodId}-${idx}`}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <ParticipantAvatar
                            name={payerName}
                            id={payer.participantId}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-[var(--fg-primary)]">
                              {payerName}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span className="text-xs text-[var(--fg-secondary)]">
                                {getMethodName(payer.paymentMethodId)}
                              </span>
                              <LiquidityBadge tier={payer.liquidityTier} compact />
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 text-sm font-extrabold text-[var(--fg-primary)] tabular-nums">
                          {formatMoney(payer.amountMinor, movement.originalCurrency)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}

              {movement.type === 'TRANSFER' && (
                <div className="mt-3 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <div className="inline-flex items-center gap-2">
                      <ParticipantAvatar
                        name={getParticipantName(movement.fromParticipantId)}
                        id={movement.fromParticipantId}
                        size="sm"
                      />
                      <span className="font-bold text-[var(--fg-primary)]">
                        {getParticipantName(movement.fromParticipantId)}
                      </span>
                    </div>
                    <span className="text-[var(--fg-muted)]" aria-hidden="true">
                      →
                    </span>
                    <div className="inline-flex items-center gap-2">
                      <ParticipantAvatar
                        name={getParticipantName(movement.toParticipantId)}
                        id={movement.toParticipantId}
                        size="sm"
                      />
                      <span className="font-bold text-[var(--fg-primary)]">
                        {getParticipantName(movement.toParticipantId)}
                      </span>
                    </div>
                  </div>
                  {(movement.paymentMethodId || movement.allocation !== 'AUTO') && (
                    <div className="flex flex-wrap items-center gap-2">
                      {movement.paymentMethodId && (
                        <span className="text-xs font-medium text-[var(--fg-secondary)]">
                          {getMethodName(movement.paymentMethodId)}
                        </span>
                      )}
                      {movement.allocation !== 'AUTO' && (
                        <LiquidityBadge
                          tier={movement.allocation}
                          label={LIQUIDITY_LABELS[movement.allocation]}
                          compact
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              {movement.type === 'INCOME' && (
                <div className="mt-3 flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <ParticipantAvatar
                      name={getParticipantName(movement.receivedByParticipantId)}
                      id={movement.receivedByParticipantId}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[var(--fg-primary)]">
                        {getParticipantName(movement.receivedByParticipantId)}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        {movement.paymentMethodId && (
                          <span className="text-xs text-[var(--fg-secondary)]">
                            {getMethodName(movement.paymentMethodId)}
                          </span>
                        )}
                        <LiquidityBadge tier={movement.liquidityTier} compact />
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-extrabold text-[var(--later-fg)] tabular-nums">
                    +{formatMoney(movement.originalAmountMinor, movement.originalCurrency)}
                  </span>
                </div>
              )}
            </section>

            {/* Split breakdown */}
            {movement.type !== 'TRANSFER' && movement.beneficiaries.length > 0 && (
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold tracking-wide text-[var(--fg-muted)] uppercase">
                    Reparto por persona
                  </h4>
                  <span className="text-xs font-medium text-[var(--fg-secondary)]">
                    {SPLIT_MODE_LABELS[movement.splitMode]}
                  </span>
                </div>

                <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
                  {movement.beneficiaries.map((b) => {
                    const name = getParticipantName(b.participantId);
                    const allocated = splitAllocations[b.participantId] ?? 0;
                    let detailHint: string | null = null;
                    if (movement.splitMode === 'PERCENT' && b.percent !== undefined) {
                      detailHint = `${b.percent}%`;
                    } else if (movement.splitMode === 'SHARES' && b.shares !== undefined) {
                      detailHint = b.shares === 1 ? '1 parte' : `${b.shares} partes`;
                    }

                    return (
                      <li
                        key={b.participantId}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <ParticipantAvatar
                            name={name}
                            id={b.participantId}
                            size="sm"
                          />
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-[var(--fg-primary)]">
                              {name}
                            </span>
                            {detailHint && (
                              <span className="shrink-0 text-xs font-medium text-[var(--fg-muted)] tabular-nums">
                                {detailHint}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 text-sm font-bold text-[var(--fg-primary)] tabular-nums">
                          {formatMoney(allocated, movement.originalCurrency)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Notes */}
            {movement.notes && movement.notes.trim().length > 0 && (
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
                <h4 className="text-xs font-bold tracking-wide text-[var(--fg-muted)] uppercase">
                  Notas
                </h4>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-[var(--fg-secondary)]">
                  {movement.notes}
                </p>
              </section>
            )}

            {/* Attribution */}
            {creator && (
              <section className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
                <span className="shrink-0 text-xs font-bold tracking-wide text-[var(--fg-muted)] uppercase">
                  {movement.type === 'TRANSFER' ? 'Marcado por' : 'Registrado por'}
                </span>
                <div className="flex min-w-0 items-center gap-2">
                  <ParticipantAvatar name={creator.name} id={creator.id} size="xs" />
                  <span className="truncate text-sm font-semibold text-[var(--fg-primary)]">
                    {myParticipantId && creator.id === myParticipantId
                      ? `${creator.name} (vos)`
                      : creator.name}
                  </span>
                </div>
              </section>
            )}

            {/* Receipt */}
            {movement.hasReceipt && (
              <section>
                <button
                  type="button"
                  onClick={handleLoadReceipt}
                  aria-expanded={receiptOpen}
                  className="pressable hover-surface flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-bold text-[var(--fg-primary)]"
                >
                  <Receipt className="h-4 w-4" aria-hidden="true" />
                  {receiptOpen && receipt ? 'Ocultar ticket' : 'Ver ticket'}
                </button>

                <Collapsible open={receiptOpen}>
                  <div className="pt-2.5">
                    <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                      {receiptLoading ? (
                        <div className="flex items-center justify-center gap-2 py-8 text-sm text-[var(--fg-secondary)]">
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          Cargando ticket…
                        </div>
                      ) : receiptError ? (
                        <div className="flex flex-col items-center gap-1.5 px-4 py-6 text-center text-sm text-[var(--fg-secondary)]">
                          <ImageOff className="h-5 w-5" aria-hidden="true" />
                          <p>{receiptError}</p>
                        </div>
                      ) : receipt ? (
                        <div className="relative">
                          <img
                            src={getReceiptSrc(receipt)}
                            alt={`Ticket de ${movement.title}`}
                            className="max-h-72 w-full cursor-zoom-in bg-[var(--bg-subtle)] object-contain"
                            onClick={() => setReceiptZoomed(true)}
                            onError={() => {
                              setReceipt(null);
                              setReceiptError('No pudimos mostrar la imagen del ticket.');
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setReceiptZoomed(true)}
                            className="pressable absolute right-2 bottom-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--bg-shell)]/90 px-3 text-xs font-bold text-[var(--fg-shell)]"
                            aria-label="Ver ticket grande"
                          >
                            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Ampliar
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </Collapsible>
              </section>
            )}
          </div>
        )}
      </BottomSheet>

      {/* Fullscreen receipt preview */}
      {isZoomOpen &&
        receipt &&
        movement &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] flex flex-col bg-black/95"
            role="dialog"
            aria-modal="true"
            aria-label="Vista ampliada del ticket"
          >
            <div className="flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
              <span className="truncate text-sm font-bold text-white">
                {movement.title}
              </span>
              <button
                type="button"
                onClick={() => setReceiptZoomed(false)}
                className="pressable flex h-11 w-11 items-center justify-center rounded-xl text-white/90 hover:bg-white/10"
                aria-label="Cerrar vista ampliada"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div
              className="flex flex-1 items-center justify-center overflow-auto p-4"
              onClick={() => setReceiptZoomed(false)}
            >
              <img
                src={getReceiptSrc(receipt)}
                alt={`Ticket ampliado de ${movement.title}`}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          </div>,
          document.body,
        )}

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="¿Eliminar movimiento?"
        description={
          movement ? (
            <>
              Vas a quitar <strong>{movement.title}</strong> (
              <span className="tabular-nums">
                {formatMoney(movement.originalAmountMinor, movement.originalCurrency)}
              </span>
              ) del grupo.
            </>
          ) : (
            'Vas a quitar este movimiento del grupo.'
          )
        }
        confirmLabel="Eliminar"
        cancelLabel="Cancelar"
        destructive
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
