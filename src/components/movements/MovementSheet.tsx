import { useMemo, useRef, useState, type ChangeEvent, type RefObject } from 'react';
import {
  ArrowUpDown,
  Calendar,
  Check,
  ChevronDown,
  ImagePlus,
  Minus,
  Paperclip,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  FREQUENT_CURRENCIES,
  LIQUIDITY_LABELS,
  getDefaultCategoryId,
  sortCategoriesByPriority,
} from '../../constants/defaults';
import {
  allocateMinorUnits,
  convertToBaseMinor,
  formatMoney,
  fromMinorUnits,
  normalizeNumericString,
  toMinorUnits,
} from '../../engine/money';
import {
  formatDisplayRateInput,
  formatRatePairLabel,
  fromDisplayRate,
  getCachedExchangeRates,
  shouldInvertRateDisplay,
} from '../../lib/exchangeRates';
import {
  getTodayLocalDate,
  sortPaymentMethodsForParticipant,
} from '../../lib/format';
import { compressReceiptImage, type CompressedReceipt } from '../../lib/receipts';
import type {
  CreateMovementInput,
  UpdateMovementInput,
} from '../../services/groupService';
import type {
  BeneficiarySplit,
  CurrencyCode,
  Group,
  LiquidityTier,
  Movement,
  MovementType,
  Participant,
  PayerLine,
  PaymentMethod,
  SplitMode,
  TransferAllocation,
} from '../../types/domain';
import { BottomSheet } from '../ui/BottomSheet';
import { CategoryIcon } from '../ui/CategoryIcon';
import { Collapsible } from '../ui/Collapsible';
import { LiquidityDot } from '../ui/LiquidityDot';
import { ParticipantAvatar } from '../ui/ParticipantAvatar';

export interface TransferPrefill {
  fromParticipantId: string;
  toParticipantId: string;
  amountMinor: number;
  currency: CurrencyCode;
  allocation: TransferAllocation;
}

export interface MovementSheetProps {
  open: boolean;
  onClose: () => void;
  group: Group;
  myParticipantId: string | null;
  lastPaymentMethodId: string | null;
  editingMovement?: Movement | null;
  initialTransfer?: TransferPrefill | null;
  onCreateMovement: (
    input: CreateMovementInput,
    receipt?: CompressedReceipt | null
  ) => Promise<Movement>;
  onUpdateMovement: (
    movementId: string,
    updates: UpdateMovementInput,
    options?: { receipt?: CompressedReceipt | null; removeReceipt?: boolean }
  ) => Promise<Movement>;
  onPaymentMethodUsed: (paymentMethodId: string) => void;
  onToast: (message: string) => void;
}

type ExpandableSection = 'currency' | 'payers' | 'split' | 'more' | null;
type MultiPayerMode = 'EQUAL' | 'EXACT';

const SPLIT_MODE_OPTIONS: ReadonlyArray<{ value: SplitMode; label: string }> = [
  { value: 'EQUAL', label: 'Iguales' },
  { value: 'EXACT', label: 'Exacto' },
  { value: 'PERCENT', label: '%' },
  { value: 'SHARES', label: 'Partes' },
];

const MOVEMENT_TYPE_TABS: ReadonlyArray<{ value: MovementType; label: string }> = [
  { value: 'EXPENSE', label: 'Gasto' },
  { value: 'TRANSFER', label: 'Pago' },
  { value: 'INCOME', label: 'Ingreso' },
];

const DEFAULT_CREDIT_CARD_METHOD: PaymentMethod = {
  id: 'pm_credit_default',
  name: 'Tarjeta de crédito',
  liquidityTier: 'DEFERRED',
  isGlobal: true,
  ownerParticipantId: null,
  isCustom: false,
};

type ParsedAmountResult =
  | { ok: true; minorUnits: number }
  | { ok: false; message: string };

function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.,]/g, '');
  const firstSepIndex = cleaned.search(/[.,]/);
  if (firstSepIndex === -1) return cleaned;
  const intPart = cleaned.slice(0, firstSepIndex);
  const sep = cleaned[firstSepIndex];
  const decPart = cleaned.slice(firstSepIndex + 1).replace(/[.,]/g, '');
  return `${intPart}${sep}${decPart}`;
}

function minorToInputString(minorUnits: number): string {
  if (minorUnits % 100 === 0) {
    return String(minorUnits / 100);
  }
  return fromMinorUnits(minorUnits).toFixed(2).replace('.', ',');
}

function formatPercent(value: number): string {
  return value.toLocaleString('es-AR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function formatShares(value: number): string {
  return value.toLocaleString('es-AR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function parsePositiveDecimal(raw: string): number | null {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) return null;
  try {
    const normalized = normalizeNumericString(trimmed);
    const num = Number(normalized);
    if (!Number.isFinite(num) || num <= 0) return null;
    return num;
  } catch {
    return null;
  }
}

function parseNonNegativeDecimal(raw: string): number | null {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) return 0;
  try {
    const normalized = normalizeNumericString(trimmed);
    const num = Number(normalized);
    if (!Number.isFinite(num) || num < 0) return null;
    return num;
  } catch {
    return null;
  }
}

function parseOptionalMinor(raw: string): { ok: true; minor: number } | { ok: false } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, minor: 0 };
  try {
    const minor = toMinorUnits(trimmed);
    if (minor < 0) return { ok: false };
    return { ok: true, minor };
  } catch {
    return { ok: false };
  }
}

function getParticipantLabel(
  participant: Participant | undefined,
  myParticipantId: string | null,
  options?: { shortSelf?: boolean; markSelf?: boolean }
): string {
  if (!participant) return 'Participante';
  const isSelf = myParticipantId != null && participant.id === myParticipantId;
  if (isSelf && options?.shortSelf) return 'Yo';
  if (isSelf && options?.markSelf) return `${participant.name} (vos)`;
  return participant.name;
}

function buildInitialBeneficiaryState(
  editingMovement: Movement | null | undefined,
  activeIds: ReadonlyArray<string>
): {
  splitMode: SplitMode;
  selectedIds: string[];
  exactInputs: Record<string, string>;
  percentInputs: Record<string, string>;
  shareValues: Record<string, number>;
} {
  const exactInputs: Record<string, string> = {};
  const percentInputs: Record<string, string> = {};
  const shareValues: Record<string, number> = {};

  for (const id of activeIds) {
    shareValues[id] = 1;
  }

  if (
    editingMovement &&
    (editingMovement.type === 'EXPENSE' || editingMovement.type === 'INCOME')
  ) {
    for (const id of activeIds) {
      shareValues[id] = 0;
    }
    const selectedIds = editingMovement.beneficiaries
      .filter((b) => editingMovement.splitMode !== 'SHARES' || (b.shares ?? 0) > 0)
      .map((b) => b.participantId);
    for (const b of editingMovement.beneficiaries) {
      if (b.amountMinor !== undefined) {
        exactInputs[b.participantId] = minorToInputString(b.amountMinor);
      }
      if (b.percent !== undefined) {
        percentInputs[b.participantId] = String(b.percent).replace('.', ',');
      }
      if (b.shares !== undefined) {
        shareValues[b.participantId] = b.shares;
      }
    }
    return {
      splitMode: editingMovement.splitMode,
      selectedIds,
      exactInputs,
      percentInputs,
      shareValues,
    };
  }

  return {
    splitMode: 'EQUAL',
    selectedIds: [...activeIds],
    exactInputs,
    percentInputs,
    shareValues,
  };
}

function getDefaultMethodForParticipant(
  methods: ReadonlyArray<PaymentMethod>,
  participantId: string,
  selfParticipantId: string,
  lastPaymentMethodId: string | null
): PaymentMethod | undefined {
  const sorted = sortPaymentMethodsForParticipant(
    methods,
    participantId,
    participantId === selfParticipantId ? lastPaymentMethodId : null
  );
  return sorted[0];
}

function distributeEqualPercents(ids: ReadonlyArray<string>): Record<string, string> {
  const result: Record<string, string> = {};
  if (ids.length === 0) return result;
  const baseHundredths = Math.floor(10000 / ids.length);
  let leftover = 10000 - baseHundredths * ids.length;
  for (const id of ids) {
    const hundredths = baseHundredths + (leftover > 0 ? 1 : 0);
    if (leftover > 0) leftover -= 1;
    result[id] = (hundredths / 100).toFixed(2).replace(/\.00$/, '').replace('.', ',');
  }
  return result;
}

interface AmountHeroProps {
  amountText: string;
  onAmountTextChange: (next: string) => void;
  currency: CurrencyCode;
  baseCurrency: CurrencyCode;
  parsedRate: number | null;
  evalResult: ParsedAmountResult;
  currencyExpanded: boolean;
  onToggleCurrency: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
}

