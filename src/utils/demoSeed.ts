import type {
  CustomThemePalette,
  ExpenseCategory,
  FontSizeId,
  FontStyleId,
  LedgerData,
  MfsAccount,
  ThemeGradientId,
  ThemeId,
} from '../types/ledger.ts';
import { addMonths, formatDateISO, getDhakaMonthKey, getDhakaToday } from './dateDhaka.ts';
import { createEmptyInvoiceRegistry } from './invoice.ts';

export const DEFAULT_MFS_ACCOUNTS: MfsAccount[] = [
  { id: 'bkash', name: 'bKash', nameBn: 'বিকাশ', enabled: true, isDefault: true },
  { id: 'nagad', name: 'Nagad', nameBn: 'নগদ', enabled: false },
  { id: 'rocket', name: 'Rocket', nameBn: 'রকেট', enabled: false },
];

export const DEFAULT_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  { id: 'rent', name: 'Rent', nameBn: 'ভাড়া', isDefault: true, isRecurring: true },
  { id: 'salary', name: 'Salary', nameBn: 'বেতন', isDefault: true, isRecurring: true },
  { id: 'wages', name: 'Wages', nameBn: 'মজুরি', isDefault: true, isRecurring: true },
  { id: 'taxes', name: 'Taxes', nameBn: 'কর', isDefault: true, isRecurring: true },
  { id: 'commission', name: 'Commission', nameBn: 'কমিশন', isDefault: true, isRecurring: true },
];

export function createEmptyLedger(params?: {
  businessName?: string;
  phone?: string;
  email?: string;
  address?: string;
  mfsAccounts?: MfsAccount[];
  language?: 'en' | 'bn';
  theme?: ThemeId;
  themeGradient?: ThemeGradientId;
  customTheme?: CustomThemePalette;
  fontSize?: FontSizeId;
  fontStyle?: FontStyleId;
  setupCompleted?: boolean;
}): LedgerData {
  const today = getDhakaToday();
  const currentMonth = getDhakaMonthKey();
  return {
    profile: {
      businessName: params?.businessName || '',
      phone: params?.phone || '',
      ...(typeof params?.email === 'string' ? { email: params.email } : {}),
      ...(typeof params?.address === 'string' ? { address: params.address } : {}),
      mfsAccounts: params?.mfsAccounts || DEFAULT_MFS_ACCOUNTS.map((m) => ({ ...m })),
      language: params?.language || 'en',
      theme: params?.theme || 'emerald',
      ...(params?.themeGradient ? { themeGradient: params.themeGradient } : {}),
      ...(params?.customTheme ? { customTheme: params.customTheme } : {}),
      fontSize: params?.fontSize || 'medium',
      fontStyle: params?.fontStyle || 'modern',
      setupCompleted: params?.setupCompleted ?? false,
      initialMonthKey: currentMonth,
      customHolidays: {},
      removedDefaultHolidays: {},
      businessOpenTime: '09:00',
      businessCloseTime: '22:00',
      expenseCategories: DEFAULT_EXPENSE_CATEGORIES.map((c) => ({ ...c })),
    },
    products: [],
    savedCustomers: [],
    savedSuppliers: [],
    openingBalances: {
      monthKey: currentMonth,
      cash: 0,
      bank: 0,
      bkash: 0,
      otherMfs: {},
    },
    openingInventory: [],
    sales: [],
    purchases: [],
    settlements: [],
    expenses: [],
    transfers: [],
    balanceAdjustments: [],
    dailyTargetAdjustments: [],
    invoiceRegistry: createEmptyInvoiceRegistry(),
    auditLog: [
      {
        id: 'init-1',
        timestamp: new Date().toISOString(),
        action: 'create',
        entityType: 'Workspace',
        summary: `Initialized business ledger starting ${currentMonth} (${today})`,
      },
    ],
    lastModifiedAt: new Date().toISOString(),
  };
}

/**
 * Deterministic Bangladeshi merchant demo ledger spanning previous month + current month
 * so every module (carry-forward, AP/AR reminders, weighted-average cost, daily target, reports) is testable immediately.
 */
