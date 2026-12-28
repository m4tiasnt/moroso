import { DEFAULT_CATEGORIES, DEFAULT_GLOBAL_PAYMENT_METHODS } from '../constants/defaults';
import type { Group, Movement } from '../types/domain';

export const DEMO_GROUP_ID = 'demo-bariloche';

export function createInitialDemoState(): {
  group: Group;
  movements: Movement[];
  myParticipantId: string;
} {
  const now = new Date().toISOString();

  const group: Group = {
    id: DEMO_GROUP_ID,
    name: 'Bariloche 2026 (Demo)',
    icon: 'Mountain',
    baseCurrency: 'USD',
    exchangeRates: {
      USD: 1,
      ARS: 1 / 1200,
      BRL: 1 / 5.8,
      EUR: 1 / 0.92,
    },
    participants: [
      {
        id: 'p_mati',
        name: 'Mati',
        active: true,
        paymentAlias: 'mati.lemon',
        paymentAliasUsd: 'mati.usd.lemon',
        createdAt: now,
      },
      {
        id: 'p_sofi',
        name: 'Sofi',
        active: true,
        paymentAlias: 'sofi.galicia',
        paymentAliasUsd: 'sofi.usd.galicia',
        createdAt: now,
      },
      {
        id: 'p_lucas',
        name: 'Lucas',
        active: true,
        paymentAlias: 'lucas.mp',
        paymentAliasUsd: 'lucas.usd.brubank',
        createdAt: now,
      },
      {
        id: 'p_cami',
        name: 'Cami',
        active: true,
        paymentAlias: 'cami.brubank',
        paymentAliasUsd: 'cami.usd.wise',
        createdAt: now,
      },
    ],
    paymentMethods: [
      ...DEFAULT_GLOBAL_PAYMENT_METHODS,
      {
        id: 'pm_visa_sofi',
        name: 'Visa Galicia',
        liquidityTier: 'DEFERRED',
        isGlobal: false,
        ownerParticipantId: 'p_sofi',
        isCustom: true,
      },
    ],
    categories: [...DEFAULT_CATEGORIES],
    createdAt: now,
    updatedAt: now,
  };

  const movements: Movement[] = [
    {
      id: 'mov_1',
      type: 'EXPENSE',
      title: 'Cabaña Lago Gutiérrez (5 noches)',
      date: '2026-12-27',
      categoryId: 'cat_lodging',
      originalAmountMinor: 124000, // US$ 1.240,00
      originalCurrency: 'USD',
      exchangeRate: 1,
      baseAmountMinor: 124000,
      payers: [
        {
          participantId: 'p_mati',
          amountMinor: 124000,
          paymentMethodId: 'pm_credit_default',
          liquidityTier: 'DEFERRED',
        },
      ],
      splitMode: 'EQUAL',
      beneficiaries: [
        { participantId: 'p_mati' },
        { participantId: 'p_sofi' },
        { participantId: 'p_lucas' },
        { participantId: 'p_cami' },
      ],
      notes: 'Reserva pagada en cuotas con tarjeta',
      hasReceipt: false,
      createdBy: 'p_mati',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
    },
    {
      id: 'mov_2',
      type: 'EXPENSE',
      title: 'Cena en La Fonda del Tío',
      date: '2026-12-27',
      categoryId: 'cat_food',
      originalAmountMinor: 22800000, // $ 228.000,00 ARS
      originalCurrency: 'ARS',
      exchangeRate: 1 / 1200,
      baseAmountMinor: 19000, // US$ 190,00
      payers: [
        {
          participantId: 'p_sofi',
          amountMinor: 22800000,
          paymentMethodId: 'pm_transfer',
          liquidityTier: 'IMMEDIATE',
        },
      ],
      splitMode: 'EQUAL',
      beneficiaries: [
        { participantId: 'p_mati' },
        { participantId: 'p_sofi' },
        { participantId: 'p_lucas' },
        { participantId: 'p_cami' },
      ],
      notes: 'Milanesas napolitanas y cervezas',
      hasReceipt: false,
      createdBy: 'p_sofi',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
    },
    {
      id: 'mov_3',
      type: 'EXPENSE',
      title: 'Alquiler auto + nafta Ruta 40',
      date: '2026-12-26',
      categoryId: 'cat_transport',
      originalAmountMinor: 46800, // US$ 468,00
      originalCurrency: 'USD',
      exchangeRate: 1,
      baseAmountMinor: 46800,
      payers: [
        {
          participantId: 'p_lucas',
          amountMinor: 46800,
          paymentMethodId: 'pm_debit',
          liquidityTier: 'IMMEDIATE',
        },
      ],
      splitMode: 'EQUAL',
      beneficiaries: [
        { participantId: 'p_mati' },
        { participantId: 'p_sofi' },
        { participantId: 'p_lucas' },
        { participantId: 'p_cami' },
      ],
      notes: '',
      hasReceipt: false,
      createdBy: 'p_lucas',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
    },
    {
      id: 'mov_4',
      type: 'EXPENSE',
      title: 'Supermercado La Anónima',
      date: '2026-12-26',
      categoryId: 'cat_groceries',
      originalAmountMinor: 14400000, // $ 144.000,00 ARS
      originalCurrency: 'ARS',
      exchangeRate: 1 / 1200,
      baseAmountMinor: 12000, // US$ 120,00
      payers: [
        {
          participantId: 'p_cami',
          amountMinor: 14400000,
          paymentMethodId: 'pm_cash',
          liquidityTier: 'IMMEDIATE',
        },
      ],
      splitMode: 'EQUAL',
      beneficiaries: [
        { participantId: 'p_mati' },
        { participantId: 'p_sofi' },
        { participantId: 'p_lucas' },
        { participantId: 'p_cami' },
      ],
      notes: 'Desayunos y picada',
      hasReceipt: false,
      createdBy: 'p_cami',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
    },
    {
      id: 'mov_5',
      type: 'EXPENSE',
      title: 'Excursión Isla Victoria y Bosque de Arrayanes',
      date: '2026-12-25',
      categoryId: 'cat_nightlife',
      originalAmountMinor: 32000, // US$ 320,00
      originalCurrency: 'USD',
      exchangeRate: 1,
      baseAmountMinor: 32000,
      payers: [
        {
          participantId: 'p_sofi',
          amountMinor: 32000,
          paymentMethodId: 'pm_visa_sofi',
          liquidityTier: 'DEFERRED',
        },
      ],
      splitMode: 'EQUAL',
      beneficiaries: [
        { participantId: 'p_mati' },
        { participantId: 'p_sofi' },
        { participantId: 'p_lucas' },
        { participantId: 'p_cami' },
      ],
      notes: '',
      hasReceipt: false,
      createdBy: 'p_sofi',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
    },
  ];

  return { group, movements, myParticipantId: 'p_mati' };
}

