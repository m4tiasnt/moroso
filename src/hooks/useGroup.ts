import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
import { db, ensureAnonymousAuth, isFirebaseConfigured } from '../lib/firebase';
import type { CompressedReceipt } from '../lib/receipts';
import {
  GROUP_ID_LENGTH,
  addCustomCategory as addCustomCategoryService,
  addParticipant as addParticipantService,
  changeBaseCurrency as changeBaseCurrencyService,
  createMovement as createMovementService,
  deletePaymentMethod as deletePaymentMethodService,
  fetchAuditLogs as fetchAuditLogsService,
  fetchReceipt as fetchReceiptService,
  softDeleteMovement as softDeleteMovementService,
  updateExchangeRates as updateExchangeRatesService,
  updateGroupSettings as updateGroupSettingsService,
  updateMovement as updateMovementService,
  updateParticipant as updateParticipantService,
  upsertPaymentMethod as upsertPaymentMethodService,
  type AddCustomCategoryInput,
  type ChangeBaseCurrencyResult,
  type CreateMovementInput,
  type UpdateGroupSettingsInput,
  type UpdateMovementInput,
  type UpdateMovementOptions,
  type UpdateParticipantInput,
  type UpsertPaymentMethodInput,
} from '../services/groupService';
import {
  GroupSchema,
  MovementSchema,
  type AuditLog,
  type Category,
  type CurrencyCode,
  type Group,
  type Movement,
  type Participant,
  type PaymentMethod,
  type ReceiptDoc,
} from '../types/domain';
import { useLocalPreferences } from './useLocalPreferences';

export interface UseGroupReturn {
  group: Group | null;
  movements: Movement[];
  loading: boolean;
  error: string | null;
  notFound: boolean;
  isOnline: boolean;
  hasPendingWrites: boolean;
  fromCache: boolean;
  myParticipantId: string | null;
  actorParticipantId: string;
  updateSettings: (updates: UpdateGroupSettingsInput) => Promise<void>;
  addParticipant: (name: string) => Promise<Participant>;
  updateParticipant: (
    participantId: string,
    updates: UpdateParticipantInput
  ) => Promise<Participant>;
  upsertPaymentMethod: (paymentMethod: UpsertPaymentMethodInput) => Promise<PaymentMethod>;
  deletePaymentMethod: (paymentMethodId: string) => Promise<void>;
  addCustomCategory: (input: AddCustomCategoryInput) => Promise<Category>;
  updateExchangeRates: (
    exchangeRates: Record<CurrencyCode, number>
  ) => Promise<Record<CurrencyCode, number>>;
  createMovement: (
    input: CreateMovementInput,
    receipt?: CompressedReceipt | null
  ) => Promise<Movement>;
  updateMovement: (
    movementId: string,
    updates: UpdateMovementInput,
    options?: Omit<UpdateMovementOptions, 'existingMovement'>
  ) => Promise<Movement>;
  softDeleteMovement: (movementId: string) => Promise<void>;
  changeBaseCurrency: (
    newBaseCurrency: CurrencyCode,
    newRates: Record<CurrencyCode, number>
  ) => Promise<ChangeBaseCurrencyResult>;
  fetchReceipt: (movementId: string) => Promise<ReceiptDoc | null>;
  fetchAuditLogs: (limitCount?: number) => Promise<AuditLog[]>;
}

function sortMovementsDesc(movements: ReadonlyArray<Movement>): Movement[] {
  return [...movements].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
}

function readNavigatorOnline(): boolean {
  if (typeof navigator === 'undefined') {
    return true;
  }
  return navigator.onLine;
}