export function createDemoLedger(now: Date = new Date()): LedgerData {
  const today = getDhakaToday(now);
  const currentMonth = today.slice(0, 7);
  const prevMonth = addMonths(currentMonth, -1);
  const [py, pm] = prevMonth.split('-').map(Number);
  const [cy, cm] = currentMonth.split('-').map(Number);
  const todayDay = Number(today.slice(8, 10));

  const dPrev = (day: number) => formatDateISO(py, pm, Math.min(day, 28));
  const dCurr = (day: number) => formatDateISO(cy, cm, Math.max(1, Math.min(day, todayDay)));
  const dFuture = (offsetDays: number) => {
    const [ty, tm, td] = today.split('-').map(Number);
    const dt = new Date(Date.UTC(ty, tm - 1, td + offsetDays));
    return dt.toISOString().slice(0, 10);
  };

  return {
    profile: {
      businessName: 'Bismillah Hardware & Traders',
      phone: '+880 1711-245890',
      mfsAccounts: [
        { id: 'bkash', name: 'bKash', nameBn: 'বিকাশ', enabled: true, isDefault: true },
        { id: 'nagad', name: 'Nagad', nameBn: 'নগদ', enabled: true },
        { id: 'rocket', name: 'Rocket', nameBn: 'রকেট', enabled: false },
      ],
      language: 'en',
      theme: 'emerald',
      fontSize: 'medium',
      fontStyle: 'modern',
      setupCompleted: true,
      initialMonthKey: prevMonth,
      customHolidays: {},
      removedDefaultHolidays: {},
      businessOpenTime: '09:00',
      businessCloseTime: '22:00',
      expenseCategories: DEFAULT_EXPENSE_CATEGORIES.map((c) => ({ ...c })),
    },
    products: [
      { id: 'prod-rice', name: 'Miniket Rice (50kg Sack)', unit: 'KG', createdAt: `${dPrev(1)}T08:00:00Z` },
      { id: 'prod-oil', name: 'Soybean Oil (5L Bottle)', unit: 'Piece', createdAt: `${dPrev(1)}T08:01:00Z` },
      { id: 'prod-cement', name: 'Portland Cement Bag', unit: 'Piece', createdAt: `${dPrev(1)}T08:02:00Z` },
      { id: 'prod-sugar', name: 'Refined Sugar', unit: 'KG', createdAt: `${dPrev(1)}T08:03:00Z` },
    ],
    savedCustomers: [
      {
        id: 'cust-hasan',
        role: 'customer',
        name: 'Hasan Store',
        entityName: 'Hasan General Store',
        phone: '+880 1611-998877',
        updatedAt: `${dPrev(12)}T14:00:00Z`,
      },
      {
        id: 'cust-nadia',
        role: 'customer',
        name: 'Nadia Traders',
        entityName: 'Nadia Mart',
        phone: '+880 1722-112233',
        updatedAt: `${dCurr(Math.max(1, todayDay - 2))}T12:00:00Z`,
      },
    ],
    savedSuppliers: [
      {
        id: 'sup-karim',
        role: 'supplier',
        sourceType: 'factory',
        name: 'Karim Agro Mills',
        entityName: 'Karim Enterprise',
        phone: '+880 1812-334455',
        updatedAt: `${dPrev(6)}T10:00:00Z`,
      },
      {
        id: 'sup-meghna',
        role: 'supplier',
        sourceType: 'vendor',
        name: 'Meghna Edible Oil Co.',
        entityName: 'Meghna Distributors',
        phone: '+880 1911-778899',
        updatedAt: `${dCurr(1)}T09:30:00Z`,
      },
      {
        id: 'sup-padma',
        role: 'supplier',
        sourceType: 'factory',
        name: 'Padma Sugar Refinery',
        entityName: 'Padma Trading',
        phone: '+880 1755-667788',
        updatedAt: `${dPrev(15)}T11:00:00Z`,
      },
    ],
    openingBalances: {
      monthKey: prevMonth,
      cash: 85000,
      cashNote: 'Shop cash drawer opening',
      bank: 240000,
      bankNote: 'Islami Bank Current A/C',
      bkash: 42000,
      bkashNote: 'Merchant bKash wallet',
      otherMfs: {
        nagad: { amount: 18500, note: 'Nagad merchant wallet' },
      },
    },
    openingInventory: [
      {
        id: 'open-rice',
        productId: 'prod-rice',
        monthKey: prevMonth,
        quantity: 600,
        totalCost: 39000, // 65/KG
        date: dPrev(1),
      },
      {
        id: 'open-oil',
        productId: 'prod-oil',
        monthKey: prevMonth,
        quantity: 80,
        totalCost: 68000, // 850/Piece
        date: dPrev(1),
      },
      {
        id: 'open-cement',
        productId: 'prod-cement',
        monthKey: prevMonth,
        quantity: 120,
        totalCost: 60000, // 500/Piece
        date: dPrev(1),
      },
    ],
    purchases: [
      {
        id: 'pur-1',
        supplierName: 'Karim Agro Mills',
        supplierEntity: 'Karim Enterprise',
        supplySourceType: 'factory',
        phone: '+880 1812-334455',
        date: dPrev(6),
        productId: 'prod-rice',
        quantity: 400,
        totalPrice: 28000, // 70/KG
        payments: { cash: 10000, bank: 8000, bkash: 0, otherMfs: { nagad: 0 }, credit: 10000 },
        expectedPaymentDate: dCurr(2),
        createdAt: `${dPrev(6)}T10:00:00Z`,
        updatedAt: `${dPrev(6)}T10:00:00Z`,
      },
      {
        id: 'pur-2',
        supplierName: 'Meghna Edible Oil Co.',
        supplierEntity: 'Meghna Distributors',
        supplySourceType: 'vendor',
        phone: '+880 1911-778899',
        date: dCurr(1),
        productId: 'prod-oil',
        quantity: 60,
        totalPrice: 54000, // 900/Piece
        payments: { cash: 14000, bank: 20000, bkash: 5000, otherMfs: { nagad: 0 }, credit: 15000 },
        expectedPaymentDate: dFuture(2), // Triggers "3 Days to Go" reminder!
        createdAt: `${dCurr(1)}T09:30:00Z`,
        updatedAt: `${dCurr(1)}T09:30:00Z`,
      },
      {
        id: 'pur-3',
        supplierName: 'Padma Sugar Refinery',
        supplierEntity: 'Padma Trading',
        supplySourceType: 'factory',
        phone: '+880 1755-667788',
        date: dPrev(15),
        productId: 'prod-sugar',
        quantity: 250,
        totalPrice: 30000, // 120/KG
        payments: { cash: 15000, bank: 0, bkash: 5000, otherMfs: { nagad: 0 }, credit: 10000 },
        expectedPaymentDate: dFuture(-3), // Overdue AP!
        createdAt: `${dPrev(15)}T11:00:00Z`,
        updatedAt: `${dPrev(15)}T11:00:00Z`,
      },
    ],
    sales: [
      {
        id: 'sal-1',
        customerName: 'Hasan Store',
        customerEntity: 'Hasan General Store',
        phone: '+880 1611-998877',
        date: dPrev(12),
        productId: 'prod-rice',
        quantity: 350,
        totalPrice: 28700, // 82/KG
        payments: { cash: 15000, bank: 5000, bkash: 3700, otherMfs: { nagad: 0 }, credit: 5000 },
        expectedCollectionDate: dPrev(25),
        createdAt: `${dPrev(12)}T14:00:00Z`,
        updatedAt: `${dPrev(12)}T14:00:00Z`,
      },
      {
        id: 'sal-2',
        customerName: 'Nadia Traders',
        customerEntity: 'Nadia Mart',
        phone: '+880 1722-112233',
        date: dCurr(Math.max(1, todayDay - 2)),
        productId: 'prod-oil',
        quantity: 35,
        totalPrice: 35000, // 1000/Piece
        payments: { cash: 12000, bank: 8000, bkash: 5000, otherMfs: { nagad: 2000 }, credit: 8000 },
        expectedCollectionDate: dFuture(1), // Triggers "3 Days to Go" AR reminder!
        createdAt: `${dCurr(Math.max(1, todayDay - 2))}T12:00:00Z`,
        updatedAt: `${dCurr(Math.max(1, todayDay - 2))}T12:00:00Z`,
      },
      {
        id: 'sal-3',
        customerName: 'Rafiq Construction',
        customerEntity: 'Rafiq Builders',
        phone: '+880 1833-445566',
        date: dCurr(todayDay),
        productId: 'prod-cement',
        quantity: 40,
        totalPrice: 24400, // 610/Piece
        payments: { cash: 10000, bank: 6400, bkash: 3000, otherMfs: { nagad: 0 }, credit: 5000 },
        expectedCollectionDate: dFuture(7),
        createdAt: `${today}T10:15:00Z`,
        updatedAt: `${today}T10:15:00Z`,
      },
      {
        id: 'sal-4',
        customerName: 'Mizan Grocery',
        customerEntity: 'Mizan Vai Store',
        phone: '+880 1922-334411',
        date: dPrev(20),
        productId: 'prod-sugar',
        quantity: 100,
        totalPrice: 13800,
        payments: { cash: 8000, bank: 0, bkash: 1800, otherMfs: { nagad: 0 }, credit: 4000 },
        expectedCollectionDate: dFuture(-2), // Overdue AR!
        createdAt: `${dPrev(20)}T16:30:00Z`,
        updatedAt: `${dPrev(20)}T16:30:00Z`,
      },
    ],
    settlements: [
      {
        id: 'set-1',
        kind: 'ar',
        referenceId: 'sal-1',
        date: dPrev(26),
        amount: 5000,
        accountId: 'bkash',
        note: 'Full settlement via bKash',
        createdAt: `${dPrev(26)}T15:00:00Z`,
      },
      {
        id: 'set-2',
        kind: 'ap',
        referenceId: 'pur-1',
        date: dCurr(1),
        amount: 6000,
        accountId: 'bank',
        note: 'Partial payment to Karim Agro',
        createdAt: `${dCurr(1)}T11:20:00Z`,
      },
    ],
    expenses: [
      {
        id: 'exp-1',
        categoryId: 'rent',
        categoryName: 'Rent',
        monthKey: prevMonth,
        date: dPrev(3),
        totalAmount: 30000,
        isAdvanceRent: true,
        advanceMonths: 2, // 15,000 in prevMonth + 15,000 in currentMonth!
        payments: { cash: 0, bank: 30000, bkash: 0, otherMfs: { nagad: 0 }, credit: 0 },
        note: '2-month shop rent paid in advance',
        createdAt: `${dPrev(3)}T09:00:00Z`,
        updatedAt: `${dPrev(3)}T09:00:00Z`,
      },
      {
        id: 'exp-2',
        categoryId: 'salary',
        categoryName: 'Salary',
        monthKey: prevMonth,
        date: dPrev(28),
        totalAmount: 18000,
        payments: { cash: 18000, bank: 0, bkash: 0, otherMfs: { nagad: 0 }, credit: 0 },
        note: 'Staff monthly salary',
        createdAt: `${dPrev(28)}T18:00:00Z`,
        updatedAt: `${dPrev(28)}T18:00:00Z`,
      },
      {
        id: 'exp-3',
        categoryId: 'salary',
        categoryName: 'Salary',
        monthKey: currentMonth,
        date: dCurr(Math.max(1, todayDay)),
        totalAmount: 18000,
        payments: { cash: 10000, bank: 0, bkash: 0, otherMfs: { nagad: 0 }, credit: 8000 },
        note: 'Current month staff salary (partly payable)',
        createdAt: `${dCurr(Math.max(1, todayDay))}T09:45:00Z`,
        updatedAt: `${dCurr(Math.max(1, todayDay))}T09:45:00Z`,
      },
      {
        id: 'exp-4',
        categoryId: 'wages',
        categoryName: 'Wages',
        monthKey: currentMonth,
        date: dCurr(Math.max(1, todayDay - 1)),
        totalAmount: 3500,
        payments: { cash: 3500, bank: 0, bkash: 0, otherMfs: { nagad: 0 }, credit: 0 },
        note: 'Loading & unloading labour',
        createdAt: `${dCurr(Math.max(1, todayDay - 1))}T17:00:00Z`,
        updatedAt: `${dCurr(Math.max(1, todayDay - 1))}T17:00:00Z`,
      },
    ],
    transfers: [
      {
        id: 'tr-1',
        fromAccount: 'cash',
        toAccount: 'bank',
        amount: 15000,
        date: dCurr(Math.max(1, todayDay - 1)),
        note: 'Evening cash deposit to Islami Bank',
        createdAt: `${dCurr(Math.max(1, todayDay - 1))}T16:10:00Z`,
      },
    ],
    balanceAdjustments: [],
    dailyTargetAdjustments: [],
    invoiceRegistry: createEmptyInvoiceRegistry(),
    auditLog: [
      {
        id: 'audit-seed-1',
        timestamp: new Date().toISOString(),
        action: 'create',
        entityType: 'Workspace',
        summary: 'Demo merchant ledger loaded for Bismillah Hardware & Traders',
      },
    ],
    lastModifiedAt: new Date().toISOString(),
  };
}
