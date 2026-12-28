import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_GLOBAL_PAYMENT_METHODS,
} from '../constants/defaults';
import { convertToBaseMinor } from '../engine/money';
import { ensureAnonymousAuth, requireFirestore } from '../lib/firebase';
import type { CompressedReceipt } from '../lib/receipts';
import {
  AuditLogSchema,
  CategorySchema,
  CurrencyCodeSchema,
  GroupSchema,
  MovementSchema,
  ParticipantSchema,
  PaymentMethodSchema,
  ReceiptDocSchema,
  type AuditEntityType,
  type AuditLog,
  type BeneficiarySplit,
  type Category,
  type CurrencyCode,
  type ExpenseMovement,
  type Group,
  type IncomeMovement,
  type LiquidityTier,
  type Movement,
  type Participant,
  type PayerLine,
  type PaymentMethod,
  type ReceiptDoc,
  type SplitMode,
  type TransferAllocation,
  type TransferMovement,
} from '../types/domain';

// Alfabeto URL-safe sin caracteres ambiguos (excluye 0, O, o, 1, l, I)
export const GROUP_ID_ALPHABET =
  '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
export const GROUP_ID_LENGTH = 12;
export const MOVEMENT_BATCH_CHUNK_SIZE = 400;

export interface CreateGroupParticipantInput {
  id?: string;
  name: string;
}

export interface CreateGroupInput {
  name: string;
  baseCurrency: CurrencyCode;
  participants: ReadonlyArray<string | CreateGroupParticipantInput>;
  exchangeRates?: Record<CurrencyCode, number>;
  paymentMethods?: ReadonlyArray<PaymentMethod>;
  actorParticipantId?: string;
}

export interface UpdateGroupSettingsInput {
  name?: string;
  icon?: string;
}

export interface UpdateParticipantInput {
  name?: string;
  active?: boolean;
  paymentAlias?: string;
  paymentAliasUsd?: string;
}

export interface UpsertPaymentMethodInput {
  id?: string;
  name: string;
  liquidityTier: LiquidityTier;
  isGlobal: boolean;
  ownerParticipantId?: string | null;
  isCustom?: boolean;
}

export interface AddCustomCategoryInput {
  id?: string;
  name: string;
  icon: string;
}

interface CreateMovementBaseInput {
  id?: string;
  title: string;
  date: string;
  originalAmountMinor: number;
  originalCurrency: CurrencyCode;
  exchangeRate: number;
  notes?: string;
}

export interface CreateExpenseInput extends CreateMovementBaseInput {
  type: 'EXPENSE';
  categoryId: string;
  payers: PayerLine[];
  splitMode: SplitMode;
  beneficiaries: BeneficiarySplit[];
}

export interface CreateTransferInput extends CreateMovementBaseInput {
  type: 'TRANSFER';
  fromParticipantId: string;
  toParticipantId: string;
  allocation: TransferAllocation;
  paymentMethodId?: string | null;
}

export interface CreateIncomeInput extends CreateMovementBaseInput {
  type: 'INCOME';
  categoryId?: string;
  receivedByParticipantId: string;
  paymentMethodId?: string | null;
  liquidityTier?: LiquidityTier;
  splitMode: SplitMode;
  beneficiaries: BeneficiarySplit[];
}

export type CreateMovementInput =
  | CreateExpenseInput
  | CreateTransferInput
  | CreateIncomeInput;

export type UpdateExpenseInput = Partial<
  Omit<
    ExpenseMovement,
    'id' | 'type' | 'createdAt' | 'createdBy' | 'baseAmountMinor' | 'deletedAt' | 'deletedBy'
  >
>;

export type UpdateTransferInput = Partial<
  Omit<
    TransferMovement,
    'id' | 'type' | 'createdAt' | 'createdBy' | 'baseAmountMinor' | 'deletedAt' | 'deletedBy'
  >
>;

export type UpdateIncomeInput = Partial<
  Omit<
    IncomeMovement,
    'id' | 'type' | 'createdAt' | 'createdBy' | 'baseAmountMinor' | 'deletedAt' | 'deletedBy'
  >
>;

export type UpdateMovementInput =
  | UpdateExpenseInput
  | UpdateTransferInput
  | UpdateIncomeInput;

export interface UpdateMovementOptions {
  receipt?: CompressedReceipt | null;
  removeReceipt?: boolean;
  existingMovement?: Movement;
}

export interface RecalculatedMovementPatch {
  id: string;
  exchangeRate: number;
  baseAmountMinor: number;
}

export interface ChangeBaseCurrencyResult {
  updatedCount: number;
  baseCurrency: CurrencyCode;
  exchangeRates: Record<CurrencyCode, number>;
}

/**
 * Genera un código de grupo de 12 caracteres alfanuméricos URL-safe
 * sin caracteres ambiguos (0/O/o, 1/l/I) usando crypto.getRandomValues sin sesgo modular.
 */
