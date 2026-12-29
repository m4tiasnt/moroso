import { z } from 'zod';

export const LiquidityTierSchema = z.enum(['IMMEDIATE', 'DEFERRED']);
export type LiquidityTier = z.infer<typeof LiquidityTierSchema>;

export const TransferAllocationSchema = z.enum(['IMMEDIATE', 'DEFERRED', 'AUTO']);
export type TransferAllocation = z.infer<typeof TransferAllocationSchema>;

export const SettlementModeSchema = z.enum(['BY_LIQUIDITY', 'GLOBAL']);
export type SettlementMode = z.infer<typeof SettlementModeSchema>;

export const CurrencyViewModeSchema = z.enum(['UNIFIED', 'BY_CURRENCY']);
export type CurrencyViewMode = z.infer<typeof CurrencyViewModeSchema>;

export const MovementTypeSchema = z.enum(['EXPENSE', 'TRANSFER', 'INCOME']);
export type MovementType = z.infer<typeof MovementTypeSchema>;

export const SplitModeSchema = z.enum(['EQUAL', 'EXACT', 'PERCENT', 'SHARES']);
export type SplitMode = z.infer<typeof SplitModeSchema>;

export const CurrencyCodeSchema = z
  .string()
  .trim()
  .length(3, 'La moneda debe tener 3 letras (ej. ARS, USD, BRL)')
  .transform((val) => val.toUpperCase());
export type CurrencyCode = z.infer<typeof CurrencyCodeSchema>;

export const PositiveMinorUnitsSchema = z
  .number()
  .int('El monto debe estar en enteros (minor units)')
  .safe('El monto excede el rango seguro de enteros')
  .positive('El monto debe ser mayor a 0');

export const NonNegativeMinorUnitsSchema = z
  .number()
  .int('El monto debe estar en enteros (minor units)')
  .safe('El monto excede el rango seguro de enteros')
  .nonnegative('El monto no puede ser negativo');

export const ParticipantSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(60),
  active: z.boolean().default(true),
  paymentAlias: z
    .string()
    .trim()
    .max(120)
    .nullish()
    .transform((val) => (val == null ? undefined : val)),
  paymentAliasUsd: z
    .string()
    .trim()
    .max(120)
    .nullish()
    .transform((val) => (val == null ? undefined : val)),
  createdAt: z.string().min(1),
});
export type Participant = z.infer<typeof ParticipantSchema>;

export const PaymentMethodSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(60),
  liquidityTier: LiquidityTierSchema,
  isGlobal: z.boolean(),
  ownerParticipantId: z.string().min(1).max(64).nullable().optional(),
  isCustom: z.boolean().default(false),
});
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const CategorySchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(40),
  icon: z.string().min(1).max(40),
  isDefault: z.boolean().default(false),
});
export type Category = z.infer<typeof CategorySchema>;

export const PayerLineSchema = z.object({
  participantId: z.string().min(1).max(64),
  paymentMethodId: z.string().min(1).max(64),
  liquidityTier: LiquidityTierSchema,
  amountMinor: PositiveMinorUnitsSchema,
});
export type PayerLine = z.infer<typeof PayerLineSchema>;

export const BeneficiarySplitSchema = z.object({
  participantId: z.string().min(1).max(64),
  amountMinor: NonNegativeMinorUnitsSchema.optional(),
  percent: z.number().finite().min(0).max(100).optional(),
  shares: z.number().finite().nonnegative().max(1_000_000_000).optional(),
});
export type BeneficiarySplit = z.infer<typeof BeneficiarySplitSchema>;

const BaseMovementSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().trim().min(1).max(160),
  date: z.string().min(1).max(32),
  originalAmountMinor: PositiveMinorUnitsSchema,
  originalCurrency: CurrencyCodeSchema,
  exchangeRate: z.number().finite().positive(),
  baseAmountMinor: PositiveMinorUnitsSchema,
  notes: z.string().max(1000).optional(),
  hasReceipt: z.boolean().optional(),
  createdAt: z.string().min(1),
  createdBy: z.string().min(1).max(64),
  updatedAt: z.string().min(1),
  deletedAt: z.string().nullable().optional(),
  deletedBy: z.string().max(64).nullable().optional(),
});

function refineSplitBeneficiaries(
  splitMode: SplitMode,
  beneficiaries: ReadonlyArray<BeneficiarySplit>,
  originalAmountMinor: number,
  ctx: z.RefinementCtx
): void {
  if (splitMode === 'EXACT') {
    let sum = 0;
    for (let i = 0; i < beneficiaries.length; i += 1) {
      const b = beneficiaries[i]!;
      if (b.amountMinor === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['beneficiaries', i, 'amountMinor'],
          message: 'Cada beneficiario debe tener un monto exacto.',
        });
        return;
      }
      sum += b.amountMinor;
    }
    if (sum !== originalAmountMinor) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['beneficiaries'],
        message: 'La suma de montos exactos debe coincidir con el monto original.',
      });
    }
  } else if (splitMode === 'PERCENT') {
    let sum = 0;
    for (let i = 0; i < beneficiaries.length; i += 1) {
      const b = beneficiaries[i]!;
      if (b.percent === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['beneficiaries', i, 'percent'],
          message: 'Cada beneficiario debe tener un porcentaje.',
        });
        return;
      }
      sum += b.percent;
    }
    if (Math.abs(sum - 100) > 1e-6) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['beneficiaries'],
        message: 'La suma de porcentajes debe ser 100%.',
      });
    }
  } else if (splitMode === 'SHARES') {
    const sum = beneficiaries.reduce((acc, b) => acc + (b.shares ?? 0), 0);
    if (sum <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['beneficiaries'],
        message: 'La suma de partes (shares) debe ser mayor a 0.',
      });
    }
  }
}

