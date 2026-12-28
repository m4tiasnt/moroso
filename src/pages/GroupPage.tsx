import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  FolderOpen,
  Link2,
  Plus,
  Settings,
  WifiOff,
} from 'lucide-react';
import { BalancesTab } from '../components/balances/BalancesTab';
import { ExpensesTab } from '../components/expenses/ExpensesTab';
import { MovementDetailSheet } from '../components/expenses/MovementDetailSheet';
import { IdentityPicker } from '../components/group/IdentityPicker';
import type { TransferPrefill } from '../components/movements/MovementSheet';
import { BottomSheet } from '../components/ui/BottomSheet';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { GroupIconBadge, ParticipantAvatar } from '../components/ui/ParticipantAvatar';
import { Toast } from '../components/ui/Toast';
import {
  createInitialDemoState,
  createSandboxSeedState,
  SANDBOX_GROUP_ID,
} from '../data/demoGroup';
import { convertToBaseMinor } from '../engine/money';
import type { SuggestedTransfer } from '../engine/settlement';

const MovementSheet = lazy(() =>
  import('../components/movements/MovementSheet').then((m) => ({ default: m.MovementSheet }))
);
const SettingsTab = lazy(() =>
  import('../components/settings/SettingsTab').then((m) => ({ default: m.SettingsTab }))
);
import { useGroup } from '../hooks/useGroup';
import { useLocalPreferences } from '../hooks/useLocalPreferences';
import { buildGroupShareUrl, copyTextToClipboard } from '../lib/format';
import type {
  AuditLog,
  Category,
  CurrencyCode,
  Group,
  Movement,
  Participant,
  PaymentMethod,
  ReceiptDoc,
} from '../types/domain';
import {
  seedOrResetSandboxGroup,
  type AddCustomCategoryInput,
  type CreateMovementInput,
  type UpdateGroupSettingsInput,
  type UpdateMovementInput,
  type UpdateParticipantInput,
  type UpsertPaymentMethodInput,
} from '../services/groupService';

type GroupView = 'summary' | 'expenses' | 'settings';

interface GroupPageProps {
  demoMode?: boolean;
}

