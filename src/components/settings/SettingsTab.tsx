import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  CreditCard,
  Download,
  History,
  Link2,
  Monitor,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Sun,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { FREQUENT_CURRENCIES, LIQUIDITY_LABELS } from '../../constants/defaults';
import { buildExpensesCsv } from '../../engine/export';
import {
  useLocalPreferences,
  type ThemePreference,
} from '../../hooks/useLocalPreferences';
import {
  fetchLiveExchangeRates,
  fromDisplayRate,
  shouldInvertRateDisplay,
  type ArgDollarType,
} from '../../lib/exchangeRates';
import {
  buildGroupShareUrl,
  copyTextToClipboard,
  formatDateTime,
} from '../../lib/format';
import type {
  AddCustomCategoryInput,
  ChangeBaseCurrencyResult,
  UpdateGroupSettingsInput,
  UpdateParticipantInput,
  UpsertPaymentMethodInput,
} from '../../services/groupService';
import type {
  AuditLog,
  Category,
  CurrencyCode,
  Group,
  LiquidityTier,
  Movement,
  Participant,
  PaymentMethod,
} from '../../types/domain';
import { AVAILABLE_CATEGORY_ICONS, CategoryIcon } from '../ui/CategoryIcon';
import { Collapsible } from '../ui/Collapsible';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { LiquidityBadge, LiquidityDot } from '../ui/LiquidityDot';
import {
  GROUP_ICON_OPTIONS,
  GroupIconBadge,
  ParticipantAvatar,
} from '../ui/ParticipantAvatar';

export interface SettingsTabProps {
  group: Group;
  movements: Movement[];
  myParticipantId: string | null;
  onChangeIdentity: (participantId: string) => void;
  onUpdateSettings: (updates: UpdateGroupSettingsInput) => Promise<void>;
  onAddParticipant: (name: string) => Promise<Participant>;
  onUpdateParticipant: (
    participantId: string,
    updates: UpdateParticipantInput
  ) => Promise<Participant>;
  onUpsertPaymentMethod: (pm: UpsertPaymentMethodInput) => Promise<PaymentMethod>;
  onDeletePaymentMethod: (paymentMethodId: string) => Promise<void>;
  onAddCustomCategory: (input: AddCustomCategoryInput) => Promise<Category>;
  onUpdateExchangeRates: (
    rates: Record<CurrencyCode, number>
  ) => Promise<Record<CurrencyCode, number>>;
  onChangeBaseCurrency: (
    newBaseCurrency: CurrencyCode,
    newRates: Record<CurrencyCode, number>
  ) => Promise<ChangeBaseCurrencyResult>;
  onFetchAuditLogs: (limitCount?: number) => Promise<AuditLog[]>;
  onResetSandbox?: () => Promise<void>;
  onToast: (message: string) => void;
}

type SettingsSection = 'profile' | 'trip';

const SECTION_HEADING_CLASS =
  'px-1 text-xs font-bold uppercase tracking-[0.05em] text-[var(--fg-secondary)]';
const CARD_CLASS =
  'overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]';
const INPUT_CLASS =
  'min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-base sm:text-sm text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)] transition-colors focus:border-[var(--border-strong)]';
const PRIMARY_BTN_CLASS =
  'pressable min-h-[44px] shrink-0 rounded-xl bg-[var(--action-bg)] px-4 text-xs font-bold text-[var(--action-fg)] disabled:opacity-40';
const SECONDARY_BTN_CLASS =
  'pressable hover-surface min-h-[44px] shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--fg-primary)] disabled:opacity-40';

function parsePositiveRate(raw: string): number | null {
  const normalized = raw.replace(',', '.').trim();
  if (!normalized) return null;
  const num = Number(normalized);
  return Number.isFinite(num) && num > 0 ? num : null;
}

const ARG_DOLLAR_OPTIONS: ReadonlyArray<{ id: ArgDollarType; label: string }> = [
  { id: 'bolsa', label: 'MEP' },
  { id: 'blue', label: 'Blue' },
  { id: 'oficial', label: 'Oficial' },
];

function formatHumanRate(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '';
  if (value >= 100) return String(Number(value.toFixed(2)));
  if (value >= 1) return String(Number(value.toFixed(4)));
  return String(Number(value.toFixed(6)));
}

function buildRateDrafts(
  baseCurrency: CurrencyCode,
  exchangeRates: Record<CurrencyCode, number>
): Record<CurrencyCode, string> {
  const next: Record<CurrencyCode, string> = {};
  for (const [code, rate] of Object.entries(exchangeRates)) {
    if (code === baseCurrency) continue;
    const displayValue = shouldInvertRateDisplay(baseCurrency, code, rate)
      ? 1 / rate
      : rate;
    next[code] = formatHumanRate(displayValue);
  }
  return next;
}

function translateAuditAction(action: string): string {
  switch (action) {
    case 'GROUP_CREATED':
      return 'Grupo creado';
    case 'GROUP_SETTINGS_UPDATED':
      return 'Ajustes actualizados';
    case 'PARTICIPANT_ADDED':
      return 'Participante agregado';
    case 'PARTICIPANT_UPDATED':
      return 'Participante actualizado';
    case 'PAYMENT_METHOD_ADDED':
      return 'Medio de pago agregado';
    case 'PAYMENT_METHOD_UPDATED':
      return 'Medio de pago actualizado';
    case 'PAYMENT_METHOD_DELETED':
      return 'Medio de pago eliminado';
    case 'CATEGORY_ADDED':
      return 'Categoría agregada';
    case 'EXCHANGE_RATES_UPDATED':
      return 'Cotizaciones actualizadas';
    case 'BASE_CURRENCY_CHANGED':
      return 'Moneda base cambiada';
    case 'MOVEMENT_CREATED':
      return 'Movimiento agregado';
    case 'MOVEMENT_UPDATED':
      return 'Movimiento editado';
    case 'MOVEMENT_DELETED':
      return 'Movimiento eliminado';
    default:
      return 'Actividad registrada';
  }
}

