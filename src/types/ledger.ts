export type ThemeId = 'emerald' | 'indigo' | 'amber' | 'slate';
export type Language = 'en' | 'bn';
export type FontSizeId = 'small' | 'medium' | 'large' | 'xlarge';
export type FontStyleId = 'modern' | 'clean' | 'classic' | 'rounded';
export type UnitType = string;

export type ModuleId =
  | 'dashboard'
  | 'sales'
  | 'purchases'
  | 'inventory'
  | 'cash'
  | 'daily-target'
  | 'payables'
  | 'receivables'
  | 'reports'
  | 'settings';

export interface MfsAccount {
  id: string;
  name: string;
  nameBn?: string;
  enabled: boolean;
  isDefault?: boolean;
}

export interface PaymentAllocation {
  cash: number;
  bank: number;
  bkash: number;
  otherMfs: Record<string, number>;
  credit: number; // Accounts Receivable (Sales), Accounts Payable (Purchases), Pay Later (Expenses)
}

export interface Product {
  id: string;
  name: string;
  unit: UnitType;
  groupKey?: string;
  createdAt: string;
}

export interface OpeningBalanceEntry {
  monthKey: string; // YYYY-MM (first recorded month)
  cash: number;
  cashNote?: string;
  bank: number;
  bankNote?: string;
  bkash: number;
  bkashNote?: string;
  otherMfs: Record<string, { amount: number; note?: string }>;
}

export interface OpeningInventoryItem {
  id: string;
  productId: string;
  monthKey: string;
  quantity: number;
  totalCost: number;
  date: string;
}

export type PartyAddressType = 'entity' | 'home';

export interface SavedParty {
  id: string;
  role: 'customer' | 'supplier';
  name: string;
  entityName?: string;
  phone?: string;
  email?: string;
  address?: string;
  addressType?: PartyAddressType;
  updatedAt: string;
}

export interface SaleTransaction {
  id: string;
  invoiceGroupId?: string;
  customerName: string;
  customerEntity?: string;
  phone?: string;
  customerEmail?: string;
  customerAddress?: string;
  customerAddressType?: PartyAddressType;
  date: string; // YYYY-MM-DD (Asia/Dhaka)
  productId: string;
  quantity: number;
  totalPrice: number;
  payments: PaymentAllocation;
  expectedCollectionDate?: string;
  variableCost?: number;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseTransaction {
  id: string;
  invoiceGroupId?: string;
  supplierName: string;
  supplierEntity?: string;
  phone?: string;
  supplierEmail?: string;
  supplierAddress?: string;
  supplierAddressType?: PartyAddressType;
  date: string; // YYYY-MM-DD
  productId: string;
  quantity: number;
  totalPrice: number;
  payments: PaymentAllocation;
  expectedPaymentDate?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SettlementRecord {
  id: string;
  kind: 'ap' | 'ar' | 'expense';
  referenceId: string; // Purchase ID, Sale ID, or Expense ID
  date: string;
  amount: number;
  accountId: string; // 'cash' | 'bank' | 'bkash' | mfsId
  note?: string;
  createdAt: string;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  nameBn: string;
  isDefault?: boolean;
  isRecurring?: boolean;
}

export interface ExpenseRecord {
  id: string;
  categoryId: string;
  categoryName: string;
  monthKey: string; // Month to which expense relates
  date: string; // Payment/incurred date YYYY-MM-DD
  totalAmount: number;
  isAdvanceRent?: boolean;
  advanceMonths?: number;
  payments: PaymentAllocation;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransferRecord {
  id: string;
  fromAccount: string; // 'cash' | 'bank' | 'bkash' | mfsId
  toAccount: string;
  amount: number;
  date: string;
  note?: string;
  createdAt: string;
}

export interface BalanceAdjustment {
  id: string;
  account: string; // 'cash' | 'bank' | 'bkash' | mfsId
  date: string;
  amount: number; // positive or negative correction
  reason: string;
  createdAt: string;
}

export interface DailyTargetManualAdjustment {
  date: string; // YYYY-MM-DD
  amount: number;
  reason?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: 'create' | 'edit' | 'delete';
  entityType: string;
  summary: string;
}

export interface SignaturePosition {
  xPct: number;
  yPct: number;
}

export interface CustomBilingualPair {
  en: string;
  bn: string;
}

export interface BusinessProfile {
  businessName: string;
  phone: string;
  email?: string;
  address?: string;
  logoPngDataUrl?: string;
  logoScale?: number;
  signaturePngDataUrl?: string;
  signaturePosition?: SignaturePosition;
  signatureScale?: number;
  customBilingualPairs?: CustomBilingualPair[];
  mfsAccounts: MfsAccount[];
  language: Language;
  theme: ThemeId;
  fontSize?: FontSizeId;
  fontStyle?: FontStyleId;
  setupCompleted: boolean;
  initialMonthKey: string;
  customHolidays: Record<string, string[]>; // monthKey -> YYYY-MM-DD[]
  removedDefaultHolidays: Record<string, string[]>; // monthKey -> YYYY-MM-DD[]
  expenseCategories: ExpenseCategory[];
  dismissedOutOfStockIds?: string[];
}

export interface InvoiceRegistryEntry {
  invoiceNumber: string;
  createdAt: string;
  contentHash?: string;
  revisionCount?: number;
  updatedAt?: string;
}

export interface InvoiceRegistry {
  salesSeq: number;
  purchasesSeq: number;
  entries: Record<string, InvoiceRegistryEntry>;
}

export interface LedgerData {
  profile: BusinessProfile;
  products: Product[];
  openingBalances: OpeningBalanceEntry;
  openingInventory: OpeningInventoryItem[];
  sales: SaleTransaction[];
  purchases: PurchaseTransaction[];
  settlements: SettlementRecord[];
  expenses: ExpenseRecord[];
  transfers: TransferRecord[];
  balanceAdjustments: BalanceAdjustment[];
  dailyTargetAdjustments: DailyTargetManualAdjustment[];
  savedCustomers?: SavedParty[];
  savedSuppliers?: SavedParty[];
  invoiceRegistry?: InvoiceRegistry;
  auditLog: AuditLogEntry[];
  lastModifiedAt: string;
}

export interface BusinessWorkspaceSummary {
  id: string;
  businessName: string;
  theme: ThemeId;
  language: Language;
  setupCompleted: boolean;
}

export interface UserAccount {
  id: string;
  fullName: string;
  email: string;
}

export interface SyncQueueItem {
  id: string;
  queuedAt: string;
  reason: string;
}
