import type { Language, MfsAccount } from '../types/ledger';
import type { PaymentBalanceDeficit } from './accounting';
import { localizeLedgerText } from './bilingualEngine';

export const CURRENCY_SYMBOL = '৳';

export function formatBDT(amount: number, lang: Language = 'en'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const formatted = new Intl.NumberFormat(lang === 'bn' ? 'bn-BD' : 'en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return safe < 0 ? `-৳${formatted}` : `৳${formatted}`;
}

export function formatNumber(val: number, lang: Language = 'en', decimals = 2): string {
  const safe = Number.isFinite(val) ? val : 0;
  return new Intl.NumberFormat(lang === 'bn' ? 'bn-BD' : 'en-IN', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatPercent(val: number, lang: Language = 'en', decimals = 1): string {
  return `${formatNumber(val, lang, decimals)}%`;
}

export function getMovementTypeLabel(type: string, lang: Language): string {
  if (lang !== 'bn') return type;
  if (type === 'opening') return 'প্রারম্ভিক';
  if (type === 'purchase') return 'ক্রয়';
  if (type === 'sale') return 'বিক্রয়';
  return type;
}

export function getSettlementStatusLabel(status: string, lang: Language): string {
  if (lang !== 'bn') return status;
  if (status === 'Paid') return 'পরিশোধিত';
  if (status === 'Received') return 'আদায়';
  if (status === 'Partial') return 'আংশিক';
  if (status === 'Unpaid') return 'বকেয়া';
  return status;
}

export function getPartyDisplayLabel(name: string, lang: Language): string {
  if (lang === 'bn' && name === 'Opening Balance') return 'প্রারম্ভিক মজুদ';
  if (lang === 'en' && name === 'প্রারম্ভিক মজুদ') return 'Opening Balance';
  return localizeLedgerText(name, lang, 'person');
}

const dict = {
  en: {
    appName: 'Accounts EZ',
    tagline: 'Simple Business Ledger',
    dashboard: 'Dashboard',
    sales: 'Sales Entry',
    purchases: 'Purchase Entry',
    inventory: 'Inventory',
    parties: 'Potential Customer & Suppliers',
    cashBalance: 'Cash Balance',
    fixedExpenses: 'Monthly Fixed Expense',
    dailyTarget: 'Daily Profit Target',
    payables: 'Accounts Payable',
    receivables: 'Accounts Receivable',
    reports: 'Monthly Reports',
    settings: 'User & Settings',
    more: 'More',
    online: 'Online · Synced',
    offline: 'Offline Mode · Saved Locally',
    syncing: 'Syncing...',
    pendingSync: 'Pending Sync',
    currentMonth: 'Selected Month',
    salesSoFar: 'Sales So Far',
    purchasesSoFar: 'Purchases So Far',
    inventoryCard: 'Inventory',
    cashBalanceCard: 'Cash & Balances',
    payablesCard: 'Accounts Payable (দেনা)',
    receivablesCard: 'Accounts Receivable (পাওনা)',
    stockQty: 'Available Stock',
    stockValue: 'Inventory Value (at Cost)',
    cash: 'Cash',
    bank: 'Bank',
    bkash: 'bKash',
    otherMfs: 'Other MFS',
    outstanding: 'Outstanding',
    dueWithin3Days: 'Due in 3 Days',
    overdue: 'Overdue',
    todaysTarget: "Today's Target Gross Profit",
    todaysActual: "Today's Actual Gross Profit",
    todaysDiff: "Today's Deficit / Surplus",
    monthlyBaseTarget: 'Monthly Opening Base Target',
    accumulatedDeficit: 'Accumulated Deficit',
    workingDaysLeft: 'Working Days Remaining (incl. today)',
    customerName: 'Contact Person / Customer Name',
    customerEntity: 'Customer Entity / Business Name',
    supplierName: 'Contact Person / Supplier Name',
    supplierEntity: 'Supplier Entity / Business Name',
    phone: 'Phone Number',
    date: 'Transaction Date',
    goodsName: 'Goods Name',
    selectGood: 'Select a product...',
    quantity: 'Quantity',
    unit: 'Unit',
    piece: 'Piece',
    kg: 'KG',
    totalSellingPrice: 'Total Selling Price',
    totalPurchasePrice: 'Total Purchase Price',
    sellingPricePerUnit: 'Selling Price / Unit',
    purchasePricePerUnit: 'Purchase Price / Unit',
    remainingStock: 'Remaining Inventory',
    updatedStock: 'Updated Stock',
    updatedAvgCost: 'Updated Avg Cost / Unit',
    updatedStockValue: 'Updated Inventory Value',
    cogs: 'Cost of Goods Sold (COGS)',
    grossProfitPerUnit: 'Gross Profit / Unit',
    totalGrossProfit: 'Total Gross Profit',
    grossMargin: 'Gross Profit Margin',
    contribution: 'Contribution (after variable cost)',
    variableCost: 'Variable Cost (optional)',
    paymentAllocation: 'Payment Allocation',
    cashReceived: 'Cash Received',
    bankReceived: 'Bank Received',
    bkashReceived: 'bKash Received',
    receiveLater: 'Accounts Receivable (Receive Later)',
    cashPaid: 'Cash Paid',
    bankPaid: 'Bank Paid',
    bkashPaid: 'bKash Paid',
    payLater: 'Accounts Payable (Pay Later)',
    expectedCollectionDate: 'Expected Collection Date',
    expectedPaymentDate: 'Expected Payment Date',
    recordSale: 'Record Sale',
    updateSale: 'Update Sale',
    recordPurchase: 'Record Purchase',
    updatePurchase: 'Update Purchase',
    cancel: 'Cancel',
    edit: 'Edit',
    delete: 'Delete',
    save: 'Save',
    addGood: 'Add New Product',
    openingBalance: 'Opening Balance',
    openingInventoryTitle: "Opening Month's Inventory Balance",
    totalPurchaseCost: 'Total Purchase Cost',
    avgCostPerUnit: 'Average Cost / Unit',
    totalStockValue: 'Total Stock Value',
    movementHistory: 'Movement History',
    openingBalances: 'Opening Balances',
    salesReceipts: '+ Sales Receipts',
    receiveLaterCollections: '+ Receive Later Collections',
    purchasePayments: '- Purchase Payments',
    payLaterSettlements: '- Pay Later Settlements',
    monthlyFixedCosts: '- Monthly Fixed Costs / Operating Expenses',
    transfers: 'Transfer Between Accounts',
    closingBalances: 'Closing Balances',
    monthlyProfitInfo: 'Monthly Profit Information',
    accrualNetProfit: 'Accrual Net Profit',
    cashOperatingSurplus: 'Cash Operating Surplus / Deficit',
    balanceAdjustments: 'Documented Balance Adjustments',
    makePayment: 'Make Payment',
    collectPayment: 'Collect Payment',
    fullyPaid: 'Fully Paid',
    fullyReceived: 'Fully Received',
    partial: 'Partial',
    unpaid: 'Unpaid',
    printReport: 'Print / Save PDF',
    individualMonth: 'Individual Month',
    multipleMonths: 'Multiple Consecutive Months',
    full12Months: 'Full 12-Month Report',
    customRange: 'Custom Date Range',
    archivedRecords: 'Archived Records (>12 Months)',
    logout: 'Log Out',
    installApp: 'Install App',
    remindersTitle: 'Payment & Collection Reminders',
    noReminders: 'No urgent reminders due within 3 days or overdue.',
    byProductSummary: 'Immediate Product Summary',
    allocationMismatch: 'Allocated payment total must equal transaction total.',
    insufficientStock: 'Sale quantity exceeds available inventory!',
    advanceRent: 'Advance Rent (Prepaid)',
    advanceMonths: 'Months Covered',
    prepaidRentCarried: 'Prepaid Rent Carried Forward',
    holidayCalendar: 'Monthly Holiday Calendar',
    addProductLine: 'Add Product',
    saveFrequentCustomer: 'Save as frequent customer (remember details)',
    allCash: 'All Cash',
    putBalanceCash: 'Put Balance in Cash',
    allReceivable: 'All Receivable',
    putBalanceReceivable: 'Put Balance in Receivable',
    allPayable: 'All Payable',
    putBalancePayable: 'Put Balance in Payable',
    allPayLater: 'All Pay Later',
    putBalancePayLater: 'Put Balance in Pay Later',
    switchBusiness: 'Switch Business',
    addBusiness: 'Add New Business',
    totalRow: 'Total',
    generateInvoice: 'Generate Invoice',
    customerEmail: 'Customer Email Address (optional)',
    supplierEmail: 'Supplier Email Address (optional)',
    customerAddress: 'Customer Address (optional)',
    supplierAddress: 'Supplier Address (optional)',
    entityAddressTick: 'Entity',
    homeAddressTick: 'Home',
    downloadPdf: 'Download Invoice PDF',
    createSalesEntry: 'Create Sales Entry',
    createPurchaseEntry: 'Create Purchase Entry',
    discount: 'Discount (optional)',
    monthlyTargetProfit: 'Monthly Target Profit',
    businessOperationHours: 'Business Operation Hours',
    openTime: 'Open Time',
    closeTime: 'Close Time',
  },
  bn: {
    appName: 'একাউন্টস ইজি',
    tagline: 'সহজ ব্যবসার হিসাব খাতা',
    dashboard: 'ড্যাশবোর্ড',
    sales: 'বিক্রয় এন্ট্রি',
    purchases: 'ক্রয় এন্ট্রি',
    inventory: 'মজুদ পণ্য',
    parties: 'সম্ভাব্য ক্রেতা ও সরবরাহকারী',
    cashBalance: 'নগদ ও ব্যাংক ব্যালেন্স',
    fixedExpenses: 'মাসিক স্থায়ী খরচ',
    dailyTarget: 'দৈনিক মুনাফার লক্ষ্য',
    payables: 'দেনা',
    receivables: 'পাওনা',
    reports: 'মাসিক রিপোর্ট',
    settings: 'ব্যবহারকারী ও সেটিংস',
    more: 'আরও',
    online: 'অনলাইন · সিঙ্কড',
    offline: 'অফলাইন মোড · লোকাল সংরক্ষিত',
    syncing: 'সিঙ্ক হচ্ছে...',
    pendingSync: 'সিঙ্ক বাকি',
    currentMonth: 'নির্বাচিত মাস',
    salesSoFar: 'চলতি মাসের মোট বিক্রয়',
    purchasesSoFar: 'চলতি মাসের মোট ক্রয়',
    inventoryCard: 'মজুদ পণ্য',
    cashBalanceCard: 'নগদ ও অ্যাকাউন্ট ব্যালেন্স',
    payablesCard: 'দেনা (সরবরাহকারী)',
    receivablesCard: 'পাওনা (ক্রেতা)',
    stockQty: 'বর্তমান মজুদ পরিমাণ',
    stockValue: 'মজুদ মূল্য (ক্রয়মূল্যে)',
    cash: 'নগদ ক্যাশ',
    bank: 'ব্যাংক',
    bkash: 'বিকাশ',
    otherMfs: 'অন্যান্য এমএফএস',
    outstanding: 'বকেয়া',
    dueWithin3Days: '৩ দিনের মধ্যে দেয়/প্রাপ্য',
    overdue: 'মেয়াদোত্তীর্ণ',
    todaysTarget: 'আজকের লক্ষ্যমাত্রা মোট মুনাফা',
    todaysActual: 'আজকের অর্জিত মোট মুনাফা',
    todaysDiff: 'আজকের ঘাটতি / উদ্বৃত্ত',
    monthlyBaseTarget: 'মাসের শুরুর দৈনিক মূল লক্ষ্য',
    accumulatedDeficit: 'জমা হওয়া ঘাটতি',
    workingDaysLeft: 'বাকি কর্মদিবস (আজ সহ)',
    customerName: 'ক্রেতা / যোগাযোগকারীর নাম',
    customerEntity: 'প্রতিষ্ঠানের নাম',
    supplierName: 'সরবরাহকারী / যোগাযোগকারীর নাম',
    supplierEntity: 'সরবরাহকারীর প্রতিষ্ঠানের নাম',
    phone: 'মোবাইল নম্বর',
    date: 'লেনদেনের তারিখ',
    goodsName: 'পণ্যের নাম',
    selectGood: 'পণ্য নির্বাচন করুন...',
    quantity: 'পরিমাণ',
    unit: 'একক',
    piece: 'পিস',
    kg: 'কেজি',
    totalSellingPrice: 'মোট বিক্রয় মূল্য',
    totalPurchasePrice: 'মোট ক্রয় মূল্য',
    sellingPricePerUnit: 'প্রতি একক বিক্রয় মূল্য',
    purchasePricePerUnit: 'প্রতি একক ক্রয় মূল্য',
    remainingStock: 'বিক্রয়ের পর মজুদ',
    updatedStock: 'নতুন মজুদ পরিমাণ',
    updatedAvgCost: 'নতুন গড় ক্রয়মূল্য / একক',
    updatedStockValue: 'নতুন মজুদ মূল্য',
    cogs: 'বিক্রীত পণ্যের ব্যয়',
    grossProfitPerUnit: 'প্রতি একক মোট মুনাফা',
    totalGrossProfit: 'মোট গ্রস মুনাফা',
    grossMargin: 'মোট মুনাফার হার',
    contribution: 'কন্ট্রিবিউশন (পরিবর্তনশীল ব্যয় বাদে)',
    variableCost: 'পরিবর্তনশীল ব্যয় (ঐচ্ছিক)',
    paymentAllocation: 'পেমেন্ট বিভাজন',
    cashReceived: 'নগদ ক্যাশ গ্রহণ',
    bankReceived: 'ব্যাংক গ্রহণ',
    bkashReceived: 'বিকাশ গ্রহণ',
    receiveLater: 'পাওনা / বাকি বিক্রয়',
    cashPaid: 'নগদ ক্যাশ প্রদান',
    bankPaid: 'ব্যাংক প্রদান',
    bkashPaid: 'বিকাশ প্রদান',
    payLater: 'দেনা / বাকি ক্রয়',
    expectedCollectionDate: 'সম্ভাব্য আদায়ের তারিখ',
    expectedPaymentDate: 'সম্ভাব্য পরিশোধের তারিখ',
    recordSale: 'বিক্রয় সংরক্ষণ করুন',
    updateSale: 'বিক্রয় আপডেট করুন',
    recordPurchase: 'ক্রয় সংরক্ষণ করুন',
    updatePurchase: 'ক্রয় আপডেট করুন',
    cancel: 'বাতিল',
    edit: 'সম্পাদনা',
    delete: 'মুছুন',
    save: 'সংরক্ষণ',
    addGood: 'নতুন পণ্য যোগ করুন',
    openingBalance: 'প্রারম্ভিক ব্যালেন্স',
    openingInventoryTitle: 'প্রথম মাসের প্রারম্ভিক মজুদ',
    totalPurchaseCost: 'মোট ক্রয় ব্যয়',
    avgCostPerUnit: 'গড় একক মূল্য',
    totalStockValue: 'মোট মজুদ মূল্য',
    movementHistory: 'লেনদেন ও মজুদ ইতিহাস',
    openingBalances: 'প্রারম্ভিক ব্যালেন্স',
    salesReceipts: '+ বিক্রয় থেকে প্রাপ্তি',
    receiveLaterCollections: '+ পূর্বের বকেয়া আদায়',
    purchasePayments: '- ক্রয় বাবদ প্রদান',
    payLaterSettlements: '- পূর্বের দেনা পরিশোধ',
    monthlyFixedCosts: '- মাসিক স্থায়ী খরচ / পরিচালন ব্যয়',
    transfers: 'অ্যাকাউন্ট ট্রান্সফার',
    closingBalances: 'সমাপনী ব্যালেন্স',
    monthlyProfitInfo: 'মাসিক মুনাফার তথ্য',
    accrualNetProfit: 'এক্রুয়াল নিট মুনাফা',
    cashOperatingSurplus: 'নগদ পরিচালন উদ্বৃত্ত / ঘাটতি',
    balanceAdjustments: 'নথিভুক্ত ব্যালেন্স সমন্বয়',
    makePayment: 'পরিশোধ করুন',
    collectPayment: 'আদায় করুন',
    fullyPaid: 'সম্পূর্ণ পরিশোধিত',
    fullyReceived: 'সম্পূর্ণ আদায়',
    partial: 'আংশিক',
    unpaid: 'অপরিশোধিত',
    printReport: 'প্রিন্ট / পিডিএফ সংরক্ষণ',
    individualMonth: 'একক মাস',
    multipleMonths: 'একাধিক ধারাবাহিক মাস',
    full12Months: 'সম্পূর্ণ ১২ মাসের রিপোর্ট',
    customRange: 'নির্দিষ্ট তারিখ সীমা',
    archivedRecords: 'সংরক্ষিত পুরোনো রেকর্ড (>১২ মাস)',
    logout: 'লগ আউট',
    installApp: 'অ্যাপ ইনস্টল করুন',
    remindersTitle: 'দেনা ও পাওনার রিমাইন্ডার',
    noReminders: 'আগামী ৩ দিনে বা মেয়াদোত্তীর্ণ কোনো জরুরি বকেয়া নেই।',
    byProductSummary: 'তাৎক্ষণিক পণ্যের সারসংক্ষেপ',
    allocationMismatch: 'পেমেন্ট বিভাজনের যোগফল অবশ্যই মোট মূল্যের সমান হতে হবে।',
    insufficientStock: 'বিক্রয়ের পরিমাণ বর্তমান মজুদের চেয়ে বেশি!',
    advanceRent: 'অগ্রিম ভাড়া',
    advanceMonths: 'কত মাসের জন্য',
    prepaidRentCarried: 'পরবর্তী মাসে স্থানান্তরিত অগ্রিম ভাড়া',
    holidayCalendar: 'মাসিক ছুটির ক্যালেন্ডার',
    addProductLine: 'আরও পণ্য যোগ করুন',
    saveFrequentCustomer: 'নিয়মিত ক্রেতা হিসেবে সংরক্ষণ করুন (তথ্য মনে রাখুন)',
    allCash: 'সম্পূর্ণ নগদ',
    putBalanceCash: 'বাকি নগদে দিন',
    allReceivable: 'সম্পূর্ণ পাওনা',
    putBalanceReceivable: 'বাকি পাওনায় দিন',
    allPayable: 'সম্পূর্ণ দেনা',
    putBalancePayable: 'বাকি দেনায় দিন',
    allPayLater: 'সম্পূর্ণ বাকি',
    putBalancePayLater: 'বাকি অংশ বকেয়ায় দিন',
    switchBusiness: 'ব্যবসা পরিবর্তন',
    addBusiness: 'নতুন ব্যবসা যোগ করুন',
    totalRow: 'মোট হিসাব',
    generateInvoice: 'ইনভয়েস তৈরি করুন',
    customerEmail: 'ক্রেতার ইমেইল ঠিকানা (ঐচ্ছিক)',
    supplierEmail: 'সরবরাহকারীর ইমেইল ঠিকানা (ঐচ্ছিক)',
    customerAddress: 'ক্রেতার ঠিকানা (ঐচ্ছিক)',
    supplierAddress: 'সরবরাহকারীর ঠিকানা (ঐচ্ছিক)',
    entityAddressTick: 'প্রতিষ্ঠান',
    homeAddressTick: 'বাসা',
    downloadPdf: 'ইনভয়েস পিডিএফ ডাউনলোড',
    createSalesEntry: 'বিক্রয় এন্ট্রি তৈরি করুন',
    createPurchaseEntry: 'ক্রয় এন্ট্রি তৈরি করুন',
    discount: 'ছাড় / ডিসকাউন্ট (ঐচ্ছিক)',
    monthlyTargetProfit: 'মাসিক লক্ষ্যমাত্রা মুনাফা',
    businessOperationHours: 'ব্যবসা পরিচালনার সময়সূচি',
    openTime: 'খোলার সময়',
    closeTime: 'বন্ধের সময়',
  },
} as const;

export type TranslationKey = keyof typeof dict.en;

export function t(key: TranslationKey, lang: Language): string {
  return dict[lang]?.[key] ?? dict.en[key];
}

export function getAccountDisplayName(
  accountId: string,
  mfsAccounts: MfsAccount[],
  lang: Language
): string {
  if (accountId === 'cash') return t('cash', lang);
  if (accountId === 'bank') return t('bank', lang);
  if (accountId === 'bkash') return t('bkash', lang);
  const m = mfsAccounts.find((acc) => acc.id === accountId);
  if (m) {
    if (lang === 'bn') return m.nameBn || localizeLedgerText(m.name, 'bn', 'business');
    return localizeLedgerText(m.name, 'en', 'business');
  }
  return accountId;
}

export function formatDeficitSummary(
  deficits: PaymentBalanceDeficit[],
  mfsAccounts: MfsAccount[],
  lang: Language
): string {
  if (deficits.length === 0) return '';
  const parts = deficits.map((d) => {
    const label = getAccountDisplayName(d.accountId, mfsAccounts, lang);
    return lang === 'bn'
      ? `${label}: ঘাটতি ${formatBDT(d.deficit, lang)} (আছে ${formatBDT(d.available, lang)}, প্রদান ${formatBDT(d.paying, lang)})`
      : `${label}: Deficit ${formatBDT(d.deficit, lang)} (Available ${formatBDT(d.available, lang)}, Paying ${formatBDT(d.paying, lang)})`;
  });
  return lang === 'bn'
    ? `পর্যাপ্ত ব্যালেন্স নেই — ${parts.join(' · ')}। ব্যালেন্স অনুযায়ী পরিমাণ সমন্বয় করে আবার চেষ্টা করুন।`
    : `Insufficient balance — ${parts.join(' · ')}. Adjust payment amounts within available balances to proceed.`;
}