export function SettingsTab({
  group,
  movements,
  myParticipantId,
  onChangeIdentity,
  onUpdateSettings,
  onAddParticipant,
  onUpdateParticipant,
  onUpsertPaymentMethod,
  onDeletePaymentMethod,
  onAddCustomCategory,
  onUpdateExchangeRates,
  onChangeBaseCurrency,
  onFetchAuditLogs,
  onResetSandbox,
  onToast,
}: SettingsTabProps) {
  const { theme, setTheme } = useLocalPreferences();
  const [section, setSection] = useState<SettingsSection>('profile');
  const [pendingIdentity, setPendingIdentity] = useState<Participant | null>(null);
  const [identityPickerOpen, setIdentityPickerOpen] = useState(false);

  // Disparador oculto (5 toques en el pie) para restablecer sala de pruebas
  const [sandboxUnlocked, setSandboxUnlocked] = useState(false);
  const [resetSandboxOpen, setResetSandboxOpen] = useState(false);
  const [resettingSandbox, setResettingSandbox] = useState(false);
  const secretTapCountRef = useRef(0);
  const secretTapTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (secretTapTimerRef.current !== null) {
        window.clearTimeout(secretTapTimerRef.current);
      }
    };
  }, []);

  const handleSecretFooterTap = () => {
    if (!onResetSandbox || sandboxUnlocked) return;
    secretTapCountRef.current += 1;
    if (secretTapTimerRef.current !== null) {
      window.clearTimeout(secretTapTimerRef.current);
    }
    const remaining = 5 - secretTapCountRef.current;
    if (remaining <= 0) {
      secretTapCountRef.current = 0;
      setSandboxUnlocked(true);
      onToast('Opción de restablecimiento desbloqueada');
      return;
    }
    if (remaining <= 2) {
      onToast(`${remaining} ${remaining === 1 ? 'toque' : 'toques'} más…`);
    }
    secretTapTimerRef.current = window.setTimeout(() => {
      secretTapCountRef.current = 0;
      secretTapTimerRef.current = null;
    }, 3000);
  };

  const handleConfirmResetSandbox = async () => {
    if (!onResetSandbox) return;
    setResettingSandbox(true);
    try {
      await onResetSandbox();
      setResetSandboxOpen(false);
      setSandboxUnlocked(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo restablecer la sala');
    } finally {
      setResettingSandbox(false);
    }
  };

  // Datos del viaje
  const [groupName, setGroupName] = useState(group.name);
  const [savingName, setSavingName] = useState(false);
  const [savingIcon, setSavingIcon] = useState(false);

  useEffect(() => {
    setGroupName(group.name);
  }, [group.name]);

  // Alias de cobro personal
  const myParticipant = useMemo(
    () =>
      myParticipantId
        ? (group.participants.find((p) => p.id === myParticipantId) ?? null)
        : null,
    [group.participants, myParticipantId]
  );
  const [aliasInput, setAliasInput] = useState(myParticipant?.paymentAlias ?? '');
  const [aliasUsdInput, setAliasUsdInput] = useState(myParticipant?.paymentAliasUsd ?? '');
  const [savingAlias, setSavingAlias] = useState(false);

  useEffect(() => {
    setAliasInput(myParticipant?.paymentAlias ?? '');
    setAliasUsdInput(myParticipant?.paymentAliasUsd ?? '');
  }, [myParticipant?.id, myParticipant?.paymentAlias, myParticipant?.paymentAliasUsd]);

  // Mis tarjetas personales (Tarjeta, asignadas automáticamente a myParticipantId)
  const [personalCardsOpen, setPersonalCardsOpen] = useState(false);
  const [cardName, setCardName] = useState('');
  const [savingCard, setSavingCard] = useState(false);

  // Opciones avanzadas (acordeón único colapsado por defecto en Este viaje)
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [customPmName, setCustomPmName] = useState('');
  const [customPmTier, setCustomPmTier] = useState<LiquidityTier>('IMMEDIATE');
  const [savingCustomPm, setSavingCustomPm] = useState(false);

  // Participantes
  const [newParticipantName, setNewParticipantName] = useState('');
  const [addingParticipant, setAddingParticipant] = useState(false);
  const [editingParticipantId, setEditingParticipantId] = useState<string | null>(null);
  const [editingParticipantName, setEditingParticipantName] = useState('');

  // Monedas y cotizaciones
  const [rateDrafts, setRateDrafts] = useState<Record<CurrencyCode, string>>(() =>
    buildRateDrafts(group.baseCurrency, group.exchangeRates)
  );
  const [newCurrencyCode, setNewCurrencyCode] = useState('');
  const [newCurrencyRate, setNewCurrencyRate] = useState('');
  const [savingRates, setSavingRates] = useState(false);
  const [fetchingLiveRates, setFetchingLiveRates] = useState(false);
  const [argDollarType, setArgDollarType] = useState<ArgDollarType>('bolsa');
  const liveRatesAbortRef = useRef<AbortController | null>(null);
  const updatingParticipantIdsRef = useRef<Set<string>>(new Set());

  const ratesSyncSignature = useMemo(() => {
    const entries = Object.entries(group.exchangeRates).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0
    );
    return JSON.stringify([group.id, group.baseCurrency, entries]);
  }, [group.id, group.baseCurrency, group.exchangeRates]);

  useEffect(() => {
    setRateDrafts(buildRateDrafts(group.baseCurrency, group.exchangeRates));
    // Solo resincronizar cuando cambian realmente los valores guardados o el grupo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ratesSyncSignature]);

  useEffect(() => {
    return () => {
      liveRatesAbortRef.current?.abort();
      liveRatesAbortRef.current = null;
    };
  }, [group.id]);

  // Cambio de moneda base
  const [changeBaseOpen, setChangeBaseOpen] = useState(false);
  const [newBaseCurrency, setNewBaseCurrency] = useState<CurrencyCode>('');
  const [newBaseRates, setNewBaseRates] = useState<Record<CurrencyCode, string>>({});
  const [changingBase, setChangingBase] = useState(false);

  // Categorías
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryIcon, setNewCategoryIcon] = useState<string>('Tag');
  const [addingCategory, setAddingCategory] = useState(false);

  // Historial de actividad
  const [auditLogs, setAuditLogs] = useState<AuditLog[] | null>(null);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const participantNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of group.participants) {
      map.set(p.id, p.name);
    }
    return map;
  }, [group.participants]);

  const activeParticipants = useMemo(
    () => group.participants.filter((p) => p.active),
    [group.participants]
  );

  const effectiveOwnerId = myParticipantId ?? activeParticipants[0]?.id ?? group.participants[0]?.id ?? null;

  const myPersonalCards = useMemo(() => {
    if (!effectiveOwnerId) return [];
    return group.paymentMethods.filter(
      (pm) => !pm.isGlobal && pm.ownerParticipantId === effectiveOwnerId
    );
  }, [group.paymentMethods, effectiveOwnerId]);

  const otherPersonalCards = useMemo(() => {
    return group.paymentMethods.filter(
      (pm) => !pm.isGlobal && (!effectiveOwnerId || pm.ownerParticipantId !== effectiveOwnerId)
    );
  }, [group.paymentMethods, effectiveOwnerId]);

  const customGlobalMethods = useMemo(
    () => group.paymentMethods.filter((pm) => pm.isGlobal && pm.isCustom),
    [group.paymentMethods]
  );

  const builtInGlobalMethods = useMemo(
    () => group.paymentMethods.filter((pm) => pm.isGlobal && !pm.isCustom),
    [group.paymentMethods]
  );

  const builtInImmediateMethods = useMemo(
    () => builtInGlobalMethods.filter((pm) => pm.liquidityTier === 'IMMEDIATE'),
    [builtInGlobalMethods]
  );

  const builtInDeferredMethods = useMemo(
    () => builtInGlobalMethods.filter((pm) => pm.liquidityTier === 'DEFERRED'),
    [builtInGlobalMethods]
  );

  const customGroupMethodsCount = customGlobalMethods.length + otherPersonalCards.length;

  const hasMultiCurrency = useMemo(() => {
    const hasExtraRates = Object.keys(group.exchangeRates).some(
      (code) => code !== group.baseCurrency
    );
    if (hasExtraRates) return true;
    return movements.some(
      (m) => m.deletedAt == null && m.originalCurrency !== group.baseCurrency
    );
  }, [group.exchangeRates, group.baseCurrency, movements]);

  const currenciesNeededForBaseChange = useMemo(() => {
    const set = new Set<CurrencyCode>();
    set.add(group.baseCurrency);
    for (const code of Object.keys(group.exchangeRates)) {
      set.add(code);
    }
    for (const m of movements) {
      if (m.deletedAt == null) {
        set.add(m.originalCurrency);
      }
    }
    if (newBaseCurrency) {
      set.delete(newBaseCurrency);
    }
    return Array.from(set).sort();
  }, [group.baseCurrency, group.exchangeRates, movements, newBaseCurrency]);

  const handleSaveGroupName = async () => {
    const trimmed = groupName.trim();
    if (!trimmed) {
      onToast('El nombre no puede estar vacío');
      return;
    }
    setSavingName(true);
    try {
      await onUpdateSettings({ name: trimmed });
      onToast('Nombre del grupo actualizado');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo actualizar el nombre');
    } finally {
      setSavingName(false);
    }
  };

  const handleSelectGroupIcon = async (iconId: string) => {
    if (group.icon === iconId) return;
    setSavingIcon(true);
    try {
      await onUpdateSettings({ icon: iconId });
      onToast('Ícono del grupo actualizado');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo actualizar el ícono');
    } finally {
      setSavingIcon(false);
    }
  };

  const handleSavePaymentAlias = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!myParticipant) return;
    setSavingAlias(true);
    try {
      await onUpdateParticipant(myParticipant.id, {
        paymentAlias: aliasInput.trim(),
        paymentAliasUsd: aliasUsdInput.trim(),
      });
      onToast('Alias guardado');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo guardar el alias');
    } finally {
      setSavingAlias(false);
    }
  };

  const handleCopyCode = async () => {
    const ok = await copyTextToClipboard(group.id);
    onToast(ok ? 'Código copiado' : 'No se pudo copiar el código');
  };

  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(buildGroupShareUrl(group.id));
    onToast(ok ? 'Link copiado' : 'No se pudo copiar el link');
  };

  const handleAddPersonalCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = cardName.trim();
    if (!trimmed) {
      onToast('Escribí el nombre o banco de la tarjeta');
      return;
    }
    if (!effectiveOwnerId) {
      onToast('Primero elegí quién sos en la lista de arriba');
      return;
    }
    setSavingCard(true);
    try {
      await onUpsertPaymentMethod({
        name: trimmed,
        liquidityTier: 'DEFERRED',
        isGlobal: false,
        ownerParticipantId: effectiveOwnerId,
        isCustom: true,
      });
      setCardName('');
      onToast(`Tarjeta "${trimmed}" agregada`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo agregar la tarjeta');
    } finally {
      setSavingCard(false);
    }
  };

  const handleAddCustomMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customPmName.trim();
    if (!trimmed) {
      onToast('Escribí el nombre del medio de pago');
      return;
    }
    setSavingCustomPm(true);
    try {
      await onUpsertPaymentMethod({
        name: trimmed,
        liquidityTier: customPmTier,
        isGlobal: true,
        isCustom: true,
      });
      setCustomPmName('');
      onToast(`Medio "${trimmed}" agregado`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo agregar el medio');
    } finally {
      setSavingCustomPm(false);
    }
  };

  const handleDeleteMethod = async (pm: PaymentMethod) => {
    try {
      await onDeletePaymentMethod(pm.id);
      onToast(`"${pm.name}" quitado`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo quitar el medio');
    }
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newParticipantName.trim();
    if (!trimmed) {
      onToast('Escribí el nombre del participante');
      return;
    }
    setAddingParticipant(true);
    try {
      await onAddParticipant(trimmed);
      setNewParticipantName('');
      onToast(`${trimmed} se sumó al grupo`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo agregar el participante');
    } finally {
      setAddingParticipant(false);
    }
  };

  const handleSaveParticipantEdit = async (participant: Participant) => {
    if (updatingParticipantIdsRef.current.has(participant.id)) return;
    const trimmed = editingParticipantName.trim();
    if (!trimmed) {
      onToast('El nombre no puede estar vacío');
      return;
    }
    updatingParticipantIdsRef.current.add(participant.id);
    try {
      await onUpdateParticipant(participant.id, { name: trimmed });
      setEditingParticipantId(null);
      setEditingParticipantName('');
      onToast('Nombre actualizado');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo actualizar');
    } finally {
      updatingParticipantIdsRef.current.delete(participant.id);
    }
  };

  const handleToggleParticipantActive = async (participant: Participant) => {
    if (updatingParticipantIdsRef.current.has(participant.id)) return;
    updatingParticipantIdsRef.current.add(participant.id);
    try {
      await onUpdateParticipant(participant.id, { active: !participant.active });
      onToast(
        participant.active
          ? `${participant.name} quedó en pausa`
          : `${participant.name} volvió a estar activo`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo cambiar el estado');
    } finally {
      updatingParticipantIdsRef.current.delete(participant.id);
    }
  };

  const handleAddCurrencyRateDraft = () => {
    const code = newCurrencyCode.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) {
      onToast('Usá un código de 3 letras (ej. USD, EUR)');
      return;
    }
    if (code === group.baseCurrency) {
      onToast(`${code} ya es la moneda base`);
      return;
    }
    const parsed = parsePositiveRate(newCurrencyRate);
    if (parsed === null) {
      onToast('Ingresá una cotización mayor a 0');
      return;
    }
    setRateDrafts((prev) => ({ ...prev, [code]: String(parsed) }));
    setNewCurrencyCode('');
    setNewCurrencyRate('');
  };

  const handleSaveRates = async () => {
    const payload: Record<CurrencyCode, number> = { [group.baseCurrency]: 1 };
    for (const [code, raw] of Object.entries(rateDrafts)) {
      const parsed = parsePositiveRate(raw);
      if (parsed === null) {
        onToast(`Revisá la cotización de ${code}`);
        return;
      }
      const inverted = shouldInvertRateDisplay(
        group.baseCurrency,
        code,
        group.exchangeRates[code]
      );
      const converted = fromDisplayRate(parsed, inverted);
      if (!Number.isFinite(converted) || converted <= 0) {
        onToast(`Revisá la cotización de ${code}`);
        return;
      }
      payload[code] = converted;
    }
    setSavingRates(true);
    try {
      await onUpdateExchangeRates(payload);
      onToast('Cotizaciones guardadas');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudieron guardar las cotizaciones');
    } finally {
      setSavingRates(false);
    }
  };

  const handleFetchLiveRates = async () => {
    if (fetchingLiveRates) return;
    const rateCodes = Array.from(
      new Set<CurrencyCode>([
        ...Object.keys(group.exchangeRates),
        ...Object.keys(rateDrafts),
      ])
    ).filter((code) => code !== group.baseCurrency);

    if (rateCodes.length === 0) {
      onToast('Agregá al menos una moneda para actualizar');
      return;
    }

    liveRatesAbortRef.current?.abort();
    const controller = new AbortController();
    liveRatesAbortRef.current = controller;
    const targetBaseCurrency = group.baseCurrency;

    setFetchingLiveRates(true);
    try {
      const live = await fetchLiveExchangeRates(targetBaseCurrency, rateCodes, {
        argDollarType,
        forceRefresh: true,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      const mergedRates: Record<CurrencyCode, number> = {
        [targetBaseCurrency]: 1,
      };
      for (const [code, raw] of Object.entries(rateDrafts)) {
        const parsed = parsePositiveRate(raw);
        if (parsed !== null) {
          const inverted = shouldInvertRateDisplay(
            targetBaseCurrency,
            code,
            group.exchangeRates[code]
          );
          const converted = fromDisplayRate(parsed, inverted);
          if (Number.isFinite(converted) && converted > 0) {
            mergedRates[code] = converted;
          }
        }
      }
      for (const code of rateCodes) {
        const fetched = live.ratesToBase[code];
        if (typeof fetched === 'number' && Number.isFinite(fetched) && fetched > 0) {
          mergedRates[code] = fetched;
        }
      }
      await onUpdateExchangeRates(mergedRates);
      if (controller.signal.aborted) return;
      setRateDrafts(buildRateDrafts(targetBaseCurrency, mergedRates));
      onToast('Cotizaciones actualizadas');
    } catch (err) {
      if (controller.signal.aborted) return;
      onToast(
        err instanceof Error
          ? err.message
          : 'No se pudieron actualizar las cotizaciones'
      );
    } finally {
      if (liveRatesAbortRef.current === controller) {
        liveRatesAbortRef.current = null;
        setFetchingLiveRates(false);
      }
    }
  };

  const showArgDollarSelector = useMemo(() => {
    const base = group.baseCurrency.toUpperCase();
    const hasCode = (c: CurrencyCode) =>
      c in rateDrafts || c in group.exchangeRates;
    if (base === 'USD') return hasCode('ARS');
    if (base === 'ARS') return hasCode('USD');
    return false;
  }, [group.baseCurrency, group.exchangeRates, rateDrafts]);

  const isNewCurrencyInverted = useMemo(() => {
    const code = newCurrencyCode.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code) || code === group.baseCurrency) return false;
    return shouldInvertRateDisplay(
      group.baseCurrency,
      code,
      group.exchangeRates[code]
    );
  }, [group.baseCurrency, group.exchangeRates, newCurrencyCode]);

  const prepareBaseCurrencyChange = (target: CurrencyCode) => {
    setNewBaseCurrency(target);
    const oldToTarget = group.exchangeRates[target];
    const drafts: Record<CurrencyCode, string> = {};
    const allCodes = new Set<CurrencyCode>([
      group.baseCurrency,
      ...Object.keys(group.exchangeRates),
      ...movements.filter((m) => m.deletedAt == null).map((m) => m.originalCurrency),
    ]);
    allCodes.delete(target);

    for (const code of allCodes) {
      const codeInOldBase =
        code === group.baseCurrency ? 1 : group.exchangeRates[code];
      if (
        typeof oldToTarget === 'number' &&
        oldToTarget > 0 &&
        typeof codeInOldBase === 'number' &&
        codeInOldBase > 0
      ) {
        const cross = codeInOldBase / oldToTarget;
        drafts[code] = String(Number(cross.toFixed(6)));
      } else {
        drafts[code] = '';
      }
    }
    setNewBaseRates(drafts);
  };

  const handleOpenChangeBaseDialog = () => {
    const fallbackTarget =
      FREQUENT_CURRENCIES.find((c) => c.code !== group.baseCurrency)?.code ?? 'USD';
    prepareBaseCurrencyChange(fallbackTarget);
    setChangeBaseOpen(true);
  };

  const handleConfirmChangeBase = async () => {
    const target = newBaseCurrency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(target) || target === group.baseCurrency) {
      onToast('Elegí una moneda base diferente (3 letras)');
      return;
    }

    const ratesPayload: Record<CurrencyCode, number> = { [target]: 1 };
    for (const code of currenciesNeededForBaseChange) {
      const parsed = parsePositiveRate(newBaseRates[code] ?? '');
      if (parsed === null) {
        onToast(`Completá la cotización para ${code}`);
        return;
      }
      ratesPayload[code] = parsed;
    }

    setChangingBase(true);
    try {
      const result = await onChangeBaseCurrency(target, ratesPayload);
      setChangeBaseOpen(false);
      onToast(
        `Moneda base cambiada a ${result.baseCurrency} (${result.updatedCount} movimientos recalculados)`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo cambiar la moneda base');
    } finally {
      setChangingBase(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      onToast('Escribí un nombre para la categoría');
      return;
    }
    setAddingCategory(true);
    try {
      await onAddCustomCategory({ name: trimmed, icon: newCategoryIcon });
      setNewCategoryName('');
      onToast(`Categoría "${trimmed}" creada`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo crear la categoría');
    } finally {
      setAddingCategory(false);
    }
  };

  const handleExportCsv = () => {
    try {
      const csv = buildExpensesCsv(movements, {
        participants: group.participants,
        categories: group.categories,
        paymentMethods: group.paymentMethods,
        baseCurrency: group.baseCurrency,
      });
      const safeName = (group.name.trim() || 'grupo').replace(/\s+/g, '_');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${safeName}_gastos.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      // Diferir revokeObjectURL para no abortar descargas en iOS Safari / WebKit
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      onToast('Archivo CSV descargado');
    } catch {
      onToast('No se pudo exportar el archivo CSV');
    }
  };

  const handleLoadAuditLogs = async () => {
    setLoadingLogs(true);
    try {
      const logs = await onFetchAuditLogs(50);
      setAuditLogs(logs);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo cargar el historial');
    } finally {
      setLoadingLogs(false);
    }
  };

  const themeOptions: ReadonlyArray<{
    id: ThemePreference;
    label: string;
    icon: typeof Sun;
  }> = [
    { id: 'light', label: 'Claro', icon: Sun },
    { id: 'dark', label: 'Oscuro', icon: Moon },
    { id: 'system', label: 'Auto', icon: Monitor },
  ];

  const themeIndex = Math.max(
    0,
    themeOptions.findIndex((opt) => opt.id === theme)
  );
  const dollarTypeIndex = Math.max(
    0,
    ARG_DOLLAR_OPTIONS.findIndex((opt) => opt.id === argDollarType)
  );

  const baseCurrencyOptions = useMemo(() => {
    const set = new Set<CurrencyCode>(FREQUENT_CURRENCIES.map((c) => c.code));
    for (const code of Object.keys(group.exchangeRates)) {
      set.add(code);
    }
    set.delete(group.baseCurrency);
    return Array.from(set).sort();
  }, [group.baseCurrency, group.exchangeRates]);

  const ownerName = effectiveOwnerId
    ? (participantNameById.get(effectiveOwnerId) ?? null)
    : null;

  const exchangeRatesCard = (
    <div className={CARD_CLASS}>
      <div className="space-y-3 p-4">
        <div className="space-y-1">
          <p className="text-sm font-semibold text-[var(--fg-primary)]">
            Equivalencias aproximadas en {group.baseCurrency}
          </p>
          <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
            Son cotizaciones de referencia para ver otros gastos en{' '}
            {group.baseCurrency}. Los saldos de cada moneda se arreglan por
            separado (pesos con pesos, dólares con dólares).
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={fetchingLiveRates || Object.keys(rateDrafts).length === 0}
            onClick={handleFetchLiveRates}
            className={`${SECONDARY_BTN_CLASS} inline-flex items-center gap-1.5`}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 ${fetchingLiveRates ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              {fetchingLiveRates ? 'Actualizando…' : 'Actualizar cotizaciones'}
            </span>
          </button>

          {showArgDollarSelector && (
            <div
              role="group"
              aria-label="Tipo de dólar argentino"
              className="relative inline-grid grid-cols-3 rounded-full bg-[var(--bg-subtle)] p-1"
            >
              <span
                aria-hidden="true"
                className="segmented-indicator pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-full bg-[var(--bg-surface)] shadow-[0_1px_2px_rgba(20,20,22,0.08)] ring-1 ring-black/[0.04] dark:ring-white/[0.08]"
                style={{
                  transform: `translateX(${dollarTypeIndex * 100}%)`,
                }}
              />
              {ARG_DOLLAR_OPTIONS.map((opt) => {
                const active = argDollarType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    disabled={fetchingLiveRates}
                    onClick={() => setArgDollarType(opt.id)}
                    className={`pressable relative z-10 min-h-[44px] rounded-full px-3 text-[11px] font-semibold transition-colors duration-150 disabled:opacity-50 ${
                      active
                        ? 'text-[var(--fg-primary)]'
                        : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <p className="text-[11px] leading-relaxed text-[var(--fg-muted)]">
          Se guardan en este dispositivo y se actualizan automáticamente hasta 2
          veces por día. También podés actualizarlas o editarlas a mano.
        </p>

        {Object.keys(rateDrafts).length === 0 ? (
          <p className="text-xs text-[var(--fg-muted)]">
            Todavía no agregaste cotizaciones adicionales.
          </p>
        ) : (
          <div className="space-y-2.5">
            {Object.entries(rateDrafts)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([code, val]) => {
                const inverted = shouldInvertRateDisplay(
                  group.baseCurrency,
                  code,
                  group.exchangeRates[code]
                );
                const leftCode = inverted ? group.baseCurrency : code;
                const rightCode = inverted ? code : group.baseCurrency;
                return (
                  <div
                    key={code}
                    className="flex items-center justify-between gap-2 text-xs text-[var(--fg-secondary)]"
                  >
                    <span className="font-bold text-[var(--fg-primary)] tabular-nums">
                      1 {leftCode} =
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Cotización de ${leftCode} en ${rightCode}`}
                        value={val}
                        onChange={(e) =>
                          setRateDrafts((prev) => ({
                            ...prev,
                            [code]: e.target.value,
                          }))
                        }
                        className={`${INPUT_CLASS} w-28 text-right font-semibold tabular-nums`}
                      />
                      <span className="w-10 font-semibold text-[var(--fg-secondary)]">
                        {rightCode}
                      </span>
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </div>

      <div className="space-y-2.5 p-4">
        <div className="flex flex-wrap gap-1.5">
          {FREQUENT_CURRENCIES.filter(
            (c) => c.code !== group.baseCurrency && !(c.code in rateDrafts)
          ).map((c) => (
            <button
              key={c.code}
              type="button"
              onClick={() => setNewCurrencyCode(c.code)}
              className="pressable hover-surface min-h-[44px] rounded-xl bg-[var(--bg-subtle)] px-3 text-xs font-semibold text-[var(--fg-primary)]"
            >
              + {c.code}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            maxLength={3}
            value={newCurrencyCode}
            onChange={(e) => setNewCurrencyCode(e.target.value.toUpperCase())}
            placeholder="USD"
            aria-label="Código de nueva moneda"
            className={`${INPUT_CLASS} w-[68px] shrink-0 px-2 text-center font-mono font-bold uppercase`}
          />
          <input
            type="text"
            inputMode="decimal"
            value={newCurrencyRate}
            onChange={(e) => setNewCurrencyRate(e.target.value)}
            placeholder={
              isNewCurrencyInverted
                ? `1 ${group.baseCurrency} en ${newCurrencyCode.trim().toUpperCase()}`
                : `Valor en ${group.baseCurrency}`
            }
            aria-label="Cotización de nueva moneda"
            className={`${INPUT_CLASS} min-w-0 flex-1 tabular-nums`}
          />
          <button
            type="button"
            onClick={handleAddCurrencyRateDraft}
            className={`${SECONDARY_BTN_CLASS} shrink-0 px-3`}
          >
            Agregar
          </button>
        </div>
      </div>

      <div className="bg-[var(--bg-elevated)] p-4">
        <button
          type="button"
          disabled={savingRates}
          onClick={handleSaveRates}
          className={`${PRIMARY_BTN_CLASS} w-full`}
        >
          {savingRates ? 'Guardando…' : 'Guardar cotizaciones'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-5 pb-8">
      {/* Sub-tabs: Mi perfil | Este grupo */}
      <div
        role="tablist"
        aria-label="Secciones de ajustes"
        className="relative grid grid-cols-2 rounded-full bg-[var(--bg-subtle)] p-1"
      >
        <span
          aria-hidden="true"
          className="segmented-indicator pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-[var(--bg-surface)] shadow-[0_1px_2px_rgba(20,20,22,0.08)] ring-1 ring-black/[0.04] dark:ring-white/[0.08]"
          style={{
            transform: section === 'trip' ? 'translateX(100%)' : 'translateX(0%)',
          }}
        />
        <button
          type="button"
          role="tab"
          aria-selected={section === 'profile'}
          onClick={() => setSection('profile')}
          className={`pressable relative z-10 flex min-h-[44px] items-center justify-center gap-1.5 rounded-full text-xs font-bold transition-colors duration-150 ${
            section === 'profile'
              ? 'text-[var(--fg-primary)]'
              : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
          }`}
        >
          <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Mi perfil</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'trip'}
          onClick={() => setSection('trip')}
          className={`pressable relative z-10 flex min-h-[44px] items-center justify-center gap-1.5 rounded-full text-xs font-bold transition-colors duration-150 ${
            section === 'trip'
              ? 'text-[var(--fg-primary)]'
              : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
          }`}
        >
          <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Este grupo</span>
        </button>
      </div>

      {/* TAB 1: MI PERFIL (configuración personal) */}
      {section === 'profile' && (
        <div key="profile" role="tabpanel" className="animate-view-from-left space-y-6">
          {/* Alias / CBU para cobrar */}
          {myParticipant && (
            <section className="space-y-2">
              <h3 className={SECTION_HEADING_CLASS}>
                Tu alias / CBU para cobrar
              </h3>
              <div className={CARD_CLASS}>
                <div className="p-4">
                  <p className="text-xs text-[var(--fg-muted)]">
                    Quienes te deban plata van a ver un botón rápido para copiar el alias que corresponda.
                  </p>
                  <form onSubmit={handleSavePaymentAlias} className="mt-3 space-y-3">
                    <div>
                      <label
                        htmlFor="settings-alias-local"
                        className="block text-xs font-semibold text-[var(--fg-secondary)]"
                      >
                        Alias en pesos / local
                      </label>
                      <input
                        id="settings-alias-local"
                        type="text"
                        value={aliasInput}
                        onChange={(e) => setAliasInput(e.target.value)}
                        placeholder="Ej. tu.nombre.mp, CBU o Pix"
                        className={`${INPUT_CLASS} mt-1.5 w-full`}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="settings-alias-usd"
                        className="block text-xs font-semibold text-[var(--fg-secondary)]"
                      >
                        Alias en dólares (USD)
                      </label>
                      <input
                        id="settings-alias-usd"
                        type="text"
                        value={aliasUsdInput}
                        onChange={(e) => setAliasUsdInput(e.target.value)}
                        placeholder="Ej. tu.nombre.usd"
                        className={`${INPUT_CLASS} mt-1.5 w-full`}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={
                        savingAlias ||
                        (aliasInput.trim() === (myParticipant.paymentAlias ?? '') &&
                          aliasUsdInput.trim() === (myParticipant.paymentAliasUsd ?? ''))
                      }
                      className={`${PRIMARY_BTN_CLASS} w-full`}
                    >
                      {savingAlias ? 'Guardando…' : 'Guardar alias'}
                    </button>
                  </form>
                </div>
              </div>
            </section>
          )}

          <section className="space-y-2">
            <h3 className={SECTION_HEADING_CLASS}>Personal</h3>
            <div className={CARD_CLASS}>
              {/* ¿Quién sos? */}
              <div className="p-4">
                {myParticipant ? (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ParticipantAvatar
                        name={myParticipant.name}
                        id={myParticipant.id}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-xs text-[var(--fg-muted)]">
                          Tu perfil
                        </p>
                        <p className="truncate text-sm font-semibold text-[var(--fg-primary)]">
                          {myParticipant.name}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-expanded={identityPickerOpen}
                      onClick={() => setIdentityPickerOpen((prev) => !prev)}
                      className={
                        identityPickerOpen
                          ? 'pressable hover-surface min-h-[44px] shrink-0 rounded-xl px-3 text-xs font-semibold text-[var(--fg-secondary)]'
                          : SECONDARY_BTN_CLASS
                      }
                    >
                      {identityPickerOpen ? 'Listo' : 'Cambiar'}
                    </button>
                  </div>
                ) : (
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--fg-primary)]">
                      ¿Quién sos?
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      Mostramos tu saldo y tus pagos primero.
                    </p>
                  </div>
                )}

                <Collapsible open={identityPickerOpen || !myParticipant}>
                  <div className="pt-3">
                    {myParticipant && (
                      <p className="mb-2.5 text-xs text-[var(--fg-muted)]">
                        Mostramos tu saldo y tus pagos primero.
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {activeParticipants.map((p) => {
                        const selected = p.id === myParticipantId;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              if (!selected) {
                                setPendingIdentity(p);
                              }
                            }}
                            aria-pressed={selected}
                            className={`pressable inline-flex min-h-[44px] items-center gap-2 rounded-full pl-1.5 pr-3.5 text-xs font-semibold ${
                              selected
                                ? 'bg-[var(--action-bg)] text-[var(--action-fg)] shadow-sm'
                                : 'hover-surface bg-[var(--bg-subtle)] text-[var(--fg-primary)]'
                            }`}
                          >
                            <ParticipantAvatar
                              name={p.name}
                              id={p.id}
                              size="xs"
                              className={selected ? 'ring-1 ring-[var(--action-fg)]/25' : ''}
                            />
                            <span>{p.name}</span>
                            {selected && (
                              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </Collapsible>
              </div>

              {/* Apariencia */}
              <div className="p-4">
                <p className="text-sm font-semibold text-[var(--fg-primary)]">
                  Apariencia
                </p>
                <div
                  role="group"
                  aria-label="Apariencia"
                  className="relative mt-2.5 grid grid-cols-3 rounded-full bg-[var(--bg-subtle)] p-1"
                >
                  <span
                    aria-hidden="true"
                    className="segmented-indicator pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-full bg-[var(--bg-surface)] shadow-[0_1px_2px_rgba(20,20,22,0.08)] ring-1 ring-black/[0.04] dark:ring-white/[0.08]"
                    style={{
                      transform: `translateX(${themeIndex * 100}%)`,
                    }}
                  />
                  {themeOptions.map((opt) => {
                    const Icon = opt.icon;
                    const active = theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTheme(opt.id)}
                        aria-pressed={active}
                        className={`pressable relative z-10 flex min-h-[44px] items-center justify-center gap-1 rounded-full px-1 text-xs font-semibold transition-colors duration-150 ${
                          active
                            ? 'text-[var(--fg-primary)]'
                            : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* Mis tarjetas personales (colapsado por defecto) */}
          <section className="space-y-2">
            <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <button
                type="button"
                onClick={() => setPersonalCardsOpen((prev) => !prev)}
                aria-expanded={personalCardsOpen}
                className="hover-surface flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 active:bg-[var(--bg-subtle)]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <CreditCard
                    className="h-4 w-4 shrink-0 text-[var(--fg-secondary)]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--fg-primary)]">
                      Mis tarjetas personales
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                      {myPersonalCards.length > 0
                        ? `${myPersonalCards.length} ${myPersonalCards.length === 1 ? 'tarjeta cargada' : 'tarjetas cargadas'}`
                        : 'Opcional · diferenciá tus bancos'}
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[var(--fg-muted)] transition-transform duration-200 ${
                    personalCardsOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              <Collapsible open={personalCardsOpen}>
                <div className="space-y-3 border-t border-[var(--border-subtle)] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-[var(--fg-primary)]">
                      {ownerName ? `Tarjetas de ${ownerName}` : 'Tus tarjetas'}
                    </p>
                    <LiquidityBadge tier="DEFERRED" compact />
                  </div>

                  <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
                    Ya existe una «Tarjeta de crédito» estándar disponible para todo el grupo; sumá una acá solo si querés diferenciar bancos (ej. Visa Galicia, Master BBVA).
                  </p>

                  {myPersonalCards.length > 0 && (
                    <ul className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                      {myPersonalCards.map((card) => (
                        <li
                          key={card.id}
                          className="flex items-center justify-between gap-2 py-2.5 last:pb-0"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <LiquidityDot tier="DEFERRED" size="md" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[var(--fg-primary)]">
                                {card.name}
                              </p>
                              <p className="text-xs text-[var(--later-fg)]">
                                {LIQUIDITY_LABELS.DEFERRED}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteMethod(card)}
                            aria-label={`Quitar ${card.name}`}
                            className="pressable hover-surface flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--fg-muted)] hover:text-[var(--now-accent)]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <form onSubmit={handleAddPersonalCard} className="flex gap-2 pt-0.5">
                    <input
                      type="text"
                      value={cardName}
                      onChange={(e) => setCardName(e.target.value)}
                      placeholder="Ej. Visa Galicia, Master BBVA"
                      aria-label="Nombre o banco de tu tarjeta"
                      className={`${INPUT_CLASS} flex-1`}
                    />
                    <button
                      type="submit"
                      disabled={savingCard || !effectiveOwnerId}
                      className={`${PRIMARY_BTN_CLASS} flex items-center gap-1`}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>Sumar</span>
                    </button>
                  </form>
                </div>
              </Collapsible>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: ESTE GRUPO (configuración compartida del grupo) */}
      {section === 'trip' && (
        <div key="trip" role="tabpanel" className="animate-view-from-right space-y-6">
          {/* 1. Datos del grupo */}
          <section className="space-y-2">
            <h3 className={SECTION_HEADING_CLASS}>Datos del grupo</h3>
            <div className={CARD_CLASS}>
              <div className="p-4">
                <label
                  htmlFor="settings-group-name"
                  className="block text-xs font-semibold text-[var(--fg-secondary)]"
                >
                  Nombre del grupo
                </label>
                <div className="mt-2 flex gap-2">
                  <input
                    id="settings-group-name"
                    type="text"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    aria-label="Nombre del grupo"
                    className={`${INPUT_CLASS} flex-1 font-medium`}
                  />
                  <button
                    type="button"
                    disabled={savingName || groupName.trim() === group.name}
                    onClick={handleSaveGroupName}
                    className={PRIMARY_BTN_CLASS}
                  >
                    {savingName ? 'Guardando…' : 'Guardar'}
                  </button>
                </div>

                <div className="mt-4">
                  <div className="flex items-center gap-2">
                    <GroupIconBadge
                      name={group.name}
                      id={group.id}
                      icon={group.icon}
                      size="sm"
                    />
                    <p className="text-xs font-semibold text-[var(--fg-secondary)]">
                      Ícono del grupo
                    </p>
                  </div>
                  <div className="mt-2.5 grid grid-cols-6 gap-2">
                    {GROUP_ICON_OPTIONS.map((opt) => {
                      const Icon = opt.Icon;
                      const active = group.icon === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={savingIcon}
                          onClick={() => void handleSelectGroupIcon(opt.id)}
                          aria-label={opt.label}
                          aria-pressed={active}
                          title={opt.label}
                          className={`pressable flex min-h-[44px] items-center justify-center rounded-xl border transition-colors ${
                            active
                              ? 'border-[var(--action-bg)] bg-[var(--bg-subtle)] text-[var(--fg-primary)]'
                              : 'hover-surface border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--fg-secondary)]'
                          }`}
                        >
                          <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="p-4">
                <p className="text-xs font-semibold text-[var(--fg-secondary)]">
                  Código para compartir
                </p>
                <p className="mt-1 font-mono text-lg font-extrabold tracking-[0.14em] text-[var(--fg-primary)] select-all tabular-nums">
                  {group.id}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className={`${SECONDARY_BTN_CLASS} flex items-center justify-center gap-1.5`}
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiar código</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className={`${SECONDARY_BTN_CLASS} flex items-center justify-center gap-1.5`}
                  >
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiar link</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 2. Participantes */}
          <section className="space-y-2">
            <h3 className={SECTION_HEADING_CLASS}>Participantes</h3>
            <div className={CARD_CLASS}>
              {group.participants.map((p) => {
                const isEditing = editingParticipantId === p.id;
                const isMe = p.id === myParticipantId;
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2.5 px-4 py-3"
                  >
                    {isEditing ? (
                      <div className="flex flex-1 items-center gap-2">
                        <ParticipantAvatar
                          name={editingParticipantName || p.name}
                          id={p.id}
                          size="sm"
                        />
                        <input
                          type="text"
                          value={editingParticipantName}
                          onChange={(e) => setEditingParticipantName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveParticipantEdit(p);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setEditingParticipantId(null);
                              setEditingParticipantName('');
                            }
                          }}
                          maxLength={60}
                          aria-label="Editar nombre de participante"
                          className={`${INPUT_CLASS} flex-1`}
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveParticipantEdit(p)}
                          aria-label="Guardar nombre"
                          className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--action-bg)] text-[var(--action-fg)]"
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingParticipantId(null);
                            setEditingParticipantName('');
                          }}
                          aria-label="Cancelar edición"
                          className="pressable hover-surface flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--fg-muted)]"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <ParticipantAvatar
                            name={p.name}
                            id={p.id}
                            size="sm"
                            className={p.active ? '' : 'opacity-45'}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p
                                className={`truncate text-sm font-semibold ${
                                  p.active
                                    ? 'text-[var(--fg-primary)]'
                                    : 'text-[var(--fg-muted)] line-through'
                                }`}
                              >
                                {p.name}
                              </p>
                              {isMe && (
                                <span className="shrink-0 rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--fg-secondary)]">
                                  Vos
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[var(--fg-muted)]">
                              {p.active ? 'Activo' : 'En pausa · conserva historial'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingParticipantId(p.id);
                              setEditingParticipantName(p.name);
                            }}
                            aria-label={`Renombrar a ${p.name}`}
                            className="pressable hover-surface flex h-11 w-11 items-center justify-center rounded-xl text-[var(--fg-muted)] hover:text-[var(--fg-primary)]"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleParticipantActive(p)}
                            className={`pressable min-h-[44px] rounded-xl px-3 text-xs font-semibold ${
                              p.active
                                ? 'hover-surface border border-[var(--border-subtle)] text-[var(--fg-secondary)]'
                                : 'border border-[var(--later-border)] bg-[var(--later-bg)] text-[var(--later-fg)]'
                            }`}
                          >
                            {p.active ? 'Pausar' : 'Activar'}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}

              <form
                onSubmit={handleAddParticipant}
                className="flex gap-2 bg-[var(--bg-elevated)] p-4"
              >
                <input
                  type="text"
                  value={newParticipantName}
                  onChange={(e) => setNewParticipantName(e.target.value)}
                  placeholder="Nuevo participante"
                  aria-label="Nombre del nuevo participante"
                  className={`${INPUT_CLASS} flex-1 bg-[var(--bg-surface)]`}
                />
                <button
                  type="submit"
                  disabled={addingParticipant}
                  className={`${PRIMARY_BTN_CLASS} flex items-center gap-1`}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Sumar</span>
                </button>
              </form>
            </div>
          </section>

          {/* 3. Cotizaciones de referencia (solo visible si el grupo usa más de una moneda) */}
          {hasMultiCurrency && (
            <section className="space-y-2">
              <h3 className={SECTION_HEADING_CLASS}>Cotizaciones de referencia</h3>
              {exchangeRatesCard}
            </section>
          )}

          {/* 4. Opciones avanzadas (único acordeón colapsado por defecto) */}
          <section className="space-y-2">
            <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <button
                type="button"
                onClick={() => setAdvancedOpen((prev) => !prev)}
                aria-expanded={advancedOpen}
                className="hover-surface flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-150 active:bg-[var(--bg-subtle)]"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--fg-primary)]">
                    Opciones avanzadas
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                    {hasMultiCurrency
                      ? 'Medios de pago, categorías, moneda base, exportar e historial'
                      : 'Cotizaciones, medios de pago, categorías, moneda base, exportar e historial'}
                  </p>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[var(--fg-muted)] transition-transform duration-200 ${
                    advancedOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              <Collapsible open={advancedOpen}>
                <div className="space-y-5 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  {/* Cotizaciones (si el grupo es de 1 sola moneda) */}
                  {!hasMultiCurrency && (
                    <div className="space-y-2">
                      <h4 className={SECTION_HEADING_CLASS}>
                        Cotizaciones de referencia
                      </h4>
                      {exchangeRatesCard}
                    </div>
                  )}

                  {/* Cambiar moneda base */}
                  <div className="space-y-2">
                    <h4 className={SECTION_HEADING_CLASS}>Moneda base</h4>
                    <div className={CARD_CLASS}>
                      <div className="space-y-2.5 p-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[var(--fg-muted)]">
                              Moneda base actual
                            </p>
                            <p className="mt-0.5 text-lg font-extrabold tracking-tight text-[var(--fg-primary)]">
                              {group.baseCurrency}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={handleOpenChangeBaseDialog}
                            aria-label="Cambiar moneda base"
                            className={SECONDARY_BTN_CLASS}
                          >
                            Cambiar
                          </button>
                        </div>
                        <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
                          Se usa por defecto al cargar gastos y para mostrar
                          equivalencias aproximadas.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Medios de pago del grupo */}
                  <div className="space-y-2">
                    <h4 className={SECTION_HEADING_CLASS}>
                      Medios de pago del grupo
                      {customGroupMethodsCount > 0 ? ` (${customGroupMethodsCount})` : ''}
                    </h4>
                    <div className={CARD_CLASS}>
                      {/* Incluidos por defecto */}
                      <div className="space-y-2 bg-[var(--bg-elevated)] p-4">
                        <p className="text-xs font-semibold text-[var(--fg-secondary)]">
                          Incluidos por defecto
                        </p>
                        {builtInImmediateMethods.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <LiquidityBadge tier="IMMEDIATE" compact />
                            <span className="text-xs text-[var(--fg-secondary)]">
                              {builtInImmediateMethods.map((pm) => pm.name).join(' · ')}
                            </span>
                          </div>
                        )}
                        {builtInDeferredMethods.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <LiquidityBadge tier="DEFERRED" compact />
                            <span className="text-xs text-[var(--fg-secondary)]">
                              {builtInDeferredMethods.map((pm) => pm.name).join(' · ')}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Tarjetas personales de otros integrantes */}
                      {otherPersonalCards.length > 0 && (
                        <div className="space-y-2 p-4">
                          <p className="text-xs font-semibold text-[var(--fg-secondary)]">
                            Tarjetas personales de otros integrantes
                          </p>
                          <ul className="divide-y divide-[var(--border-subtle)]">
                            {otherPersonalCards.map((card) => (
                              <li
                                key={card.id}
                                className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <LiquidityDot tier="DEFERRED" size="md" />
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-[var(--fg-primary)]">
                                      {card.name}
                                    </p>
                                    <p className="text-xs text-[var(--fg-muted)]">
                                      Titular:{' '}
                                      {card.ownerParticipantId
                                        ? (participantNameById.get(card.ownerParticipantId) ??
                                          'Grupo')
                                        : 'Grupo'}{' '}
                                      · {LIQUIDITY_LABELS.DEFERRED}
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMethod(card)}
                                  aria-label={`Quitar ${card.name}`}
                                  className="pressable hover-surface flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--fg-muted)] hover:text-[var(--now-accent)]"
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Medios globales personalizados */}
                      <div className="space-y-3 p-4">
                        <div>
                          <p className="text-sm font-semibold text-[var(--fg-primary)]">
                            Agregar medio para todo el grupo
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                            Elegí si es {LIQUIDITY_LABELS.IMMEDIATE} o{' '}
                            {LIQUIDITY_LABELS.DEFERRED}.
                          </p>
                        </div>

                        {customGlobalMethods.length > 0 && (
                          <ul className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                            {customGlobalMethods.map((pm) => (
                              <li
                                key={pm.id}
                                className="flex items-center justify-between gap-2 py-2.5 last:pb-0"
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <LiquidityDot tier={pm.liquidityTier} size="md" />
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-[var(--fg-primary)]">
                                      {pm.name}
                                    </p>
                                    <p
                                      className={`text-xs font-medium ${
                                        pm.liquidityTier === 'IMMEDIATE'
                                          ? 'text-[var(--now-fg)]'
                                          : 'text-[var(--later-fg)]'
                                      }`}
                                    >
                                      {LIQUIDITY_LABELS[pm.liquidityTier]}
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMethod(pm)}
                                  aria-label={`Eliminar ${pm.name}`}
                                  className="pressable hover-surface flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--fg-muted)] hover:text-[var(--now-accent)]"
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}

                        <form onSubmit={handleAddCustomMethod} className="space-y-2 pt-0.5">
                          <input
                            type="text"
                            value={customPmName}
                            onChange={(e) => setCustomPmName(e.target.value)}
                            placeholder="Ej. Mercado Pago, Cuenta común"
                            aria-label="Nombre del medio personalizado"
                            className={`${INPUT_CLASS} w-full`}
                          />
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <div
                              role="group"
                              aria-label="Tipo de medio de pago"
                              className="relative grid flex-1 grid-cols-2 rounded-xl bg-[var(--bg-subtle)] p-1"
                            >
                              <span
                                aria-hidden="true"
                                className={`segmented-indicator pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg border shadow-[0_1px_2px_rgba(20,20,22,0.06)] ${
                                  customPmTier === 'IMMEDIATE'
                                    ? 'border-[var(--now-border)] bg-[var(--now-bg)]'
                                    : 'border-[var(--later-border)] bg-[var(--later-bg)]'
                                }`}
                                style={{
                                  transform:
                                    customPmTier === 'DEFERRED'
                                      ? 'translateX(100%)'
                                      : 'translateX(0%)',
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => setCustomPmTier('IMMEDIATE')}
                                aria-pressed={customPmTier === 'IMMEDIATE'}
                                className={`pressable relative z-10 flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors duration-150 ${
                                  customPmTier === 'IMMEDIATE'
                                    ? 'text-[var(--now-fg)]'
                                    : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
                                }`}
                              >
                                <LiquidityDot tier="IMMEDIATE" size="sm" />
                                <span>{LIQUIDITY_LABELS.IMMEDIATE}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setCustomPmTier('DEFERRED')}
                                aria-pressed={customPmTier === 'DEFERRED'}
                                className={`pressable relative z-10 flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors duration-150 ${
                                  customPmTier === 'DEFERRED'
                                    ? 'text-[var(--later-fg)]'
                                    : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
                                }`}
                              >
                                <LiquidityDot tier="DEFERRED" size="sm" />
                                <span>{LIQUIDITY_LABELS.DEFERRED}</span>
                              </button>
                            </div>
                            <button
                              type="submit"
                              disabled={savingCustomPm}
                              className={`${PRIMARY_BTN_CLASS} w-full sm:w-auto`}
                            >
                              Agregar
                            </button>
                          </div>
                        </form>
                      </div>
                    </div>
                  </div>

                  {/* Categorías personalizadas */}
                  <div className="space-y-2">
                    <h4 className={SECTION_HEADING_CLASS}>Categorías personalizadas</h4>
                    <div className={CARD_CLASS}>
                      <div className="p-4">
                        <div className="flex flex-wrap gap-2">
                          {group.categories.map((cat) => (
                            <span
                              key={cat.id}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--fg-primary)]"
                            >
                              <CategoryIcon
                                name={cat.icon}
                                className="h-3.5 w-3.5 text-[var(--fg-secondary)]"
                              />
                              <span>{cat.name}</span>
                            </span>
                          ))}
                        </div>
                      </div>

                      <form onSubmit={handleAddCategory} className="space-y-3 p-4">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={newCategoryName}
                            onChange={(e) => setNewCategoryName(e.target.value)}
                            placeholder="Nueva categoría"
                            aria-label="Nombre de nueva categoría"
                            className={`${INPUT_CLASS} flex-1`}
                          />
                          <button
                            type="submit"
                            disabled={addingCategory}
                            className={PRIMARY_BTN_CLASS}
                          >
                            Crear
                          </button>
                        </div>

                        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
                          {AVAILABLE_CATEGORY_ICONS.map((iconOpt) => {
                            const selected = newCategoryIcon === iconOpt.id;
                            return (
                              <button
                                key={iconOpt.id}
                                type="button"
                                onClick={() => setNewCategoryIcon(iconOpt.id)}
                                aria-label={iconOpt.label}
                                aria-pressed={selected}
                                className={`pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                                  selected
                                    ? 'bg-[var(--action-bg)] text-[var(--action-fg)]'
                                    : 'hover-surface bg-[var(--bg-subtle)] text-[var(--fg-secondary)]'
                                }`}
                              >
                                <CategoryIcon name={iconOpt.id} className="h-4 w-4" />
                              </button>
                            );
                          })}
                        </div>
                      </form>
                    </div>
                  </div>

                  {/* Exportar CSV e Historial de cambios */}
                  <div className="space-y-2">
                    <h4 className={SECTION_HEADING_CLASS}>Historial y exportación</h4>
                    <div className={CARD_CLASS}>
                      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
                          <Download
                            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--fg-secondary)] sm:mt-0"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[var(--fg-primary)]">
                              Exportar gastos
                            </p>
                            <p className="text-xs text-[var(--fg-muted)]">
                              Descargá un archivo CSV compatible con Excel.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleExportCsv}
                          className={`${SECONDARY_BTN_CLASS} flex w-full items-center justify-center gap-1.5 sm:w-auto`}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Exportar CSV</span>
                        </button>
                      </div>

                      <div>
                        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
                            <History
                              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--fg-secondary)] sm:mt-0"
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[var(--fg-primary)]">
                                Historial de cambios
                              </p>
                              <p className="text-xs text-[var(--fg-muted)]">
                                Registro de ediciones y actividad del grupo.
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={loadingLogs}
                            onClick={handleLoadAuditLogs}
                            className={`${SECONDARY_BTN_CLASS} flex w-full items-center justify-center gap-1.5 sm:w-auto`}
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${loadingLogs ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                            <span>{auditLogs === null ? 'Ver historial' : 'Actualizar'}</span>
                          </button>
                        </div>

                        <Collapsible open={auditLogs !== null}>
                          <div className="border-t border-[var(--border-subtle)]">
                            {auditLogs && auditLogs.length === 0 ? (
                              <div className="px-4 py-4">
                                <p className="text-xs text-[var(--fg-muted)]">
                                  Todavía no hay actividad registrada.
                                </p>
                              </div>
                            ) : (
                              <ul className="divide-y divide-[var(--border-subtle)]">
                                {(auditLogs ?? []).map((log) => (
                                  <li key={log.id} className="px-4 py-3">
                                    <p className="text-xs font-semibold text-[var(--fg-primary)]">
                                      {log.summary || translateAuditAction(log.action)}
                                    </p>
                                    <p className="mt-0.5 text-[11px] text-[var(--fg-muted)] tabular-nums">
                                      {participantNameById.get(log.actorId) ?? 'Grupo'} ·{' '}
                                      {formatDateTime(log.createdAt)}
                                    </p>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </Collapsible>
                      </div>
                    </div>
                  </div>
                </div>
              </Collapsible>
            </div>
          </section>

          {onResetSandbox && (
            <div className="space-y-3 pt-2">
              {sandboxUnlocked ? (
                <div className="rounded-2xl border border-[var(--now-border)] bg-[var(--now-bg)] p-4">
                  <p className="text-xs font-bold text-[var(--now-fg)]">
                    Sala de pruebas
                  </p>
                  <p className="mt-1 text-xs text-[var(--fg-secondary)]">
                    Descarta tus cambios de prueba y restaura los participantes, cotizaciones y movimientos iniciales.
                  </p>
                  <button
                    type="button"
                    disabled={resettingSandbox}
                    onClick={() => setResetSandboxOpen(true)}
                    className="pressable mt-3 min-h-[44px] w-full rounded-xl bg-[var(--now-accent)] px-4 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {resettingSandbox ? 'Restableciendo…' : 'Restablecer datos de prueba'}
                  </button>
                </div>
              ) : (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={handleSecretFooterTap}
                    className="min-h-[44px] select-none px-3 py-2 text-[11px] font-medium text-[var(--fg-muted)]/65"
                  >
                    Moroso · {group.id}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Diálogo para cambiar moneda base */}
      <ConfirmDialog
        open={changeBaseOpen}
        title="Cambiar moneda base"
        confirmLabel="Cambiar y recalcular"
        loading={changingBase}
        onCancel={() => setChangeBaseOpen(false)}
        onConfirm={handleConfirmChangeBase}
        description={
          <div className="space-y-3 pt-1">
            <p className="text-xs text-[var(--fg-secondary)]">
              Elegí la nueva moneda base y verificá las cotizaciones. Los montos
              originales de cada movimiento se mantienen intactos.
            </p>
            <div>
              <label
                htmlFor="new-base-currency"
                className="block text-[11px] font-semibold text-[var(--fg-secondary)]"
              >
                Nueva moneda base
              </label>
              <div className="relative mt-1">
                <select
                  id="new-base-currency"
                  value={newBaseCurrency}
                  onChange={(e) => prepareBaseCurrencyChange(e.target.value)}
                  className="min-h-[44px] w-full appearance-none rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 pr-9 text-base sm:text-sm font-bold text-[var(--fg-primary)] transition-colors focus:outline-none focus-visible:border-[var(--fg-primary)] focus-visible:ring-2 focus-visible:ring-[var(--fg-primary)]/15"
                >
                  {baseCurrencyOptions.map((code) => (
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
            </div>

            {currenciesNeededForBaseChange.length > 0 && (
              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
                <p className="text-[11px] font-semibold text-[var(--fg-secondary)]">
                  Cotizaciones respecto a {newBaseCurrency}
                </p>
                {currenciesNeededForBaseChange.map((code) => (
                  <div
                    key={code}
                    className="flex items-center justify-between gap-2 text-xs text-[var(--fg-secondary)]"
                  >
                    <span className="font-bold text-[var(--fg-primary)] tabular-nums">
                      1 {code} =
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Cotización de ${code} a ${newBaseCurrency}`}
                        value={newBaseRates[code] ?? ''}
                        onChange={(e) =>
                          setNewBaseRates((prev) => ({ ...prev, [code]: e.target.value }))
                        }
                        placeholder="Tasa"
                        className={`${INPUT_CLASS} w-24 px-2 text-right font-semibold tabular-nums`}
                      />
                      <span className="w-9 font-semibold">{newBaseCurrency}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        }
      />
      {/* Confirmación antes de cambiar de identidad */}
      <ConfirmDialog
        open={pendingIdentity !== null}
        title={pendingIdentity ? `¿Cambiar a ${pendingIdentity.name}?` : '¿Cambiar de perfil?'}
        description={
          pendingIdentity ? (
            <>
              Vas a ver el resumen, los pendientes y cargar gastos como{' '}
              <strong>{pendingIdentity.name}</strong> en este dispositivo.
            </>
          ) : null
        }
        confirmLabel="Sí, cambiar"
        onCancel={() => setPendingIdentity(null)}
        onConfirm={() => {
          if (pendingIdentity) {
            onChangeIdentity(pendingIdentity.id);
            onToast(`Ahora sos ${pendingIdentity.name}`);
            setIdentityPickerOpen(false);
          }
          setPendingIdentity(null);
        }}
      />

      {onResetSandbox && (
        <ConfirmDialog
          open={resetSandboxOpen}
          title="¿Restablecer sala de pruebas?"
          description="Se van a archivar los movimientos que cargaste y restaurar los 8 movimientos, participantes y cotizaciones de ejemplo."
          confirmLabel="Restablecer"
          destructive
          loading={resettingSandbox}
          onCancel={() => setResetSandboxOpen(false)}
          onConfirm={handleConfirmResetSandbox}
        />
      )}
    </div>
  );
}