// ID fijo de 12 caracteres (cumple firestore.rules) para la sala real de pruebas en Firestore
export const SANDBOX_GROUP_ID = 'pruebas2026a';

export function createSandboxSeedState(): {
  group: Group;
  movements: Movement[];
  defaultParticipantId: string;
} {
  const base = createInitialDemoState();
  const now = new Date().toISOString();

  const group: Group = {
    ...base.group,
    id: SANDBOX_GROUP_ID,
    name: 'Bariloche 2026 (Pruebas)',
    createdAt: now,
    updatedAt: now,
  };

  const extraMovements: Movement[] = [
    {
      id: 'mov_6',
      type: 'EXPENSE',
      title: 'Cervecería Patagonia (consumos desiguales)',
      date: '2026-12-26',
      categoryId: 'cat_nightlife',
      originalAmountMinor: 9600000, // $ 96.000,00 ARS
      originalCurrency: 'ARS',
      exchangeRate: 1 / 1200,
      baseAmountMinor: 8000, // US$ 80,00
      payers: [
        {
          participantId: 'p_mati',
          amountMinor: 9600000,
          paymentMethodId: 'pm_debit',
          liquidityTier: 'IMMEDIATE',
        },
      ],
      splitMode: 'SHARES',
      beneficiaries: [
        { participantId: 'p_mati', shares: 2 },
        { participantId: 'p_lucas', shares: 2 },
        { participantId: 'p_sofi', shares: 1 },
        { participantId: 'p_cami', shares: 1 },
      ],
      notes: 'Ejemplo de reparto por partes desiguales',
      hasReceipt: false,
      createdBy: 'p_mati',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
    },
    {
      id: 'mov_7',
      type: 'INCOME',
      title: 'Reintegro promoción banco en súper',
      date: '2026-12-26',
      categoryId: 'cat_groceries',
      originalAmountMinor: 2400000, // $ 24.000,00 ARS
      originalCurrency: 'ARS',
      exchangeRate: 1 / 1200,
      baseAmountMinor: 2000, // US$ 20,00
      receivedByParticipantId: 'p_cami',
      paymentMethodId: 'pm_transfer',
      liquidityTier: 'IMMEDIATE',
      splitMode: 'EQUAL',
      beneficiaries: [
        { participantId: 'p_mati' },
        { participantId: 'p_sofi' },
        { participantId: 'p_lucas' },
        { participantId: 'p_cami' },
      ],
      notes: 'Ejemplo de ingreso / reintegro compartido',
      hasReceipt: false,
      createdBy: 'p_cami',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
    },
    {
      id: 'mov_8',
      type: 'TRANSFER',
      title: 'Adelanto transferencia',
      date: '2026-12-27',
      originalAmountMinor: 10000, // US$ 100,00
      originalCurrency: 'USD',
      exchangeRate: 1,
      baseAmountMinor: 10000,
      fromParticipantId: 'p_lucas',
      toParticipantId: 'p_mati',
      allocation: 'IMMEDIATE',
      paymentMethodId: 'pm_transfer',
      notes: 'Ejemplo de pago parcial entre participantes',
      hasReceipt: false,
      createdBy: 'p_lucas',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletedBy: null,
    },
  ];

  return {
    group,
    movements: [...base.movements, ...extraMovements],
    defaultParticipantId: base.myParticipantId,
  };
}