export function generateGroupId(): string {
  const alphabetLen = GROUP_ID_ALPHABET.length;
  const maxValidByte = Math.floor(256 / alphabetLen) * alphabetLen;
  const result: string[] = [];
  const randomBytes = new Uint8Array(GROUP_ID_LENGTH * 2);

  while (result.length < GROUP_ID_LENGTH) {
    crypto.getRandomValues(randomBytes);
    for (let i = 0; i < randomBytes.length && result.length < GROUP_ID_LENGTH; i += 1) {
      const byte = randomBytes[i]!;
      if (byte < maxValidByte) {
        result.push(GROUP_ID_ALPHABET[byte % alphabetLen]!);
      }
    }
  }

  return result.join('');
}

/**
 * Divide un arreglo en chunks de tamaño máximo `chunkSize`.
 */
export function chunkArray<T>(items: ReadonlyArray<T>, chunkSize: number): T[][] {
  if (!Number.isInteger(chunkSize) || chunkSize <= 0) {
    throw new RangeError('chunkSize debe ser un entero positivo.');
  }
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

/**
 * Normaliza un mapa de cotizaciones garantizando códigos de 3 letras en mayúscula,
 * tasas finitas positivas y que `baseCurrency` siempre valga 1.
 */
export function normalizeExchangeRates(
  baseCurrency: CurrencyCode,
  rates: Record<string, number> | undefined
): Record<CurrencyCode, number> {
  const normalizedBase = CurrencyCodeSchema.parse(baseCurrency);
  const normalized: Record<CurrencyCode, number> = {
    [normalizedBase]: 1,
  };

  if (rates) {
    for (const [rawCode, rate] of Object.entries(rates)) {
      const code = CurrencyCodeSchema.parse(rawCode);
      if (!Number.isFinite(rate) || rate <= 0) {
        throw new RangeError(`Cotización inválida para ${code}: debe ser un número positivo.`);
      }
      normalized[code] = code === normalizedBase ? 1 : rate;
    }
  }

  return normalized;
}

/**
 * Recalcula `exchangeRate` y `baseAmountMinor` de todos los movimientos activos
 * preservando intactos `originalAmountMinor` y `originalCurrency`.
 */
export function recalculateMovementsForBaseCurrency(
  activeMovements: ReadonlyArray<Movement>,
  newBaseCurrency: CurrencyCode,
  newRates: Record<CurrencyCode, number>
): RecalculatedMovementPatch[] {
  const normalizedBase = CurrencyCodeSchema.parse(newBaseCurrency);
  const normalizedRates = normalizeExchangeRates(normalizedBase, newRates);
  const patches: RecalculatedMovementPatch[] = [];

  for (const movement of activeMovements) {
    if (movement.deletedAt != null) {
      continue;
    }
    const rate =
      movement.originalCurrency === normalizedBase
        ? 1
        : normalizedRates[movement.originalCurrency];

    if (rate === undefined || !Number.isFinite(rate) || rate <= 0) {
      throw new Error(
        `Falta la cotización para la moneda ${movement.originalCurrency} respecto a ${normalizedBase}.`
      );
    }

    const baseAmountMinor = convertToBaseMinor(movement.originalAmountMinor, rate);
    patches.push({
      id: movement.id,
      exchangeRate: rate,
      baseAmountMinor,
    });
  }

  return patches;
}

/**
 * Elimina recursivamente propiedades con valor `undefined` para cumplir con Firestore.
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        cleaned[key] = stripUndefined(val);
      }
    }
    return cleaned as T;
  }
  return value;
}

function generateEntityId(prefix: string): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i]!.toString(16).padStart(2, '0');
  }
  return `${prefix}_${hex}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function getGroupDocRef(groupId: string): DocumentReference {
  return doc(requireFirestore(), 'groups', groupId);
}

function getMovementDocRef(groupId: string, movementId: string): DocumentReference {
  return doc(requireFirestore(), 'groups', groupId, 'movements', movementId);
}

function getReceiptDocRef(groupId: string, movementId: string): DocumentReference {
  return doc(requireFirestore(), 'groups', groupId, 'receipts', movementId);
}

function getAuditLogDocRef(groupId: string, logId: string): DocumentReference {
  return doc(requireFirestore(), 'groups', groupId, 'auditLogs', logId);
}

function buildAuditLog(params: {
  action: string;
  entityType: AuditEntityType;
  entityId: string;
  actorId: string;
  summary?: string;
  metadata?: Record<string, unknown>;
  createdAt?: string;
}): AuditLog {
  const id = generateEntityId('log');
  return AuditLogSchema.parse({
    id,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    actorId: params.actorId.trim() || 'anonymous',
    summary: params.summary?.slice(0, 300),
    metadata: params.metadata,
    createdAt: params.createdAt ?? nowIso(),
  });
}

function buildMovementSnapshot(movement: Movement): Record<string, unknown> {
  return {
    type: movement.type,
    title: movement.title,
    date: movement.date,
    originalAmountMinor: movement.originalAmountMinor,
    originalCurrency: movement.originalCurrency,
    baseAmountMinor: movement.baseAmountMinor,
    hasReceipt: Boolean(movement.hasReceipt),
  };
}

function buildReceiptDoc(
  movementId: string,
  receipt: CompressedReceipt,
  actorParticipantId: string,
  createdAt: string
): ReceiptDoc {
  return ReceiptDocSchema.parse({
    movementId,
    mimeType: receipt.mimeType,
    dataBase64: receipt.dataUrl,
    sizeBytes: receipt.sizeBytes,
    width: receipt.width,
    height: receipt.height,
    createdAt,
    createdBy: actorParticipantId,
  });
}

/**
 * Crea un nuevo grupo con las 7 categorías por defecto, los medios inmediatos globales,
 * los participantes iniciales y la entrada inicial en `auditLogs` dentro de un `writeBatch`.
 */
export async function createGroup(input: CreateGroupInput): Promise<Group> {
  await ensureAnonymousAuth();
  const firestore = requireFirestore();
  const now = nowIso();
  const groupId = generateGroupId();
  const baseCurrency = CurrencyCodeSchema.parse(input.baseCurrency);
  const exchangeRates = normalizeExchangeRates(baseCurrency, input.exchangeRates);

  const participants: Participant[] = input.participants.map((item) => {
    const rawName = typeof item === 'string' ? item : item.name;
    const rawId = typeof item === 'string' ? undefined : item.id;
    return ParticipantSchema.parse({
      id: rawId?.trim() || generateEntityId('part'),
      name: rawName.trim(),
      active: true,
      createdAt: now,
    });
  });

  if (participants.length < 1 || participants.length > 50) {
    throw new Error('El grupo debe tener entre 1 y 50 participantes.');
  }

  const defaultMethods = DEFAULT_GLOBAL_PAYMENT_METHODS.map((pm) => ({ ...pm }));
  const extraMethods = (input.paymentMethods ?? []).map((pm) => PaymentMethodSchema.parse(pm));
  const paymentMethods = [...defaultMethods, ...extraMethods];
  const categories = DEFAULT_CATEGORIES.map((cat) => ({ ...cat }));

  const group = GroupSchema.parse({
    id: groupId,
    name: input.name.trim(),
    baseCurrency,
    exchangeRates,
    participants,
    paymentMethods,
    categories,
    createdAt: now,
    updatedAt: now,
  });

  const actorId = input.actorParticipantId?.trim() || participants[0]!.id;
  const auditLog = buildAuditLog({
    action: 'GROUP_CREATED',
    entityType: 'GROUP',
    entityId: groupId,
    actorId,
    summary: `Grupo "${group.name}" creado (${group.baseCurrency}, ${participants.length} participantes)`,
    metadata: {
      name: group.name,
      baseCurrency: group.baseCurrency,
      participantCount: participants.length,
    },
    createdAt: now,
  });

  const batch = writeBatch(firestore);
  batch.set(getGroupDocRef(groupId), stripUndefined(group));
  batch.set(getAuditLogDocRef(groupId, auditLog.id), stripUndefined(auditLog));
  await batch.commit();

  return group;
}

/**
 * Actualiza los ajustes generales del grupo (nombre) con registro de auditoría atómico.
 */
export async function updateGroupSettings(
  groupId: string,
  updates: UpdateGroupSettingsInput,
  actorParticipantId: string
): Promise<void> {
  await ensureAnonymousAuth();
  const firestore = requireFirestore();

  const patch: Record<string, unknown> = {};
  if (updates.name !== undefined) {
    const trimmedName = updates.name.trim();
    if (!trimmedName || trimmedName.length > 100) {
      throw new Error('El nombre del grupo debe tener entre 1 y 100 caracteres.');
    }
    patch.name = trimmedName;
  }
  if (updates.icon !== undefined) {
    const trimmedIcon = updates.icon.trim();
    if (trimmedIcon.length > 40) {
      throw new Error('El ícono del grupo es inválido.');
    }
    patch.icon = trimmedIcon || undefined;
  }

  if (Object.keys(patch).length === 0) return;

  const now = nowIso();
  const auditLog = buildAuditLog({
    action: 'GROUP_SETTINGS_UPDATED',
    entityType: 'SETTINGS',
    entityId: groupId,
    actorId: actorParticipantId,
    summary: patch.name
      ? `Nombre del grupo actualizado a "${String(patch.name)}"`
      : 'Ícono del grupo actualizado',
    metadata: stripUndefined(patch),
    createdAt: now,
  });

  const batch = writeBatch(firestore);
  batch.update(getGroupDocRef(groupId), stripUndefined({
    ...patch,
    updatedAt: now,
  }));
  batch.set(getAuditLogDocRef(groupId, auditLog.id), stripUndefined(auditLog));
  await batch.commit();
}

/**
 * Agrega un nuevo participante al grupo.
 */
export async function addParticipant(
  groupId: string,
  name: string,
  actorParticipantId: string
): Promise<Participant> {
  await ensureAnonymousAuth();
  const firestore = requireFirestore();
  const groupRef = getGroupDocRef(groupId);

  return runTransaction(firestore, async (transaction) => {
    const snap = await transaction.get(groupRef);
    if (!snap.exists()) {
      throw new Error('El grupo solicitado no existe.');
    }
    const group = GroupSchema.parse(snap.data());

    if (group.participants.length >= 50) {
      throw new Error('El grupo alcanzó el límite máximo de 50 participantes.');
    }

    const now = nowIso();
    const participant = ParticipantSchema.parse({
      id: generateEntityId('part'),
      name: name.trim(),
      active: true,
      createdAt: now,
    });

    const nextParticipants = [...group.participants, participant];
    const auditLog = buildAuditLog({
      action: 'PARTICIPANT_ADDED',
      entityType: 'PARTICIPANT',
      entityId: participant.id,
      actorId: actorParticipantId,
      summary: `Participante "${participant.name}" agregado`,
      metadata: { participantId: participant.id, name: participant.name },
      createdAt: now,
    });

    transaction.update(groupRef, {
      participants: stripUndefined(nextParticipants),
      updatedAt: now,
    });
    transaction.set(getAuditLogDocRef(groupId, auditLog.id), stripUndefined(auditLog));

    return participant;
  });
}

/**
 * Renombra o marca activo/inactivo a un participante sin tocar movimientos previos.
 */
export async function updateParticipant(
  groupId: string,
  participantId: string,
  updates: UpdateParticipantInput,
  actorParticipantId: string
): Promise<Participant> {
  await ensureAnonymousAuth();
  const firestore = requireFirestore();
  const groupRef = getGroupDocRef(groupId);

  return runTransaction(firestore, async (transaction) => {
    const snap = await transaction.get(groupRef);
    if (!snap.exists()) {
      throw new Error('El grupo solicitado no existe.');
    }
    const group = GroupSchema.parse(snap.data());

    const index = group.participants.findIndex((p) => p.id === participantId);
    if (index === -1) {
      throw new Error('Participante no encontrado en el grupo.');
    }

    const current = group.participants[index]!;
    const nextAlias =
      updates.paymentAlias !== undefined
        ? updates.paymentAlias.trim() || undefined
        : current.paymentAlias;
    const nextAliasUsd =
      updates.paymentAliasUsd !== undefined
        ? updates.paymentAliasUsd.trim() || undefined
        : current.paymentAliasUsd;
    const updated = ParticipantSchema.parse({
      ...current,
      name: updates.name !== undefined ? updates.name.trim() : current.name,
      active: updates.active !== undefined ? updates.active : current.active,
      paymentAlias: nextAlias,
      paymentAliasUsd: nextAliasUsd,
    });

    const nextParticipants = [...group.participants];
    nextParticipants[index] = updated;

    const now = nowIso();
    const auditLog = buildAuditLog({
      action: 'PARTICIPANT_UPDATED',
      entityType: 'PARTICIPANT',
      entityId: participantId,
      actorId: actorParticipantId,
      summary: `Participante "${updated.name}" actualizado (${updated.active ? 'activo' : 'inactivo'})`,
      metadata: {
        participantId,
        previousName: current.name,
        name: updated.name,
        active: updated.active,
      },
      createdAt: now,
    });

    transaction.update(groupRef, {
      participants: stripUndefined(nextParticipants),
      updatedAt: now,
    });
    transaction.set(getAuditLogDocRef(groupId, auditLog.id), stripUndefined(auditLog));

    return updated;
  });
}

/**
 * Crea o actualiza un medio de pago (ej. tarjeta de crédito de un participante o medio personalizado).
 */
export async function upsertPaymentMethod(
  groupId: string,
  paymentMethod: UpsertPaymentMethodInput,
  actorParticipantId: string
): Promise<PaymentMethod> {
  await ensureAnonymousAuth();
  const firestore = requireFirestore();
  const groupRef = getGroupDocRef(groupId);

  return runTransaction(firestore, async (transaction) => {
    const snap = await transaction.get(groupRef);
    if (!snap.exists()) {
      throw new Error('El grupo solicitado no existe.');
    }
    const group = GroupSchema.parse(snap.data());

    const existingIndex = paymentMethod.id
      ? group.paymentMethods.findIndex((pm) => pm.id === paymentMethod.id)
      : -1;
    const isUpdate = existingIndex !== -1;

    const saved = PaymentMethodSchema.parse({
      id: paymentMethod.id?.trim() || generateEntityId('pm'),
      name: paymentMethod.name.trim(),
      liquidityTier: paymentMethod.liquidityTier,
      isGlobal: paymentMethod.isGlobal,
      ownerParticipantId: paymentMethod.isGlobal
        ? null
        : (paymentMethod.ownerParticipantId ?? null),
      isCustom: paymentMethod.isCustom ?? true,
    });

    const nextMethods = [...group.paymentMethods];
    if (isUpdate) {
      nextMethods[existingIndex] = saved;
    } else {
      nextMethods.push(saved);
    }

    const now = nowIso();
    const auditLog = buildAuditLog({
      action: isUpdate ? 'PAYMENT_METHOD_UPDATED' : 'PAYMENT_METHOD_ADDED',
      entityType: 'SETTINGS',
      entityId: saved.id,
      actorId: actorParticipantId,
      summary: isUpdate
        ? `Medio de pago "${saved.name}" actualizado`
        : `Medio de pago "${saved.name}" agregado`,
      metadata: {
        paymentMethodId: saved.id,
        name: saved.name,
        liquidityTier: saved.liquidityTier,
        ownerParticipantId: saved.ownerParticipantId ?? null,
      },
      createdAt: now,
    });

    transaction.update(groupRef, {
      paymentMethods: stripUndefined(nextMethods),
      updatedAt: now,
    });
    transaction.set(getAuditLogDocRef(groupId, auditLog.id), stripUndefined(auditLog));

    return saved;
  });
}

/**
 * Elimina un medio de pago de la configuración del grupo sin alterar movimientos históricos.
 */
export async function deletePaymentMethod(
  groupId: string,
  paymentMethodId: string,
  actorParticipantId: string
): Promise<void> {
  await ensureAnonymousAuth();
  const firestore = requireFirestore();
  const groupRef = getGroupDocRef(groupId);

  await runTransaction(firestore, async (transaction) => {
    const snap = await transaction.get(groupRef);
    if (!snap.exists()) {
      throw new Error('El grupo solicitado no existe.');
    }
    const group = GroupSchema.parse(snap.data());

    const target = group.paymentMethods.find((pm) => pm.id === paymentMethodId);
    if (!target) {
      throw new Error('Medio de pago no encontrado.');
    }

    const nextMethods = group.paymentMethods.filter((pm) => pm.id !== paymentMethodId);
    const now = nowIso();
    const auditLog = buildAuditLog({
      action: 'PAYMENT_METHOD_DELETED',
      entityType: 'SETTINGS',
      entityId: paymentMethodId,
      actorId: actorParticipantId,
      summary: `Medio de pago "${target.name}" eliminado`,
      metadata: { paymentMethodId, name: target.name },
      createdAt: now,
    });

    transaction.update(groupRef, {
      paymentMethods: stripUndefined(nextMethods),
      updatedAt: now,
    });
    transaction.set(getAuditLogDocRef(groupId, auditLog.id), stripUndefined(auditLog));
  });
}

/**
 * Agrega una categoría personalizada al grupo.
 */
export async function addCustomCategory(
  groupId: string,
  input: AddCustomCategoryInput,
  actorParticipantId: string
): Promise<Category> {
  await ensureAnonymousAuth();
  const firestore = requireFirestore();
  const groupRef = getGroupDocRef(groupId);

  return runTransaction(firestore, async (transaction) => {
    const snap = await transaction.get(groupRef);
    if (!snap.exists()) {
      throw new Error('El grupo solicitado no existe.');
    }
    const group = GroupSchema.parse(snap.data());

    const category = CategorySchema.parse({
      id: input.id?.trim() || generateEntityId('cat'),
      name: input.name.trim(),
      icon: input.icon.trim() || 'Tag',
      isDefault: false,
    });

    const nextCategories = [...group.categories, category];
    const now = nowIso();
    const auditLog = buildAuditLog({
      action: 'CATEGORY_ADDED',
      entityType: 'SETTINGS',
      entityId: category.id,
      actorId: actorParticipantId,
      summary: `Categoría personalizada "${category.name}" agregada`,
      metadata: { categoryId: category.id, name: category.name, icon: category.icon },
      createdAt: now,
    });

    transaction.update(groupRef, {
      categories: stripUndefined(nextCategories),
      updatedAt: now,
    });
    transaction.set(getAuditLogDocRef(groupId, auditLog.id), stripUndefined(auditLog));

    return category;
  });
}

/**
 * Actualiza el mapa de cotizaciones del grupo respecto a la moneda base vigente.
 */
export async function updateExchangeRates(
  groupId: string,
  exchangeRates: Record<CurrencyCode, number>,
  actorParticipantId: string
): Promise<Record<CurrencyCode, number>> {
  await ensureAnonymousAuth();
  const firestore = requireFirestore();
  const groupRef = getGroupDocRef(groupId);

  return runTransaction(firestore, async (transaction) => {
    const snap = await transaction.get(groupRef);
    if (!snap.exists()) {
      throw new Error('El grupo solicitado no existe.');
    }
    const group = GroupSchema.parse(snap.data());

    const normalizedRates = normalizeExchangeRates(group.baseCurrency, exchangeRates);
    const now = nowIso();
    const auditLog = buildAuditLog({
      action: 'EXCHANGE_RATES_UPDATED',
      entityType: 'SETTINGS',
      entityId: groupId,
      actorId: actorParticipantId,
      summary: `Cotizaciones actualizadas (base ${group.baseCurrency})`,
      metadata: { baseCurrency: group.baseCurrency, exchangeRates: normalizedRates },
      createdAt: now,
    });

    transaction.update(groupRef, {
      exchangeRates: normalizedRates,
      updatedAt: now,
    });
    transaction.set(getAuditLogDocRef(groupId, auditLog.id), stripUndefined(auditLog));

    return normalizedRates;
  });
}

/**
 * Crea un movimiento (EXPENSE, TRANSFER o INCOME) + registro inmutable en `auditLogs`
 * y opcionalmente el ticket comprimido en `receipts/{movementId}` en un `writeBatch` atómico.
 */
export async function createMovement(
  groupId: string,
  input: CreateMovementInput,
  actorParticipantId: string,
  receipt?: CompressedReceipt | null
): Promise<Movement> {
  await ensureAnonymousAuth();
  const firestore = requireFirestore();
  const now = nowIso();
  const id = input.id?.trim() || generateEntityId('mov');
  const baseAmountMinor = convertToBaseMinor(input.originalAmountMinor, input.exchangeRate);

  const movement = MovementSchema.parse({
    ...input,
    id,
    baseAmountMinor,
    hasReceipt: Boolean(receipt),
    createdAt: now,
    createdBy: actorParticipantId.trim() || 'anonymous',
    updatedAt: now,
  });

  const auditLog = buildAuditLog({
    action: 'MOVEMENT_CREATED',
    entityType: 'MOVEMENT',
    entityId: movement.id,
    actorId: actorParticipantId,
    summary: `Movimiento creado: "${movement.title}" (${movement.type})`,
    metadata: buildMovementSnapshot(movement),
    createdAt: now,
  });

  const batch = writeBatch(firestore);
  batch.set(getMovementDocRef(groupId, movement.id), stripUndefined(movement));

  if (receipt) {
    const receiptDoc = buildReceiptDoc(movement.id, receipt, movement.createdBy, now);
    batch.set(getReceiptDocRef(groupId, movement.id), stripUndefined(receiptDoc));
  }

  batch.set(getAuditLogDocRef(groupId, auditLog.id), stripUndefined(auditLog));
  await batch.commit();

  return movement;
}

/**
 * Actualiza un movimiento existente preservando campos inmutables (`id`, `type`, `createdAt`, `createdBy`),
 * recalculando `baseAmountMinor`, sincronizando el ticket opcional y registrando en `auditLogs`.
 */
export async function updateMovement(
  groupId: string,
  movementId: string,
  updates: UpdateMovementInput,
  actorParticipantId: string,
  options: UpdateMovementOptions = {}
): Promise<Movement> {
  await ensureAnonymousAuth();
  const firestore = requireFirestore();

  let existing = options.existingMovement;
  if (!existing) {
    const snap = await getDoc(getMovementDocRef(groupId, movementId));
    if (!snap.exists()) {
      throw new Error('Movimiento no encontrado.');
    }
    existing = MovementSchema.parse(snap.data());
  }

  const now = nowIso();
  const nextOriginalAmountMinor = updates.originalAmountMinor ?? existing.originalAmountMinor;
  const nextExchangeRate = updates.exchangeRate ?? existing.exchangeRate;
  const nextBaseAmountMinor = convertToBaseMinor(nextOriginalAmountMinor, nextExchangeRate);

  let nextHasReceipt = existing.hasReceipt ?? false;
  if (options.receipt) {
    nextHasReceipt = true;
  } else if (options.removeReceipt) {
    nextHasReceipt = false;
  }

  const merged = MovementSchema.parse({
    ...existing,
    ...updates,
    id: existing.id,
    type: existing.type,
    createdAt: existing.createdAt,
    createdBy: existing.createdBy,
    baseAmountMinor: nextBaseAmountMinor,
    hasReceipt: nextHasReceipt,
    updatedAt: now,
  });

  const auditLog = buildAuditLog({
    action: 'MOVEMENT_UPDATED',
    entityType: 'MOVEMENT',
    entityId: movementId,
    actorId: actorParticipantId,
    summary: `Movimiento editado: "${merged.title}"`,
    metadata: buildMovementSnapshot(merged),
    createdAt: now,
  });

  const batch = writeBatch(firestore);
  batch.set(getMovementDocRef(groupId, movementId), stripUndefined(merged));

  if (options.receipt) {
    const receiptDoc = buildReceiptDoc(
      movementId,
      options.receipt,
      actorParticipantId.trim() || 'anonymous',
      now
    );
    batch.set(getReceiptDocRef(groupId, movementId), stripUndefined(receiptDoc));
  } else if (options.removeReceipt) {
    batch.delete(getReceiptDocRef(groupId, movementId));
  }

  batch.set(getAuditLogDocRef(groupId, auditLog.id), stripUndefined(auditLog));
  await batch.commit();

  return merged;
}

/**
 * Borrado lógico de un movimiento: setea `deletedAt` y `deletedBy` sin eliminar el documento
 * y registra la acción en `auditLogs` en un `writeBatch` atómico.
 */
export async function softDeleteMovement(
  groupId: string,
  movementId: string,
  actorParticipantId: string,
  existingMovement?: Movement
): Promise<void> {
  await ensureAnonymousAuth();
  const firestore = requireFirestore();
  const now = nowIso();
  const actor = actorParticipantId.trim() || 'anonymous';

  const auditLog = buildAuditLog({
    action: 'MOVEMENT_DELETED',
    entityType: 'MOVEMENT',
    entityId: movementId,
    actorId: actor,
    summary: existingMovement
      ? `Movimiento eliminado: "${existingMovement.title}"`
      : `Movimiento eliminado (${movementId})`,
    metadata: existingMovement ? buildMovementSnapshot(existingMovement) : { movementId },
    createdAt: now,
  });

  const batch = writeBatch(firestore);
  batch.update(getMovementDocRef(groupId, movementId), {
    deletedAt: now,
    deletedBy: actor,
    updatedAt: now,
  });
  batch.set(getAuditLogDocRef(groupId, auditLog.id), stripUndefined(auditLog));
  await batch.commit();
}

/**
 * Cambia la moneda base del grupo y recalcula `baseAmountMinor` de todos los movimientos activos
 * preservando intactos `originalAmountMinor` y `originalCurrency`.
 * Divide en chunks de <= 400 movimientos por `writeBatch` (<500 ops).
 */
export async function changeBaseCurrency(
  groupId: string,
  newBaseCurrency: CurrencyCode,
  newRates: Record<CurrencyCode, number>,
  activeMovements: ReadonlyArray<Movement>,
  actorParticipantId: string
): Promise<ChangeBaseCurrencyResult> {
  await ensureAnonymousAuth();
  const firestore = requireFirestore();
  const normalizedBase = CurrencyCodeSchema.parse(newBaseCurrency);
  const normalizedRates = normalizeExchangeRates(normalizedBase, newRates);
  const patches = recalculateMovementsForBaseCurrency(
    activeMovements,
    normalizedBase,
    normalizedRates
  );

  const now = nowIso();
  const auditLog = buildAuditLog({
    action: 'BASE_CURRENCY_CHANGED',
    entityType: 'SETTINGS',
    entityId: groupId,
    actorId: actorParticipantId,
    summary: `Moneda base cambiada a ${normalizedBase} (${patches.length} movimientos recalculados)`,
    metadata: {
      newBaseCurrency: normalizedBase,
      exchangeRates: normalizedRates,
      recalculatedMovements: patches.length,
    },
    createdAt: now,
  });

  const chunks = chunkArray(patches, MOVEMENT_BATCH_CHUNK_SIZE);
  const firstChunk = chunks[0] ?? [];

  // Primer batch: actualiza configuración del grupo + auditLog + hasta 400 movimientos
  const firstBatch = writeBatch(firestore);
  firstBatch.update(getGroupDocRef(groupId), {
    baseCurrency: normalizedBase,
    exchangeRates: normalizedRates,
    updatedAt: now,
  });
  firstBatch.set(getAuditLogDocRef(groupId, auditLog.id), stripUndefined(auditLog));

  for (const patch of firstChunk) {
    firstBatch.update(getMovementDocRef(groupId, patch.id), {
      exchangeRate: patch.exchangeRate,
      baseAmountMinor: patch.baseAmountMinor,
      updatedAt: now,
    });
  }
  await firstBatch.commit();

  // Batches siguientes si hay más de 400 movimientos activos
  for (let i = 1; i < chunks.length; i += 1) {
    const batch = writeBatch(firestore);
    for (const patch of chunks[i]!) {
      batch.update(getMovementDocRef(groupId, patch.id), {
        exchangeRate: patch.exchangeRate,
        baseAmountMinor: patch.baseAmountMinor,
        updatedAt: now,
      });
    }
    await batch.commit();
  }

  return {
    updatedCount: patches.length,
    baseCurrency: normalizedBase,
    exchangeRates: normalizedRates,
  };
}

/**
 * Lectura puntual (lazy) del ticket de un movimiento. Nunca debe suscribirse en el feed.
 */
export async function fetchReceipt(
  groupId: string,
  movementId: string
): Promise<ReceiptDoc | null> {
  await ensureAnonymousAuth();
  const snap = await getDoc(getReceiptDocRef(groupId, movementId));
  if (!snap.exists()) {
    return null;
  }
  return ReceiptDocSchema.parse(snap.data());
}

/**
 * Lectura puntual del historial de auditoría ordenado por fecha descendente.
 */
export async function fetchAuditLogs(
  groupId: string,
  limitCount = 50
): Promise<AuditLog[]> {
  await ensureAnonymousAuth();
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limitCount)));
  const logsQuery = query(
    collection(requireFirestore(), 'groups', groupId, 'auditLogs'),
    orderBy('createdAt', 'desc'),
    limit(safeLimit)
  );
  const snapshot = await getDocs(logsQuery);
  const logs: AuditLog[] = [];
  snapshot.forEach((docSnap) => {
    const parsed = AuditLogSchema.safeParse(docSnap.data());
    if (parsed.success) {
      logs.push(parsed.data);
    }
  });
  return logs;
}