export function GroupPage({ demoMode = false }: GroupPageProps) {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isSandboxGroup = !demoMode && groupId === SANDBOX_GROUP_ID;

  // Hook de Firestore (solo activo cuando no es modo demo)
  const live = useGroup(demoMode ? undefined : groupId);

  // Estado local en memoria para modo demo interactivo
  const [demoState, setDemoState] = useState(() => createInitialDemoState());
  const [demoLastPmId, setDemoLastPmId] = useState<string | null>('pm_transfer');

  const {
    recentGroups,
    getGroupPreference,
    setMyParticipantId,
    setLastPaymentMethodId,
  } = useLocalPreferences();

  const [activeView, setActiveView] = useState<GroupView>('summary');
  const [groupSwitcherOpen, setGroupSwitcherOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [detailMovement, setDetailMovement] = useState<Movement | null>(null);
  const [editingMovement, setEditingMovement] = useState<Movement | null>(null);
  const [transferPrefill, setTransferPrefill] = useState<TransferPrefill | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [seedingSandbox, setSeedingSandbox] = useState(false);
  const [sandboxResetPromptOpen, setSandboxResetPromptOpen] = useState(false);
  const [resettingSandboxFromUrl, setResettingSandboxFromUrl] = useState(false);

  const sandboxSeedAttemptedRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2200);
  }, []);

  // Fuente unificada (live Firestore vs demo local)
  const group: Group | null = demoMode ? demoState.group : live.group;
  const movements: Movement[] = demoMode ? demoState.movements : live.movements;
  const loading = demoMode ? false : live.loading || seedingSandbox;
  const error = demoMode ? null : live.error;
  const notFound = demoMode ? false : live.notFound;
  const isOnline = demoMode ? true : live.isOnline;
  const hasPendingWrites = demoMode ? false : live.hasPendingWrites;
  const effectiveMyParticipantId = demoMode ? demoState.myParticipantId : live.myParticipantId;

  // Auto-inicializa la sala de pruebas en Firestore la primera vez que se visita
  useEffect(() => {
    if (!isSandboxGroup || !notFound || sandboxSeedAttemptedRef.current) return;
    sandboxSeedAttemptedRef.current = true;
    setSeedingSandbox(true);
    const seed = createSandboxSeedState();
    void seedOrResetSandboxGroup(seed.group, seed.movements, seed.defaultParticipantId)
      .then(() => {
        showToast('Sala de pruebas inicializada');
      })
      .catch((err) => {
        showToast(
          err instanceof Error ? err.message : 'No se pudo inicializar la sala de pruebas'
        );
      })
      .finally(() => {
        setSeedingSandbox(false);
      });
  }, [isSandboxGroup, notFound, showToast]);

  // Atajo oculto por URL (?reset=1) solo en la sala de pruebas
  useEffect(() => {
    if (!isSandboxGroup || !group || loading) return;
    if (searchParams.get('reset') === '1') {
      setSandboxResetPromptOpen(true);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('reset');
      setSearchParams(nextParams, { replace: true });
    }
  }, [isSandboxGroup, group, loading, searchParams, setSearchParams]);

  const handleResetSandbox = useCallback(async () => {
    const seed = createSandboxSeedState();
    await seedOrResetSandboxGroup(
      seed.group,
      seed.movements,
      effectiveMyParticipantId ?? seed.defaultParticipantId
    );
    showToast('Sala de pruebas restablecida');
  }, [effectiveMyParticipantId, showToast]);

  const myParticipant = useMemo(() => {
    if (!group || !effectiveMyParticipantId) return null;
    return group.participants.find((p) => p.id === effectiveMyParticipantId) ?? null;
  }, [group, effectiveMyParticipantId]);

  // Aviso discreto en tiempo real cuando otra persona del grupo carga un movimiento nuevo
  const seenMovementIdsRef = useRef<Set<string> | null>(null);
  const seenGroupIdRef = useRef<string | null>(null);

  useEffect(() => {
    const currentGroupKey = group?.id ?? null;
    if (seenGroupIdRef.current !== currentGroupKey) {
      seenGroupIdRef.current = currentGroupKey;
      seenMovementIdsRef.current = null;
    }

    if (loading || !group) return;

    const activeIds = new Set(
      movements.filter((m) => m.deletedAt == null).map((m) => m.id)
    );

    if (seenMovementIdsRef.current === null) {
      seenMovementIdsRef.current = activeIds;
      return;
    }

    const newlyAdded = movements.filter(
      (m) =>
        m.deletedAt == null &&
        !seenMovementIdsRef.current!.has(m.id) &&
        m.createdBy !== effectiveMyParticipantId
    );

    seenMovementIdsRef.current = activeIds;

    if (newlyAdded.length === 1) {
      const m = newlyAdded[0]!;
      const label =
        m.type === 'TRANSFER'
          ? 'Nuevo pago registrado'
          : m.type === 'INCOME'
            ? `Nuevo ingreso: ${m.title}`
            : `Nuevo gasto: ${m.title}`;
      showToast(label);
    } else if (newlyAdded.length > 1) {
      showToast(`${newlyAdded.length} nuevos movimientos`);
    }
  }, [loading, group, movements, effectiveMyParticipantId, showToast]);

  const lastPaymentMethodId = demoMode
    ? demoLastPmId
    : group
      ? getGroupPreference(group.id).lastPaymentMethodId
      : null;

  // Handlers compatibles con modo demo y modo Firestore
  const handleSelectIdentity = useCallback(
    (participantId: string) => {
      if (demoMode) {
        setDemoState((prev) => ({ ...prev, myParticipantId: participantId }));
      } else if (group) {
        setMyParticipantId(group.id, participantId);
      }
    },
    [demoMode, group, setMyParticipantId]
  );

  const handlePaymentMethodUsed = useCallback(
    (pmId: string) => {
      if (demoMode) {
        setDemoLastPmId(pmId);
      } else if (group) {
        setLastPaymentMethodId(group.id, pmId);
      }
    },
    [demoMode, group, setLastPaymentMethodId]
  );

  const handleAddParticipant = useCallback(
    async (name: string): Promise<Participant> => {
      if (!demoMode) return live.addParticipant(name);
      const created: Participant = {
        id: `p_${Math.random().toString(36).slice(2, 8)}`,
        name: name.trim(),
        active: true,
        createdAt: new Date().toISOString(),
      };
      setDemoState((prev) => ({
        ...prev,
        group: { ...prev.group, participants: [...prev.group.participants, created] },
      }));
      return created;
    },
    [demoMode, live]
  );

  const handleUpdateParticipant = useCallback(
    async (participantId: string, updates: UpdateParticipantInput): Promise<Participant> => {
      if (!demoMode) return live.updateParticipant(participantId, updates);
      const existing = demoState.group.participants.find((p) => p.id === participantId);
      if (!existing) {
        throw new Error('Participante no encontrado en el grupo.');
      }
      const updated: Participant = { ...existing, ...updates };
      setDemoState((prev) => ({
        ...prev,
        group: {
          ...prev.group,
          participants: prev.group.participants.map((p) =>
            p.id === participantId ? updated : p
          ),
        },
      }));
      return updated;
    },
    [demoMode, live, demoState.group.participants]
  );

  const handleSaveOnboardingAlias = useCallback(
    async (
      participantId: string,
      aliases: { paymentAlias: string; paymentAliasUsd: string }
    ): Promise<void> => {
      await handleUpdateParticipant(participantId, {
        paymentAlias: aliases.paymentAlias.trim(),
        paymentAliasUsd: aliases.paymentAliasUsd.trim(),
      });
    },
    [handleUpdateParticipant]
  );

  const handleUpdateSettings = useCallback(
    async (updates: UpdateGroupSettingsInput): Promise<void> => {
      if (!demoMode) return live.updateSettings(updates);
      setDemoState((prev) => ({
        ...prev,
        group: { ...prev.group, ...updates, updatedAt: new Date().toISOString() },
      }));
    },
    [demoMode, live]
  );

  const handleUpsertPaymentMethod = useCallback(
    async (pm: UpsertPaymentMethodInput): Promise<PaymentMethod> => {
      if (!demoMode) return live.upsertPaymentMethod(pm);
      const next: PaymentMethod = {
        id: pm.id ?? `pm_${Math.random().toString(36).slice(2, 8)}`,
        name: pm.name.trim(),
        liquidityTier: pm.liquidityTier,
        isGlobal: pm.isGlobal ?? false,
        ownerParticipantId: pm.ownerParticipantId ?? null,
        isCustom: pm.isCustom ?? true,
      };
      setDemoState((prev) => {
        const exists = prev.group.paymentMethods.some((item) => item.id === next.id);
        return {
          ...prev,
          group: {
            ...prev.group,
            paymentMethods: exists
              ? prev.group.paymentMethods.map((item) => (item.id === next.id ? next : item))
              : [...prev.group.paymentMethods, next],
          },
        };
      });
      return next;
    },
    [demoMode, live]
  );

  const handleDeletePaymentMethod = useCallback(
    async (paymentMethodId: string): Promise<void> => {
      if (!demoMode) return live.deletePaymentMethod(paymentMethodId);
      setDemoState((prev) => ({
        ...prev,
        group: {
          ...prev.group,
          paymentMethods: prev.group.paymentMethods.filter((pm) => pm.id !== paymentMethodId),
        },
      }));
    },
    [demoMode, live]
  );

  const handleAddCustomCategory = useCallback(
    async (input: AddCustomCategoryInput): Promise<Category> => {
      if (!demoMode) return live.addCustomCategory(input);
      const created: Category = {
        id: `cat_${Math.random().toString(36).slice(2, 8)}`,
        name: input.name.trim(),
        icon: input.icon ?? 'Tag',
        isDefault: false,
      };
      setDemoState((prev) => ({
        ...prev,
        group: { ...prev.group, categories: [...prev.group.categories, created] },
      }));
      return created;
    },
    [demoMode, live]
  );

  const handleUpdateExchangeRates = useCallback(
    async (rates: Record<CurrencyCode, number>): Promise<Record<CurrencyCode, number>> => {
      if (!demoMode) return live.updateExchangeRates(rates);
      setDemoState((prev) => ({
        ...prev,
        group: { ...prev.group, exchangeRates: { ...rates } },
      }));
      return rates;
    },
    [demoMode, live]
  );

  const handleChangeBaseCurrency = useCallback(
    async (newBase: CurrencyCode, newRates: Record<CurrencyCode, number>) => {
      if (!demoMode) return live.changeBaseCurrency(newBase, newRates);
      setDemoState((prev) => ({
        ...prev,
        group: { ...prev.group, baseCurrency: newBase, exchangeRates: { ...newRates } },
      }));
      return { baseCurrency: newBase, exchangeRates: newRates, updatedCount: 0 };
    },
    [demoMode, live]
  );

  const handleCreateMovement = useCallback(
    async (input: CreateMovementInput, receipt?: Parameters<typeof live.createMovement>[1]): Promise<Movement> => {
      if (!demoMode) return live.createMovement(input, receipt);
      const now = new Date().toISOString();
      const rate =
        input.originalCurrency === demoState.group.baseCurrency
          ? 1
          : input.exchangeRate || demoState.group.exchangeRates[input.originalCurrency] || 1;
      const baseAmountMinor = convertToBaseMinor(input.originalAmountMinor, rate);
      const created = {
        ...input,
        id: `mov_${Math.random().toString(36).slice(2, 8)}`,
        exchangeRate: rate,
        baseAmountMinor,
        hasReceipt: Boolean(receipt),
        createdBy: effectiveMyParticipantId ?? 'anonymous',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        deletedBy: null,
      } as unknown as Movement;
      setDemoState((prev) => ({
        ...prev,
        movements: [created, ...prev.movements],
      }));
      return created;
    },
    [
      demoMode,
      live,
      effectiveMyParticipantId,
      demoState.group.baseCurrency,
      demoState.group.exchangeRates,
    ]
  );

  const handleUpdateMovement = useCallback(
    async (
      movementId: string,
      updates: UpdateMovementInput,
      options?: Parameters<typeof live.updateMovement>[2]
    ): Promise<Movement> => {
      if (!demoMode) return live.updateMovement(movementId, updates, options);
      const existing = demoState.movements.find((m) => m.id === movementId);
      if (!existing) {
        throw new Error('Movimiento no encontrado.');
      }
      const nextOriginalAmountMinor = updates.originalAmountMinor ?? existing.originalAmountMinor;
      const nextExchangeRate = updates.exchangeRate ?? existing.exchangeRate;
      const nextBaseAmountMinor = convertToBaseMinor(nextOriginalAmountMinor, nextExchangeRate);
      const updated = {
        ...existing,
        ...updates,
        baseAmountMinor: nextBaseAmountMinor,
        updatedAt: new Date().toISOString(),
      } as Movement;
      setDemoState((prev) => ({
        ...prev,
        movements: prev.movements.map((m) => (m.id === movementId ? updated : m)),
      }));
      return updated;
    },
    [demoMode, live, demoState.movements]
  );

  const handleSoftDeleteMovement = useCallback(
    async (movementId: string): Promise<void> => {
      if (!demoMode) return live.softDeleteMovement(movementId);
      setDemoState((prev) => ({
        ...prev,
        movements: prev.movements.filter((m) => m.id !== movementId),
      }));
    },
    [demoMode, live]
  );

  const handleFetchReceipt = useCallback(
    async (movementId: string): Promise<ReceiptDoc | null> => {
      if (!demoMode) return live.fetchReceipt(movementId);
      return null;
    },
    [demoMode, live]
  );

  const handleFetchAuditLogs = useCallback(
    async (limitCount?: number): Promise<AuditLog[]> => {
      if (!demoMode) return live.fetchAuditLogs(limitCount);
      return [];
    },
    [demoMode, live]
  );

  const handleCopyShareLink = async () => {
    if (!group) return;
    if (demoMode) {
      showToast('Estás en modo ejemplo');
      return;
    }
    const ok = await copyTextToClipboard(buildGroupShareUrl(group.id));
    if (ok) {
      setLinkCopied(true);
      showToast('Link copiado');
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setLinkCopied(false);
        copiedTimerRef.current = null;
      }, 1800);
    } else {
      showToast('No se pudo copiar el link');
    }
  };

  const handleQuickAdd = useCallback(() => {
    setEditingMovement(null);
    setTransferPrefill(null);
    setSheetOpen(true);
  }, []);

  const handleEditMovement = useCallback((movement: Movement) => {
    setEditingMovement(movement);
    setTransferPrefill(null);
    setSheetOpen(true);
  }, []);

  const handleMarkAsPaid = useCallback((transfer: SuggestedTransfer) => {
    setEditingMovement(null);
    setTransferPrefill({
      fromParticipantId: transfer.fromParticipantId,
      toParticipantId: transfer.toParticipantId,
      amountMinor: transfer.amountMinor,
      currency: transfer.currency,
      allocation: transfer.liquidityTier === 'GLOBAL' ? 'AUTO' : transfer.liquidityTier,
    });
    setSheetOpen(true);
  }, []);

  const handleCloseSheet = useCallback(() => {
    setSheetOpen(false);
    setEditingMovement(null);
    setTransferPrefill(null);
  }, []);

  // Atajo de teclado `N` en desktop/teclado físico para abrir "Nuevo gasto"
  useEffect(() => {
    if (loading || notFound || !group || !myParticipant) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key !== 'n' && event.key !== 'N') return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable ||
          Boolean(
            target.closest(
              'input, textarea, select, [contenteditable="true"], [contenteditable=""]'
            )
          ))
      ) {
        return;
      }

      if (
        sheetOpen ||
        groupSwitcherOpen ||
        detailMovement !== null ||
        sandboxResetPromptOpen ||
        document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        return;
      }

      event.preventDefault();
      handleQuickAdd();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    loading,
    notFound,
    group,
    myParticipant,
    sheetOpen,
    groupSwitcherOpen,
    detailMovement,
    sandboxResetPromptOpen,
    handleQuickAdd,
  ]);

  // Estado de carga
  if (loading) {
    return (
      <div className="flex h-dvh flex-col overflow-hidden bg-[var(--bg-canvas)]">
        <div className="shrink-0 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
          <div className="mx-auto max-w-2xl px-3 lg:max-w-6xl lg:px-6">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 shadow-[0_4px_16px_-4px_rgba(20,20,22,0.07),0_1px_2px_rgba(20,20,22,0.04)] backdrop-blur-md">
              <div className="flex min-h-[58px] items-center gap-3 px-3 py-1.5">
                <div className="h-9 w-9 shrink-0 animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="h-4 w-36 animate-pulse rounded-lg bg-[var(--bg-subtle)]" />
                  <div className="h-3 w-24 animate-pulse rounded-md bg-[var(--bg-subtle)]/70" />
                </div>
                <div className="ml-auto flex items-center gap-1.5">
                  <div className="h-11 w-11 animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
                  <div className="h-11 w-16 animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
                  <div className="hidden h-11 w-36 animate-pulse rounded-xl bg-[var(--bg-subtle)] lg:block" />
                </div>
              </div>
              <div className="px-3 pb-2.5 lg:hidden">
                <div className="h-[52px] animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
              </div>
            </div>
          </div>
        </div>
        <main className="mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-4 pt-3 pb-5 lg:max-w-6xl lg:px-6">
          <div className="lg:grid lg:grid-cols-[minmax(360px,420px)_1fr] lg:items-start lg:gap-6">
            <div className="space-y-3">
              <div className="hidden h-[52px] w-44 animate-pulse rounded-full bg-[var(--bg-subtle)] lg:block" />
              <div className="grid grid-cols-2 gap-2.5">
                <div className="h-24 animate-pulse rounded-2xl bg-[var(--bg-surface)]" />
                <div className="h-24 animate-pulse rounded-2xl bg-[var(--bg-surface)]" />
              </div>
              {[0, 1, 2].map((row) => (
                <div
                  key={row}
                  className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
                >
                  <div className="h-10 w-10 shrink-0 animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="h-4 w-2/3 animate-pulse rounded bg-[var(--bg-subtle)]" />
                    <div className="h-3 w-1/3 animate-pulse rounded bg-[var(--bg-subtle)]/70" />
                  </div>
                  <div className="h-4 w-16 animate-pulse rounded bg-[var(--bg-subtle)]" />
                </div>
              ))}
            </div>
            <div className="hidden space-y-3 lg:block">
              <div className="h-11 animate-pulse rounded-2xl bg-[var(--bg-surface)]" />
              {[0, 1, 2].map((row) => (
                <div
                  key={row}
                  className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
                >
                  <div className="h-10 w-10 shrink-0 animate-pulse rounded-xl bg-[var(--bg-subtle)]" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="h-4 w-2/3 animate-pulse rounded bg-[var(--bg-subtle)]" />
                    <div className="h-3 w-1/3 animate-pulse rounded bg-[var(--bg-subtle)]/70" />
                  </div>
                  <div className="h-4 w-16 animate-pulse rounded bg-[var(--bg-subtle)]" />
                </div>
              ))}
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Grupo no encontrado
  if (notFound) {
    return (
      <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
        <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-4 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--bg-subtle)] text-[var(--fg-secondary)]">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold tracking-[-0.02em]">
            No encontramos este grupo
          </h1>
          <p className="mt-2 text-sm text-[var(--fg-secondary)]">
            Revisá que el link o código esté bien escrito, o volvé a la lista de grupos.
          </p>
          <button
            type="button"
            onClick={() => navigate('/?choose=1')}
            className="pressable mt-6 min-h-[48px] rounded-2xl bg-[var(--action-bg)] px-5 text-sm font-bold text-[var(--action-fg)]"
          >
            Ver mis grupos
          </button>
        </main>
      </div>
    );
  }

  // Error fatal sin datos de grupo
  if (error && !group) {
    return (
      <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
        <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-4 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--now-bg)] text-[var(--now-fg)]">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold tracking-[-0.02em]">
            No pudimos abrir el grupo
          </h1>
          <p className="mt-2 text-sm text-[var(--fg-secondary)]">{error}</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="pressable min-h-[48px] rounded-2xl bg-[var(--action-bg)] px-5 text-sm font-bold text-[var(--action-fg)]"
            >
              Reintentar
            </button>
            <button
              type="button"
              onClick={() => navigate('/?choose=1')}
              className="pressable hover-surface min-h-[48px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 text-sm font-bold text-[var(--fg-primary)]"
            >
              Ver mis grupos
            </button>
          </div>
        </main>
      </div>
    );
  }

  if (!group) {
    return null;
  }

  // Onboarding de identidad (con opción de sumarse al grupo y cargar alias/CBU)
  if (!myParticipant) {
    return (
      <IdentityPicker
        group={group}
        onSelect={handleSelectIdentity}
        onAddParticipant={handleAddParticipant}
        onSaveAlias={handleSaveOnboardingAlias}
      />
    );
  }

  const activeMovementsCount = movements.filter((m) => m.deletedAt == null).length;
  const activeParticipantsCount = group.participants.filter((p) => p.active).length;

  return (
    /* Scroll nativo de ventana: header flotante con degradado superior para que el contenido se funda antes de pasar detrás */
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
      {/* Header tarjeta flotante redondeada con máscara degradada superior */}
      <div className="sticky top-0 z-20 bg-gradient-to-b from-[var(--bg-canvas)] via-[var(--bg-canvas)]/95 to-transparent pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <div className="mx-auto max-w-2xl px-3 lg:max-w-6xl lg:px-6">
          <header className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 text-[var(--fg-primary)] shadow-[0_4px_16px_-4px_rgba(20,20,22,0.07),0_1px_2px_rgba(20,20,22,0.04)] backdrop-blur-md dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
            <div className="flex min-h-[58px] items-center gap-2 px-3 py-1.5">
          {activeView === 'settings' ? (
            <>
              <button
                type="button"
                onClick={() => setActiveView('summary')}
                className="pressable hover-surface flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-primary)] shadow-[0_1px_2px_rgba(20,20,22,0.04)]"
                aria-label="Volver al resumen"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-[17px] font-extrabold tracking-[-0.02em] text-[var(--fg-primary)]">
                  Ajustes
                </h1>
                <p className="truncate text-xs font-medium text-[var(--fg-secondary)]">
                  {group.name}
                </p>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setGroupSwitcherOpen(true)}
                className="pressable hover-surface flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 rounded-2xl px-1.5 py-1 text-left"
                aria-label="Cambiar de grupo"
              >
                <GroupIconBadge name={group.name} id={group.id} icon={group.icon} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <h1 className="truncate text-[16px] font-extrabold leading-tight tracking-[-0.02em] text-[var(--fg-primary)]">
                      {group.name}
                    </h1>
                    <ChevronDown className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" />
                  </div>
                  <p className="mt-0.5 truncate text-[11px] font-semibold text-[var(--fg-secondary)]">
                    {activeParticipantsCount}{' '}
                    {activeParticipantsCount === 1 ? 'persona' : 'personas'} · {group.baseCurrency}
                  </p>
                </div>
              </button>

              <div className="flex shrink-0 items-center gap-1.5">
                {!demoMode && (
                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    className="pressable hover-surface flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--fg-secondary)] shadow-[0_1px_2px_rgba(20,20,22,0.04)]"
                    aria-label="Copiar link del grupo"
                  >
                    {linkCopied ? (
                      <Check className="h-4 w-4 text-[var(--later-accent)]" />
                    ) : (
                      <Link2 className="h-4 w-4" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveView('settings')}
                  aria-label={`Ajustes del grupo y perfil (${myParticipant.name})`}
                  className="pressable hover-surface inline-flex h-11 min-w-[44px] shrink-0 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-1.5 pr-2.5 text-[var(--fg-secondary)] shadow-[0_1px_2px_rgba(20,20,22,0.04)]"
                >
                  <ParticipantAvatar name={myParticipant.name} id={myParticipant.id} size="xs" />
                  <Settings className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={handleQuickAdd}
                  title="Agregar gasto (N)"
                  className="pressable hidden h-11 shrink-0 items-center gap-2 rounded-xl bg-[var(--brand-accent)] px-4 text-sm font-bold tracking-[-0.01em] text-[var(--brand-accent-fg)] shadow-[0_2px_8px_rgba(20,20,22,0.14)] hover:bg-[var(--brand-accent-hover)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.4)] lg:inline-flex"
                >
                  <Plus className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
                  <span>Agregar gasto</span>
                  <kbd
                    aria-hidden="true"
                    className="rounded-md border border-white/25 bg-white/15 px-1.5 py-0.5 font-sans text-[11px] font-bold leading-none opacity-90 dark:border-black/15 dark:bg-black/10"
                  >
                    N
                  </kbd>
                </button>
              </div>
            </>
          )}
        </div>

        {/* Tabs segmentadas: Resumen | Movimientos (ocultas en desktop lg: donde viven lado a lado) */}
        {activeView !== 'settings' && (
          <div className="px-3 pb-2.5 lg:hidden">
            <div
              role="tablist"
              aria-label="Vistas del grupo"
              className="relative grid grid-cols-2 rounded-xl bg-[var(--bg-subtle)] p-1"
            >
              <span
                aria-hidden="true"
                className="segmented-indicator pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-[9px] bg-[var(--bg-surface)] shadow-[0_1px_2px_rgba(20,20,22,0.08)] ring-1 ring-black/[0.04] dark:ring-white/[0.08]"
                style={{
                  transform:
                    activeView === 'expenses' ? 'translateX(100%)' : 'translateX(0%)',
                }}
              />
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'summary'}
                onClick={() => setActiveView('summary')}
                className={`pressable relative z-10 min-h-[44px] rounded-[9px] text-sm font-bold transition-colors duration-150 ${
                  activeView === 'summary'
                    ? 'text-[var(--fg-primary)]'
                    : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
                }`}
              >
                Resumen
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'expenses'}
                onClick={() => setActiveView('expenses')}
                className={`pressable relative z-10 flex min-h-[44px] items-center justify-center gap-1.5 rounded-[9px] text-sm font-bold transition-colors duration-150 ${
                  activeView === 'expenses'
                    ? 'text-[var(--fg-primary)]'
                    : 'text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]'
                }`}
              >
                <span>Movimientos</span>
                {activeMovementsCount > 0 && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold leading-none tabular-nums ${
                      activeView === 'expenses'
                        ? 'bg-[var(--bg-subtle)] text-[var(--fg-primary)]'
                        : 'bg-[var(--bg-surface)]/80 text-[var(--fg-secondary)]'
                    }`}
                  >
                    {activeMovementsCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Indicador discreto de modo demo o conexión */}
        {(demoMode || !isOnline || hasPendingWrites) && (
          <div className="flex justify-center px-3 pb-2.5">
            {demoMode ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-3 py-0.5 text-[11px] font-semibold text-[var(--fg-secondary)]">
                Modo ejemplo · los cambios no se guardan
              </span>
            ) : !isOnline ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                <WifiOff className="h-3 w-3" />
                Sin conexión · guardado local
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-3 py-0.5 text-[11px] font-semibold text-[var(--fg-secondary)]">
                Sincronizando…
              </span>
            )}
          </div>
        )}
          </header>
        </div>
      </div>

      {/* Contenido principal con scroll nativo y layout de 2 columnas en desktop lg: */}
      <main
        className={`mx-auto px-4 pt-3 ${
          activeView !== 'settings'
            ? 'max-w-2xl pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:max-w-6xl lg:px-6 lg:pb-10'
            : 'max-w-2xl pb-[calc(2.5rem+env(safe-area-inset-bottom))]'
        }`}
      >
        {activeView === 'settings' ? (
          <div key="settings" className="animate-view-in">
            <Suspense fallback={null}>
              <SettingsTab
                group={group}
                movements={movements}
                myParticipantId={myParticipant.id}
                onChangeIdentity={handleSelectIdentity}
                onUpdateSettings={handleUpdateSettings}
                onAddParticipant={handleAddParticipant}
                onUpdateParticipant={handleUpdateParticipant}
                onUpsertPaymentMethod={handleUpsertPaymentMethod}
                onDeletePaymentMethod={handleDeletePaymentMethod}
                onAddCustomCategory={handleAddCustomCategory}
                onUpdateExchangeRates={handleUpdateExchangeRates}
                onChangeBaseCurrency={handleChangeBaseCurrency}
                onFetchAuditLogs={handleFetchAuditLogs}
                onResetSandbox={isSandboxGroup ? handleResetSandbox : undefined}
                onToast={showToast}
              />
            </Suspense>
          </div>
        ) : (
          <div
            key="workspace"
            className="animate-view-in lg:grid lg:grid-cols-[minmax(360px,420px)_1fr] lg:items-start lg:gap-6"
          >
            <div
              className={`${
                demoMode || !isOnline || hasPendingWrites
                  ? 'lg:top-[112px]'
                  : 'lg:top-[84px]'
              } ${
                activeView === 'summary'
                  ? 'animate-view-from-left lg:animate-none lg:sticky'
                  : 'hidden lg:sticky lg:block'
              }`}
            >
              <BalancesTab
                group={group}
                movements={movements}
                myParticipantId={myParticipant.id}
                onMarkAsPaid={handleMarkAsPaid}
                onOpenExpenses={() => setActiveView('expenses')}
                onSelectMovement={setDetailMovement}
                onToast={showToast}
              />
            </div>

            <div
              className={
                activeView === 'expenses'
                  ? 'animate-view-from-right lg:animate-none min-w-0'
                  : 'hidden min-w-0 lg:block'
              }
            >
              <ExpensesTab
                group={group}
                movements={movements}
                myParticipantId={myParticipant.id}
                onSelectMovement={setDetailMovement}
                onQuickAdd={handleQuickAdd}
              />
            </div>
          </div>
        )}
      </main>

      {/* Pill flotante compacta centrada (oculta en desktop lg: donde vive en el header) */}
      {activeView !== 'settings' && (
        <button
          type="button"
          onClick={handleQuickAdd}
          className="pressable fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-20 flex min-h-[48px] -translate-x-1/2 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[var(--brand-accent)] px-6 text-sm font-bold tracking-[-0.01em] text-[var(--brand-accent-fg)] shadow-[0_10px_24px_-4px_rgba(20,20,22,0.35),0_2px_6px_rgba(20,20,22,0.18)] hover:bg-[var(--brand-accent-hover)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.6)] lg:hidden"
        >
          <Plus className="h-[18px] w-[18px] stroke-[2.5]" />
          Agregar gasto
        </button>
      )}

      {/* Sheet secundario para cambiar o crear grupo */}
      <BottomSheet
        open={groupSwitcherOpen}
        onClose={() => setGroupSwitcherOpen(false)}
        title="Cambiar de grupo"
      >
        <div className="space-y-4">
          {recentGroups.length > 0 && (
            <ul className="space-y-2">
              {recentGroups.map((item) => {
                const isCurrent = !demoMode && item.id === group.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-current={isCurrent ? 'page' : undefined}
                      onClick={() => {
                        setGroupSwitcherOpen(false);
                        if (!isCurrent) {
                          setActiveView('summary');
                          navigate(`/g/${item.id}`);
                        }
                      }}
                      className={`pressable hover-surface flex min-h-[54px] w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left ${
                        isCurrent
                          ? 'border-[var(--action-bg)] bg-[var(--bg-subtle)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                      }`}
                    >
                      <GroupIconBadge name={item.name} id={item.id} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-[var(--fg-primary)]">
                          {item.name}
                        </p>
                        <p className="text-xs text-[var(--fg-secondary)]">{item.baseCurrency}</p>
                      </div>
                      {isCurrent && (
                        <Check className="h-4.5 w-4.5 shrink-0 text-[var(--fg-primary)]" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <button
            type="button"
            onClick={() => {
              setGroupSwitcherOpen(false);
              navigate('/?choose=1');
            }}
            className="pressable hover-surface flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-sm font-bold text-[var(--fg-primary)]"
          >
            <FolderOpen className="h-4.5 w-4.5 text-[var(--fg-secondary)]" />
            Crear o unirme a otro grupo
          </button>
        </div>
      </BottomSheet>

      {/* Sheet de detalle solo lectura compartido entre Resumen y Movimientos */}
      <MovementDetailSheet
        movement={detailMovement}
        group={group}
        myParticipantId={effectiveMyParticipantId}
        onClose={() => setDetailMovement(null)}
        onEditMovement={handleEditMovement}
        onDeleteMovement={handleSoftDeleteMovement}
        onFetchReceipt={handleFetchReceipt}
        onToast={showToast}
      />

      {/* Sheet unificado de alta/edición de movimientos */}
      <Suspense fallback={null}>
        <MovementSheet
          open={sheetOpen}
          onClose={handleCloseSheet}
          group={group}
          myParticipantId={myParticipant.id}
          lastPaymentMethodId={lastPaymentMethodId}
          editingMovement={editingMovement}
          initialTransfer={transferPrefill}
          onCreateMovement={handleCreateMovement}
          onUpdateMovement={handleUpdateMovement}
          onPaymentMethodUsed={handlePaymentMethodUsed}
          onToast={showToast}
        />
      </Suspense>

      {isSandboxGroup && (
        <ConfirmDialog
          open={sandboxResetPromptOpen}
          title="¿Restablecer sala de pruebas?"
          description="Se van a archivar los movimientos que cargaste y restaurar los 8 movimientos, participantes y cotizaciones de ejemplo."
          confirmLabel="Restablecer"
          destructive
          loading={resettingSandboxFromUrl}
          onCancel={() => setSandboxResetPromptOpen(false)}
          onConfirm={async () => {
            setResettingSandboxFromUrl(true);
            try {
              await handleResetSandbox();
              setSandboxResetPromptOpen(false);
            } catch (err) {
              showToast(
                err instanceof Error ? err.message : 'No se pudo restablecer la sala'
              );
            } finally {
              setResettingSandboxFromUrl(false);
            }
          }}
        />
      )}

      <Toast message={toastMessage} />
    </div>
  );
}
