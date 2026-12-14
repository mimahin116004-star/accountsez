export type PresetSolidThemeId =
  | 'emerald'
  | 'indigo'
  | 'amber'
  | 'slate'
  | 'teal'
  | 'rose'
  | 'violet'
  | 'cobalt'
  | 'terracotta'
  | 'forest';

export type ThemeId = PresetSolidThemeId | 'custom';

export type ThemeGradientId =
  | 'none'
  | 'theme-derived'
  | 'emerald-mint'
  | 'ocean-breeze'
  | 'royal-twilight'
  | 'sunset-copper'
  | 'berry-rose'
  | 'image-extracted';

export interface CustomThemePalette {
  name?: string;
  dominantHex: string;
  vibrantHex: string;
  mutedHex: string;
  accentHex: string;
  accentHoverHex: string;
  accentSoftHex: string;
  accentInkHex: string;
  accentBorderHex: string;
  canvasHex: string;
  subtleHex: string;
  borderHex: string;
  textPrimaryHex: string;
  textSecondaryHex: string;
  textMutedHex: string;
}

export type Language = 'en' | 'bn';
export type FontSizeId = 'small' | 'medium' | 'large' | 'xlarge';
export type FontStyleId = 'modern' | 'clean' | 'classic' | 'rounded';
export type UnitType = string;

export type ModuleId =
  | 'dashboard'
  | 'sales'
  | 'purchases'
  | 'inventory'
  | 'parties'
  | 'cash'
  | 'fixed-expenses'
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
  nameBn?: string;
  unit: UnitType;
  groupKey?: string;
  createdAt: string;
}

export interface CustomProductCluster {
  id: string;
  name: string;
  nameBn?: string;
  productIds: string[];
  autoKey?: string;
  createdAt: string;
  updatedAt: string;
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
export type PartyStatus = 'active' | 'prospect' | 'inactive';
export type SupplySourceType = 'vendor' | 'factory';

export interface SavedParty {
  id: string;
  role: 'customer' | 'supplier';
  sourceType?: SupplySourceType;
  name: string;
  nameBn?: string;
  entityName?: string;
  entityNameBn?: string;
  phone?: string;
  email?: string;
  address?: string;
  addressBn?: string;
  addressType?: PartyAddressType;
  category?: string;
  notes?: string;
  status?: PartyStatus;
  updatedAt: string;
}

export interface SaleTransaction {
  id: string;
  invoiceGroupId?: string;
  customerName: string;
  customerNameBn?: string;
  customerEntity?: string;
  customerEntityBn?: string;
  phone?: string;
  customerEmail?: string;
  customerAddress?: string;
  customerAddressBn?: string;
  customerAddressType?: PartyAddressType;
  date: string; // YYYY-MM-DD (Asia/Dhaka)
  productId: string;
  quantity: number;
  totalPrice: number;
  discount?: number;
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
  supplierNameBn?: string;
  supplierEntity?: string;
  supplierEntityBn?: string;
  supplySourceType?: SupplySourceType;
  phone?: string;
  supplierEmail?: string;
  supplierAddress?: string;
  supplierAddressBn?: string;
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
  discount?: number;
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

export interface PdfPlacedImage {
  id: string;
  dataUrl: string;
  xPx: number;
  yPx: number;
  scale: number;
  naturalWidth?: number;
  naturalHeight?: number;
}

export interface ExtraSignatureBlank {
  id: string;
  label: string;
  labelBn?: string;
}

export interface BusinessProfile {
  businessName: string;
  businessNameBn?: string;
  phone: string;
  email?: string;
  address?: string;
  addressBn?: string;
  logoPngDataUrl?: string;
  logoScale?: number;
  signaturePngDataUrl?: string;
  signaturePosition?: SignaturePosition;
  signatureScale?: number;
  authorizedSignatureLabel?: string;
  authorizedSignatureLabelBn?: string;
  counterpartySignatureLabel?: string;
  counterpartySignatureLabelBn?: string;
  extraSignatureBlanks?: ExtraSignatureBlank[];
  invoiceFooterNote?: string;
  invoiceFooterNoteBn?: string;
  reportFooterNote?: string;
  reportFooterNoteBn?: string;
  reportCustomNote?: string;
  reportCustomNoteBn?: string;
  reportCustomImageDataUrl?: string;
  reportCustomImageScale?: number;
  reportCustomImages?: PdfPlacedImage[];
  customBilingualPairs?: CustomBilingualPair[];
  mfsAccounts: MfsAccount[];
  language: Language;
  theme: ThemeId;
  themeMode?: 'solid' | 'gradient' | 'none';
  themeGradient?: ThemeGradientId;
  customTheme?: CustomThemePalette;
  fontSize?: FontSizeId;
  fontStyle?: FontStyleId;
  setupCompleted: boolean;
  initialMonthKey: string;
  customHolidays: Record<string, string[]>; // monthKey -> YYYY-MM-DD[]
  removedDefaultHolidays: Record<string, string[]>; // monthKey -> YYYY-MM-DD[]
  monthlyTargetProfit?: number;
  businessOpenTime?: string; // HH:MM (24h, Asia/Dhaka)
  businessCloseTime?: string; // HH:MM (24h, Asia/Dhaka)
  expenseCategories: ExpenseCategory[];
  dismissedOutOfStockIds?: string[];
}

export interface InvoiceRegistryEntry {
  invoiceNumber: string;
  createdAt: string;
  contentHash?: string;
  revisionCount?: number;
  updatedAt?: string;
  customNote?: string;
  customImageDataUrl?: string;
  customImageScale?: number;
  customImages?: PdfPlacedImage[];
}

export interface InvoiceRegistry {
  salesSeq: number;
  purchasesSeq: number;
  entries: Record<string, InvoiceRegistryEntry>;
}

export interface LedgerData {
  profile: BusinessProfile;
  products: Product[];
  customProductClusters?: CustomProductCluster[];
  dismissedAutoClusterKeys?: string[];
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