/**
 * Crea o restablece la sala real de pruebas en Firestore respetando las reglas
 * de seguridad (sin borrados físicos y preservando createdAt/createdBy existentes).
 */
export async function seedOrResetSandboxGroup(
  seedGroup: Group,
  seedMovements: ReadonlyArray<Movement>,
  actorParticipantId?: string
): Promise<void> {
  await ensureAnonymousAuth();
  const firestore = requireFirestore();
  const groupId = seedGroup.id;
  const now = nowIso();
  const actorId = actorParticipantId ?? seedGroup.participants[0]?.id ?? 'system';

  const groupRef = getGroupDocRef(groupId);
  const existingGroupSnap = await getDoc(groupRef);
  const existingGroupCreatedAt =
    existingGroupSnap.exists() && typeof existingGroupSnap.data()?.createdAt === 'string'
      ? (existingGroupSnap.data().createdAt as string)
      : now;

  const validatedGroup = GroupSchema.parse({
    ...seedGroup,
    createdAt: existingGroupCreatedAt,
    updatedAt: now,
  });

  const existingMovementsById = new Map<string, Record<string, unknown>>();
  if (existingGroupSnap.exists()) {
    const movSnap = await getDocs(collection(firestore, 'groups', groupId, 'movements'));
    movSnap.forEach((docSnap) => {
      existingMovementsById.set(docSnap.id, docSnap.data() as Record<string, unknown>);
    });
  }

  const seedIds = new Set(seedMovements.map((m) => m.id));
  type BatchOp = {
    kind: 'set' | 'update';
    ref: DocumentReference;
    data: Record<string, unknown>;
  };
  const ops: BatchOp[] = [];

  // 1. Grupo
  ops.push({
    kind: existingGroupSnap.exists() ? 'update' : 'set',
    ref: groupRef,
    data: stripUndefined(validatedGroup) as unknown as Record<string, unknown>,
  });

  // 2. Restaurar o crear los movimientos semilla
  for (const rawSeed of seedMovements) {
    const existing = existingMovementsById.get(rawSeed.id);
    const preservedCreatedAt =
      existing && typeof existing.createdAt === 'string' ? existing.createdAt : now;
    const preservedCreatedBy =
      existing && typeof existing.createdBy === 'string' ? existing.createdBy : rawSeed.createdBy;

    const validatedMovement = MovementSchema.parse({
      ...rawSeed,
      createdAt: preservedCreatedAt,
      createdBy: preservedCreatedBy,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
    });

    ops.push({
      kind: existing ? 'update' : 'set',
      ref: getMovementDocRef(groupId, rawSeed.id),
      data: stripUndefined(validatedMovement) as unknown as Record<string, unknown>,
    });
  }

  // 3. Borrado lógico de cualquier movimiento extra agregado durante las pruebas
  for (const [movId, existing] of existingMovementsById.entries()) {
    if (seedIds.has(movId)) continue;
    if (existing.deletedAt != null) continue;

    ops.push({
      kind: 'update',
      ref: getMovementDocRef(groupId, movId),
      data: {
        deletedAt: now,
        deletedBy: actorId,
        updatedAt: now,
      },
    });
  }

  // 4. Registro de auditoría
  const auditLog = buildAuditLog({
    action: existingGroupSnap.exists() ? 'SANDBOX_RESET' : 'GROUP_CREATED',
    entityType: 'GROUP',
    entityId: groupId,
    actorId,
    summary: existingGroupSnap.exists()
      ? 'Sala de pruebas restablecida a su estado inicial'
      : 'Sala de pruebas inicializada con datos de ejemplo',
    createdAt: now,
  });
  ops.push({
    kind: 'set',
    ref: getAuditLogDocRef(groupId, auditLog.id),
    data: stripUndefined(auditLog) as unknown as Record<string, unknown>,
  });

  const chunks = chunkArray(ops, MOVEMENT_BATCH_CHUNK_SIZE);
  for (const chunk of chunks) {
    const batch = writeBatch(firestore);
    for (const op of chunk) {
      if (op.kind === 'set') {
        batch.set(op.ref, op.data);
      } else {
        batch.update(op.ref, op.data);
      }
    }
    await batch.commit();
  }
}