export function useGroup(groupId: string | undefined): UseGroupReturn {
  const { getGroupPreference, touchRecentGroup } = useLocalPreferences();

  const [group, setGroup] = useState<Group | null>(null);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [groupLoaded, setGroupLoaded] = useState<boolean>(false);
  const [movementsLoaded, setMovementsLoaded] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(() => readNavigatorOnline());

  const [groupPendingWrites, setGroupPendingWrites] = useState<boolean>(false);
  const [movementsPendingWrites, setMovementsPendingWrites] = useState<boolean>(false);
  const [groupFromCache, setGroupFromCache] = useState<boolean>(false);
  const [movementsFromCache, setMovementsFromCache] = useState<boolean>(false);

  const movementsRef = useRef<Movement[]>(movements);
  movementsRef.current = movements;

  // Monitorear estado de conectividad del navegador
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Autenticación anónima + suscripción en tiempo real a grupo y movimientos
  useEffect(() => {
    setGroup(null);
    setMovements([]);
    setGroupLoaded(false);
    setMovementsLoaded(false);
    setError(null);
    setNotFound(false);
    setGroupPendingWrites(false);
    setMovementsPendingWrites(false);
    setGroupFromCache(false);
    setMovementsFromCache(false);

    if (!groupId || groupId.length !== GROUP_ID_LENGTH) {
      setNotFound(true);
      setGroupLoaded(true);
      setMovementsLoaded(true);
      return;
    }

    if (!isFirebaseConfigured || !db) {
      setError('Firebase no está configurado. Revisá las variables VITE_FIREBASE_*.');
      setGroupLoaded(true);
      setMovementsLoaded(true);
      return;
    }

    let cancelled = false;
    let unsubGroup: Unsubscribe | null = null;
    let unsubMovements: Unsubscribe | null = null;

    const firestore = db;

    ensureAnonymousAuth()
      .then(() => {
        if (cancelled) return;

        const groupRef = doc(firestore, 'groups', groupId);
        unsubGroup = onSnapshot(
          groupRef,
          { includeMetadataChanges: true },
          (snap) => {
            if (cancelled) return;
            setGroupPendingWrites(snap.metadata.hasPendingWrites);
            setGroupFromCache(snap.metadata.fromCache);

            if (!snap.exists()) {
              setGroup(null);
              setNotFound(true);
              setGroupLoaded(true);
              return;
            }

            const parsed = GroupSchema.safeParse(snap.data());
            if (!parsed.success) {
              setError('Los datos del grupo tienen un formato inválido.');
              setGroup(null);
            } else {
              setGroup(parsed.data);
              setNotFound(false);
              setError(null);
            }
            setGroupLoaded(true);
          },
          (err) => {
            if (cancelled) return;
            setError(err.message || 'No se pudo cargar el grupo.');
            setGroupLoaded(true);
          }
        );

        const movementsCol = collection(firestore, 'groups', groupId, 'movements');
        unsubMovements = onSnapshot(
          movementsCol,
          { includeMetadataChanges: true },
          (snap) => {
            if (cancelled) return;
            setMovementsPendingWrites(snap.metadata.hasPendingWrites);
            setMovementsFromCache(snap.metadata.fromCache);

            const active: Movement[] = [];
            snap.forEach((docSnap) => {
              const parsed = MovementSchema.safeParse(docSnap.data());
              if (!parsed.success) {
                console.warn(`Movimiento inválido descartado (${docSnap.id}):`, parsed.error);
                return;
              }
              if (parsed.data.deletedAt == null) {
                active.push(parsed.data);
              }
            });

            setMovements(sortMovementsDesc(active));
            setMovementsLoaded(true);
          },
          (err) => {
            if (cancelled) return;
            setError(err.message || 'No se pudieron cargar los movimientos.');
            setMovementsLoaded(true);
          }
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : 'No se pudo iniciar la sesión anónima.';
        setError(message);
        setGroupLoaded(true);
        setMovementsLoaded(true);
      });

    return () => {
      cancelled = true;
      if (unsubGroup) unsubGroup();
      if (unsubMovements) unsubMovements();
    };
  }, [groupId]);

  // Actualiza automáticamente recentGroups cuando carga o cambia el nombre/moneda del grupo
  useEffect(() => {
    if (!group) return;
    touchRecentGroup({
      id: group.id,
      name: group.name,
      baseCurrency: group.baseCurrency,
    });
  }, [group?.id, group?.name, group?.baseCurrency, touchRecentGroup]);

  const myParticipantId = groupId ? getGroupPreference(groupId).myParticipantId : null;

  const actorParticipantId = useMemo(() => {
    if (group && myParticipantId) {
      const exists = group.participants.some((p) => p.id === myParticipantId);
      if (exists) return myParticipantId;
    }
    const firstActive = group?.participants.find((p) => p.active);
    return firstActive?.id ?? group?.participants[0]?.id ?? 'anonymous';
  }, [group, myParticipantId]);

  const requireGroupId = useCallback((): string => {
    if (!groupId || groupId.length !== GROUP_ID_LENGTH) {
      throw new Error('Código de grupo inválido.');
    }
    return groupId;
  }, [groupId]);

  const updateSettings = useCallback(
    (updates: UpdateGroupSettingsInput) =>
      updateGroupSettingsService(requireGroupId(), updates, actorParticipantId),
    [requireGroupId, actorParticipantId]
  );

  const addParticipant = useCallback(
    (name: string) => addParticipantService(requireGroupId(), name, actorParticipantId),
    [requireGroupId, actorParticipantId]
  );

  const updateParticipant = useCallback(
    (participantId: string, updates: UpdateParticipantInput) =>
      updateParticipantService(requireGroupId(), participantId, updates, actorParticipantId),
    [requireGroupId, actorParticipantId]
  );

  const upsertPaymentMethod = useCallback(
    (paymentMethod: UpsertPaymentMethodInput) =>
      upsertPaymentMethodService(requireGroupId(), paymentMethod, actorParticipantId),
    [requireGroupId, actorParticipantId]
  );

  const deletePaymentMethod = useCallback(
    (paymentMethodId: string) =>
      deletePaymentMethodService(requireGroupId(), paymentMethodId, actorParticipantId),
    [requireGroupId, actorParticipantId]
  );

  const addCustomCategory = useCallback(
    (input: AddCustomCategoryInput) =>
      addCustomCategoryService(requireGroupId(), input, actorParticipantId),
    [requireGroupId, actorParticipantId]
  );

  const updateExchangeRates = useCallback(
    (exchangeRates: Record<CurrencyCode, number>) =>
      updateExchangeRatesService(requireGroupId(), exchangeRates, actorParticipantId),
    [requireGroupId, actorParticipantId]
  );

  const createMovement = useCallback(
    (input: CreateMovementInput, receipt?: CompressedReceipt | null) =>
      createMovementService(requireGroupId(), input, actorParticipantId, receipt),
    [requireGroupId, actorParticipantId]
  );

  const updateMovement = useCallback(
    (
      movementId: string,
      updates: UpdateMovementInput,
      options?: Omit<UpdateMovementOptions, 'existingMovement'>
    ) => {
      const existingMovement = movementsRef.current.find((m) => m.id === movementId);
      return updateMovementService(
        requireGroupId(),
        movementId,
        updates,
        actorParticipantId,
        {
          ...options,
          existingMovement,
        }
      );
    },
    [requireGroupId, actorParticipantId]
  );

  const softDeleteMovement = useCallback(
    (movementId: string) => {
      const existingMovement = movementsRef.current.find((m) => m.id === movementId);
      return softDeleteMovementService(
        requireGroupId(),
        movementId,
        actorParticipantId,
        existingMovement
      );
    },
    [requireGroupId, actorParticipantId]
  );

  const changeBaseCurrency = useCallback(
    (newBaseCurrency: CurrencyCode, newRates: Record<CurrencyCode, number>) =>
      changeBaseCurrencyService(
        requireGroupId(),
        newBaseCurrency,
        newRates,
        movementsRef.current,
        actorParticipantId
      ),
    [requireGroupId, actorParticipantId]
  );

  const fetchReceipt = useCallback(
    (movementId: string) => fetchReceiptService(requireGroupId(), movementId),
    [requireGroupId]
  );

  const fetchAuditLogs = useCallback(
    (limitCount?: number) => fetchAuditLogsService(requireGroupId(), limitCount),
    [requireGroupId]
  );

  const loading = !(groupLoaded && movementsLoaded);
  const hasPendingWrites = groupPendingWrites || movementsPendingWrites;
  const fromCache = groupFromCache || movementsFromCache;

  return {
    group,
    movements,
    loading,
    error,
    notFound,
    isOnline,
    hasPendingWrites,
    fromCache,
    myParticipantId,
    actorParticipantId,
    updateSettings,
    addParticipant,
    updateParticipant,
    upsertPaymentMethod,
    deletePaymentMethod,
    addCustomCategory,
    updateExchangeRates,
    createMovement,
    updateMovement,
    softDeleteMovement,
    changeBaseCurrency,
    fetchReceipt,
    fetchAuditLogs,
  };
}
