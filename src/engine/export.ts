import { LIQUIDITY_LABELS } from '../constants/defaults';
import type {
  Category,
  CurrencyCode,
  Movement,
  Participant,
  PaymentMethod,
} from '../types/domain';
import { formatMoney, fromMinorUnits } from './money';
import type { SettlementResult } from './settlement';

export interface WhatsAppSummaryOptions {
  groupName: string;
  participants: ReadonlyArray<Participant>;
  locale?: string;
}

export interface ExpensesCsvOptions {
  participants: ReadonlyArray<Participant>;
  categories: ReadonlyArray<Category>;
  paymentMethods: ReadonlyArray<PaymentMethod>;
  baseCurrency: CurrencyCode;
  includeDeleted?: boolean;
}

function formatSignedMoney(minorUnits: number, currency: string, locale: string): string {
  if (minorUnits > 0) {
    return `+${formatMoney(minorUnits, currency, locale)}`;
  }
  return formatMoney(minorUnits, currency, locale);
}

/**
 * Construye un resumen limpio y listo para pegar en WhatsApp.
 * Separa transferencias en 🔴 Pagar ya y 🟢 Crédito / después cuando corresponde,
 * y respeta la vista unificada o separada por moneda.
 */
export function buildWhatsAppSummary(
  settlement: SettlementResult,
  options: WhatsAppSummaryOptions
): string {
  const locale = options.locale ?? 'es-AR';
  const nameById = new Map(options.participants.map((p) => [p.id, p.name]));
  const getName = (id: string) => nameById.get(id) ?? id;

  const lines: string[] = [];
  const viewLabel =
    settlement.currencyView === 'UNIFIED'
      ? `Unificado en ${settlement.baseCurrency}`
      : 'Separado por moneda';

  lines.push(`*${options.groupName}* — Resumen de gastos (${viewLabel})`);

  for (const bucket of settlement.buckets) {
    lines.push('');
    if (settlement.currencyView === 'BY_CURRENCY') {
      lines.push(`*Moneda: ${bucket.currency}*`);
    }

    lines.push(
      `Gasto total: *${formatMoney(bucket.totalExpensesMinor, bucket.currency, locale)}*`
    );
    if (bucket.totalIncomeMinor > 0) {
      lines.push(
        `Ingresos grupales: ${formatMoney(bucket.totalIncomeMinor, bucket.currency, locale)} (Neto: ${formatMoney(bucket.netGroupSpendMinor, bucket.currency, locale)})`
      );
    }

    lines.push('');
    lines.push('*Balances:*');
    for (const balance of bucket.balances) {
      const signedTotal = formatSignedMoney(
        balance.netBalanceMinor,
        bucket.currency,
        locale
      );
      const parts: string[] = [];
      if (balance.immediateNetMinor !== 0) {
        parts.push(
          `🔴 ${formatSignedMoney(balance.immediateNetMinor, bucket.currency, locale)}`
        );
      }
      if (balance.deferredNetMinor !== 0) {
        parts.push(
          `🟢 ${formatSignedMoney(balance.deferredNetMinor, bucket.currency, locale)}`
        );
      }
      const detail = parts.length > 0 ? ` (${parts.join(' | ')})` : '';
      lines.push(`• ${getName(balance.participantId)}: ${signedTotal}${detail}`);
    }

    lines.push('');
    if (settlement.mode === 'BY_LIQUIDITY') {
      lines.push(`*🔴 ${LIQUIDITY_LABELS.IMMEDIATE}:*`);
      if (bucket.immediateTransfers.length === 0) {
        lines.push('• Sin pagos pendientes');
      } else {
        for (const t of bucket.immediateTransfers) {
          lines.push(
            `• ${getName(t.fromParticipantId)} → ${getName(t.toParticipantId)}: *${formatMoney(t.amountMinor, t.currency, locale)}*`
          );
        }
      }

      lines.push('');
      lines.push(`*🟢 ${LIQUIDITY_LABELS.DEFERRED}:*`);
      if (bucket.deferredTransfers.length === 0) {
        lines.push('• Sin pagos pendientes');
      } else {
        for (const t of bucket.deferredTransfers) {
          lines.push(
            `• ${getName(t.fromParticipantId)} → ${getName(t.toParticipantId)}: *${formatMoney(t.amountMinor, t.currency, locale)}*`
          );
        }
      }
    } else {
      lines.push('*Transferencias sugeridas (Global):*');
      if (bucket.transfers.length === 0) {
        lines.push('• Todo saldado');
      } else {
        for (const t of bucket.transfers) {
          lines.push(
            `• ${getName(t.fromParticipantId)} → ${getName(t.toParticipantId)}: *${formatMoney(t.amountMinor, t.currency, locale)}*`
          );
        }
      }
    }
  }

  return lines.join('\n');
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatDecimalForCsv(minorUnits: number): string {
  if (!Number.isFinite(minorUnits)) return '0.00';
  if (Number.isSafeInteger(minorUnits)) {
    return fromMinorUnits(minorUnits).toFixed(2);
  }
  return (minorUnits / 100).toFixed(2);
}

/**
 * Genera un CSV RFC-4180 con prefijo UTF-8 BOM (\uFEFF) compatible con Excel en español.
 */
export function buildExpensesCsv(
  movements: ReadonlyArray<Movement>,
  options: ExpensesCsvOptions
): string {
  const participantById = new Map(options.participants.map((p) => [p.id, p.name]));
  const categoryById = new Map(options.categories.map((c) => [c.id, c.name]));
  const paymentMethodById = new Map(options.paymentMethods.map((pm) => [pm.id, pm]));

  const getParticipant = (id: string) => participantById.get(id) ?? id;
  const getCategory = (id?: string) => (id ? (categoryById.get(id) ?? id) : '');
  const getPaymentMethodLabel = (id: string | null | undefined, tier?: 'IMMEDIATE' | 'DEFERRED') => {
    const pm = id ? paymentMethodById.get(id) : undefined;
    const effectiveTier = tier ?? pm?.liquidityTier;
    const tierLabel = effectiveTier ? LIQUIDITY_LABELS[effectiveTier] : '';
    if (pm && tierLabel) return `${pm.name} (${tierLabel})`;
    if (pm) return pm.name;
    return tierLabel;
  };

  const headers = [
    'Fecha',
    'Tipo',
    'Título',
    'Categoría',
    'Pagadores',
    'Medios/Liquidez',
    'Beneficiarios',
    'Moneda original',
    'Monto original',
    'Tasa',
    'Moneda base',
    'Monto base',
    'Notas',
  ];

  const filtered = options.includeDeleted
    ? movements
    : movements.filter((m) => m.deletedAt == null);

  const rows: string[][] = [headers];

  for (const m of filtered) {
    let typeLabel = '';
    let categoryLabel = '';
    let payersLabel = '';
    let methodsLabel = '';
    let beneficiariesLabel = '';

    if (m.type === 'EXPENSE') {
      typeLabel = 'Gasto';
      categoryLabel = getCategory(m.categoryId);
      payersLabel = m.payers
        .map((p) => `${getParticipant(p.participantId)} (${formatDecimalForCsv(p.amountMinor)})`)
        .join('; ');
      methodsLabel = m.payers
        .map((p) => getPaymentMethodLabel(p.paymentMethodId, p.liquidityTier))
        .join('; ');
      beneficiariesLabel = m.beneficiaries
        .map((b) => getParticipant(b.participantId))
        .join('; ');
    } else if (m.type === 'TRANSFER') {
      typeLabel = 'Reembolso';
      categoryLabel = '';
      payersLabel = getParticipant(m.fromParticipantId);
      methodsLabel =
        m.allocation === 'AUTO'
          ? 'Automático (Pagar ya → Crédito / después)'
          : getPaymentMethodLabel(m.paymentMethodId, m.allocation);
      beneficiariesLabel = getParticipant(m.toParticipantId);
    } else {
      typeLabel = 'Ingreso';
      categoryLabel = getCategory(m.categoryId);
      payersLabel = getParticipant(m.receivedByParticipantId);
      methodsLabel = getPaymentMethodLabel(m.paymentMethodId, m.liquidityTier);
      beneficiariesLabel = m.beneficiaries
        .map((b) => getParticipant(b.participantId))
        .join('; ');
    }

    rows.push([
      m.date,
      typeLabel,
      m.title,
      categoryLabel,
      payersLabel,
      methodsLabel,
      beneficiariesLabel,
      m.originalCurrency,
      formatDecimalForCsv(m.originalAmountMinor),
      String(m.exchangeRate),
      options.baseCurrency,
      formatDecimalForCsv(m.baseAmountMinor),
      m.notes ?? '',
    ]);
  }

  const body = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  return `\uFEFF${body}`;
}