const ExpenseMovementObjectSchema = BaseMovementSchema.extend({
  type: z.literal('EXPENSE'),
  categoryId: z.string().min(1).max(64),
  payers: z.array(PayerLineSchema).min(1),
  splitMode: SplitModeSchema,
  beneficiaries: z.array(BeneficiarySplitSchema).min(1),
});

function refineExpense(
  data: z.infer<typeof ExpenseMovementObjectSchema>,
  ctx: z.RefinementCtx
): void {
  const payersSum = data.payers.reduce((acc, p) => acc + p.amountMinor, 0);
  if (payersSum !== data.originalAmountMinor) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['payers'],
      message: 'La suma de los pagos debe coincidir con el monto original del gasto.',
    });
  }
  refineSplitBeneficiaries(data.splitMode, data.beneficiaries, data.originalAmountMinor, ctx);
}

export const ExpenseMovementSchema = ExpenseMovementObjectSchema.superRefine(refineExpense);
export type ExpenseMovement = z.infer<typeof ExpenseMovementSchema>;

const TransferMovementObjectSchema = BaseMovementSchema.extend({
  type: z.literal('TRANSFER'),
  fromParticipantId: z.string().min(1).max(64),
  toParticipantId: z.string().min(1).max(64),
  allocation: TransferAllocationSchema,
  paymentMethodId: z.string().min(1).max(64).nullable().optional(),
});

function refineTransfer(
  data: z.infer<typeof TransferMovementObjectSchema>,
  ctx: z.RefinementCtx
): void {
  if (data.fromParticipantId === data.toParticipantId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['toParticipantId'],
      message: 'El pagador y el receptor de un reembolso deben ser distintos.',
    });
  }
}

export const TransferMovementSchema = TransferMovementObjectSchema.superRefine(refineTransfer);
export type TransferMovement = z.infer<typeof TransferMovementSchema>;

const IncomeMovementObjectSchema = BaseMovementSchema.extend({
  type: z.literal('INCOME'),
  categoryId: z.string().min(1).max(64).optional(),
  receivedByParticipantId: z.string().min(1).max(64),
  paymentMethodId: z.string().min(1).max(64).nullable().optional(),
  liquidityTier: LiquidityTierSchema.default('IMMEDIATE'),
  splitMode: SplitModeSchema,
  beneficiaries: z.array(BeneficiarySplitSchema).min(1),
});

function refineIncome(
  data: z.infer<typeof IncomeMovementObjectSchema>,
  ctx: z.RefinementCtx
): void {
  refineSplitBeneficiaries(data.splitMode, data.beneficiaries, data.originalAmountMinor, ctx);
}

export const IncomeMovementSchema = IncomeMovementObjectSchema.superRefine(refineIncome);
export type IncomeMovement = z.infer<typeof IncomeMovementSchema>;

export const MovementSchema = z
  .discriminatedUnion('type', [
    ExpenseMovementObjectSchema,
    TransferMovementObjectSchema,
    IncomeMovementObjectSchema,
  ])
  .superRefine((data, ctx) => {
    if (data.type === 'EXPENSE') {
      refineExpense(data, ctx);
    } else if (data.type === 'TRANSFER') {
      refineTransfer(data, ctx);
    } else {
      refineIncome(data, ctx);
    }
  });
export type Movement = z.infer<typeof MovementSchema>;

export const GroupSchema = z.object({
  id: z.string().length(12),
  name: z.string().trim().min(1).max(100),
  icon: z
    .string()
    .trim()
    .max(40)
    .nullish()
    .transform((val) => (val == null ? undefined : val)),
  baseCurrency: CurrencyCodeSchema,
  exchangeRates: z.record(CurrencyCodeSchema, z.number().finite().positive()),
  participants: z.array(ParticipantSchema).min(1).max(50),
  paymentMethods: z.array(PaymentMethodSchema),
  categories: z.array(CategorySchema),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});
export type Group = z.infer<typeof GroupSchema>;

export const ReceiptDocSchema = z.object({
  movementId: z.string().min(1).max(64),
  mimeType: z.enum(['image/webp', 'image/jpeg']),
  dataBase64: z.string().min(1).max(220_000),
  sizeBytes: z.number().int().positive().max(153_600),
  width: z.number().int().positive().max(800).optional(),
  height: z.number().int().positive().max(800).optional(),
  createdAt: z.string().min(1),
  createdBy: z.string().min(1).max(64),
});
export type ReceiptDoc = z.infer<typeof ReceiptDocSchema>;

export const AuditEntityTypeSchema = z.enum([
  'GROUP',
  'MOVEMENT',
  'RECEIPT',
  'PARTICIPANT',
  'SETTINGS',
]);
export type AuditEntityType = z.infer<typeof AuditEntityTypeSchema>;

export const AuditLogSchema = z.object({
  id: z.string().min(1).max(64),
  action: z.string().min(1).max(64),
  entityType: AuditEntityTypeSchema,
  entityId: z.string().min(1).max(64),
  actorId: z.string().min(1).max(64),
  summary: z.string().max(300).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  createdAt: z.string().min(1),
});
export type AuditLog = z.infer<typeof AuditLogSchema>;