function AmountHero({
  amountText,
  onAmountTextChange,
  currency,
  baseCurrency,
  parsedRate,
  evalResult,
  currencyExpanded,
  onToggleCurrency,
  inputRef,
}: AmountHeroProps) {
  const showBaseEquiv =
    evalResult.ok &&
    evalResult.minorUnits > 0 &&
    currency !== baseCurrency &&
    parsedRate !== null &&
    parsedRate > 0;

  const baseEquivMinor = showBaseEquiv
    ? convertToBaseMinor(evalResult.minorUnits, parsedRate)
    : null;

  const hasSubline =
    amountText.trim() !== '' &&
    (!evalResult.ok || evalResult.minorUnits <= 0 || baseEquivMinor !== null);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 transition-colors focus-within:border-[var(--fg-primary)]">
        <button
          type="button"
          onClick={onToggleCurrency}
          aria-expanded={currencyExpanded}
          aria-label={`Moneda: ${currency}. Tocar para cambiar`}
          className={`pressable flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border px-3 text-sm font-bold tracking-tight transition-colors ${
            currencyExpanded
              ? 'border-[var(--action-bg)] bg-[var(--action-bg)] text-[var(--action-fg)]'
              : 'hover-surface border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--fg-primary)]'
          }`}
        >
          <span>{currency}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 opacity-70 transition-transform ${
              currencyExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>

        <input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          enterKeyHint="done"
          autoComplete="off"
          placeholder="0,00"
          value={amountText}
          onChange={(e) => onAmountTextChange(sanitizeDecimalInput(e.target.value))}
          aria-label="Importe"
          className="min-w-0 flex-1 bg-transparent text-center text-2xl font-extrabold tracking-tight text-[var(--fg-primary)] tabular-nums placeholder:text-[var(--fg-muted)]/40 focus:outline-none sm:text-3xl"
        />

        {amountText && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                onAmountTextChange('');
                inputRef.current?.focus();
              }}
              className="pressable hover-surface flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--fg-muted)]"
              aria-label="Borrar importe"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {hasSubline && (
        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 px-2 text-xs tabular-nums">
          {evalResult.ok ? (
            <>
              {evalResult.minorUnits <= 0 && (
                <span className="font-semibold text-[var(--now-fg)]">
                  El importe debe ser mayor a 0
                </span>
              )}
              {baseEquivMinor !== null && (
                <span className="font-medium text-[var(--fg-secondary)]">
                  ≈ {formatMoney(baseEquivMinor, baseCurrency)}
                </span>
              )}
            </>
          ) : (
            <span className="font-semibold text-[var(--now-fg)]">
              {evalResult.message}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

interface CurrencyPanelProps {
  group: Group;
  currency: CurrencyCode;
  onSelectCurrency: (code: CurrencyCode) => void;
}

function CurrencyPanel({
  group,
  currency,
  onSelectCurrency,
}: CurrencyPanelProps) {
  const [customCode, setCustomCode] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);

  const currencyOptions = useMemo(() => {
    const map = new Map<CurrencyCode, string>();
    map.set(group.baseCurrency, 'Moneda base');
    for (const meta of FREQUENT_CURRENCIES) {
      if (!map.has(meta.code)) map.set(meta.code, meta.name);
    }
    for (const code of Object.keys(group.exchangeRates)) {
      const upper = code.toUpperCase();
      if (!map.has(upper)) map.set(upper, upper);
    }
    if (!map.has(currency)) {
      map.set(currency, currency);
    }
    return Array.from(map.entries()).map(([code, label]) => ({ code, label }));
  }, [group.baseCurrency, group.exchangeRates, currency]);

  const handleApplyCustom = () => {
    const cleaned = customCode.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(cleaned)) {
      setCustomError('Ingresá 3 letras (ej. GBP, PEN).');
      return;
    }
    setCustomError(null);
    onSelectCurrency(cleaned);
    setCustomCode('');
  };

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3">
      <div className="flex flex-wrap gap-1.5">
        {currencyOptions.map((opt) => {
          const selected = opt.code === currency;
          return (
            <button
              key={opt.code}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelectCurrency(opt.code)}
              className={`pressable min-h-[44px] rounded-xl border px-3 text-sm font-semibold ${
                selected
                  ? 'border-[var(--action-bg)] bg-[var(--action-bg)] text-[var(--action-fg)]'
                  : 'hover-surface border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-primary)]'
              }`}
            >
              {opt.code}
              {opt.code === group.baseCurrency ? (
                <span className="ml-1 text-xs opacity-70">base</span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="flex items-start gap-2">
        <div className="flex-1">
          <label className="sr-only" htmlFor="custom-currency-input">
            Otra moneda (código de 3 letras)
          </label>
          <input
            id="custom-currency-input"
            type="text"
            maxLength={3}
            value={customCode}
            onChange={(e) => {
              setCustomCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''));
              if (customError) setCustomError(null);
            }}
            placeholder="Otra moneda (ej. GBP)"
            className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-base uppercase text-[var(--fg-primary)] placeholder:normal-case placeholder:text-[var(--fg-muted)]"
          />
          {customError && (
            <p className="mt-1 text-xs font-semibold text-[var(--now-fg)]">
              {customError}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={handleApplyCustom}
          className="pressable hover-surface min-h-[44px] shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold text-[var(--fg-primary)]"
        >
          Usar
        </button>
      </div>
    </div>
  );
}

interface SplitEditorProps {
  participants: ReadonlyArray<Participant>;
  myParticipantId: string | null;
  currency: CurrencyCode;
  amountMinor: number;
  splitMode: SplitMode;
  selectedIds: ReadonlyArray<string>;
  exactInputs: Record<string, string>;
  percentInputs: Record<string, string>;
  shareValues: Record<string, number>;
  onSplitModeChange: (mode: SplitMode) => void;
  onToggleParticipant: (participantId: string) => void;
  onSelectAll: () => void;
  onSelectNone: () => void;
  onExactChange: (participantId: string, value: string) => void;
  onPercentChange: (participantId: string, value: string) => void;
  onShareChange: (participantId: string, value: number) => void;
}

function SplitEditor({
  participants,
  myParticipantId,
  currency,
  amountMinor,
  splitMode,
  selectedIds,
  exactInputs,
  percentInputs,
  shareValues,
  onSplitModeChange,
  onToggleParticipant,
  onSelectAll,
  onSelectNone,
  onExactChange,
  onPercentChange,
  onShareChange,
}: SplitEditorProps) {
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const equalAllocations = useMemo(() => {
    if (splitMode !== 'EQUAL' || amountMinor <= 0 || selectedIds.length === 0) {
      return null;
    }
    return allocateMinorUnits(
      amountMinor,
      selectedIds.map((participantId) => ({ participantId, weight: 1 }))
    );
  }, [splitMode, amountMinor, selectedIds]);

  const shareSummary = useMemo(() => {
    if (splitMode !== 'SHARES') return null;
    let totalWeight = 0;
    const weights: Array<{ participantId: string; weight: number }> = [];
    for (const id of selectedIds) {
      const w = shareValues[id] ?? 1;
      totalWeight += w;
      weights.push({ participantId: id, weight: w });
    }
    const allocations =
      amountMinor > 0 && totalWeight > 0 ? allocateMinorUnits(amountMinor, weights) : null;
    return { totalWeight, allocations };
  }, [splitMode, selectedIds, shareValues, amountMinor]);

  const exactSummary = useMemo(() => {
    if (splitMode !== 'EXACT') return null;
    let sum = 0;
    let hasInvalid = false;
    for (const id of selectedIds) {
      const parsed = parseOptionalMinor(exactInputs[id] ?? '');
      if (!parsed.ok) {
        hasInvalid = true;
      } else {
        sum += parsed.minor;
      }
    }
    const diff = amountMinor - sum;
    return { sum, diff, hasInvalid };
  }, [splitMode, selectedIds, exactInputs, amountMinor]);

  const percentSummary = useMemo(() => {
    if (splitMode !== 'PERCENT') return null;
    let sum = 0;
    let hasInvalid = false;
    for (const id of selectedIds) {
      const parsed = parseNonNegativeDecimal(percentInputs[id] ?? '');
      if (parsed === null || parsed > 100) {
        hasInvalid = true;
      } else {
        sum += parsed;
      }
    }
    const diff = 100 - sum;
    return { sum, diff, hasInvalid };
  }, [splitMode, selectedIds, percentInputs]);

  return (
    <div className="space-y-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/45 p-3">
      {/* Segmented control: Iguales | Exacto | % | Partes */}
      <div
        className="grid grid-cols-4 gap-1 rounded-xl border border-[var(--border-subtle)]/70 bg-[var(--bg-subtle)] p-1"
        role="tablist"
        aria-label="Forma de repartir"
      >
        {SPLIT_MODE_OPTIONS.map((opt) => {
          const active = splitMode === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSplitModeChange(opt.value)}
              className={`pressable min-h-[44px] rounded-lg px-1 text-xs font-bold transition-colors ${
                active
                  ? 'bg-[var(--bg-surface)] text-[var(--fg-primary)] shadow-sm'
                  : 'text-[var(--fg-secondary)]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Live remaining/ready banner */}
      {splitMode === 'EXACT' && exactSummary && (
        <div
          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold tabular-nums ${
            exactSummary.hasInvalid
              ? 'border-[var(--now-border)] bg-[var(--now-bg)] text-[var(--now-fg)]'
              : exactSummary.diff === 0 && amountMinor > 0
                ? 'border-[var(--later-border)] bg-[var(--later-bg)] text-[var(--later-fg)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-secondary)]'
          }`}
        >
          <span>
            {exactSummary.hasInvalid
              ? 'Revisá los montos ingresados'
              : amountMinor === 0 && exactSummary.sum === 0
                ? 'Ingresá el importe total del gasto'
                : exactSummary.diff === 0
                  ? '✓ Total completo'
                  : exactSummary.diff > 0
                    ? `Faltan ${formatMoney(exactSummary.diff, currency)}`
                    : `Sobran ${formatMoney(Math.abs(exactSummary.diff), currency)}`}
          </span>
          <span>{formatMoney(exactSummary.sum, currency)}</span>
        </div>
      )}

      {splitMode === 'PERCENT' && percentSummary && (
        <div
          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold tabular-nums ${
            percentSummary.hasInvalid
              ? 'border-[var(--now-border)] bg-[var(--now-bg)] text-[var(--now-fg)]'
              : Math.abs(percentSummary.diff) <= 1e-4
                ? 'border-[var(--later-border)] bg-[var(--later-bg)] text-[var(--later-fg)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-secondary)]'
          }`}
        >
          <span>
            {percentSummary.hasInvalid
              ? 'Porcentaje inválido (0 a 100)'
              : Math.abs(percentSummary.diff) <= 1e-4
                ? '✓ Total 100%'
                : percentSummary.diff > 0
                  ? `Falta ${formatPercent(percentSummary.diff)}%`
                  : `Sobra ${formatPercent(Math.abs(percentSummary.diff))}%`}
          </span>
          <span>{formatPercent(percentSummary.sum)}%</span>
        </div>
      )}

      {splitMode === 'SHARES' && shareSummary && (
        <div
          className={`space-y-1.5 rounded-xl border px-3 py-2.5 text-xs ${
            shareSummary.totalWeight <= 0
              ? 'border-[var(--now-border)] bg-[var(--now-bg)] text-[var(--now-fg)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-secondary)]'
          }`}
        >
          <p className="leading-snug">
            Asigná cuántas partes paga cada uno (ej. 2 = el doble que 1).
          </p>
          <div className="flex items-center justify-between pt-0.5 font-semibold tabular-nums">
            <span>
              {shareSummary.totalWeight <= 0 ? 'Asigná al menos 1 parte' : 'Total de partes'}
            </span>
            <span className="font-bold text-[var(--fg-primary)]">
              {formatShares(shareSummary.totalWeight)}{' '}
              {shareSummary.totalWeight === 1 ? 'parte' : 'partes'}
            </span>
          </div>
        </div>
      )}

      {/* Large tappable participant rows */}
      <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        {participants.map((p) => {
          const checked = selectedSet.has(p.id);
          const label = getParticipantLabel(p, myParticipantId, { markSelf: true });
          const currentShares = checked ? (shareValues[p.id] ?? 1) : 0;
          const shareUnit = currentShares === 1 ? 'parte' : 'partes';

          return (
            <div key={p.id}>
              <div className="flex min-h-[52px] items-center gap-2 px-2 py-1.5">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => onToggleParticipant(p.id)}
                  className="pressable flex min-h-[48px] min-w-0 flex-1 items-center gap-3 rounded-lg px-1.5 text-left"
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      checked
                        ? 'border-[var(--action-bg)] bg-[var(--action-bg)] text-[var(--action-fg)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    {checked && <Check className="h-3.5 w-3.5" strokeWidth={2.75} />}
                  </span>
                  <ParticipantAvatar name={p.name} id={p.id} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block truncate text-sm font-semibold ${
                        checked ? 'text-[var(--fg-primary)]' : 'text-[var(--fg-muted)]'
                      }`}
                    >
                      {label}
                      {!p.active && (
                        <span className="ml-1.5 text-xs font-normal text-[var(--fg-muted)]">
                          (inactivo)
                        </span>
                      )}
                    </span>
                    {splitMode === 'SHARES' && (
                      <span
                        className={`block truncate text-xs tabular-nums ${
                          checked && currentShares > 0
                            ? 'font-medium text-[var(--fg-secondary)]'
                            : 'font-medium text-[var(--fg-muted)]'
                        }`}
                      >
                        {!checked || currentShares <= 0 ? (
                          '0 partes · No participa'
                        ) : (
                          <>
                            {formatShares(currentShares)} {shareUnit}
                            {shareSummary?.allocations ? (
                              <>
                                {' · '}
                                <span className="font-bold text-[var(--fg-primary)]">
                                  {formatMoney(shareSummary.allocations[p.id] ?? 0, currency)}
                                </span>
                              </>
                            ) : null}
                          </>
                        )}
                      </span>
                    )}
                  </span>
                </button>

                {checked && splitMode === 'EQUAL' && equalAllocations && (
                  <span className="shrink-0 pr-2 text-sm font-semibold text-[var(--fg-secondary)] tabular-nums">
                    {formatMoney(equalAllocations[p.id] ?? 0, currency)}
                  </span>
                )}

                {checked && splitMode === 'EXACT' && (
                  <input
                    type="text"
                    inputMode="decimal"
                    value={exactInputs[p.id] ?? ''}
                    onChange={(e) => onExactChange(p.id, e.target.value)}
                    placeholder="0,00"
                    aria-label={`Monto exacto para ${p.name}`}
                    className="min-h-[44px] w-28 shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 px-2.5 text-right text-base font-bold text-[var(--fg-primary)] tabular-nums"
                  />
                )}

                {checked && splitMode === 'PERCENT' && (
                  <div className="flex shrink-0 items-center gap-1">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={percentInputs[p.id] ?? ''}
                      onChange={(e) => onPercentChange(p.id, e.target.value)}
                      placeholder="0"
                      aria-label={`Porcentaje para ${p.name}`}
                      className="min-h-[44px] w-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 px-2.5 text-right text-base font-bold text-[var(--fg-primary)] tabular-nums"
                    />
                    <span className="text-sm font-medium text-[var(--fg-muted)]">%</span>
                  </div>
                )}

                {splitMode === 'SHARES' && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={!checked || currentShares <= 0}
                      onClick={() =>
                        onShareChange(p.id, Math.max(0, Number((currentShares - 1).toFixed(2))))
                      }
                      className="pressable hover-surface flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 text-[var(--fg-primary)] disabled:opacity-35"
                      aria-label={`Restar 1 parte a ${p.name}`}
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span
                      className={`min-w-[2.25rem] text-center text-sm font-bold tabular-nums ${
                        checked && currentShares > 0
                          ? 'text-[var(--fg-primary)]'
                          : 'text-[var(--fg-muted)]'
                      }`}
                      aria-live="polite"
                    >
                      {formatShares(currentShares)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onShareChange(p.id, Number((currentShares + 1).toFixed(2)))
                      }
                      className="pressable hover-surface flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 text-[var(--fg-primary)]"
                      aria-label={`Sumar 1 parte a ${p.name}`}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Subtle quick toggle */}
      <div className="flex items-center justify-end gap-3 px-1">
        <button
          type="button"
          onClick={onSelectAll}
          className="pressable min-h-[44px] px-2 text-xs font-semibold text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
        >
          Todos
        </button>
        <span className="text-xs text-[var(--border-strong)]" aria-hidden="true">
          ·
        </span>
        <button
          type="button"
          onClick={onSelectNone}
          className="pressable min-h-[44px] px-2 text-xs font-semibold text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
        >
          Ninguno
        </button>
      </div>
    </div>
  );
}

interface MovementSheetFormProps extends MovementSheetProps {
  onClose: () => void;
}

function MovementSheetForm({
  open,
  onClose,
  group,
  myParticipantId,
  lastPaymentMethodId,
  editingMovement,
  initialTransfer,
  onCreateMovement,
  onUpdateMovement,
  onPaymentMethodUsed,
  onToast,
}: MovementSheetFormProps) {
  const isEditing = editingMovement != null;
  const isLockedTransfer = Boolean(initialTransfer && !editingMovement);
  const amountInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  const activeParticipants = useMemo(
    () => group.participants.filter((p) => p.active),
    [group.participants]
  );

  // Preserve inactive participants referenced by an edited movement so history isn't silently dropped
  const visibleParticipants = useMemo(() => {
    const map = new Map<string, Participant>();
    for (const p of activeParticipants) {
      map.set(p.id, p);
    }
    if (editingMovement) {
      const referencedIds = new Set<string>();
      if (editingMovement.type === 'EXPENSE') {
        editingMovement.payers.forEach((p) => referencedIds.add(p.participantId));
        editingMovement.beneficiaries.forEach((b) => referencedIds.add(b.participantId));
      } else if (editingMovement.type === 'TRANSFER') {
        referencedIds.add(editingMovement.fromParticipantId);
        referencedIds.add(editingMovement.toParticipantId);
      } else {
        referencedIds.add(editingMovement.receivedByParticipantId);
        editingMovement.beneficiaries.forEach((b) => referencedIds.add(b.participantId));
      }
      for (const id of referencedIds) {
        if (!map.has(id)) {
          const found = group.participants.find((p) => p.id === id);
          if (found) map.set(found.id, found);
        }
      }
    }
    if (initialTransfer) {
      for (const id of [initialTransfer.fromParticipantId, initialTransfer.toParticipantId]) {
        if (!map.has(id)) {
          const found = group.participants.find((p) => p.id === id);
          if (found) map.set(found.id, found);
        }
      }
    }
    return Array.from(map.values());
  }, [activeParticipants, group.participants, editingMovement, initialTransfer]);

  const allMethods = useMemo(() => {
    const map = new Map<string, PaymentMethod>();
    for (const pm of group.paymentMethods) {
      map.set(pm.id, pm);
    }
    const hasGlobalDeferred = Array.from(map.values()).some(
      (pm) => pm.liquidityTier === 'DEFERRED' && pm.isGlobal
    );
    if (!hasGlobalDeferred) {
      map.set(DEFAULT_CREDIT_CARD_METHOD.id, DEFAULT_CREDIT_CARD_METHOD);
    }
    // Preserve deleted method metadata if editing an older expense
    if (editingMovement?.type === 'EXPENSE') {
      for (const payer of editingMovement.payers) {
        if (!map.has(payer.paymentMethodId)) {
          map.set(payer.paymentMethodId, {
            id: payer.paymentMethodId,
            name: 'Medio anterior',
            liquidityTier: payer.liquidityTier,
            isGlobal: true,
            isCustom: true,
          });
        }
      }
    }
    return Array.from(map.values());
  }, [group.paymentMethods, editingMovement]);

  const defaultSelfId = useMemo(() => {
    if (myParticipantId && visibleParticipants.some((p) => p.id === myParticipantId)) {
      return myParticipantId;
    }
    return activeParticipants[0]?.id ?? visibleParticipants[0]?.id ?? '';
  }, [myParticipantId, visibleParticipants, activeParticipants]);

  const defaultOtherId = useMemo(() => {
    return (
      activeParticipants.find((p) => p.id !== defaultSelfId)?.id ??
      visibleParticipants.find((p) => p.id !== defaultSelfId)?.id ??
      defaultSelfId
    );
  }, [activeParticipants, visibleParticipants, defaultSelfId]);

  const activeParticipantIds = useMemo(
    () => activeParticipants.map((p) => p.id),
    [activeParticipants]
  );

  // --- Core form state ---
  const [movementType, setMovementType] = useState<MovementType>(() => {
    if (editingMovement) return editingMovement.type;
    if (initialTransfer) return 'TRANSFER';
    return 'EXPENSE';
  });

  const [amountText, setAmountText] = useState<string>(() => {
    if (editingMovement) return minorToInputString(editingMovement.originalAmountMinor);
    if (initialTransfer) return minorToInputString(initialTransfer.amountMinor);
    return '';
  });

  const [currency, setCurrency] = useState<CurrencyCode>(() => {
    if (editingMovement) return editingMovement.originalCurrency;
    if (initialTransfer) return initialTransfer.currency;
    return group.baseCurrency;
  });

  const [exchangeRateText, setExchangeRateText] = useState<string>(() => {
    const initialCurrency = editingMovement
      ? editingMovement.originalCurrency
      : initialTransfer
        ? initialTransfer.currency
        : group.baseCurrency;

    if (initialCurrency === group.baseCurrency) return '1';

    const editingRate =
      editingMovement?.originalCurrency === initialCurrency &&
      editingMovement.exchangeRate > 0 &&
      editingMovement.exchangeRate !== 1
        ? editingMovement.exchangeRate
        : undefined;

    const initialRateToBase =
      editingRate ??
      group.exchangeRates[initialCurrency] ??
      getCachedExchangeRates(group.baseCurrency, 'bolsa', { allowStale: true })
        ?.ratesToBase[initialCurrency];

    if (initialRateToBase === undefined) return '';

    const rateHint = editingRate ?? group.exchangeRates[initialCurrency];
    const inverted = shouldInvertRateDisplay(
      group.baseCurrency,
      initialCurrency,
      rateHint
    );
    return formatDisplayRateInput(initialRateToBase, inverted);
  });

  const [title, setTitle] = useState<string>(() => editingMovement?.title ?? '');
  const [date, setDate] = useState<string>(() => editingMovement?.date ?? getTodayLocalDate());
  const [notes, setNotes] = useState<string>(() => editingMovement?.notes ?? '');

  // Categories (EXPENSE)
  const sortedCategories = useMemo(
    () => sortCategoriesByPriority(group.categories),
    [group.categories]
  );

  const [categoryId, setCategoryId] = useState<string>(() => {
    if (editingMovement?.type === 'EXPENSE') return editingMovement.categoryId;
    return getDefaultCategoryId(group.categories);
  });

  // Progressive disclosure panel
  const [activePanel, setActivePanel] = useState<ExpandableSection>(null);
  const [showTypePicker, setShowTypePicker] = useState(false);
  const [typeDirection, setTypeDirection] = useState<'left' | 'right' | null>(null);

  const activeTypeIndex = Math.max(
    0,
    MOVEMENT_TYPE_TABS.findIndex((t) => t.value === movementType)
  );

  const handleSelectMovementType = (
    nextType: MovementType,
    options?: { revealPicker?: boolean; scrollToTop?: boolean }
  ) => {
    const nextIndex = MOVEMENT_TYPE_TABS.findIndex((t) => t.value === nextType);
    if (nextIndex !== -1 && nextIndex !== activeTypeIndex) {
      setTypeDirection(nextIndex > activeTypeIndex ? 'right' : 'left');
    }
    if (options?.revealPicker) {
      setShowTypePicker(true);
    }
    if (nextType !== movementType) {
      setMovementType(nextType);
      setErrorMessage(null);
      setActivePanel(null);
    }
    if (options?.scrollToTop) {
      scrollBodyRef.current
        ?.closest('.overflow-y-auto')
        ?.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Payers (EXPENSE)
  const [isMultiPayer, setIsMultiPayer] = useState<boolean>(
    () => editingMovement?.type === 'EXPENSE' && editingMovement.payers.length > 1
  );

  const [singlePayerId, setSinglePayerId] = useState<string>(() => {
    if (editingMovement?.type === 'EXPENSE' && editingMovement.payers[0]) {
      return editingMovement.payers[0].participantId;
    }
    return defaultSelfId;
  });

  const [singlePayerMethodId, setSinglePayerMethodId] = useState<string>(() => {
    if (editingMovement?.type === 'EXPENSE' && editingMovement.payers[0]) {
      return editingMovement.payers[0].paymentMethodId;
    }
    return (
      getDefaultMethodForParticipant(allMethods, defaultSelfId, defaultSelfId, lastPaymentMethodId)
        ?.id ?? ''
    );
  });

  const [multiPayerMode, setMultiPayerMode] = useState<MultiPayerMode>(() => {
    if (editingMovement?.type === 'EXPENSE' && editingMovement.payers.length > 1) {
      const firstAmt = editingMovement.payers[0]!.amountMinor;
      const allSame = editingMovement.payers.every(
        (p) => Math.abs(p.amountMinor - firstAmt) <= 1
      );
      return allSame ? 'EQUAL' : 'EXACT';
    }
    return 'EQUAL';
  });

  const [multiPayerIds, setMultiPayerIds] = useState<string[]>(() => {
    if (editingMovement?.type === 'EXPENSE' && editingMovement.payers.length > 1) {
      return editingMovement.payers.map((p) => p.participantId);
    }
    const seed = [defaultSelfId];
    if (defaultOtherId && defaultOtherId !== defaultSelfId) {
      seed.push(defaultOtherId);
    }
    return seed.filter(Boolean);
  });

  const [multiPayerMethodById, setMultiPayerMethodById] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const p of visibleParticipants) {
      const def = getDefaultMethodForParticipant(
        allMethods,
        p.id,
        defaultSelfId,
        lastPaymentMethodId
      );
      if (def) map[p.id] = def.id;
    }
    if (editingMovement?.type === 'EXPENSE') {
      for (const line of editingMovement.payers) {
        map[line.participantId] = line.paymentMethodId;
      }
    }
    return map;
  });

  const [multiPayerAmountInputs, setMultiPayerAmountInputs] = useState<Record<string, string>>(
    () => {
      const map: Record<string, string> = {};
      if (editingMovement?.type === 'EXPENSE' && editingMovement.payers.length > 1) {
        for (const line of editingMovement.payers) {
          map[line.participantId] = minorToInputString(line.amountMinor);
        }
      }
      return map;
    }
  );

  // Split / beneficiaries (EXPENSE & INCOME)
  const [initialSplit] = useState(() =>
    buildInitialBeneficiaryState(editingMovement, activeParticipantIds)
  );
  const [splitMode, setSplitMode] = useState<SplitMode>(initialSplit.splitMode);
  const [selectedBeneficiaryIds, setSelectedBeneficiaryIds] = useState<string[]>(
    initialSplit.selectedIds
  );
  const [exactInputs, setExactInputs] = useState<Record<string, string>>(
    initialSplit.exactInputs
  );
  const [percentInputs, setPercentInputs] = useState<Record<string, string>>(
    initialSplit.percentInputs
  );
  const [shareValues, setShareValues] = useState<Record<string, number>>(
    initialSplit.shareValues
  );

  // Transfer fields
  const [fromParticipantId, setFromParticipantId] = useState<string>(() => {
    if (editingMovement?.type === 'TRANSFER') return editingMovement.fromParticipantId;
    if (initialTransfer) return initialTransfer.fromParticipantId;
    return defaultSelfId;
  });
  const [toParticipantId, setToParticipantId] = useState<string>(() => {
    if (editingMovement?.type === 'TRANSFER') return editingMovement.toParticipantId;
    if (initialTransfer) return initialTransfer.toParticipantId;
    return defaultOtherId;
  });
  const [openTransferPicker, setOpenTransferPicker] = useState<'from' | 'to' | null>(null);
  const [transferSearch, setTransferSearch] = useState<string>('');
  // Income fields
  const [receivedByParticipantId, setReceivedByParticipantId] = useState<string>(() => {
    if (editingMovement?.type === 'INCOME') return editingMovement.receivedByParticipantId;
    return defaultSelfId;
  });
  const [incomeLiquidityTier, setIncomeLiquidityTier] = useState<LiquidityTier>(() => {
    if (editingMovement?.type === 'INCOME') return editingMovement.liquidityTier;
    return 'IMMEDIATE';
  });

  // Receipt state
  const [compressedReceipt, setCompressedReceipt] = useState<CompressedReceipt | null>(null);
  const [removeReceipt, setRemoveReceipt] = useState<boolean>(false);
  const [isCompressing, setIsCompressing] = useState<boolean>(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  // Submit / validation state
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // --- Derived values ---
  const evalResult = useMemo<ParsedAmountResult>(() => {
    const trimmed = amountText.trim();
    if (!trimmed) return { ok: true, minorUnits: 0 };
    if (trimmed === '.' || trimmed === ',') {
      return { ok: false, message: 'Ingresá un importe válido.' };
    }
    try {
      const minorUnits = toMinorUnits(trimmed);
      return { ok: true, minorUnits };
    } catch {
      return { ok: false, message: 'Ingresá un importe válido.' };
    }
  }, [amountText]);
  const amountMinor = evalResult.ok && evalResult.minorUnits > 0 ? evalResult.minorUnits : 0;

  const isRateInverted = useMemo(() => {
    const editingRate =
      editingMovement?.originalCurrency === currency &&
      editingMovement.exchangeRate > 0 &&
      editingMovement.exchangeRate !== 1
        ? editingMovement.exchangeRate
        : undefined;
    const rateHint = editingRate ?? group.exchangeRates[currency];
    return shouldInvertRateDisplay(group.baseCurrency, currency, rateHint);
  }, [group.baseCurrency, group.exchangeRates, currency, editingMovement]);

  const parsedDisplayRate = useMemo(() => {
    if (currency === group.baseCurrency) return 1;
    return parsePositiveDecimal(exchangeRateText);
  }, [currency, group.baseCurrency, exchangeRateText]);

  const parsedRate = useMemo(() => {
    if (currency === group.baseCurrency) return 1;
    if (parsedDisplayRate === null) return null;
    return fromDisplayRate(parsedDisplayRate, isRateInverted);
  }, [currency, group.baseCurrency, parsedDisplayRate, isRateInverted]);

  const liveRateToBase = useMemo(() => {
    if (currency === group.baseCurrency) return 1;
    if (parsedDisplayRate === null) return null;
    return isRateInverted ? 1 / parsedDisplayRate : parsedDisplayRate;
  }, [currency, group.baseCurrency, parsedDisplayRate, isRateInverted]);

  const cachedRateForCurrency = useMemo(() => {
    if (currency === group.baseCurrency) return undefined;
    const rate = getCachedExchangeRates(group.baseCurrency, 'bolsa', {
      allowStale: true,
    })?.ratesToBase[currency];
    return typeof rate === 'number' && Number.isFinite(rate) && rate > 0
      ? rate
      : undefined;
  }, [currency, group.baseCurrency]);

  const groupRateForCurrency = useMemo(() => {
    if (currency === group.baseCurrency) return undefined;
    const rate = group.exchangeRates[currency];
    return typeof rate === 'number' && Number.isFinite(rate) && rate > 0
      ? rate
      : undefined;
  }, [currency, group.baseCurrency, group.exchangeRates]);

  const referenceRateToBase = useMemo(() => {
    if (currency === group.baseCurrency) return null;
    if (liveRateToBase !== null && Number.isFinite(liveRateToBase) && liveRateToBase > 0) {
      return liveRateToBase;
    }
    return groupRateForCurrency ?? cachedRateForCurrency ?? null;
  }, [
    currency,
    group.baseCurrency,
    liveRateToBase,
    groupRateForCurrency,
    cachedRateForCurrency,
  ]);

  const hasRealReferenceRate =
    currency !== group.baseCurrency && referenceRateToBase !== null;

  const methodById = useMemo(() => {
    const map = new Map<string, PaymentMethod>();
    for (const pm of allMethods) map.set(pm.id, pm);
    return map;
  }, [allMethods]);

  const participantById = useMemo(() => {
    const map = new Map<string, Participant>();
    for (const p of group.participants) map.set(p.id, p);
    return map;
  }, [group.participants]);

  const multiPayerEqualAllocations = useMemo(() => {
    if (
      !isMultiPayer ||
      multiPayerMode !== 'EQUAL' ||
      amountMinor <= 0 ||
      multiPayerIds.length === 0
    ) {
      return null;
    }
    return allocateMinorUnits(
      amountMinor,
      multiPayerIds.map((participantId) => ({ participantId, weight: 1 }))
    );
  }, [isMultiPayer, multiPayerMode, amountMinor, multiPayerIds]);

  const multiPayerExactSummary = useMemo(() => {
    if (!isMultiPayer || multiPayerMode !== 'EXACT') return null;
    let sum = 0;
    let hasInvalid = false;
    for (const id of multiPayerIds) {
      const parsed = parseOptionalMinor(multiPayerAmountInputs[id] ?? '');
      if (!parsed.ok) {
        hasInvalid = true;
      } else {
        sum += parsed.minor;
      }
    }
    return { sum, diff: amountMinor - sum, hasInvalid };
  }, [isMultiPayer, multiPayerMode, multiPayerIds, multiPayerAmountInputs, amountMinor]);

  const togglePanel = (panel: ExpandableSection) => {
    setActivePanel((prev) => (prev === panel ? null : panel));
  };

  const handleSelectCurrency = (code: CurrencyCode) => {
    setCurrency(code);
    if (code === group.baseCurrency) {
      setExchangeRateText('1');
      return;
    }
    const editingRate =
      editingMovement?.originalCurrency === code &&
      editingMovement.exchangeRate > 0 &&
      editingMovement.exchangeRate !== 1
        ? editingMovement.exchangeRate
        : undefined;
    const rateHint = editingRate ?? group.exchangeRates[code];
    const nextInverted = shouldInvertRateDisplay(group.baseCurrency, code, rateHint);
    const rateToUse =
      rateHint ??
      getCachedExchangeRates(group.baseCurrency, 'bolsa', { allowStale: true })
        ?.ratesToBase[code];
    setExchangeRateText(
      rateToUse !== undefined ? formatDisplayRateInput(rateToUse, nextInverted) : ''
    );
  };

  const handleSinglePayerChange = (participantId: string) => {
    setSinglePayerId(participantId);
    const currentMethod = methodById.get(singlePayerMethodId);
    if (
      !currentMethod ||
      (currentMethod.ownerParticipantId && currentMethod.ownerParticipantId !== participantId)
    ) {
      const preferred = getDefaultMethodForParticipant(
        allMethods,
        participantId,
        defaultSelfId,
        lastPaymentMethodId
      );
      if (preferred) setSinglePayerMethodId(preferred.id);
    }
  };

  const handleToggleMultiPayer = () => {
    setIsMultiPayer((prev) => {
      const next = !prev;
      if (next && multiPayerIds.length < 2) {
        const seed = [singlePayerId];
        const other = visibleParticipants.find((p) => p.id !== singlePayerId)?.id;
        if (other) seed.push(other);
        setMultiPayerIds(seed.filter(Boolean));
      }
      if (next && singlePayerMethodId) {
        setMultiPayerMethodById((cur) => ({ ...cur, [singlePayerId]: singlePayerMethodId }));
      }
      return next;
    });
  };

  const handleToggleMultiPayerParticipant = (participantId: string) => {
    setMultiPayerIds((prev) => {
      if (prev.includes(participantId)) {
        return prev.filter((id) => id !== participantId);
      }
      return [...prev, participantId];
    });
    if (!multiPayerMethodById[participantId]) {
      const def = getDefaultMethodForParticipant(
        allMethods,
        participantId,
        defaultSelfId,
        lastPaymentMethodId
      );
      if (def) {
        setMultiPayerMethodById((cur) => ({ ...cur, [participantId]: def.id }));
      }
    }
  };

  const handleMultiPayerModeChange = (mode: MultiPayerMode) => {
    setMultiPayerMode(mode);
    if (mode === 'EXACT' && amountMinor > 0 && multiPayerIds.length > 0) {
      const allEmpty = multiPayerIds.every((id) => !(multiPayerAmountInputs[id] ?? '').trim());
      if (allEmpty) {
        const alloc = allocateMinorUnits(
          amountMinor,
          multiPayerIds.map((participantId) => ({ participantId, weight: 1 }))
        );
        const nextInputs: Record<string, string> = { ...multiPayerAmountInputs };
        for (const id of multiPayerIds) {
          nextInputs[id] = minorToInputString(alloc[id] ?? 0);
        }
        setMultiPayerAmountInputs(nextInputs);
      }
    }
  };

  const handleSplitModeChange = (nextMode: SplitMode) => {
    setSplitMode(nextMode);
    if (nextMode === 'EXACT' && amountMinor > 0 && selectedBeneficiaryIds.length > 0) {
      const allEmpty = selectedBeneficiaryIds.every((id) => !(exactInputs[id] ?? '').trim());
      if (allEmpty) {
        const alloc = allocateMinorUnits(
          amountMinor,
          selectedBeneficiaryIds.map((participantId) => ({ participantId, weight: 1 }))
        );
        const next: Record<string, string> = { ...exactInputs };
        for (const id of selectedBeneficiaryIds) {
          next[id] = minorToInputString(alloc[id] ?? 0);
        }
        setExactInputs(next);
      }
    } else if (nextMode === 'PERCENT' && selectedBeneficiaryIds.length > 0) {
      const allEmpty = selectedBeneficiaryIds.every((id) => !(percentInputs[id] ?? '').trim());
      if (allEmpty) {
        setPercentInputs((prev) => ({
          ...prev,
          ...distributeEqualPercents(selectedBeneficiaryIds),
        }));
      }
    } else if (nextMode === 'SHARES') {
      const selectedSet = new Set(selectedBeneficiaryIds);
      setShareValues((prev) => {
        const next = { ...prev };
        for (const p of visibleParticipants) {
          if (selectedSet.has(p.id)) {
            if ((next[p.id] ?? 0) <= 0) next[p.id] = 1;
          } else {
            next[p.id] = 0;
          }
        }
        return next;
      });
    }
  };

  const handleToggleBeneficiary = (participantId: string) => {
    const isCurrentlySelected = selectedBeneficiaryIds.includes(participantId);
    setSelectedBeneficiaryIds((prev) => {
      if (prev.includes(participantId)) {
        return prev.filter((id) => id !== participantId);
      }
      return [...prev, participantId];
    });
    if (splitMode === 'SHARES') {
      setShareValues((prev) => ({
        ...prev,
        [participantId]: isCurrentlySelected ? 0 : 1,
      }));
    }
  };

  const handleShareChange = (participantId: string, value: number) => {
    const clamped = Math.max(0, value);
    setShareValues((prev) => ({ ...prev, [participantId]: clamped }));
    if (clamped <= 0) {
      setSelectedBeneficiaryIds((prev) => prev.filter((id) => id !== participantId));
    } else {
      setSelectedBeneficiaryIds((prev) =>
        prev.includes(participantId) ? prev : [...prev, participantId]
      );
    }
  };

  const handleSelectAllBeneficiaries = () => {
    const ids = visibleParticipants.map((p) => p.id);
    setSelectedBeneficiaryIds(ids);
    if (splitMode === 'SHARES') {
      setShareValues((prev) => {
        const next = { ...prev };
        for (const id of ids) {
          if ((next[id] ?? 0) <= 0) next[id] = 1;
        }
        return next;
      });
    }
  };

  const handleSelectNoBeneficiaries = () => {
    setSelectedBeneficiaryIds([]);
    if (splitMode === 'SHARES') {
      setShareValues((prev) => {
        const next = { ...prev };
        for (const p of visibleParticipants) {
          next[p.id] = 0;
        }
        return next;
      });
    }
  };

  const handleReceiptChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setReceiptError(null);
    setIsCompressing(true);
    try {
      const result = await compressReceiptImage(file);
      setCompressedReceipt(result);
      setRemoveReceipt(false);
    } catch (err) {
      setReceiptError(
        err instanceof Error ? err.message : 'No se pudo comprimir la foto del ticket.'
      );
    } finally {
      setIsCompressing(false);
    }
  };

  const handleSwapTransferParticipants = () => {
    setFromParticipantId(toParticipantId);
    setToParticipantId(fromParticipantId);
    setOpenTransferPicker(null);
    setTransferSearch('');
  };

  const handleToggleTransferPicker = (target: 'from' | 'to') => {
    setTransferSearch('');
    setOpenTransferPicker((prev) => (prev === target ? null : target));
  };

  const handleSelectTransferParticipant = (target: 'from' | 'to', participantId: string) => {
    if (target === 'from') {
      if (participantId === toParticipantId) {
        setToParticipantId(fromParticipantId);
      }
      setFromParticipantId(participantId);
    } else {
      if (participantId === fromParticipantId) {
        setFromParticipantId(toParticipantId);
      }
      setToParticipantId(participantId);
    }
    setOpenTransferPicker(null);
    setTransferSearch('');
  };

  const showError = (msg: string, panel?: ExpandableSection) => {
    setErrorMessage(msg);
    if (panel) setActivePanel(panel);
    scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const validateAndBuildBeneficiaries = (
    originalAmountMinor: number
  ): { ok: true; beneficiaries: BeneficiarySplit[] } | { ok: false; message: string } => {
    if (selectedBeneficiaryIds.length === 0) {
      return { ok: false, message: 'Elegí al menos una persona para repartir el monto.' };
    }

    if (splitMode === 'EQUAL') {
      return {
        ok: true,
        beneficiaries: selectedBeneficiaryIds.map((participantId) => ({ participantId })),
      };
    }

    if (splitMode === 'EXACT') {
      let sum = 0;
      const list: BeneficiarySplit[] = [];
      for (const participantId of selectedBeneficiaryIds) {
        const parsed = parseOptionalMinor(exactInputs[participantId] ?? '');
        if (!parsed.ok) {
          const name = participantById.get(participantId)?.name ?? 'un participante';
          return { ok: false, message: `El monto exacto de ${name} no es válido.` };
        }
        sum += parsed.minor;
        list.push({ participantId, amountMinor: parsed.minor });
      }
      if (sum !== originalAmountMinor) {
        const diff = originalAmountMinor - sum;
        return {
          ok: false,
          message:
            diff > 0
              ? `En el reparto faltan asignar ${formatMoney(diff, currency)}.`
              : `En el reparto sobran ${formatMoney(-diff, currency)}.`,
        };
      }
      return { ok: true, beneficiaries: list };
    }

    if (splitMode === 'PERCENT') {
      let sum = 0;
      const list: BeneficiarySplit[] = [];
      for (const participantId of selectedBeneficiaryIds) {
        const parsed = parseNonNegativeDecimal(percentInputs[participantId] ?? '');
        if (parsed === null || parsed > 100) {
          const name = participantById.get(participantId)?.name ?? 'un participante';
          return { ok: false, message: `El porcentaje de ${name} debe estar entre 0 y 100.` };
        }
        sum += parsed;
        list.push({ participantId, percent: parsed });
      }
      if (Math.abs(sum - 100) > 1e-4) {
        const diff = 100 - sum;
        return {
          ok: false,
          message:
            diff > 0
              ? `Los porcentajes deben sumar 100% (falta ${formatPercent(diff)}%).`
              : `Los porcentajes deben sumar 100% (sobra ${formatPercent(-diff)}%).`,
        };
      }
      return { ok: true, beneficiaries: list };
    }

    // SHARES
    let totalShares = 0;
    const list: BeneficiarySplit[] = [];
    for (const participantId of selectedBeneficiaryIds) {
      const shares = shareValues[participantId] ?? 0;
      if (!Number.isFinite(shares) || shares < 0) {
        return { ok: false, message: 'Las partes no pueden ser negativas.' };
      }
      totalShares += shares;
      list.push({ participantId, shares });
    }
    if (totalShares <= 0) {
      return { ok: false, message: 'Al menos una persona debe tener más de 0 partes.' };
    }
    return { ok: true, beneficiaries: list };
  };

  const handleSubmit = async () => {
    setErrorMessage(null);

    if (isCompressing) {
      showError('Esperá a que termine de comprimirse la foto del ticket.', 'more');
      return;
    }

    if (!evalResult.ok) {
      showError(evalResult.message);
      return;
    }

    const originalAmountMinor = evalResult.minorUnits;
    if (originalAmountMinor <= 0) {
      showError('El importe debe ser mayor a 0.');
      return;
    }

    const normalizedCurrency = currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(normalizedCurrency)) {
      showError('Elegí una moneda válida de 3 letras.', 'currency');
      return;
    }

    const cachedRate = getCachedExchangeRates(group.baseCurrency, 'bolsa', {
      allowStale: true,
    })?.ratesToBase[normalizedCurrency];
    const groupRate = group.exchangeRates[normalizedCurrency];
    const fallbackRate =
      (typeof groupRate === 'number' && Number.isFinite(groupRate) && groupRate > 0
        ? groupRate
        : undefined) ??
      (typeof cachedRate === 'number' && Number.isFinite(cachedRate) && cachedRate > 0
        ? cachedRate
        : undefined) ??
      1;
    const effectiveRate =
      normalizedCurrency === group.baseCurrency
        ? 1
        : parsedRate !== null && Number.isFinite(parsedRate) && parsedRate > 0
          ? parsedRate
          : fallbackRate;

    if (!date.trim()) {
      showError('Elegí una fecha válida.', 'more');
      return;
    }

    const cleanNotes = notes.trim() || undefined;
    let payload: CreateMovementInput;
    let usedSelfMethodId: string | null = null;

    if (movementType === 'EXPENSE') {
      const resolvedCategoryId = categoryId || getDefaultCategoryId(group.categories);
      const resolvedCategory = group.categories.find((c) => c.id === resolvedCategoryId);
      const cleanTitle = title.trim() || resolvedCategory?.name || 'Gasto';

      let payers: PayerLine[];
      if (!isMultiPayer) {
        const pm = methodById.get(singlePayerMethodId);
        if (!singlePayerId || !pm) {
          showError('Elegí quién pagó y el medio de pago.', 'payers');
          return;
        }
        payers = [
          {
            participantId: singlePayerId,
            paymentMethodId: pm.id,
            liquidityTier: pm.liquidityTier,
            amountMinor: originalAmountMinor,
          },
        ];
      } else {
        if (multiPayerIds.length === 0) {
          showError('Elegí al menos una persona que haya pagado.', 'payers');
          return;
        }
        if (multiPayerMode === 'EQUAL') {
          if (originalAmountMinor < multiPayerIds.length) {
            showError(
              'El importe es muy chico para dividir en partes iguales entre tantos pagadores.',
              'payers'
            );
            return;
          }
          const alloc = allocateMinorUnits(
            originalAmountMinor,
            multiPayerIds.map((participantId) => ({ participantId, weight: 1 }))
          );
          payers = [];
          for (const participantId of multiPayerIds) {
            const pmId = multiPayerMethodById[participantId] ?? allMethods[0]?.id;
            const pm = pmId ? methodById.get(pmId) : undefined;
            if (!pm) {
              showError('Elegí el medio de pago de cada pagador.', 'payers');
              return;
            }
            const lineMinor = alloc[participantId] ?? 0;
            if (lineMinor <= 0) {
              showError('Cada pagador debe aportar un monto mayor a 0.', 'payers');
              return;
            }
            payers.push({
              participantId,
              paymentMethodId: pm.id,
              liquidityTier: pm.liquidityTier,
              amountMinor: lineMinor,
            });
          }
        } else {
          let sum = 0;
          payers = [];
          for (const participantId of multiPayerIds) {
            const parsed = parseOptionalMinor(multiPayerAmountInputs[participantId] ?? '');
            if (!parsed.ok) {
              const name = participantById.get(participantId)?.name ?? 'un pagador';
              showError(`El monto pagado por ${name} no es válido.`, 'payers');
              return;
            }
            if (parsed.minor <= 0) {
              const name = participantById.get(participantId)?.name ?? 'un pagador';
              showError(
                `El monto de ${name} debe ser mayor a 0 (o desmarcalo).`,
                'payers'
              );
              return;
            }
            const pmId = multiPayerMethodById[participantId] ?? allMethods[0]?.id;
            const pm = pmId ? methodById.get(pmId) : undefined;
            if (!pm) {
              showError('Elegí el medio de pago de cada pagador.', 'payers');
              return;
            }
            sum += parsed.minor;
            payers.push({
              participantId,
              paymentMethodId: pm.id,
              liquidityTier: pm.liquidityTier,
              amountMinor: parsed.minor,
            });
          }
          if (sum !== originalAmountMinor) {
            const diff = originalAmountMinor - sum;
            showError(
              diff > 0
                ? `Los pagos no alcanzan el total: restan ${formatMoney(diff, normalizedCurrency)}.`
                : `Los pagos superan el total: sobran ${formatMoney(-diff, normalizedCurrency)}.`,
              'payers'
            );
            return;
          }
        }
      }

      const splitResult = validateAndBuildBeneficiaries(originalAmountMinor);
      if (!splitResult.ok) {
        showError(splitResult.message, 'split');
        return;
      }

      if (myParticipantId) {
        const myLine = payers.find((line) => line.participantId === myParticipantId);
        if (myLine) usedSelfMethodId = myLine.paymentMethodId;
      }

      payload = {
        type: 'EXPENSE',
        title: cleanTitle,
        date,
        originalAmountMinor,
        originalCurrency: normalizedCurrency,
        exchangeRate: effectiveRate,
        notes: cleanNotes,
        categoryId: resolvedCategoryId,
        payers,
        splitMode,
        beneficiaries: splitResult.beneficiaries,
      };
    } else if (movementType === 'TRANSFER') {
      if (!fromParticipantId || !toParticipantId) {
        showError('Elegí quién paga y quién recibe el pago.');
        return;
      }
      if (fromParticipantId === toParticipantId) {
        showError('Quien envía y quien recibe el pago deben ser personas distintas.');
        return;
      }
      const fromName = participantById.get(fromParticipantId)?.name ?? 'Participante';
      const toName = participantById.get(toParticipantId)?.name ?? 'Participante';
      const cleanTitle = title.trim() || `Pago de ${fromName} a ${toName}`;

      payload = {
        type: 'TRANSFER',
        title: cleanTitle,
        date,
        originalAmountMinor,
        originalCurrency: normalizedCurrency,
        exchangeRate: effectiveRate,
        notes: cleanNotes,
        fromParticipantId,
        toParticipantId,
        allocation:
          editingMovement?.type === 'TRANSFER'
            ? editingMovement.allocation
            : (initialTransfer?.allocation ?? 'AUTO'),
      };
    } else {
      const cleanTitle = title.trim();
      if (!cleanTitle) {
        showError('Escribí un título para el ingreso.');
        return;
      }
      if (!receivedByParticipantId) {
        showError('Elegí quién recibió el dinero.', 'payers');
        return;
      }
      const splitResult = validateAndBuildBeneficiaries(originalAmountMinor);
      if (!splitResult.ok) {
        showError(splitResult.message, 'split');
        return;
      }

      payload = {
        type: 'INCOME',
        title: cleanTitle,
        date,
        originalAmountMinor,
        originalCurrency: normalizedCurrency,
        exchangeRate: effectiveRate,
        notes: cleanNotes,
        receivedByParticipantId,
        liquidityTier: incomeLiquidityTier,
        splitMode,
        beneficiaries: splitResult.beneficiaries,
      };
    }

    setIsSaving(true);
    try {
      if (isEditing && editingMovement) {
        const updatePayload: UpdateMovementInput =
          payload.type === 'EXPENSE'
            ? {
                title: payload.title,
                date: payload.date,
                originalAmountMinor: payload.originalAmountMinor,
                originalCurrency: payload.originalCurrency,
                exchangeRate: payload.exchangeRate,
                notes: payload.notes,
                categoryId: payload.categoryId,
                payers: payload.payers,
                splitMode: payload.splitMode,
                beneficiaries: payload.beneficiaries,
              }
            : payload.type === 'TRANSFER'
              ? {
                  title: payload.title,
                  date: payload.date,
                  originalAmountMinor: payload.originalAmountMinor,
                  originalCurrency: payload.originalCurrency,
                  exchangeRate: payload.exchangeRate,
                  notes: payload.notes,
                  fromParticipantId: payload.fromParticipantId,
                  toParticipantId: payload.toParticipantId,
                  allocation: payload.allocation,
                }
              : {
                  title: payload.title,
                  date: payload.date,
                  originalAmountMinor: payload.originalAmountMinor,
                  originalCurrency: payload.originalCurrency,
                  exchangeRate: payload.exchangeRate,
                  notes: payload.notes,
                  receivedByParticipantId: payload.receivedByParticipantId,
                  liquidityTier: payload.liquidityTier,
                  splitMode: payload.splitMode,
                  beneficiaries: payload.beneficiaries,
                };

        await onUpdateMovement(editingMovement.id, updatePayload, {
          receipt: compressedReceipt,
          removeReceipt: removeReceipt && !compressedReceipt,
        });
        if (usedSelfMethodId) onPaymentMethodUsed(usedSelfMethodId);
        onToast('Cambios guardados');
      } else {
        await onCreateMovement(payload, compressedReceipt);
        if (usedSelfMethodId) onPaymentMethodUsed(usedSelfMethodId);
        onToast(
          payload.type === 'EXPENSE'
            ? 'Gasto guardado'
            : payload.type === 'TRANSFER'
              ? 'Pago registrado'
              : 'Ingreso guardado'
        );
      }
      onClose();
    } catch (err) {
      showError(
        err instanceof Error ? err.message : 'No se pudo guardar el movimiento. Intentá de nuevo.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  // --- Calm summary labels ---
  const singlePayer = participantById.get(singlePayerId);
  const singlePayerLabel = getParticipantLabel(singlePayer, myParticipantId, { shortSelf: true });

  const payerRowSummary = isMultiPayer
    ? `${multiPayerIds.length} personas`
    : singlePayerLabel;

  const allActiveSelected =
    activeParticipantIds.length > 0 &&
    activeParticipantIds.every((id) => selectedBeneficiaryIds.includes(id)) &&
    selectedBeneficiaryIds.length === visibleParticipants.length;

  const splitRowSummary = (() => {
    if (selectedBeneficiaryIds.length === 0) return 'Nadie seleccionado';
    if (splitMode === 'EXACT') return 'Montos exactos';
    if (splitMode === 'PERCENT') return 'Porcentajes';
    if (splitMode === 'SHARES') return 'Por partes';
    if (allActiveSelected) return `Todos (${selectedBeneficiaryIds.length})`;
    return `${selectedBeneficiaryIds.length} de ${visibleParticipants.length} personas`;
  })();

  const hasExistingReceipt =
    Boolean(editingMovement?.hasReceipt) && !removeReceipt && !compressedReceipt;
  const hasAnyReceipt = Boolean(compressedReceipt) || hasExistingReceipt;
  const todayStr = getTodayLocalDate();
  const isForeignCurrency = currency !== group.baseCurrency;

  const selectedCategory = useMemo(
    () =>
      sortedCategories.find((cat) => cat.id === categoryId) ?? sortedCategories[0],
    [sortedCategories, categoryId]
  );
  const selectedCategoryName = selectedCategory?.name ?? 'Gasto';

  const moreSummaryText = (() => {
    const parts: string[] = [];
    if (date !== todayStr) {
      const [, m, d] = date.split('-');
      parts.push(d && m ? `${d}/${m}` : date);
    }
    if (isForeignCurrency && hasRealReferenceRate && referenceRateToBase !== null) {
      parts.push(
        formatRatePairLabel(referenceRateToBase, group.baseCurrency, currency)
      );
    }
    if (hasAnyReceipt) parts.push('Ticket');
    if (notes.trim()) parts.push('Nota');
    return parts.join(' · ');
  })();

  const sheetTitle = isEditing
    ? editingMovement.type === 'EXPENSE'
      ? 'Editar gasto'
      : editingMovement.type === 'TRANSFER'
        ? 'Editar pago'
        : 'Editar ingreso'
    : movementType === 'EXPENSE'
      ? 'Nuevo gasto'
      : movementType === 'TRANSFER'
        ? 'Registrar pago'
        : 'Nuevo ingreso';

  const submitLabel = isSaving
    ? 'Guardando…'
    : isEditing
      ? 'Guardar cambios'
      : movementType === 'EXPENSE'
        ? 'Guardar gasto'
        : movementType === 'TRANSFER'
          ? 'Guardar pago'
          : 'Guardar ingreso';

  const renderReceiptSection = () => (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[var(--fg-secondary)]">
          Foto del ticket (opcional)
        </span>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleReceiptChange}
          className="sr-only"
          aria-hidden="true"
        />
        <button
          type="button"
          disabled={isCompressing}
          onClick={() => fileInputRef.current?.click()}
          className="pressable hover-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--fg-primary)] disabled:opacity-50"
        >
          <ImagePlus className="h-4 w-4" />
          <span>
            {isCompressing
              ? 'Comprimiendo…'
              : hasAnyReceipt
                ? 'Reemplazar'
                : 'Adjuntar foto'}
          </span>
        </button>
      </div>

      {isCompressing && (
        <p className="rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--fg-secondary)]">
          Comprimiendo ticket…
        </p>
      )}

      {receiptError && (
        <p className="rounded-xl border border-[var(--now-border)] bg-[var(--now-bg)] px-3 py-2 text-xs font-semibold text-[var(--now-fg)]">
          {receiptError}
        </p>
      )}

      {compressedReceipt && (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
          <img
            src={compressedReceipt.dataUrl}
            alt="Vista previa del ticket adjunto"
            className="h-16 w-16 shrink-0 rounded-lg border border-[var(--border-subtle)] object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-[var(--fg-primary)]">
              Ticket listo para guardar
            </p>
            <p className="text-xs text-[var(--fg-muted)] tabular-nums">
              {(compressedReceipt.sizeBytes / 1024).toFixed(1)} KB · {compressedReceipt.width}×
              {compressedReceipt.height}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setCompressedReceipt(null);
              if (editingMovement?.hasReceipt) {
                setRemoveReceipt(true);
              }
            }}
            className="pressable hover-surface flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--now-fg)]"
            aria-label="Quitar foto del ticket"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}

      {hasExistingReceipt && !compressedReceipt && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
          <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-[var(--fg-secondary)]">
            <Paperclip className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" />
            <span className="truncate">Este movimiento ya tiene un ticket adjunto.</span>
          </div>
          <button
            type="button"
            onClick={() => setRemoveReceipt(true)}
            className="pressable hover-surface min-h-[44px] shrink-0 rounded-xl px-3 text-xs font-semibold text-[var(--now-fg)]"
          >
            Quitar
          </button>
        </div>
      )}

      {isEditing && editingMovement.hasReceipt && removeReceipt && !compressedReceipt && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--now-border)] bg-[var(--now-bg)] px-3 py-2 text-xs text-[var(--now-fg)]">
          <span>El ticket se eliminará al guardar.</span>
          <button
            type="button"
            onClick={() => setRemoveReceipt(false)}
            className="pressable min-h-[44px] rounded-xl px-3 font-semibold underline"
          >
            Deshacer
          </button>
        </div>
      )}
    </div>
  );

  const renderMoreOptionsBlock = () => {
    const expanded = activePanel === 'more';
    return (
      <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <button
          type="button"
          onClick={() => togglePanel('more')}
          aria-expanded={expanded}
          className="pressable hover-surface flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 text-left"
        >
          <span className="flex shrink-0 items-center gap-2.5 text-sm font-semibold text-[var(--fg-secondary)]">
            <SlidersHorizontal className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" />
            <span>Más opciones</span>
          </span>
          <span className="flex min-w-0 items-center gap-1.5">
            {moreSummaryText && (
              <span className="truncate text-xs font-medium text-[var(--fg-muted)]">
                {moreSummaryText}
              </span>
            )}
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[var(--fg-muted)] transition-transform duration-200 ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>

        <Collapsible open={expanded}>
          <div className="space-y-4 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/45 p-3.5">
            {movementType === 'TRANSFER' && (
              <div className="space-y-1">
                <label
                  htmlFor="transfer-title"
                  className="text-xs font-bold text-[var(--fg-secondary)]"
                >
                  Título (opcional)
                </label>
                <input
                  id="transfer-title"
                  type="text"
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={`Pago de ${
                    participantById.get(fromParticipantId)?.name ?? '…'
                  } a ${participantById.get(toParticipantId)?.name ?? '…'}`}
                  className="min-h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-base font-medium text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)]"
                />
              </div>
            )}

            <div className="min-w-0 space-y-1 overflow-hidden">
              <label
                htmlFor="movement-date"
                className="flex items-center gap-1.5 text-xs font-bold text-[var(--fg-secondary)]"
              >
                <Calendar className="h-3.5 w-3.5 text-[var(--fg-muted)]" />
                <span>Fecha</span>
              </label>
              <input
                id="movement-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="block min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-left text-base sm:text-sm font-semibold text-[var(--fg-primary)] tabular-nums"
              />
            </div>

            {isForeignCurrency && (
              <div className="space-y-1.5">
                <label
                  htmlFor="exchange-rate-more"
                  className="text-xs font-bold text-[var(--fg-secondary)]"
                >
                  Cotización de referencia (opcional)
                </label>
                <div className="flex items-center gap-2">
                  <span className="shrink-0 text-sm font-medium text-[var(--fg-secondary)]">
                    1 {isRateInverted ? group.baseCurrency : currency} =
                  </span>
                  <input
                    id="exchange-rate-more"
                    type="text"
                    inputMode="decimal"
                    value={exchangeRateText}
                    onChange={(e) => setExchangeRateText(e.target.value)}
                    placeholder={isRateInverted ? 'Ej. 1659,5' : 'Ej. 1,09'}
                    className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-right text-base font-bold text-[var(--fg-primary)] tabular-nums"
                  />
                  <span className="shrink-0 text-sm font-semibold text-[var(--fg-secondary)]">
                    {isRateInverted ? currency : group.baseCurrency}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
                  Solo para ver equivalencias aproximadas. Los saldos se llevan por separado en cada moneda.
                </p>
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor="movement-notes"
                className="text-xs font-bold text-[var(--fg-secondary)]"
              >
                Notas (opcional)
              </label>
              <textarea
                id="movement-notes"
                rows={2}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Incluye propina o algún detalle útil"
                className="w-full resize-none rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-base text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)]"
              />
            </div>

            {renderReceiptSection()}
          </div>
        </Collapsible>
      </div>
    );
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={sheetTitle}
      footer={
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isSaving || isCompressing}
          className="pressable flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-[var(--action-bg)] px-4 text-sm font-bold text-[var(--action-fg)] disabled:opacity-50"
        >
          {submitLabel}
        </button>
      }
    >
      <div ref={scrollBodyRef}>
        {/* Selector de tipo anclado arriba (colapsable suave, sin saltos al cambiar de tab) */}
        {!isEditing && !isLockedTransfer && (
          <Collapsible open={showTypePicker}>
            <div className="pb-3.5">
              <div
                className="relative grid grid-cols-3 rounded-xl border border-[var(--border-subtle)]/70 bg-[var(--bg-subtle)] p-1"
                role="tablist"
                aria-label="Tipo de movimiento"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-lg bg-[var(--bg-surface)] shadow-sm segmented-indicator"
                  style={{ transform: `translateX(${activeTypeIndex * 100}%)` }}
                />
                {MOVEMENT_TYPE_TABS.map((tab) => {
                  const active = movementType === tab.value;
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleSelectMovementType(tab.value)}
                      className={`relative z-10 min-h-[44px] rounded-lg text-xs font-bold transition-colors duration-150 ${
                        active
                          ? 'text-[var(--fg-primary)]'
                          : 'text-[var(--fg-secondary)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </Collapsible>
        )}

        {/* Validation / submit error banner */}
        {errorMessage && (
          <div
            role="alert"
            className="mb-3.5 rounded-2xl border border-[var(--now-border)] bg-[var(--now-bg)] px-3.5 py-2.5 text-sm font-semibold text-[var(--now-fg)]"
          >
            {errorMessage}
          </div>
        )}

        <div
          key={movementType}
          className={
            typeDirection === 'right'
              ? 'animate-view-from-right'
              : typeDirection === 'left'
                ? 'animate-view-from-left'
                : undefined
          }
        >
        {/* ================= GASTO ================= */}
        {movementType === 'EXPENSE' && (
          <div className="space-y-3.5">
            {/* 2. Monto protagonista y limpio */}
            <div>
              <AmountHero
                amountText={amountText}
                onAmountTextChange={setAmountText}
                currency={currency}
                baseCurrency={group.baseCurrency}
                parsedRate={hasRealReferenceRate ? referenceRateToBase : null}
                evalResult={evalResult}
                currencyExpanded={activePanel === 'currency'}
                onToggleCurrency={() => togglePanel('currency')}
                inputRef={amountInputRef}
              />

              <Collapsible open={activePanel === 'currency'}>
                <div className="pt-2.5">
                  <CurrencyPanel
                    group={group}
                    currency={currency}
                    onSelectCurrency={handleSelectCurrency}
                  />
                </div>
              </Collapsible>
            </div>

            {/* 3. Categoría primero en fila horizontal scrolleable + detalle opcional */}
            <div className="space-y-2.5">
              <div
                className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5"
                role="group"
                aria-label="Categoría del gasto"
              >
                {sortedCategories.map((cat) => {
                  const selected = categoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryId(cat.id)}
                      aria-pressed={selected}
                      className={`pressable inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition-colors ${
                        selected
                          ? 'border-[var(--action-bg)] bg-[var(--action-bg)] text-[var(--action-fg)]'
                          : 'hover-surface border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-secondary)]'
                      }`}
                    >
                      <CategoryIcon name={cat.icon} className="h-3.5 w-3.5 shrink-0" />
                      <span>{cat.name}</span>
                    </button>
                  );
                })}
              </div>

              <div>
                <label htmlFor="expense-title" className="sr-only">
                  Detalle opcional del gasto
                </label>
                <input
                  id="expense-title"
                  type="text"
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={`Detalle (opcional · ${selectedCategoryName})`}
                  className="min-h-[48px] w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-base font-semibold text-[var(--fg-primary)] placeholder:font-normal placeholder:text-[var(--fg-muted)] focus:border-[var(--fg-primary)] focus:outline-none"
                />
              </div>
            </div>

            {/* 4. Tarjeta Pagó — con margen inferior propio respecto a Participan */}
            <div className="mb-3.5 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <button
                type="button"
                onClick={() => togglePanel('payers')}
                aria-expanded={activePanel === 'payers'}
                className="pressable hover-surface flex min-h-[56px] w-full items-center justify-between gap-3 px-3.5 py-2 text-left"
              >
                <span className="shrink-0 text-sm font-semibold text-[var(--fg-secondary)]">
                  Pagó
                </span>
                <span className="flex min-w-0 items-center gap-2">
                  {!isMultiPayer && singlePayer && (
                    <ParticipantAvatar
                      name={singlePayer.name}
                      id={singlePayer.id}
                      size="xs"
                    />
                  )}
                  <span className="truncate text-sm font-bold text-[var(--fg-primary)]">
                    {payerRowSummary}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[var(--fg-muted)] transition-transform duration-200 ${
                      activePanel === 'payers' ? 'rotate-180' : ''
                    }`}
                  />
                </span>
              </button>

              <Collapsible open={activePanel === 'payers'}>
                <div className="space-y-4 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/45 px-3.5 pt-3.5 pb-4">
                  {!isMultiPayer ? (
                    <div className="pb-1">
                      <span className="mb-2.5 block text-xs font-bold text-[var(--fg-secondary)]">
                        ¿Quién pagó?
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {visibleParticipants.map((p) => {
                          const selected = singlePayerId === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleSinglePayerChange(p.id)}
                              aria-pressed={selected}
                              className={`pressable inline-flex min-h-[44px] items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-colors ${
                                selected
                                  ? 'border-[var(--action-bg)] bg-[var(--action-bg)] text-[var(--action-fg)]'
                                  : 'hover-surface border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-primary)]'
                              }`}
                            >
                              <ParticipantAvatar name={p.name} id={p.id} size="xs" />
                              <span>
                                {getParticipantLabel(p, myParticipantId, { markSelf: true })}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div
                        className="grid grid-cols-2 gap-1 rounded-full bg-[var(--bg-subtle)] p-1"
                        role="tablist"
                        aria-label="Modo de varios pagadores"
                      >
                        {(
                          [
                            { value: 'EQUAL', label: 'En partes iguales' },
                            { value: 'EXACT', label: 'Montos exactos' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            role="tab"
                            aria-selected={multiPayerMode === opt.value}
                            onClick={() => handleMultiPayerModeChange(opt.value)}
                            className={`pressable min-h-[44px] rounded-full text-xs font-bold transition-colors ${
                              multiPayerMode === opt.value
                                ? 'bg-[var(--bg-surface)] text-[var(--fg-primary)] shadow-sm'
                                : 'text-[var(--fg-secondary)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      {multiPayerMode === 'EXACT' && multiPayerExactSummary && (
                        <div
                          className={`flex min-h-[40px] items-center justify-between rounded-xl border px-3 py-2 text-xs font-bold tabular-nums ${
                            multiPayerExactSummary.hasInvalid
                              ? 'border-[var(--now-border)] bg-[var(--now-bg)] text-[var(--now-fg)]'
                              : multiPayerExactSummary.diff === 0 && amountMinor > 0
                                ? 'border-[var(--later-border)] bg-[var(--later-bg)] text-[var(--later-fg)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-secondary)]'
                          }`}
                        >
                          <span>
                            {multiPayerExactSummary.hasInvalid
                              ? 'Revisá los montos ingresados'
                              : amountMinor === 0 && multiPayerExactSummary.sum === 0
                                ? 'Ingresá el importe total del gasto'
                                : multiPayerExactSummary.diff === 0
                                  ? '✓ Total completo'
                                  : multiPayerExactSummary.diff > 0
                                    ? `Faltan ${formatMoney(multiPayerExactSummary.diff, currency)}`
                                    : `Sobran ${formatMoney(Math.abs(multiPayerExactSummary.diff), currency)}`}
                          </span>
                          <span>{formatMoney(multiPayerExactSummary.sum, currency)}</span>
                        </div>
                      )}

                      <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                        {visibleParticipants.map((p) => {
                          const checked = multiPayerIds.includes(p.id);

                          return (
                            <div key={p.id} className="px-3 py-2.5">
                              <div className="flex min-h-[44px] items-center gap-2.5">
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={checked}
                                  onClick={() => handleToggleMultiPayerParticipant(p.id)}
                                  className="pressable flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 text-left"
                                >
                                  <span
                                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                                      checked
                                        ? 'border-[var(--action-bg)] bg-[var(--action-bg)] text-[var(--action-fg)]'
                                        : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                                    }`}
                                  >
                                    {checked && (
                                      <Check className="h-3.5 w-3.5" strokeWidth={2.75} />
                                    )}
                                  </span>
                                  <ParticipantAvatar name={p.name} id={p.id} size="sm" />
                                  <span className="truncate text-sm font-semibold text-[var(--fg-primary)]">
                                    {getParticipantLabel(p, myParticipantId, { markSelf: true })}
                                  </span>
                                </button>

                                {checked &&
                                  multiPayerMode === 'EQUAL' &&
                                  multiPayerEqualAllocations && (
                                    <span className="shrink-0 text-sm font-bold text-[var(--fg-primary)] tabular-nums">
                                      {formatMoney(multiPayerEqualAllocations[p.id] ?? 0, currency)}
                                    </span>
                                  )}

                                {checked && multiPayerMode === 'EXACT' && (
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={multiPayerAmountInputs[p.id] ?? ''}
                                    onChange={(e) =>
                                      setMultiPayerAmountInputs((cur) => ({
                                        ...cur,
                                        [p.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="0,00"
                                    aria-label={`Monto pagado por ${p.name}`}
                                    className="h-11 w-28 shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-right text-base sm:text-sm font-bold text-[var(--fg-primary)] tabular-nums"
                                  />
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Botón discreto para cambiar entre uno y varios pagadores */}
                  <div className="flex items-center justify-end border-t border-[var(--border-subtle)]/70 pt-2">
                    <button
                      type="button"
                      onClick={handleToggleMultiPayer}
                      className="pressable inline-flex min-h-[44px] items-center rounded-full px-3.5 text-xs font-bold text-[var(--fg-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--fg-primary)]"
                    >
                      {isMultiPayer ? 'Pagó una sola persona' : 'Pagaron entre varios'}
                    </button>
                  </div>
                </div>
              </Collapsible>
            </div>

            {/* 5. Tarjeta Participan */}
            <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <button
                type="button"
                onClick={() => togglePanel('split')}
                aria-expanded={activePanel === 'split'}
                className="pressable hover-surface flex min-h-[56px] w-full items-center justify-between gap-3 px-3.5 py-2 text-left"
              >
                <span className="shrink-0 text-sm font-semibold text-[var(--fg-secondary)]">
                  Participan
                </span>
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-bold text-[var(--fg-primary)]">
                    {splitRowSummary}
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[var(--fg-muted)] transition-transform duration-200 ${
                      activePanel === 'split' ? 'rotate-180' : ''
                    }`}
                  />
                </span>
              </button>

              <Collapsible open={activePanel === 'split'}>
                <SplitEditor
                  participants={visibleParticipants}
                  myParticipantId={myParticipantId}
                  currency={currency}
                  amountMinor={amountMinor}
                  splitMode={splitMode}
                  selectedIds={selectedBeneficiaryIds}
                  exactInputs={exactInputs}
                  percentInputs={percentInputs}
                  shareValues={shareValues}
                  onSplitModeChange={handleSplitModeChange}
                  onToggleParticipant={handleToggleBeneficiary}
                  onSelectAll={handleSelectAllBeneficiaries}
                  onSelectNone={handleSelectNoBeneficiaries}
                  onExactChange={(id, val) => setExactInputs((prev) => ({ ...prev, [id]: val }))}
                  onPercentChange={(id, val) =>
                    setPercentInputs((prev) => ({ ...prev, [id]: val }))
                  }
                  onShareChange={handleShareChange}
                />
              </Collapsible>
            </div>

            {/* 5. Un único bloque colapsable: Más opciones */}
            {renderMoreOptionsBlock()}
          </div>
        )}

        {/* ================= REEMBOLSO ================= */}
        {movementType === 'TRANSFER' && (
          <div className="space-y-3.5">
            <div>
              <AmountHero
                amountText={amountText}
                onAmountTextChange={setAmountText}
                currency={currency}
                baseCurrency={group.baseCurrency}
                parsedRate={hasRealReferenceRate ? referenceRateToBase : null}
                evalResult={evalResult}
                currencyExpanded={activePanel === 'currency'}
                onToggleCurrency={() => togglePanel('currency')}
                inputRef={amountInputRef}
              />

              <Collapsible open={activePanel === 'currency'}>
                <div className="pt-2.5">
                  <CurrencyPanel
                    group={group}
                    currency={currency}
                    onSelectCurrency={handleSelectCurrency}
                  />
                </div>
              </Collapsible>
            </div>

            {isLockedTransfer ? (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                <div className="min-w-0 flex-1 space-y-1">
                  <span className="block text-[11px] font-bold uppercase tracking-wide text-[var(--fg-muted)]">
                    De
                  </span>
                  <div className="flex min-w-0 items-center gap-2">
                    <ParticipantAvatar
                      name={participantById.get(fromParticipantId)?.name ?? '?'}
                      id={fromParticipantId}
                      size="sm"
                    />
                    <span className="truncate text-sm font-bold text-[var(--fg-primary)]">
                      {participantById.get(fromParticipantId)?.name ?? 'Participante'}
                    </span>
                    {fromParticipantId === myParticipantId && (
                      <span className="shrink-0 text-xs font-semibold text-[var(--fg-muted)]">
                        (vos)
                      </span>
                    )}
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
                      {participantById.get(toParticipantId)?.name ?? 'Participante'}
                    </span>
                    {toParticipantId === myParticipantId && (
                      <span className="shrink-0 text-xs font-semibold text-[var(--fg-muted)]">
                        (vos)
                      </span>
                    )}
                    <ParticipantAvatar
                      name={participantById.get(toParticipantId)?.name ?? '?'}
                      id={toParticipantId}
                      size="sm"
                    />
                  </div>
                </div>
              </div>
            ) : (
              (() => {
                const fromParticipant = participantById.get(fromParticipantId);
                const toParticipant = participantById.get(toParticipantId);
                const showTransferSearch =
                  activeParticipants.length >= 6 || visibleParticipants.length >= 6;

                const renderTransferPicker = (target: 'from' | 'to') => {
                  const selectedId =
                    target === 'from' ? fromParticipantId : toParticipantId;
                  const query = transferSearch.trim().toLowerCase();
                  const filteredParticipants = query
                    ? visibleParticipants.filter((p) =>
                        p.name.toLowerCase().includes(query)
                      )
                    : visibleParticipants;

                  return (
                    <div className="space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/45 p-3">
                      {showTransferSearch && (
                        <div className="relative flex items-center">
                          <Search
                            className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--fg-muted)]"
                            aria-hidden="true"
                          />
                          <input
                            type="text"
                            value={transferSearch}
                            onChange={(e) => setTransferSearch(e.target.value)}
                            placeholder="Buscar persona…"
                            aria-label={
                              target === 'from'
                                ? 'Buscar quién paga'
                                : 'Buscar quién recibe'
                            }
                            className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pr-3 pl-9 text-base font-medium text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] focus:border-[var(--fg-primary)] focus:outline-none sm:text-sm"
                          />
                        </div>
                      )}

                      {filteredParticipants.length === 0 ? (
                        <p className="py-4 text-center text-xs font-medium text-[var(--fg-muted)]">
                          No encontramos a nadie con ese nombre.
                        </p>
                      ) : (
                        <div
                          className="max-h-56 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                          role="listbox"
                          aria-label={
                            target === 'from'
                              ? 'Elegir quién paga'
                              : 'Elegir quién recibe'
                          }
                        >
                          {filteredParticipants.map((p) => {
                            const selected = p.id === selectedId;
                            return (
                              <button
                                key={p.id}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                onClick={() =>
                                  handleSelectTransferParticipant(target, p.id)
                                }
                                className={`pressable flex min-h-[44px] w-full items-center justify-between gap-2.5 px-3 py-2 text-left transition-colors ${
                                  selected
                                    ? 'bg-[var(--bg-subtle)]/75'
                                    : 'hover-surface'
                                }`}
                              >
                                <span className="flex min-w-0 flex-1 items-center gap-2.5">
                                  <ParticipantAvatar
                                    name={p.name}
                                    id={p.id}
                                    size="xs"
                                  />
                                  <span className="flex min-w-0 items-center gap-1.5">
                                    <span
                                      className={`truncate text-sm ${
                                        selected
                                          ? 'font-bold text-[var(--fg-primary)]'
                                          : 'font-semibold text-[var(--fg-primary)]'
                                      }`}
                                    >
                                      {p.name}
                                    </span>
                                    {p.id === myParticipantId && (
                                      <span className="shrink-0 text-xs font-semibold text-[var(--fg-muted)]">
                                        (vos)
                                      </span>
                                    )}
                                    {!p.active && (
                                      <span className="shrink-0 text-xs font-normal text-[var(--fg-muted)]">
                                        (inactivo)
                                      </span>
                                    )}
                                  </span>
                                </span>
                                {selected && (
                                  <Check
                                    className="h-4 w-4 shrink-0 text-[var(--fg-primary)]"
                                    strokeWidth={2.5}
                                    aria-hidden="true"
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                };

                return (
                  <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                    {/* De */}
                    <button
                      type="button"
                      onClick={() => handleToggleTransferPicker('from')}
                      aria-expanded={openTransferPicker === 'from'}
                      className="pressable hover-surface flex min-h-[56px] w-full items-center justify-between gap-3 px-3.5 py-2 text-left"
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span className="w-10 shrink-0 text-[11px] font-bold uppercase tracking-wide text-[var(--fg-muted)]">
                          De
                        </span>
                        <ParticipantAvatar
                          name={fromParticipant?.name ?? '?'}
                          id={fromParticipantId}
                          size="sm"
                        />
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-[var(--fg-primary)]">
                            {fromParticipant?.name ?? 'Participante'}
                          </span>
                          {fromParticipantId === myParticipantId && (
                            <span className="shrink-0 text-xs font-semibold text-[var(--fg-muted)]">
                              (vos)
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--fg-secondary)]">
                        <span>Cambiar</span>
                        <ChevronDown
                          className={`h-4 w-4 text-[var(--fg-muted)] transition-transform duration-200 ${
                            openTransferPicker === 'from' ? 'rotate-180' : ''
                          }`}
                        />
                      </span>
                    </button>

                    <Collapsible open={openTransferPicker === 'from'}>
                      {renderTransferPicker('from')}
                    </Collapsible>

                    {/* Divider con Invertir */}
                    <div className="flex items-center px-3.5">
                      <div
                        className="h-px flex-1 bg-[var(--border-subtle)]"
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        onClick={handleSwapTransferParticipants}
                        className="pressable hover-surface mx-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3 text-xs font-semibold text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
                        aria-label="Intercambiar quién paga y quién recibe"
                      >
                        <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Invertir</span>
                      </button>
                      <div
                        className="h-px flex-1 bg-[var(--border-subtle)]"
                        aria-hidden="true"
                      />
                    </div>

                    {/* Para */}
                    <button
                      type="button"
                      onClick={() => handleToggleTransferPicker('to')}
                      aria-expanded={openTransferPicker === 'to'}
                      className="pressable hover-surface flex min-h-[56px] w-full items-center justify-between gap-3 px-3.5 py-2 text-left"
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span className="w-10 shrink-0 text-[11px] font-bold uppercase tracking-wide text-[var(--fg-muted)]">
                          Para
                        </span>
                        <ParticipantAvatar
                          name={toParticipant?.name ?? '?'}
                          id={toParticipantId}
                          size="sm"
                        />
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-[var(--fg-primary)]">
                            {toParticipant?.name ?? 'Participante'}
                          </span>
                          {toParticipantId === myParticipantId && (
                            <span className="shrink-0 text-xs font-semibold text-[var(--fg-muted)]">
                              (vos)
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--fg-secondary)]">
                        <span>Cambiar</span>
                        <ChevronDown
                          className={`h-4 w-4 text-[var(--fg-muted)] transition-transform duration-200 ${
                            openTransferPicker === 'to' ? 'rotate-180' : ''
                          }`}
                        />
                      </span>
                    </button>

                    <Collapsible open={openTransferPicker === 'to'}>
                      {renderTransferPicker('to')}
                    </Collapsible>
                  </div>
                );
              })()
            )}

            {renderMoreOptionsBlock()}
          </div>
        )}

        {/* ================= INGRESO ================= */}
        {movementType === 'INCOME' && (
          <div className="space-y-3.5">
            <div>
              <AmountHero
                amountText={amountText}
                onAmountTextChange={setAmountText}
                currency={currency}
                baseCurrency={group.baseCurrency}
                parsedRate={hasRealReferenceRate ? referenceRateToBase : null}
                evalResult={evalResult}
                currencyExpanded={activePanel === 'currency'}
                onToggleCurrency={() => togglePanel('currency')}
                inputRef={amountInputRef}
              />

              <Collapsible open={activePanel === 'currency'}>
                <div className="pt-2.5">
                  <CurrencyPanel
                    group={group}
                    currency={currency}
                    onSelectCurrency={handleSelectCurrency}
                  />
                </div>
              </Collapsible>
            </div>

            <div>
              <label htmlFor="income-title" className="sr-only">
                Título del ingreso
              </label>
              <input
                id="income-title"
                type="text"
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="¿De qué es este ingreso?"
                className="min-h-[48px] w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-base font-semibold text-[var(--fg-primary)] placeholder:font-normal placeholder:text-[var(--fg-muted)] focus:border-[var(--fg-primary)] focus:outline-none"
              />
            </div>

            <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              {/* Fila 1 — Lo recibió */}
              <div>
                <button
                  type="button"
                  onClick={() => togglePanel('payers')}
                  aria-expanded={activePanel === 'payers'}
                  className="pressable hover-surface flex min-h-[56px] w-full items-center justify-between gap-3 px-3.5 py-2 text-left"
                >
                  <span className="shrink-0 text-sm font-semibold text-[var(--fg-secondary)]">
                    Lo recibió
                  </span>
                  <span className="flex min-w-0 items-center gap-2">
                    <ParticipantAvatar
                      name={participantById.get(receivedByParticipantId)?.name ?? '?'}
                      id={receivedByParticipantId}
                      size="xs"
                    />
                    <LiquidityDot tier={incomeLiquidityTier} size="sm" />
                    <span className="truncate text-sm font-bold text-[var(--fg-primary)]">
                      {getParticipantLabel(participantById.get(receivedByParticipantId), myParticipantId, {
                        shortSelf: true,
                      })}{' '}
                      · {LIQUIDITY_LABELS[incomeLiquidityTier]}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[var(--fg-muted)] transition-transform duration-200 ${
                        activePanel === 'payers' ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                <Collapsible open={activePanel === 'payers'}>
                  <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/45 p-3">
                    <div className="flex flex-wrap gap-1.5">
                      {visibleParticipants.map((p) => {
                        const selected = receivedByParticipantId === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setReceivedByParticipantId(p.id)}
                            className={`pressable inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3 text-sm font-semibold ${
                              selected
                                ? 'border-[var(--action-bg)] bg-[var(--action-bg)] text-[var(--action-fg)]'
                                : 'hover-surface border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-primary)]'
                            }`}
                          >
                            <ParticipantAvatar name={p.name} id={p.id} size="xs" />
                            <span>
                              {getParticipantLabel(p, myParticipantId, { markSelf: true })}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-[var(--fg-secondary)]">
                        ¿Dónde entra?
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['IMMEDIATE', 'DEFERRED'] as const).map((tier) => {
                          const selected = incomeLiquidityTier === tier;
                          const isNow = tier === 'IMMEDIATE';
                          return (
                            <button
                              key={tier}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => setIncomeLiquidityTier(tier)}
                              className={`pressable flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold ${
                                selected
                                  ? isNow
                                    ? 'border-[var(--now-border)] bg-[var(--now-bg)] text-[var(--now-fg)]'
                                    : 'border-[var(--later-border)] bg-[var(--later-bg)] text-[var(--later-fg)]'
                                  : 'hover-surface border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-secondary)]'
                              }`}
                            >
                              <LiquidityDot tier={tier} size="sm" />
                              <span>{LIQUIDITY_LABELS[tier]}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </Collapsible>
              </div>

              {/* Fila 2 — Participan */}
              <div>
                <button
                  type="button"
                  onClick={() => togglePanel('split')}
                  aria-expanded={activePanel === 'split'}
                  className="pressable hover-surface flex min-h-[56px] w-full items-center justify-between gap-3 px-3.5 py-2 text-left"
                >
                  <span className="shrink-0 text-sm font-semibold text-[var(--fg-secondary)]">
                    Participan
                  </span>
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm font-bold text-[var(--fg-primary)]">
                      {splitRowSummary}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[var(--fg-muted)] transition-transform duration-200 ${
                        activePanel === 'split' ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>

                <Collapsible open={activePanel === 'split'}>
                  <SplitEditor
                    participants={visibleParticipants}
                    myParticipantId={myParticipantId}
                    currency={currency}
                    amountMinor={amountMinor}
                    splitMode={splitMode}
                    selectedIds={selectedBeneficiaryIds}
                    exactInputs={exactInputs}
                    percentInputs={percentInputs}
                    shareValues={shareValues}
                    onSplitModeChange={handleSplitModeChange}
                    onToggleParticipant={handleToggleBeneficiary}
                    onSelectAll={handleSelectAllBeneficiaries}
                    onSelectNone={handleSelectNoBeneficiaries}
                    onExactChange={(id, val) => setExactInputs((prev) => ({ ...prev, [id]: val }))}
                    onPercentChange={(id, val) =>
                      setPercentInputs((prev) => ({ ...prev, [id]: val }))
                    }
                    onShareChange={handleShareChange}
                  />
                </Collapsible>
              </div>
            </div>

            {renderMoreOptionsBlock()}
          </div>
        )}
        </div>

        {/* Acceso discreto de 1 toque a pago o ingreso al pie (solo al crear) */}
        {!isEditing && !isLockedTransfer && (
          <Collapsible open={!showTypePicker}>
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-3.5">
              <button
                type="button"
                onClick={() =>
                  handleSelectMovementType('TRANSFER', {
                    revealPicker: true,
                    scrollToTop: true,
                  })
                }
                className="pressable min-h-[44px] rounded-full px-3 text-xs font-semibold text-[var(--fg-muted)] hover:text-[var(--fg-primary)]"
              >
                Anotar un pago
              </button>
              <span aria-hidden="true" className="text-xs text-[var(--border-strong)]">
                ·
              </span>
              <button
                type="button"
                onClick={() =>
                  handleSelectMovementType('INCOME', {
                    revealPicker: true,
                    scrollToTop: true,
                  })
                }
                className="pressable min-h-[44px] rounded-full px-3 text-xs font-semibold text-[var(--fg-muted)] hover:text-[var(--fg-primary)]"
              >
                Anotar un ingreso
              </button>
            </div>
          </Collapsible>
        )}
      </div>
    </BottomSheet>
  );
}

export function MovementSheet(props: MovementSheetProps) {
  if (!props.open) return null;

  const formKey = props.editingMovement
    ? `edit:${props.editingMovement.id}`
    : props.initialTransfer
      ? `transfer:${props.initialTransfer.fromParticipantId}:${props.initialTransfer.toParticipantId}:${props.initialTransfer.amountMinor}:${props.initialTransfer.currency}:${props.initialTransfer.allocation}`
      : 'create';

  return <MovementSheetForm key={formKey} {...props} />;
}
