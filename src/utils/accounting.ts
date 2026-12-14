import {
  BalanceAdjustment,
  ExpenseRecord,
  LedgerData,
  MfsAccount,
  PaymentAllocation,
  Product,
  PurchaseTransaction,
  SaleTransaction,
  SettlementRecord,
  SupplySourceType,
  TransferRecord,
} from '../types/ledger';
import {
  addMonths,
  daysBetween,
  formatDateISO,
  getDaysInMonth,
  getDhakaMonthKey,
  getDhakaToday,
  getEffectiveMonthHolidays,
  HolidayInfo,
  monthsBetween,
} from './dateDhaka';

export function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

export function sumPaymentCashMethods(p: PaymentAllocation, mfsIds: string[]): number {
  let total = (p.cash || 0) + (p.bank || 0) + (p.bkash || 0);
  for (const id of mfsIds) {
    total += p.otherMfs?.[id] || 0;
  }
  return round2(total);
}

export function sumPaymentAllocation(p: PaymentAllocation, mfsIds: string[]): number {
  return round2(sumPaymentCashMethods(p, mfsIds) + (p.credit || 0));
}

export function emptyPaymentAllocation(mfsAccounts: MfsAccount[]): PaymentAllocation {
  const otherMfs: Record<string, number> = {};
  for (const m of mfsAccounts) {
    if (m.enabled && m.id !== 'bkash') {
      otherMfs[m.id] = 0;
    }
  }
  return { cash: 0, bank: 0, bkash: 0, otherMfs, credit: 0 };
}

export interface AccountBalances {
  cash: number;
  bank: number;
  bkash: number;
  otherMfs: Record<string, number>;
}

export function cloneAccountBalances(b: AccountBalances): AccountBalances {
  return {
    cash: round2(b.cash),
    bank: round2(b.bank),
    bkash: round2(b.bkash),
    otherMfs: { ...b.otherMfs },
  };
}

export function addToAccount(b: AccountBalances, accountId: string, delta: number): void {
  if (accountId === 'cash') b.cash = round2(b.cash + delta);
  else if (accountId === 'bank') b.bank = round2(b.bank + delta);
  else if (accountId === 'bkash') b.bkash = round2(b.bkash + delta);
  else {
    b.otherMfs[accountId] = round2((b.otherMfs[accountId] || 0) + delta);
  }
}

export function getAccountBalance(b: AccountBalances, accountId: string): number {
  if (accountId === 'cash') return b.cash;
  if (accountId === 'bank') return b.bank;
  if (accountId === 'bkash') return b.bkash;
  return b.otherMfs[accountId] || 0;
}

export function sumAllAccountBalances(b: AccountBalances, mfsIds: string[]): number {
  let s = b.cash + b.bank + b.bkash;
  for (const id of mfsIds) s += b.otherMfs[id] || 0;
  return round2(s);
}

export interface ProductStockState {
  productId: string;
  quantity: number;
  totalValue: number;
  avgCost: number;
}

export interface ProductMovementRow {
  id: string;
  date: string;
  monthKey: string;
  type: 'opening' | 'purchase' | 'sale';
  referenceId: string;
  partyName: string;
  supplySourceType?: SupplySourceType;
  qtyAdded: number;
  qtyDeducted: number;
  unitPrice: number;
  totalAmount: number;
  cogs: number;
  grossProfit: number;
  avgCostBefore: number;
  avgCostAfter: number;
  closingQty: number;
  closingValue: number;
}

export interface ComputedSale extends SaleTransaction {
  unitPrice: number;
  avgCostBeforeSale: number;
  cogs: number;
  grossProfit: number;
  grossProfitPerUnit: number;
  grossMarginPct: number;
  remainingQtyAfterSale: number;
  remainingValueAfterSale: number;
  contribution: number | null;
}

export interface ComputedPurchase extends PurchaseTransaction {
  unitCost: number;
  newQtyAfterPurchase: number;
  newAvgCostAfterPurchase: number;
  newValueAfterPurchase: number;
}

export interface PayableRecord {
  purchaseId: string;
  supplierName: string;
  supplierEntity?: string;
  supplySourceType?: SupplySourceType;
  phone?: string;
  date: string;
  productName: string;
  totalPurchaseAmount: number;
  creditInitial: number;
  amountAlreadyPaid: number;
  outstandingAmount: number;
  expectedPaymentDate?: string;
  status: 'Paid' | 'Partial' | 'Unpaid';
  daysUntilDue: number | null;
  isDueIn3Days: boolean;
  isOverdue: boolean;
  settlements: SettlementRecord[];
}

export interface ReceivableRecord {
  saleId: string;
  customerName: string;
  customerEntity?: string;
  phone?: string;
  date: string;
  productName: string;
  totalSalesAmount: number;
  creditInitial: number;
  amountAlreadyReceived: number;
  outstandingAmount: number;
  expectedCollectionDate?: string;
  status: 'Received' | 'Partial' | 'Unpaid';
  daysUntilDue: number | null;
  isDueIn3Days: boolean;
  isOverdue: boolean;
  settlements: SettlementRecord[];
}

export interface DailyTargetDayRow {
  date: string;
  isWorkingDay: boolean;
  holidayNameEn?: string;
  holidayNameBn?: string;
  baseTarget: number;
  adjustedTarget: number;
  actualGrossProfit: number;
  manualAdjustment: number;
  deficitOrSurplus: number;
  accumulatedDeficitAfter: number;
}

export interface DailyTargetSummary {
  monthKey: string;
  asOfDate: string;
  isHolidayToday: boolean;
  todayHolidayInfo?: HolidayInfo;
  monthlyFixedOperatingCosts: number;
  monthlyTargetProfit: number;
  totalMonthlyTargetPool: number;
  totalWorkingDays: number;
  remainingWorkingDaysIncludingToday: number;
  baseDailyTarget: number;
  todaysTarget: number;
  todaysActualGrossProfit: number;
  todaysManualAdjustment: number;
  todaysDiff: number; // positive = surplus, negative = deficit
  accumulatedDeficitBeforeToday: number;
  nextWorkingDayTarget: number;
  holidays: HolidayInfo[];
  dayRows: DailyTargetDayRow[];
}

export interface MonthSnapshot {
  monthKey: string;
  isArchived: boolean;
  openingBalances: AccountBalances;
  salesReceiptsByAccount: AccountBalances;
  arCollectionsByAccount: AccountBalances;
  purchasePaymentsByAccount: AccountBalances;
  apPaymentsByAccount: AccountBalances;
  expensePaymentsByAccount: AccountBalances;
  transfersNetByAccount: AccountBalances;
  adjustmentsByAccount: AccountBalances;
  closingBalances: AccountBalances;
  openingInventoryByProduct: Record<string, ProductStockState>;
  closingInventoryByProduct: Record<string, ProductStockState>;
  totalOpeningInventoryValue: number;
  totalClosingInventoryValue: number;
  totalClosingInventoryQty: number;
  sales: ComputedSale[];
  purchases: ComputedPurchase[];
  transfers: TransferRecord[];
  adjustments: BalanceAdjustment[];
  expensesInMonth: ExpenseRecord[]; // Expenses dated/paid or incurred in this month
  recognizedOperatingExpenses: number;
  recognizedExpensesBreakdown: Array<{
    expenseId: string;
    categoryId: string;
    categoryName: string;
    recognizedAmount: number;
    paidSoFar: number;
    unpaidAmount: number;
    isAdvancePortion: boolean;
    date: string;
  }>;
  prepaidRentCarriedForward: number;
  unpaidExpensesTotal: number;
  totalSales: number;
  totalPurchases: number;
  totalCOGS: number;
  grossProfit: number;
  arCollectionDiscounts: number;
  accrualNetProfit: number;
  operatingCashReceipts: number;
  operatingCashPayments: number;
  cashOperatingSurplus: number;
  dailyTarget: DailyTargetSummary;
}

export interface ComputedLedgerState {
  months: Record<string, MonthSnapshot>;
  orderedMonthKeys: string[];
  currentMonthKey: string;
  asOfDate: string;
  currentStockByProduct: Record<string, ProductStockState>;
  productMovements: Record<string, ProductMovementRow[]>;
  computedSalesById: Record<string, ComputedSale>;
  computedPurchasesById: Record<string, ComputedPurchase>;
  payables: PayableRecord[];
  receivables: ReceivableRecord[];
  payablesSummary: {
    totalOutstanding: number;
    dueIn3DaysCount: number;
    dueIn3DaysAmount: number;
    overdueCount: number;
    overdueAmount: number;
  };
  receivablesSummary: {
    totalOutstanding: number;
    dueIn3DaysCount: number;
    dueIn3DaysAmount: number;
    overdueCount: number;
    overdueAmount: number;
  };
  stockViolations: Array<{ saleId: string; productName: string; requested: number; available: number }>;
}

export function recomputeLedgerState(
  ledger: LedgerData,
  asOfDateOverride?: string
): ComputedLedgerState {
  const asOfDate = asOfDateOverride || getDhakaToday();
  const currentMonthKey = asOfDate.slice(0, 7);
  const enabledOtherMfsIds = ledger.profile.mfsAccounts
    .filter((m) => m.id !== 'bkash')
    .map((m) => m.id);

  // Determine earliest and latest month keys
  let startMonth = ledger.profile.initialMonthKey || ledger.openingBalances.monthKey || currentMonthKey;
  let endMonth = currentMonthKey;

  for (const s of ledger.sales) {
    const m = s.date.slice(0, 7);
    if (m < startMonth) startMonth = m;
    if (m > endMonth) endMonth = m;
  }
  for (const p of ledger.purchases) {
    const m = p.date.slice(0, 7);
    if (m < startMonth) startMonth = m;
    if (m > endMonth) endMonth = m;
  }
  for (const e of ledger.expenses) {
    const m = e.monthKey || e.date.slice(0, 7);
    if (m < startMonth) startMonth = m;
    if (m > endMonth) endMonth = m;
  }

  const orderedMonthKeys = monthsBetween(startMonth, endMonth);
  const productMap = new Map(ledger.products.map((p) => [p.id, p]));
  const savedSupplierSourceMap = new Map<string, SupplySourceType>();
  for (const sup of ledger.savedSuppliers || []) {
    const k = sup.name.trim().toLowerCase().replace(/\s+/g, ' ');
    if (k && (sup.sourceType === 'factory' || sup.sourceType === 'vendor')) {
      savedSupplierSourceMap.set(k, sup.sourceType);
    }
  }

  // Running inventory state
  const stock: Record<string, ProductStockState> = {};
  const productMovements: Record<string, ProductMovementRow[]> = {};
  for (const p of ledger.products) {
    stock[p.id] = { productId: p.id, quantity: 0, totalValue: 0, avgCost: 0 };
    productMovements[p.id] = [];
  }

  // Running cash/bank/MFS state initialized from openingBalances
  const zeroBalances = (): AccountBalances => {
    const otherMfs: Record<string, number> = {};
    for (const id of enabledOtherMfsIds) otherMfs[id] = 0;
    return { cash: 0, bank: 0, bkash: 0, otherMfs };
  };

  let runningBalances: AccountBalances = {
    cash: round2(ledger.openingBalances.cash || 0),
    bank: round2(ledger.openingBalances.bank || 0),
    bkash: round2(ledger.openingBalances.bkash || 0),
    otherMfs: Object.fromEntries(
      enabledOtherMfsIds.map((id) => [id, round2(ledger.openingBalances.otherMfs?.[id]?.amount || 0)])
    ),
  };

  const computedSalesById: Record<string, ComputedSale> = {};
  const computedPurchasesById: Record<string, ComputedPurchase> = {};
  const stockViolations: ComputedLedgerState['stockViolations'] = [];
  const months: Record<string, MonthSnapshot> = {};

  // Helper to determine expense recognition per month (supports Advance Rent spread across months)
  function getExpenseRecognizedInMonth(exp: ExpenseRecord, targetMonth: string): { amount: number; isAdvancePortion: boolean } {
    const baseMonth = exp.monthKey || exp.date.slice(0, 7);
    const monthsCovered = exp.isAdvanceRent && (exp.advanceMonths || 1) > 1 ? Math.floor(exp.advanceMonths || 1) : 1;
    if (monthsCovered === 1) {
      return { amount: baseMonth === targetMonth ? round2(exp.totalAmount) : 0, isAdvancePortion: false };
    }
    const coveredList = Array.from({ length: monthsCovered }, (_, idx) => addMonths(baseMonth, idx));
    const idx = coveredList.indexOf(targetMonth);
    if (idx === -1) return { amount: 0, isAdvancePortion: false };
    const perMonth = round2(exp.totalAmount / monthsCovered);
    if (idx === monthsCovered - 1) {
      const remainder = round2(exp.totalAmount - perMonth * (monthsCovered - 1));
      return { amount: remainder, isAdvancePortion: true };
    }
    return { amount: perMonth, isAdvancePortion: true };
  }

  function getPrepaidRentCarriedAfterMonth(targetMonth: string): number {
    let prepaid = 0;
    for (const exp of ledger.expenses) {
      if (!exp.isAdvanceRent || (exp.advanceMonths || 1) <= 1) continue;
      const incurredMonth = exp.date.slice(0, 7);
      if (incurredMonth > targetMonth) continue;
      const monthsCovered = Math.floor(exp.advanceMonths || 1);
      const baseMonth = exp.monthKey || incurredMonth;
      for (let idx = 0; idx < monthsCovered; idx++) {
        const m = addMonths(baseMonth, idx);
        if (m > targetMonth) {
          const perMonth = round2(exp.totalAmount / monthsCovered);
          const amt = idx === monthsCovered - 1 ? round2(exp.totalAmount - perMonth * (monthsCovered - 1)) : perMonth;
          prepaid = round2(prepaid + amt);
        }
      }
    }
    return round2(prepaid);
  }

  for (const monthKey of orderedMonthKeys) {
    // 1. Opening inventory for monthKey
    const monthOpeningItems = ledger.openingInventory.filter((item) => item.monthKey === monthKey);
    for (const item of monthOpeningItems) {
      if (!stock[item.productId]) {
        stock[item.productId] = { productId: item.productId, quantity: 0, totalValue: 0, avgCost: 0 };
        productMovements[item.productId] = [];
      }
      const st = stock[item.productId];
      const newQty = round2(st.quantity + item.quantity);
      const newVal = round2(st.totalValue + item.totalCost);
      const avgBefore = st.avgCost;
      const newAvg = newQty > 0 ? newVal / newQty : 0;
      st.quantity = newQty;
      st.totalValue = newVal;
      st.avgCost = newAvg;

      productMovements[item.productId].push({
        id: `open-${item.id}`,
        date: item.date,
        monthKey,
        type: 'opening',
        referenceId: item.id,
        partyName: 'Opening Balance',
        qtyAdded: item.quantity,
        qtyDeducted: 0,
        unitPrice: item.quantity > 0 ? item.totalCost / item.quantity : 0,
        totalAmount: item.totalCost,
        cogs: 0,
        grossProfit: 0,
        avgCostBefore: avgBefore,
        avgCostAfter: newAvg,
        closingQty: newQty,
        closingValue: newVal,
      });
    }

    const openingInventoryByProduct: Record<string, ProductStockState> = {};
    let totalOpeningInventoryValue = 0;
    for (const [pid, st] of Object.entries(stock)) {
      openingInventoryByProduct[pid] = { ...st };
      totalOpeningInventoryValue = round2(totalOpeningInventoryValue + st.totalValue);
    }

    // 2. Chronological inventory & transaction replay for monthKey
    type InvEvent =
      | { kind: 'purchase'; date: string; createdAt: string; tx: PurchaseTransaction }
      | { kind: 'sale'; date: string; createdAt: string; tx: SaleTransaction };

    const monthPurchasesRaw = ledger.purchases.filter((p) => p.date.slice(0, 7) === monthKey);
    const monthSalesRaw = ledger.sales.filter((s) => s.date.slice(0, 7) === monthKey);

    const events: InvEvent[] = [
      ...monthPurchasesRaw.map((tx) => ({ kind: 'purchase' as const, date: tx.date, createdAt: tx.createdAt, tx })),
      ...monthSalesRaw.map((tx) => ({ kind: 'sale' as const, date: tx.date, createdAt: tx.createdAt, tx })),
    ].sort((a, b) => {
      const dCmp = a.date.localeCompare(b.date);
      if (dCmp !== 0) return dCmp;
      const cCmp = a.createdAt.localeCompare(b.createdAt);
      if (cCmp !== 0) return cCmp;
      if (a.kind !== b.kind) return a.kind === 'purchase' ? -1 : 1;
      return 0;
    });

    const monthSalesComputed: ComputedSale[] = [];
    const monthPurchasesComputed: ComputedPurchase[] = [];
    let totalSales = 0;
    let totalPurchases = 0;
    let totalCOGS = 0;

    for (const ev of events) {
      if (ev.kind === 'purchase') {
        const p = ev.tx;
        if (!stock[p.productId]) {
          stock[p.productId] = { productId: p.productId, quantity: 0, totalValue: 0, avgCost: 0 };
          productMovements[p.productId] = [];
        }
        const st = stock[p.productId];
        const avgBefore = st.avgCost;
        const newQty = round2(st.quantity + p.quantity);
        const newVal = round2(st.totalValue + p.totalPrice);
        const newAvg = newQty > 0 ? newVal / newQty : 0;

        st.quantity = newQty;
        st.totalValue = newVal;
        st.avgCost = newAvg;

        const unitCost = p.quantity > 0 ? p.totalPrice / p.quantity : 0;
        const comp: ComputedPurchase = {
          ...p,
          unitCost,
          newQtyAfterPurchase: newQty,
          newAvgCostAfterPurchase: newAvg,
          newValueAfterPurchase: newVal,
        };
        computedPurchasesById[p.id] = comp;
        monthPurchasesComputed.push(comp);
        totalPurchases = round2(totalPurchases + p.totalPrice);

        const supKey = p.supplierName.trim().toLowerCase().replace(/\s+/g, ' ');
        const resolvedSourceType: SupplySourceType =
          p.supplySourceType || savedSupplierSourceMap.get(supKey) || 'vendor';
        productMovements[p.productId].push({
          id: `pur-${p.id}`,
          date: p.date,
          monthKey,
          type: 'purchase',
          referenceId: p.id,
          partyName: p.supplierName,
          supplySourceType: resolvedSourceType,
          qtyAdded: p.quantity,
          qtyDeducted: 0,
          unitPrice: unitCost,
          totalAmount: p.totalPrice,
          cogs: 0,
          grossProfit: 0,
          avgCostBefore: avgBefore,
          avgCostAfter: newAvg,
          closingQty: newQty,
          closingValue: newVal,
        });
      } else {
        const s = ev.tx;
        if (!stock[s.productId]) {
          stock[s.productId] = { productId: s.productId, quantity: 0, totalValue: 0, avgCost: 0 };
          productMovements[s.productId] = [];
        }
        const st = stock[s.productId];
        if (s.quantity > st.quantity + 0.0001) {
          stockViolations.push({
            saleId: s.id,
            productName: productMap.get(s.productId)?.name || s.productId,
            requested: s.quantity,
            available: st.quantity,
          });
        }

        const avgBefore = st.avgCost;
        const cogs = round2(s.quantity * avgBefore);
        const newQty = round2(Math.max(0, st.quantity - s.quantity));
        const newVal = newQty === 0 ? 0 : round2(Math.max(0, st.totalValue - cogs));
        const newAvg = newQty > 0 ? newVal / newQty : 0;

        st.quantity = newQty;
        st.totalValue = newVal;
        st.avgCost = newAvg;

        const unitPrice = s.quantity > 0 ? s.totalPrice / s.quantity : 0;
        const grossProfit = round2(s.totalPrice - cogs);
        const grossProfitPerUnit = s.quantity > 0 ? grossProfit / s.quantity : 0;
        const grossMarginPct = s.totalPrice > 0 ? (grossProfit / s.totalPrice) * 100 : 0;
        const contribution =
          typeof s.variableCost === 'number' && s.variableCost > 0
            ? round2(grossProfit - s.variableCost)
            : null;

        const comp: ComputedSale = {
          ...s,
          unitPrice,
          avgCostBeforeSale: avgBefore,
          cogs,
          grossProfit,
          grossProfitPerUnit,
          grossMarginPct,
          remainingQtyAfterSale: newQty,
          remainingValueAfterSale: newVal,
          contribution,
        };
        computedSalesById[s.id] = comp;
        monthSalesComputed.push(comp);
        totalSales = round2(totalSales + s.totalPrice);
        totalCOGS = round2(totalCOGS + cogs);

        productMovements[s.productId].push({
          id: `sal-${s.id}`,
          date: s.date,
          monthKey,
          type: 'sale',
          referenceId: s.id,
          partyName: s.customerName,
          qtyAdded: 0,
          qtyDeducted: s.quantity,
          unitPrice,
          totalAmount: s.totalPrice,
          cogs,
          grossProfit,
          avgCostBefore: avgBefore,
          avgCostAfter: newAvg,
          closingQty: newQty,
          closingValue: newVal,
        });
      }
    }

    const closingInventoryByProduct: Record<string, ProductStockState> = {};
    let totalClosingInventoryValue = 0;
    let totalClosingInventoryQty = 0;
    for (const [pid, st] of Object.entries(stock)) {
      closingInventoryByProduct[pid] = { ...st };
      totalClosingInventoryValue = round2(totalClosingInventoryValue + st.totalValue);
      totalClosingInventoryQty = round2(totalClosingInventoryQty + st.quantity);
    }

    // 3. Cash, Bank & MFS Movements for monthKey
    const monthOpeningBalances = cloneAccountBalances(runningBalances);
    const salesReceiptsByAccount = zeroBalances();
    const arCollectionsByAccount = zeroBalances();
    const purchasePaymentsByAccount = zeroBalances();
    const apPaymentsByAccount = zeroBalances();
    const expensePaymentsByAccount = zeroBalances();
    const transfersNetByAccount = zeroBalances();
    const adjustmentsByAccount = zeroBalances();

    const applyPayment = (target: AccountBalances, p: PaymentAllocation, sign: 1 | -1) => {
      if (p.cash) addToAccount(target, 'cash', sign * p.cash);
      if (p.bank) addToAccount(target, 'bank', sign * p.bank);
      if (p.bkash) addToAccount(target, 'bkash', sign * p.bkash);
      for (const id of enabledOtherMfsIds) {
        const amt = p.otherMfs?.[id] || 0;
        if (amt) addToAccount(target, id, sign * amt);
      }
    };

    for (const s of monthSalesRaw) {
      applyPayment(salesReceiptsByAccount, s.payments, 1);
    }
    for (const p of monthPurchasesRaw) {
      applyPayment(purchasePaymentsByAccount, p.payments, 1);
    }

    const monthSettlements = ledger.settlements.filter((st) => st.date.slice(0, 7) === monthKey);
    for (const st of monthSettlements) {
      if (st.kind === 'ar') {
        addToAccount(arCollectionsByAccount, st.accountId, st.amount);
      } else if (st.kind === 'ap') {
        addToAccount(apPaymentsByAccount, st.accountId, st.amount);
      } else if (st.kind === 'expense') {
        addToAccount(expensePaymentsByAccount, st.accountId, st.amount);
      }
    }

    const expensesPaidInMonth = ledger.expenses.filter((e) => e.date.slice(0, 7) === monthKey);
    for (const exp of expensesPaidInMonth) {
      applyPayment(expensePaymentsByAccount, exp.payments, 1);
    }

    const monthTransfers = ledger.transfers.filter((tr) => tr.date.slice(0, 7) === monthKey);
    for (const tr of monthTransfers) {
      addToAccount(transfersNetByAccount, tr.fromAccount, -tr.amount);
      addToAccount(transfersNetByAccount, tr.toAccount, tr.amount);
    }

    const monthAdjustments = ledger.balanceAdjustments.filter((adj) => adj.date.slice(0, 7) === monthKey);
    for (const adj of monthAdjustments) {
      addToAccount(adjustmentsByAccount, adj.account, adj.amount);
    }

    // Compute closing balances for monthKey
    const monthClosingBalances = cloneAccountBalances(monthOpeningBalances);
    const allAccountKeys = ['cash', 'bank', 'bkash', ...enabledOtherMfsIds];
    for (const acc of allAccountKeys) {
      const delta =
        getAccountBalance(salesReceiptsByAccount, acc) +
        getAccountBalance(arCollectionsByAccount, acc) -
        getAccountBalance(purchasePaymentsByAccount, acc) -
        getAccountBalance(apPaymentsByAccount, acc) -
        getAccountBalance(expensePaymentsByAccount, acc) +
        getAccountBalance(transfersNetByAccount, acc) +
        getAccountBalance(adjustmentsByAccount, acc);
      addToAccount(monthClosingBalances, acc, delta);
    }
    runningBalances = cloneAccountBalances(monthClosingBalances);

    // 4. Operating Expenses & Profit Info
    let recognizedOperatingExpenses = 0;
    const recognizedExpensesBreakdown: MonthSnapshot['recognizedExpensesBreakdown'] = [];
    for (const exp of ledger.expenses) {
      const rec = getExpenseRecognizedInMonth(exp, monthKey);
      if (rec.amount > 0) {
        recognizedOperatingExpenses = round2(recognizedOperatingExpenses + rec.amount);
        const directPaid = sumPaymentCashMethods(exp.payments, enabledOtherMfsIds);
        const settledLater = ledger.settlements
          .filter((st) => st.kind === 'expense' && st.referenceId === exp.id)
          .reduce((acc, st) => acc + st.amount, 0);
        const paidSoFar = round2(directPaid + settledLater);
        const unpaidAmount = round2(Math.max(0, exp.totalAmount - paidSoFar));
        recognizedExpensesBreakdown.push({
          expenseId: exp.id,
          categoryId: exp.categoryId,
          categoryName: exp.categoryName,
          recognizedAmount: rec.amount,
          paidSoFar,
          unpaidAmount,
          isAdvancePortion: rec.isAdvancePortion,
          date: exp.date,
        });
      }
    }

    const expensesInMonth = ledger.expenses.filter(
      (e) => (e.monthKey || e.date.slice(0, 7)) === monthKey
    );
    const unpaidExpensesTotal = round2(
      expensesInMonth.reduce((sum, exp) => {
        const directPaid = sumPaymentCashMethods(exp.payments, enabledOtherMfsIds);
        const settledLater = ledger.settlements
          .filter((st) => st.kind === 'expense' && st.referenceId === exp.id)
          .reduce((acc, st) => acc + st.amount, 0);
        return sum + Math.max(0, exp.totalAmount - directPaid - settledLater);
      }, 0)
    );

    const arCollectionDiscounts = round2(
      monthSettlements
        .filter((st) => st.kind === 'ar')
        .reduce((sum, st) => sum + (Number.isFinite(st.discount) && (st.discount || 0) > 0 ? st.discount! : 0), 0)
    );
    const grossProfit = round2(totalSales - totalCOGS);
    const accrualNetProfit = round2(grossProfit - recognizedOperatingExpenses - arCollectionDiscounts);

    const operatingCashReceipts = round2(
      sumAllAccountBalances(salesReceiptsByAccount, enabledOtherMfsIds) +
        sumAllAccountBalances(arCollectionsByAccount, enabledOtherMfsIds)
    );
    const operatingCashPayments = round2(
      sumAllAccountBalances(purchasePaymentsByAccount, enabledOtherMfsIds) +
        sumAllAccountBalances(apPaymentsByAccount, enabledOtherMfsIds) +
        sumAllAccountBalances(expensePaymentsByAccount, enabledOtherMfsIds)
    );
    const cashOperatingSurplus = round2(operatingCashReceipts - operatingCashPayments);

    // 5. Daily Profit Target calculation for monthKey
    const dailyTarget = computeDailyTargetForMonth({
      monthKey,
      asOfDate,
      monthlyFixedOperatingCosts: recognizedOperatingExpenses,
      monthlyTargetProfit: ledger.profile.monthlyTargetProfit || 0,
      monthSales: monthSalesComputed,
      manualAdjustments: ledger.dailyTargetAdjustments,
      customHolidays: ledger.profile.customHolidays,
      removedDefaultHolidays: ledger.profile.removedDefaultHolidays,
    });

    // Check archive status (>12 months old relative to currentMonthKey)
    const [cy, cm] = currentMonthKey.split('-').map(Number);
    const [my, mm] = monthKey.split('-').map(Number);
    const monthsOld = (cy * 12 + cm) - (my * 12 + mm);

    months[monthKey] = {
      monthKey,
      isArchived: monthsOld >= 12,
      openingBalances: monthOpeningBalances,
      salesReceiptsByAccount,
      arCollectionsByAccount,
      purchasePaymentsByAccount,
      apPaymentsByAccount,
      expensePaymentsByAccount,
      transfersNetByAccount,
      adjustmentsByAccount,
      closingBalances: monthClosingBalances,
      openingInventoryByProduct,
      closingInventoryByProduct,
      totalOpeningInventoryValue,
      totalClosingInventoryValue,
      totalClosingInventoryQty,
      sales: monthSalesComputed,
      purchases: monthPurchasesComputed,
      transfers: monthTransfers,
      adjustments: monthAdjustments,
      expensesInMonth,
      recognizedOperatingExpenses,
      recognizedExpensesBreakdown,
      prepaidRentCarriedForward: getPrepaidRentCarriedAfterMonth(monthKey),
      unpaidExpensesTotal,
      totalSales,
      totalPurchases,
      totalCOGS,
      grossProfit,
      arCollectionDiscounts,
      accrualNetProfit,
      operatingCashReceipts,
      operatingCashPayments,
      cashOperatingSurplus,
      dailyTarget,
    };
  }

  // 6. Compute Accounts Payable & Accounts Receivable
  const payables: PayableRecord[] = [];
  let apTotalOutstanding = 0;
  let apDue3Count = 0;
  let apDue3Amt = 0;
  let apOverdueCount = 0;
  let apOverdueAmt = 0;

  for (const p of ledger.purchases) {
    if ((p.payments.credit || 0) <= 0) continue;
    const settlements = ledger.settlements
      .filter((st) => st.kind === 'ap' && st.referenceId === p.id)
      .sort((a, b) => a.date.localeCompare(b.date));
    const settledAmt = settlements.reduce((acc, st) => acc + st.amount, 0);
    const paidAtPurchase = sumPaymentCashMethods(p.payments, enabledOtherMfsIds);
    const amountAlreadyPaid = round2(paidAtPurchase + settledAmt);
    const outstandingAmount = round2(Math.max(0, (p.payments.credit || 0) - settledAmt));
    const status: PayableRecord['status'] =
      outstandingAmount <= 0.005 ? 'Paid' : settledAmt > 0 ? 'Partial' : 'Unpaid';

    let daysUntilDue: number | null = null;
    let isDueIn3Days = false;
    let isOverdue = false;
    if (p.expectedPaymentDate && outstandingAmount > 0.005) {
      daysUntilDue = daysBetween(asOfDate, p.expectedPaymentDate);
      isDueIn3Days = daysUntilDue >= 0 && daysUntilDue <= 3;
      isOverdue = daysUntilDue < 0;
    }

    if (outstandingAmount > 0.005) {
      apTotalOutstanding = round2(apTotalOutstanding + outstandingAmount);
      if (isDueIn3Days) {
        apDue3Count++;
        apDue3Amt = round2(apDue3Amt + outstandingAmount);
      }
      if (isOverdue) {
        apOverdueCount++;
        apOverdueAmt = round2(apOverdueAmt + outstandingAmount);
      }
    }

    const supKey = p.supplierName.trim().toLowerCase().replace(/\s+/g, ' ');
    const resolvedSourceType: SupplySourceType =
      p.supplySourceType || savedSupplierSourceMap.get(supKey) || 'vendor';

    payables.push({
      purchaseId: p.id,
      supplierName: p.supplierName,
      supplierEntity: p.supplierEntity,
      supplySourceType: resolvedSourceType,
      phone: p.phone,
      date: p.date,
      productName: productMap.get(p.productId)?.name || 'Item',
      totalPurchaseAmount: p.totalPrice,
      creditInitial: p.payments.credit,
      amountAlreadyPaid,
      outstandingAmount,
      expectedPaymentDate: p.expectedPaymentDate,
      status,
      daysUntilDue,
      isDueIn3Days,
      isOverdue,
      settlements,
    });
  }

  const receivables: ReceivableRecord[] = [];
  let arTotalOutstanding = 0;
  let arDue3Count = 0;
  let arDue3Amt = 0;
  let arOverdueCount = 0;
  let arOverdueAmt = 0;

  for (const s of ledger.sales) {
    if ((s.payments.credit || 0) <= 0) continue;
    const settlements = ledger.settlements
      .filter((st) => st.kind === 'ar' && st.referenceId === s.id)
      .sort((a, b) => a.date.localeCompare(b.date));
    const settledAmt = settlements.reduce((acc, st) => acc + st.amount + (st.discount || 0), 0);
    const receivedAtSale = round2(s.totalPrice - s.payments.credit);
    const amountAlreadyReceived = round2(receivedAtSale + settledAmt);
    const outstandingAmount = round2(Math.max(0, s.totalPrice - amountAlreadyReceived));
    const status: ReceivableRecord['status'] =
      outstandingAmount <= 0.005 ? 'Received' : settledAmt > 0.005 ? 'Partial' : 'Unpaid';

    let daysUntilDue: number | null = null;
    let isDueIn3Days = false;
    let isOverdue = false;
    if (s.expectedCollectionDate && outstandingAmount > 0.005) {
      daysUntilDue = daysBetween(asOfDate, s.expectedCollectionDate);
      isDueIn3Days = daysUntilDue >= 0 && daysUntilDue <= 3;
      isOverdue = daysUntilDue < 0;
    }

    if (outstandingAmount > 0.005) {
      arTotalOutstanding = round2(arTotalOutstanding + outstandingAmount);
      if (isDueIn3Days) {
        arDue3Count++;
        arDue3Amt = round2(arDue3Amt + outstandingAmount);
      }
      if (isOverdue) {
        arOverdueCount++;
        arOverdueAmt = round2(arOverdueAmt + outstandingAmount);
      }
    }

    receivables.push({
      saleId: s.id,
      customerName: s.customerName,
      customerEntity: s.customerEntity,
      phone: s.phone,
      date: s.date,
      productName: productMap.get(s.productId)?.name || 'Item',
      totalSalesAmount: s.totalPrice,
      creditInitial: s.payments.credit,
      amountAlreadyReceived,
      outstandingAmount,
      expectedCollectionDate: s.expectedCollectionDate,
      status,
      daysUntilDue,
      isDueIn3Days,
      isOverdue,
      settlements,
    });
  }

  return {
    months,
    orderedMonthKeys,
    currentMonthKey,
    asOfDate,
    currentStockByProduct: stock,
    productMovements,
    computedSalesById,
    computedPurchasesById,
    payables: payables.sort((a, b) => b.date.localeCompare(a.date)),
    receivables: receivables.sort((a, b) => b.date.localeCompare(a.date)),
    payablesSummary: {
      totalOutstanding: apTotalOutstanding,
      dueIn3DaysCount: apDue3Count,
      dueIn3DaysAmount: apDue3Amt,
      overdueCount: apOverdueCount,
      overdueAmount: apOverdueAmt,
    },
    receivablesSummary: {
      totalOutstanding: arTotalOutstanding,
      dueIn3DaysCount: arDue3Count,
      dueIn3DaysAmount: arDue3Amt,
      overdueCount: arOverdueCount,
      overdueAmount: arOverdueAmt,
    },
    stockViolations,
  };
}

export function computeDailyTargetForMonth(params: {
  monthKey: string;
  asOfDate: string;
  monthlyFixedOperatingCosts: number;
  monthlyTargetProfit?: number;
  monthSales: ComputedSale[];
  manualAdjustments: Array<{ date: string; amount: number }>;
  customHolidays: Record<string, string[]>;
  removedDefaultHolidays: Record<string, string[]>;
}): DailyTargetSummary {
  const {
    monthKey,
    asOfDate,
    monthlyFixedOperatingCosts,
    monthlyTargetProfit = 0,
    monthSales,
    manualAdjustments,
    customHolidays,
    removedDefaultHolidays,
  } = params;

  const safeTargetProfit = round2(
    Number.isFinite(monthlyTargetProfit) && monthlyTargetProfit > 0 ? monthlyTargetProfit : 0
  );
  const totalMonthlyTargetPool = round2(monthlyFixedOperatingCosts + safeTargetProfit);

  const daysCount = getDaysInMonth(monthKey);
  const [y, m] = monthKey.split('-').map(Number);
  const holidaysMap = getEffectiveMonthHolidays(monthKey, customHolidays, removedDefaultHolidays);

  const allDates: string[] = [];
  const workingDates: string[] = [];
  for (let d = 1; d <= daysCount; d++) {
    const iso = formatDateISO(y, m, d);
    allDates.push(iso);
    if (!holidaysMap.has(iso)) {
      workingDates.push(iso);
    }
  }

  const totalWorkingDays = workingDates.length;
  const baseDailyTarget = totalWorkingDays > 0 ? round2(totalMonthlyTargetPool / totalWorkingDays) : 0;

  // Map daily gross profit & manual adjustments
  const gpByDate = new Map<string, number>();
  for (const s of monthSales) {
    gpByDate.set(s.date, round2((gpByDate.get(s.date) || 0) + s.grossProfit));
  }
  const adjByDate = new Map<string, number>();
  for (const adj of manualAdjustments) {
    if (adj.date.startsWith(monthKey)) {
      adjByDate.set(adj.date, round2((adjByDate.get(adj.date) || 0) + adj.amount));
    }
  }

  // Determine target evaluation date within this month
  const asOfMonth = asOfDate.slice(0, 7);
  const evalDate =
    asOfMonth === monthKey
      ? asOfDate
      : asOfMonth > monthKey
      ? allDates[allDates.length - 1]
      : allDates[0];

  let accumulatedDeficit = 0;
  let todaysTarget = 0;
  let todaysActualGrossProfit = round2((gpByDate.get(evalDate) || 0) + (adjByDate.get(evalDate) || 0));
  let todaysManualAdjustment = adjByDate.get(evalDate) || 0;
  let todaysDiff = 0;
  let accumulatedDeficitBeforeToday = 0;
  let remainingWorkingDaysIncludingToday = workingDates.filter((d) => d >= evalDate).length;
  const dayRows: DailyTargetDayRow[] = [];

  for (const iso of allDates) {
    const holiday = holidaysMap.get(iso);
    const isWorkingDay = !holiday;
    const salesGp = gpByDate.get(iso) || 0;
    const manAdj = adjByDate.get(iso) || 0;
    const actualGp = round2(salesGp + manAdj);

    if (!isWorkingDay) {
      dayRows.push({
        date: iso,
        isWorkingDay: false,
        holidayNameEn: holiday?.nameEn,
        holidayNameBn: holiday?.nameBn,
        baseTarget: 0,
        adjustedTarget: 0,
        actualGrossProfit: actualGp,
        manualAdjustment: manAdj,
        deficitOrSurplus: actualGp,
        accumulatedDeficitAfter: accumulatedDeficit,
      });
      continue;
    }

    const remWorking = workingDates.filter((d) => d >= iso).length;
    const adjustedTarget =
      remWorking > 0 ? round2(baseDailyTarget + accumulatedDeficit / remWorking) : baseDailyTarget;

    if (iso === evalDate) {
      accumulatedDeficitBeforeToday = accumulatedDeficit;
      todaysTarget = adjustedTarget;
      todaysActualGrossProfit = actualGp;
      todaysManualAdjustment = manAdj;
      todaysDiff = round2(actualGp - adjustedTarget);
    }

    // Conservative update: deficit carries forward, surplus above base pays down prior deficit,
    // never lowers accumulatedDeficit below 0 (never reduces base target for future days).
    const nextDeficit = round2(Math.max(0, accumulatedDeficit - (actualGp - baseDailyTarget)));

    dayRows.push({
      date: iso,
      isWorkingDay: true,
      baseTarget: baseDailyTarget,
      adjustedTarget,
      actualGrossProfit: actualGp,
      manualAdjustment: manAdj,
      deficitOrSurplus: round2(actualGp - adjustedTarget),
      accumulatedDeficitAfter: nextDeficit,
    });

    if (iso < evalDate) {
      accumulatedDeficit = nextDeficit;
    }
  }

  // If evalDate is a working day, compute next working day's projected target using today's current actual
  const evalRow = dayRows.find((r) => r.date === evalDate);
  const deficitAfterEval = evalRow ? evalRow.accumulatedDeficitAfter : accumulatedDeficit;
  const remAfterEval = workingDates.filter((d) => d > evalDate).length;
  const nextWorkingDayTarget =
    remAfterEval > 0 ? round2(baseDailyTarget + deficitAfterEval / remAfterEval) : baseDailyTarget;

  const todayHolidayInfo = holidaysMap.get(evalDate);

  return {
    monthKey,
    asOfDate: evalDate,
    isHolidayToday: !!todayHolidayInfo,
    todayHolidayInfo,
    monthlyFixedOperatingCosts: round2(monthlyFixedOperatingCosts),
    monthlyTargetProfit: safeTargetProfit,
    totalMonthlyTargetPool,
    totalWorkingDays,
    remainingWorkingDaysIncludingToday,
    baseDailyTarget,
    todaysTarget,
    todaysActualGrossProfit,
    todaysManualAdjustment,
    todaysDiff,
    accumulatedDeficitBeforeToday,
    nextWorkingDayTarget,
    holidays: Array.from(holidaysMap.values()),
    dayRows,
  };
}

export interface SaleDraftTargetCascadeRow {
  hasPriceEntry: boolean;
  rowGrossProfit: number;
  cumulativeGpAfterRow: number;
  remainingBeforeRow: number;
  remainingAfterRow: number;
  surplusAfterRow: number;
}

export interface SaleDraftDailyTargetCascade {
  targetForDate: number;
  isHoliday: boolean;
  savedGpOnDate: number;
  rows: SaleDraftTargetCascadeRow[];
}

/**
 * Computes per-row cumulative Daily Profit Target status for Sales Entry:
 *  - Starts with saved Gross Profit already earned on `saleDate` (excluding any rows being edited).
 *  - If no sales occurred on `saleDate`, `savedGpOnDate` is 0 (daily target is NOT reduced).
 *  - For each draft product row with an entered selling price (`hasPriceEntry`), adds its GP
 *    cumulatively so subsequent rows see the reduced remaining GP (or surplus).
 *  - Rows without an entered selling price do NOT alter the running GP or reduce the target.
 */
export function computeSaleDraftDailyTargetCascade(params: {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  saleDate: string;
  excludeSaleIds?: string[];
  lines: Array<{ hasPriceEntry: boolean; grossProfit: number }>;
}): SaleDraftDailyTargetCascade {
  const { ledger, ledgerState, saleDate, excludeSaleIds, lines } = params;
  const monthKey = saleDate.slice(0, 7);
  const monthSnap = ledgerState.months[monthKey];

  let summary: DailyTargetSummary;
  if (monthSnap) {
    summary = monthSnap.dailyTarget;
  } else {
    summary = computeDailyTargetForMonth({
      monthKey,
      asOfDate: saleDate,
      monthlyFixedOperatingCosts: 0,
      monthlyTargetProfit: ledger.profile.monthlyTargetProfit || 0,
      monthSales: [],
      manualAdjustments: ledger.dailyTargetAdjustments,
      customHolidays: ledger.profile.customHolidays,
      removedDefaultHolidays: ledger.profile.removedDefaultHolidays,
    });
  }

  const dayRow = summary.dayRows.find((r) => r.date === saleDate);
  const targetForDate = round2(dayRow ? dayRow.adjustedTarget : summary.todaysTarget);
  const isHoliday = dayRow ? !dayRow.isWorkingDay : false;

  const excludeSet = new Set(excludeSaleIds || []);
  let savedGpOnDate = 0;
  for (const s of ledger.sales) {
    if (s.date !== saleDate || excludeSet.has(s.id)) continue;
    const comp = ledgerState.computedSalesById[s.id];
    if (comp) {
      savedGpOnDate = round2(savedGpOnDate + comp.grossProfit);
    }
  }

  let runningGp = savedGpOnDate;
  const rows: SaleDraftTargetCascadeRow[] = lines.map((line) => {
    const remainingBeforeRow = round2(targetForDate - runningGp);
    const effectiveRowGp = line.hasPriceEntry && Number.isFinite(line.grossProfit) ? round2(line.grossProfit) : 0;
    if (line.hasPriceEntry) {
      runningGp = round2(runningGp + effectiveRowGp);
    }
    const diff = round2(targetForDate - runningGp);
    return {
      hasPriceEntry: line.hasPriceEntry,
      rowGrossProfit: effectiveRowGp,
      cumulativeGpAfterRow: runningGp,
      remainingBeforeRow,
      remainingAfterRow: diff > 0.005 ? diff : 0,
      surplusAfterRow: diff <= 0.005 ? round2(-diff) : 0,
    };
  });

  return {
    targetForDate,
    isHoliday,
    savedGpOnDate,
    rows,
  };
}

/**
 * Helper to validate whether a sale quantity can be fulfilled given current ledger state.
 * Pass excludeSaleId when editing an existing sale.
 */
export function validateSaleStock(
  ledger: LedgerData,
  productId: string,
  saleDate: string,
  requestedQty: number,
  excludeSaleId?: string
): { valid: boolean; availableQty: number; currentAvgCost: number } {
  const filtered: LedgerData = excludeSaleId
    ? { ...ledger, sales: ledger.sales.filter((s) => s.id !== excludeSaleId) }
    : ledger;

  // Replay up to saleDate (inclusive of opening & purchases on/before saleDate, minus sales on/before saleDate)
  const tempLedger: LedgerData = {
    ...filtered,
    sales: filtered.sales.filter((s) => s.date <= saleDate),
    purchases: filtered.purchases.filter((p) => p.date <= saleDate),
    openingInventory: filtered.openingInventory.filter((o) => o.date <= saleDate || o.monthKey <= saleDate.slice(0, 7)),
  };

  const state = recomputeLedgerState(tempLedger, saleDate);
  const st = state.currentStockByProduct[productId] || {
    productId,
    quantity: 0,
    totalValue: 0,
    avgCost: 0,
  };

  return {
    valid: requestedQty <= st.quantity + 0.0001,
    availableQty: round2(st.quantity),
    currentAvgCost: st.avgCost,
  };
}

/**
 * Computes stock availability and moving-average cost for every product as of `saleDate`
 * in a single ledger pass. Pass `excludeSaleId` when editing an existing sale.
 */
export function getSaleAvailabilityMap(
  ledger: LedgerData,
  saleDate: string,
  excludeSaleId?: string | string[]
): Record<string, { availableQty: number; currentAvgCost: number }> {
  const excludeSet = Array.isArray(excludeSaleId)
    ? new Set(excludeSaleId.filter(Boolean))
    : excludeSaleId
    ? new Set([excludeSaleId])
    : null;
  const filtered: LedgerData =
    excludeSet && excludeSet.size > 0
      ? { ...ledger, sales: ledger.sales.filter((s) => !excludeSet.has(s.id)) }
      : ledger;

  const tempLedger: LedgerData = {
    ...filtered,
    sales: filtered.sales.filter((s) => s.date <= saleDate),
    purchases: filtered.purchases.filter((p) => p.date <= saleDate),
    openingInventory: filtered.openingInventory.filter(
      (o) => o.date <= saleDate || o.monthKey <= saleDate.slice(0, 7)
    ),
  };

  const state = recomputeLedgerState(tempLedger, saleDate);
  const map: Record<string, { availableQty: number; currentAvgCost: number }> = {};
  for (const prod of ledger.products) {
    const st = state.currentStockByProduct[prod.id];
    map[prod.id] = {
      availableQty: round2(st?.quantity ?? 0),
      currentAvgCost: st?.avgCost ?? 0,
    };
  }
  return map;
}

/**
 * Returns only products that have positive (> 0) stock available for sale on `saleDate`.
 * Keeps `includeProductIds` (e.g. when editing an existing sale) if supplied.
 */
export function getSellableProducts(
  ledger: LedgerData,
  saleDate: string,
  excludeSaleId?: string | string[],
  includeProductIds: string[] = []
): Product[] {
  const avail = getSaleAvailabilityMap(ledger, saleDate, excludeSaleId);
  const includeSet = new Set(includeProductIds.filter(Boolean));
  return ledger.products.filter(
    (p) => (avail[p.id]?.availableQty ?? 0) > 0.0001 || includeSet.has(p.id)
  );
}

/**
 * Returns all products whose current available inventory is 0 (or <= 0.0001)
 * so Purchase Entry can highlight them in a restock reminder.
 */
export function getOutOfStockProducts(
  ledger: LedgerData,
  ledgerState: ComputedLedgerState,
  dismissedIds: string[] = ledger.profile.dismissedOutOfStockIds || []
): Product[] {
  const dismissedSet = new Set(dismissedIds);
  return ledger.products.filter(
    (p) =>
      !dismissedSet.has(p.id) &&
      (ledgerState.currentStockByProduct[p.id]?.quantity ?? 0) <= 0.0001
  );
}

/**
 * Grouped Accounts Payable / Accounts Receivable record combining all credit transactions
 * for the same customer or supplier on the same transaction date across products.
 */
export interface GroupedCreditRecord {
  id: string;
  kind: 'ap' | 'ar';
  partyName: string;
  entityName?: string;
  phone?: string;
  date: string;
  productNames: string[];
  productSummary: string;
  itemIds: string[];
  totalAmount: number;
  creditInitial: number;
  settledLater: number;
  amountAlreadySettled: number;
  outstandingAmount: number;
  dueDate?: string;
  status: 'Unpaid' | 'Partial' | 'Paid' | 'Received';
  daysUntilDue: number | null;
  isDueIn3Days: boolean;
  isOverdue: boolean;
  settlements: SettlementRecord[];
  items: Array<{
    id: string;
    productName: string;
    totalAmount: number;
    creditInitial: number;
    settledLater: number;
    outstandingAmount: number;
    dueDate?: string;
  }>;
}

interface NormalizedCreditItem {
  id: string;
  kind: 'ap' | 'ar';
  partyName: string;
  entityName?: string;
  phone?: string;
  date: string;
  productName: string;
  totalAmount: number;
  creditInitial: number;
  amountAlreadySettled: number;
  outstandingAmount: number;
  dueDate?: string;
  daysUntilDue: number | null;
  isDueIn3Days: boolean;
  isOverdue: boolean;
  settlements: SettlementRecord[];
}

function groupNormalizedCreditRecords(items: NormalizedCreditItem[]): GroupedCreditRecord[] {
  const buckets = new Map<string, NormalizedCreditItem[]>();
  for (const item of items) {
    const normParty = item.partyName.trim().toLowerCase();
    const key = `${item.kind}::${normParty}::${item.date}`;
    const list = buckets.get(key);
    if (list) {
      list.push(item);
    } else {
      buckets.set(key, [item]);
    }
  }

  const grouped: GroupedCreditRecord[] = [];
  for (const [key, list] of buckets.entries()) {
    const first = list[0];
    let entityName: string | undefined;
    let phone: string | undefined;
    const productNames: string[] = [];
    const seenProducts = new Set<string>();
    const itemIds: string[] = [];
    const allSettlements: SettlementRecord[] = [];

    let totalAmount = 0;
    let creditInitial = 0;
    let settledLater = 0;
    let amountAlreadySettled = 0;
    let outstandingAmount = 0;

    const groupItems: GroupedCreditRecord['items'] = [];
    const openDueDates: Array<{ dueDate: string; daysUntilDue: number | null }> = [];
    const allDueDates: string[] = [];

    let anyOpenOverdue = false;
    let anyOpenDue3 = false;

    for (const it of list) {
      if (!entityName && it.entityName) entityName = it.entityName;
      if (!phone && it.phone) phone = it.phone;
      if (it.productName && !seenProducts.has(it.productName)) {
        seenProducts.add(it.productName);
        productNames.push(it.productName);
      }
      itemIds.push(it.id);

      const itSettledLater = round2(it.settlements.reduce((s, st) => s + st.amount + (st.discount || 0), 0));
      totalAmount = round2(totalAmount + it.totalAmount);
      creditInitial = round2(creditInitial + it.creditInitial);
      settledLater = round2(settledLater + itSettledLater);
      amountAlreadySettled = round2(amountAlreadySettled + it.amountAlreadySettled);
      outstandingAmount = round2(outstandingAmount + it.outstandingAmount);
      allSettlements.push(...it.settlements);

      if (it.dueDate) {
        allDueDates.push(it.dueDate);
        if (it.outstandingAmount > 0.005) {
          openDueDates.push({ dueDate: it.dueDate, daysUntilDue: it.daysUntilDue });
        }
      }
      if (it.outstandingAmount > 0.005) {
        if (it.isOverdue) anyOpenOverdue = true;
        if (it.isDueIn3Days) anyOpenDue3 = true;
      }

      groupItems.push({
        id: it.id,
        productName: it.productName,
        totalAmount: it.totalAmount,
        creditInitial: it.creditInitial,
        settledLater: itSettledLater,
        outstandingAmount: it.outstandingAmount,
        dueDate: it.dueDate,
      });
    }

    openDueDates.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    allDueDates.sort((a, b) => a.localeCompare(b));
    const dueDate = openDueDates[0]?.dueDate ?? allDueDates[0];
    const daysUntilDue = openDueDates[0]?.daysUntilDue ?? null;
    const isOverdue = outstandingAmount > 0.005 && anyOpenOverdue;
    const isDueIn3Days = outstandingAmount > 0.005 && !isOverdue && anyOpenDue3;
    const settledLabel: GroupedCreditRecord['status'] = first.kind === 'ap' ? 'Paid' : 'Received';
    const status: GroupedCreditRecord['status'] =
      outstandingAmount <= 0.005
        ? settledLabel
        : settledLater > 0.005 || list.some((it) => it.outstandingAmount <= 0.005)
        ? 'Partial'
        : 'Unpaid';

    allSettlements.sort((a, b) => a.date.localeCompare(b.date));

    grouped.push({
      id: key,
      kind: first.kind,
      partyName: first.partyName,
      entityName,
      phone,
      date: first.date,
      productNames,
      productSummary: productNames.join(', '),
      itemIds,
      totalAmount,
      creditInitial,
      settledLater,
      amountAlreadySettled,
      outstandingAmount,
      dueDate,
      status,
      daysUntilDue,
      isDueIn3Days,
      isOverdue,
      settlements: allSettlements,
      items: groupItems,
    });
  }

  return grouped.sort((a, b) => b.date.localeCompare(a.date));
}

export function groupPayablesByPartyDate(payables: PayableRecord[]): GroupedCreditRecord[] {
  return groupNormalizedCreditRecords(
    payables.map((p) => ({
      id: p.purchaseId,
      kind: 'ap',
      partyName: p.supplierName,
      entityName: p.supplierEntity,
      phone: p.phone,
      date: p.date,
      productName: p.productName,
      totalAmount: p.totalPurchaseAmount,
      creditInitial: p.creditInitial,
      amountAlreadySettled: p.amountAlreadyPaid,
      outstandingAmount: p.outstandingAmount,
      dueDate: p.expectedPaymentDate,
      daysUntilDue: p.daysUntilDue,
      isDueIn3Days: p.isDueIn3Days,
      isOverdue: p.isOverdue,
      settlements: p.settlements,
    }))
  );
}

export function groupReceivablesByPartyDate(receivables: ReceivableRecord[]): GroupedCreditRecord[] {
  return groupNormalizedCreditRecords(
    receivables.map((r) => ({
      id: r.saleId,
      kind: 'ar',
      partyName: r.customerName,
      entityName: r.customerEntity,
      phone: r.phone,
      date: r.date,
      productName: r.productName,
      totalAmount: r.totalSalesAmount,
      creditInitial: r.creditInitial,
      amountAlreadySettled: r.amountAlreadyReceived,
      outstandingAmount: r.outstandingAmount,
      dueDate: r.expectedCollectionDate,
      daysUntilDue: r.daysUntilDue,
      isDueIn3Days: r.isDueIn3Days,
      isOverdue: r.isOverdue,
      settlements: r.settlements,
    }))
  );
}

/**
 * Distributes a settlement payment against a grouped (party + date) AP/AR record
 * across its open underlying transactions while preserving exact total paid.
 */
export function buildGroupSettlements(params: {
  group: GroupedCreditRecord;
  amount: number;
  discount?: number;
  accountId: string;
  date: string;
  note?: string;
  nowIso?: string;
  idPrefix?: string;
}): SettlementRecord[] {
  const { group, amount, discount = 0, accountId, date, note, nowIso, idPrefix } = params;
  const safeAmount = round2(Math.max(0, Number.isFinite(amount) ? amount : 0));
  const safeDiscount =
    group.kind === 'ar'
      ? round2(Math.max(0, Number.isFinite(discount) ? discount : 0))
      : 0;

  let remCash = round2(Math.min(safeAmount, group.outstandingAmount));
  let remDisc = round2(Math.min(safeDiscount, Math.max(0, group.outstandingAmount - remCash)));
  if (remCash <= 0.005 && remDisc <= 0.005) return [];

  const createdAt = nowIso || new Date().toISOString();
  const baseId = idPrefix || `set_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const cleanNote = note?.trim() || undefined;
  const openItems = group.items.filter((it) => it.outstandingAmount > 0.005);
  const out: SettlementRecord[] = [];

  for (let i = 0; i < openItems.length && (remCash > 0.005 || remDisc > 0.005); i++) {
    const it = openItems[i];
    const payCash = round2(Math.min(remCash, it.outstandingAmount));
    const roomAfterCash = round2(Math.max(0, it.outstandingAmount - payCash));
    const payDisc = round2(Math.min(remDisc, roomAfterCash));
    if (payCash <= 0.005 && payDisc <= 0.005) continue;
    out.push({
      id: openItems.length === 1 ? baseId : `${baseId}_${i + 1}`,
      kind: group.kind,
      referenceId: it.id,
      date,
      amount: payCash,
      ...(payDisc > 0.005 ? { discount: payDisc } : {}),
      accountId,
      note: cleanNote,
      createdAt,
    });
    remCash = round2(remCash - payCash);
    remDisc = round2(remDisc - payDisc);
  }

  return out;
}

/**
 * Distributes edited group Total Amount and Credit Amount across underlying items,
 * honoring each item's settledLater floor and exact sum constraints.
 */
export function allocateGroupCreditEdit(
  group: GroupedCreditRecord,
  newTotalAmount: number,
  newCreditAmount: number
): Array<{ id: string; totalAmount: number; creditAmount: number }> {
  const items = group.items;
  if (items.length === 0) return [];
  const targetTotal = round2(newTotalAmount);
  const targetCredit = round2(Math.min(Math.max(0, newCreditAmount), targetTotal));

  if (items.length === 1) {
    return [{ id: items[0].id, totalAmount: targetTotal, creditAmount: targetCredit }];
  }

  if (
    Math.abs(targetTotal - group.totalAmount) <= 0.005 &&
    Math.abs(targetCredit - group.creditInitial) <= 0.005
  ) {
    return items.map((it) => ({
      id: it.id,
      totalAmount: it.totalAmount,
      creditAmount: it.creditInitial,
    }));
  }

  // 1. Allocate totalAmount proportionally (ensuring each row >= settledLater)
  const minTotals = items.map((it) => round2(it.settledLater));
  const sumMinTotals = round2(minTotals.reduce((a, b) => a + b, 0));
  const extraTotal = round2(Math.max(0, targetTotal - sumMinTotals));
  const oldExtraTotals = items.map((it) => round2(Math.max(0, it.totalAmount - it.settledLater)));
  const sumOldExtra = round2(oldExtraTotals.reduce((a, b) => a + b, 0));

  const newTotals: number[] = [];
  let allocTotalSoFar = 0;
  for (let i = 0; i < items.length; i++) {
    if (i === items.length - 1) {
      newTotals.push(round2(Math.max(minTotals[i], targetTotal - allocTotalSoFar)));
    } else {
      const share =
        sumOldExtra > 0.005
          ? round2((extraTotal * oldExtraTotals[i]) / sumOldExtra)
          : round2(extraTotal / items.length);
      const val = round2(minTotals[i] + share);
      newTotals.push(val);
      allocTotalSoFar = round2(allocTotalSoFar + val);
    }
  }

  // 2. Allocate creditAmount: guarantee >= settledLater and <= newTotals[i]
  const floors = items.map((it) => round2(it.settledLater));
  const sumFloors = round2(floors.reduce((a, b) => a + b, 0));
  let extraCredit = round2(Math.max(0, targetCredit - sumFloors));
  const capacities = items.map((_, i) => round2(Math.max(0, newTotals[i] - floors[i])));
  const totalCapacity = round2(capacities.reduce((a, b) => a + b, 0));
  const desiredExtras = items.map((it, i) =>
    Math.min(capacities[i], round2(Math.max(0, it.creditInitial - floors[i])))
  );
  const sumDesiredExtras = round2(desiredExtras.reduce((a, b) => a + b, 0));

  const newCredits = [...floors];
  if (extraCredit > 0.005 && totalCapacity > 0.005) {
    let usedExtra = 0;
    for (let i = 0; i < items.length; i++) {
      const cap = capacities[i];
      if (i === items.length - 1) {
        const rem = round2(Math.min(cap, Math.max(0, extraCredit - usedExtra)));
        newCredits[i] = round2(newCredits[i] + rem);
        usedExtra = round2(usedExtra + rem);
      } else {
        const weight = sumDesiredExtras > 0.005 ? desiredExtras[i] / sumDesiredExtras : cap / totalCapacity;
        const give = round2(Math.min(cap, Math.max(0, extraCredit * weight)));
        newCredits[i] = round2(newCredits[i] + give);
        usedExtra = round2(usedExtra + give);
      }
    }
    // Distribute any leftover due to capacity clamping
    let leftover = round2(extraCredit - usedExtra);
    for (let i = 0; i < items.length && leftover > 0.005; i++) {
      const room = round2(Math.max(0, newTotals[i] - newCredits[i]));
      const add = round2(Math.min(room, leftover));
      if (add > 0) {
        newCredits[i] = round2(newCredits[i] + add);
        leftover = round2(leftover - add);
      }
    }
  }

  return items.map((it, i) => ({
    id: it.id,
    totalAmount: newTotals[i],
    creditAmount: newCredits[i],
  }));
}

/**
 * Proportionally distributes a combined multi-item invoice PaymentAllocation across line items
 * while preserving exact row sums (each row's payments sum equals item.totalPrice) and exact grand total per channel.
 */
export function allocateInvoicePayments(
  items: Array<{ totalPrice: number }>,
  totalPayment: PaymentAllocation,
  otherMfsIds: string[]
): PaymentAllocation[] {
  if (items.length === 0) return [];
  if (items.length === 1) {
    return [
      {
        cash: round2(totalPayment.cash || 0),
        bank: round2(totalPayment.bank || 0),
        bkash: round2(totalPayment.bkash || 0),
        otherMfs: Object.fromEntries(otherMfsIds.map((id) => [id, round2(totalPayment.otherMfs?.[id] || 0)])),
        credit: round2(totalPayment.credit || 0),
      },
    ];
  }

  const grandTotal = round2(items.reduce((s, it) => s + Math.max(0, it.totalPrice), 0));
  const channels: Array<'cash' | 'bank' | 'bkash' | string> = [
    'cash',
    'bank',
    'bkash',
    ...otherMfsIds,
  ];

  const results: PaymentAllocation[] = items.map(() => ({
    cash: 0,
    bank: 0,
    bkash: 0,
    otherMfs: Object.fromEntries(otherMfsIds.map((id) => [id, 0])),
    credit: 0,
  }));

  if (grandTotal <= 0) return results;

  const getChannelVal = (p: PaymentAllocation, ch: string): number => {
    if (ch === 'cash') return round2(p.cash || 0);
    if (ch === 'bank') return round2(p.bank || 0);
    if (ch === 'bkash') return round2(p.bkash || 0);
    return round2(p.otherMfs?.[ch] || 0);
  };

  const setChannelVal = (p: PaymentAllocation, ch: string, val: number): void => {
    if (ch === 'cash') p.cash = round2(val);
    else if (ch === 'bank') p.bank = round2(val);
    else if (ch === 'bkash') p.bkash = round2(val);
    else p.otherMfs[ch] = round2(val);
  };

  const totalPaymentSum = sumPaymentAllocation(totalPayment, otherMfsIds);
  const isPartialOrOptional = totalPaymentSum < round2(grandTotal - 0.01);

  if (isPartialOrOptional) {
    if (totalPaymentSum <= 0.005) {
      return results;
    }

    const allChannels: string[] = ['cash', 'bank', 'bkash', ...otherMfsIds, 'credit'];
    const rowSums = items.map(() => 0);
    for (let i = 0; i < items.length; i++) {
      const rowTotal = round2(Math.max(0, items[i].totalPrice));
      const isLast = i === items.length - 1;
      for (const ch of allChannels) {
        const targetChannelSum = ch === 'credit' ? round2(totalPayment.credit || 0) : getChannelVal(totalPayment, ch);
        if (targetChannelSum <= 0.005) continue;
        let alloc: number;
        if (!isLast) {
          alloc = round2((targetChannelSum * rowTotal) / grandTotal);
        } else {
          const allocatedSoFar = results
            .slice(0, i)
            .reduce((acc, r) => acc + (ch === 'credit' ? round2(r.credit || 0) : getChannelVal(r, ch)), 0);
          alloc = round2(Math.max(0, targetChannelSum - allocatedSoFar));
        }
        const room = round2(Math.max(0, rowTotal - rowSums[i]));
        alloc = Math.min(alloc, room);
        if (ch === 'credit') results[i].credit = round2(alloc);
        else setChannelVal(results[i], ch, alloc);
        rowSums[i] = round2(rowSums[i] + alloc);
      }
    }

    for (const ch of allChannels) {
      const targetSum = ch === 'credit' ? round2(totalPayment.credit || 0) : getChannelVal(totalPayment, ch);
      const actualSum = round2(
        results.reduce((acc, r) => acc + (ch === 'credit' ? round2(r.credit || 0) : getChannelVal(r, ch)), 0)
      );
      let delta = round2(targetSum - actualSum);
      if (Math.abs(delta) > 0.005) {
        for (let i = items.length - 1; i >= 0 && Math.abs(delta) > 0.005; i--) {
          const rowTotal = round2(Math.max(0, items[i].totalPrice));
          const currVal = ch === 'credit' ? round2(results[i].credit || 0) : getChannelVal(results[i], ch);
          if (delta > 0) {
            const room = round2(Math.max(0, rowTotal - rowSums[i]));
            const canAdd = Math.min(delta, room);
            if (canAdd > 0) {
              if (ch === 'credit') results[i].credit = round2(currVal + canAdd);
              else setChannelVal(results[i], ch, round2(currVal + canAdd));
              rowSums[i] = round2(rowSums[i] + canAdd);
              delta = round2(delta - canAdd);
            }
          } else {
            const canSub = Math.min(Math.abs(delta), currVal);
            if (canSub > 0) {
              if (ch === 'credit') results[i].credit = round2(currVal - canSub);
              else setChannelVal(results[i], ch, round2(currVal - canSub));
              rowSums[i] = round2(rowSums[i] - canSub);
              delta = round2(delta + canSub);
            }
          }
        }
      }
    }

    return results;
  }

  // Allocate cash/bank/MFS proportionally across lines (clamping each row so non-credit <= row total)
  for (let i = 0; i < items.length; i++) {
    const rowTotal = round2(Math.max(0, items[i].totalPrice));
    const isLast = i === items.length - 1;
    let rowNonCreditUsed = 0;

    for (const ch of channels) {
      const targetChannelSum = getChannelVal(totalPayment, ch);
      let alloc: number;
      if (!isLast) {
        alloc = round2((targetChannelSum * rowTotal) / grandTotal);
      } else {
        const allocatedSoFar = results
          .slice(0, i)
          .reduce((acc, r) => acc + getChannelVal(r, ch), 0);
        alloc = round2(Math.max(0, targetChannelSum - allocatedSoFar));
      }
      // Keep non-credit inside rowTotal
      const room = round2(Math.max(0, rowTotal - rowNonCreditUsed));
      alloc = Math.min(alloc, room);
      setChannelVal(results[i], ch, alloc);
      rowNonCreditUsed = round2(rowNonCreditUsed + alloc);
    }
    results[i].credit = round2(Math.max(0, rowTotal - rowNonCreditUsed));
  }

  // Reconcile any rounding drift on non-credit channels against credit across earlier rows if needed
  for (const ch of channels) {
    const targetSum = getChannelVal(totalPayment, ch);
    let actualSum = round2(results.reduce((acc, r) => acc + getChannelVal(r, ch), 0));
    let delta = round2(targetSum - actualSum);
    if (Math.abs(delta) > 0.005) {
      for (let i = items.length - 1; i >= 0 && Math.abs(delta) > 0.005; i--) {
        const rowTotal = round2(Math.max(0, items[i].totalPrice));
        const currVal = getChannelVal(results[i], ch);
        if (delta > 0) {
          const canAdd = Math.min(delta, results[i].credit);
          if (canAdd > 0) {
            setChannelVal(results[i], ch, round2(currVal + canAdd));
            results[i].credit = round2(results[i].credit - canAdd);
            delta = round2(delta - canAdd);
          }
        } else {
          const canSub = Math.min(Math.abs(delta), currVal);
          if (canSub > 0 && results[i].credit + canSub <= rowTotal + 0.01) {
            setChannelVal(results[i], ch, round2(currVal - canSub));
            results[i].credit = round2(results[i].credit + canSub);
            delta = round2(delta + canSub);
          }
        }
      }
    }
  }

  return results;
}

export interface PartyTransactionRecord {
  id: string;
  date: string;
  kind: 'purchase' | 'sale' | 'payable' | 'receivable';
  productName: string;
  quantity?: number;
  unit?: string;
  totalAmount: number;
  settledAmount: number;
  outstandingAmount: number;
  dueDate?: string;
  status?: string;
  supplySourceType?: SupplySourceType;
  isNoPayable?: boolean;
}

export interface PartyProfileSummary {
  name: string;
  role: 'customer' | 'supplier';
  entityName?: string;
  phone?: string;
  totalSales: number;
  totalPurchases: number;
  outstandingPayable: number;
  outstandingReceivable: number;
  records: PartyTransactionRecord[];
}

export function buildPartyProfileSummary(
  ledger: LedgerData,
  ledgerState: ComputedLedgerState,
  role: 'customer' | 'supplier',
  partyName: string
): PartyProfileSummary {
  const targetNorm = partyName.trim().toLowerCase();
  const productMap = new Map(ledger.products.map((p) => [p.id, p]));
  const mfsIds = ledger.profile.mfsAccounts
    .filter((m) => m.enabled && m.id !== 'bkash')
    .map((m) => m.id);

  // Pull saved metadata first, then enrich with latest transaction metadata
  const savedList = role === 'supplier' ? ledger.savedSuppliers || [] : ledger.savedCustomers || [];
  const savedMatch = savedList.find((p) => p.name.trim().toLowerCase() === targetNorm);

  let latestEntity = savedMatch?.entityName;
  let latestPhone = savedMatch?.phone;
  let latestDate = '';
  let displayName = savedMatch?.name || partyName.trim();

  const records: PartyTransactionRecord[] = [];
  let totalSales = 0;
  let totalPurchases = 0;

  const purchases = ledger.purchases
    .filter((p) => p.supplierName.trim().toLowerCase() === targetNorm)
    .sort((a, b) => b.date.localeCompare(a.date));

  for (const p of purchases) {
    if (p.date >= latestDate) {
      if (p.supplierEntity) latestEntity = p.supplierEntity;
      if (p.phone) latestPhone = p.phone;
      latestDate = p.date;
      displayName = p.supplierName;
    }
    totalPurchases = round2(totalPurchases + p.totalPrice);
    const prod = productMap.get(p.productId);
    const paidNow = sumPaymentCashMethods(p.payments, mfsIds);
    const settledLater = ledger.settlements
      .filter((st) => st.kind === 'ap' && st.referenceId === p.id)
      .reduce((acc, st) => acc + st.amount, 0);
    const paidTotal = round2(paidNow + settledLater);
    const resolvedSourceType: SupplySourceType =
      p.supplySourceType || savedMatch?.sourceType || 'vendor';
    const initialCredit = round2(p.payments.credit || 0);
    const isFactoryNoPayable =
      resolvedSourceType === 'factory' &&
      round2(paidNow + initialCredit) < round2(p.totalPrice - 0.005);
    const outstanding =
      resolvedSourceType === 'factory'
        ? round2(Math.max(0, initialCredit - settledLater))
        : round2(Math.max(0, p.totalPrice - paidTotal));
    records.push({
      id: `pur-${p.id}`,
      date: p.date,
      kind: 'purchase',
      productName: prod?.name || 'Item',
      quantity: p.quantity,
      unit: prod?.unit,
      totalAmount: p.totalPrice,
      settledAmount: paidTotal,
      outstandingAmount: outstanding,
      dueDate: p.expectedPaymentDate,
      supplySourceType: resolvedSourceType,
      ...(isFactoryNoPayable && outstanding <= 0.005 ? { isNoPayable: true } : {}),
    });
  }

  const sales = ledger.sales
    .filter((s) => s.customerName.trim().toLowerCase() === targetNorm)
    .sort((a, b) => b.date.localeCompare(a.date));

  for (const s of sales) {
    if (s.date >= latestDate) {
      if (s.customerEntity) latestEntity = s.customerEntity;
      if (s.phone) latestPhone = s.phone;
      latestDate = s.date;
      displayName = s.customerName;
    }
    totalSales = round2(totalSales + s.totalPrice);
    const prod = productMap.get(s.productId);
    const recNow = sumPaymentCashMethods(s.payments, mfsIds);
    const settledLater = ledger.settlements
      .filter((st) => st.kind === 'ar' && st.referenceId === s.id)
      .reduce((acc, st) => acc + st.amount + (st.discount || 0), 0);
    const recTotal = round2(recNow + settledLater);
    const outstanding = round2(Math.max(0, s.totalPrice - recTotal));
    records.push({
      id: `sal-${s.id}`,
      date: s.date,
      kind: 'sale',
      productName: prod?.name || 'Item',
      quantity: s.quantity,
      unit: prod?.unit,
      totalAmount: s.totalPrice,
      settledAmount: recTotal,
      outstandingAmount: outstanding,
      dueDate: s.expectedCollectionDate,
    });
  }

  let outstandingPayable = 0;
  const partyPayables = groupPayablesByPartyDate(
    ledgerState.payables.filter((ap) => ap.supplierName.trim().toLowerCase() === targetNorm)
  );
  for (const ap of partyPayables) {
    outstandingPayable = round2(outstandingPayable + ap.outstandingAmount);
    records.push({
      id: ap.id,
      date: ap.date,
      kind: 'payable',
      productName: ap.productSummary || 'Item',
      totalAmount: ap.totalAmount,
      settledAmount: ap.amountAlreadySettled,
      outstandingAmount: ap.outstandingAmount,
      dueDate: ap.dueDate,
      status: ap.status,
    });
  }

  let outstandingReceivable = 0;
  const partyReceivables = groupReceivablesByPartyDate(
    ledgerState.receivables.filter((ar) => ar.customerName.trim().toLowerCase() === targetNorm)
  );
  for (const ar of partyReceivables) {
    outstandingReceivable = round2(outstandingReceivable + ar.outstandingAmount);
    records.push({
      id: ar.id,
      date: ar.date,
      kind: 'receivable',
      productName: ar.productSummary || 'Item',
      totalAmount: ar.totalAmount,
      settledAmount: ar.amountAlreadySettled,
      outstandingAmount: ar.outstandingAmount,
      dueDate: ar.dueDate,
      status: ar.status,
    });
  }

  // Also check other role's saved directory as fallback if entity/phone still empty
  if (!latestEntity || !latestPhone) {
    const otherSaved = (role === 'supplier' ? ledger.savedCustomers : ledger.savedSuppliers) || [];
    const alt = otherSaved.find((p) => p.name.trim().toLowerCase() === targetNorm);
    if (alt) {
      if (!latestEntity && alt.entityName) latestEntity = alt.entityName;
      if (!latestPhone && alt.phone) latestPhone = alt.phone;
    }
  }

  records.sort((a, b) => b.date.localeCompare(a.date));

  return {
    name: displayName,
    role,
    entityName: latestEntity,
    phone: latestPhone,
    totalSales,
    totalPurchases,
    outstandingPayable,
    outstandingReceivable,
    records,
  };
}

export interface PartyLedgerEntry {
  id: string;
  date: string;
  entryType: 'charge' | 'payment';
  isInitialPayment?: boolean;
  invoiceNumber?: string;
  productSummary?: string;
  accountIds?: string[];
  note?: string;
  amount: number;
  discount?: number;
  runningBalance: number;
}

export interface PartyLedgerStatement {
  name: string;
  role: 'customer' | 'supplier';
  entityName?: string;
  phone?: string;
  totalBilled: number;
  totalSettled: number;
  netDue: number;
  entries: PartyLedgerEntry[];
}

export function buildPartyLedgerStatement(
  ledger: LedgerData,
  role: 'customer' | 'supplier',
  partyName: string
): PartyLedgerStatement {
  const targetNorm = partyName.trim().toLowerCase().replace(/\s+/g, ' ');
  const productMap = new Map(ledger.products.map((p) => [p.id, p]));
  const mfsIds = ledger.profile.mfsAccounts
    .filter((m) => m.enabled && m.id !== 'bkash')
    .map((m) => m.id);

  const savedList =
    role === 'supplier' ? ledger.savedSuppliers || [] : ledger.savedCustomers || [];
  const savedMatch = savedList.find(
    (p) => p.name.trim().toLowerCase().replace(/\s+/g, ' ') === targetNorm
  );

  let latestEntity = savedMatch?.entityName;
  let latestPhone = savedMatch?.phone;
  let latestDate = '';
  let displayName = savedMatch?.name || partyName.trim();

  const registryEntries = ledger.invoiceRegistry?.entries || {};
  const invKind = role === 'supplier' ? 'purchase' : 'sale';
  const findInvoiceNumber = (date: string): string | undefined => {
    const suffix = `::${targetNorm}::${date.trim()}`;
    for (const [k, v] of Object.entries(registryEntries)) {
      if (k.startsWith(`${invKind}::`) && k.endsWith(suffix) && v?.invoiceNumber) {
        return v.invoiceNumber;
      }
    }
    return undefined;
  };

  const partyTxIds = new Set<string>();
  type BillBucket = {
    date: string;
    totalAmount: number;
    goodsValue: number;
    paidNow: number;
    productNames: string[];
    notes: string[];
    accountIds: string[];
    isFactoryOptional?: boolean;
  };
  const billByDate = new Map<string, BillBucket>();

  const collectPaymentAccounts = (
    p: PurchaseTransaction['payments'] | SaleTransaction['payments'],
    bucket: BillBucket
  ) => {
    if ((p.cash || 0) > 0.005 && !bucket.accountIds.includes('cash')) {
      bucket.accountIds.push('cash');
    }
    if ((p.bank || 0) > 0.005 && !bucket.accountIds.includes('bank')) {
      bucket.accountIds.push('bank');
    }
    if ((p.bkash || 0) > 0.005 && !bucket.accountIds.includes('bkash')) {
      bucket.accountIds.push('bkash');
    }
    for (const mId of mfsIds) {
      if ((p.otherMfs?.[mId] || 0) > 0.005 && !bucket.accountIds.includes(mId)) {
        bucket.accountIds.push(mId);
      }
    }
  };

  if (role === 'supplier') {
    const purchases = ledger.purchases
      .filter((p) => p.supplierName.trim().toLowerCase().replace(/\s+/g, ' ') === targetNorm)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || a.id).localeCompare(b.createdAt || b.id));

    for (const p of purchases) {
      partyTxIds.add(p.id);
      if (p.date >= latestDate) {
        if (p.supplierEntity) latestEntity = p.supplierEntity;
        if (p.phone) latestPhone = p.phone;
        latestDate = p.date;
        displayName = p.supplierName;
      }
      const prodName = productMap.get(p.productId)?.name || 'Item';
      const paidNow = sumPaymentCashMethods(p.payments, mfsIds);
      const creditAmt = round2(p.payments.credit || 0);
      const resolvedSource: SupplySourceType =
        p.supplySourceType || savedMatch?.sourceType || 'vendor';
      const allocatedBill =
        resolvedSource === 'factory' ? round2(paidNow + creditAmt) : p.totalPrice;
      const isOptionalRow =
        resolvedSource === 'factory' && allocatedBill < round2(p.totalPrice - 0.005);

      let bucket = billByDate.get(p.date);
      if (!bucket) {
        bucket = {
          date: p.date,
          totalAmount: 0,
          goodsValue: 0,
          paidNow: 0,
          productNames: [],
          notes: [],
          accountIds: [],
        };
        billByDate.set(p.date, bucket);
      }
      bucket.totalAmount = round2(bucket.totalAmount + allocatedBill);
      bucket.goodsValue = round2(bucket.goodsValue + p.totalPrice);
      bucket.paidNow = round2(bucket.paidNow + paidNow);
      if (isOptionalRow) bucket.isFactoryOptional = true;
      if (!bucket.productNames.includes(prodName)) bucket.productNames.push(prodName);
      const cleanNote = p.note?.trim();
      if (cleanNote && !bucket.notes.includes(cleanNote)) bucket.notes.push(cleanNote);
      collectPaymentAccounts(p.payments, bucket);
    }
  } else {
    const sales = ledger.sales
      .filter((s) => s.customerName.trim().toLowerCase().replace(/\s+/g, ' ') === targetNorm)
      .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || a.id).localeCompare(b.createdAt || b.id));

    for (const s of sales) {
      partyTxIds.add(s.id);
      if (s.date >= latestDate) {
        if (s.customerEntity) latestEntity = s.customerEntity;
        if (s.phone) latestPhone = s.phone;
        latestDate = s.date;
        displayName = s.customerName;
      }
      const prodName = productMap.get(s.productId)?.name || 'Item';
      const recNow = sumPaymentCashMethods(s.payments, mfsIds);
      let bucket = billByDate.get(s.date);
      if (!bucket) {
        bucket = {
          date: s.date,
          totalAmount: 0,
          goodsValue: 0,
          paidNow: 0,
          productNames: [],
          notes: [],
          accountIds: [],
        };
        billByDate.set(s.date, bucket);
      }
      bucket.totalAmount = round2(bucket.totalAmount + s.totalPrice);
      bucket.goodsValue = round2(bucket.goodsValue + s.totalPrice);
      bucket.paidNow = round2(bucket.paidNow + recNow);
      if (!bucket.productNames.includes(prodName)) bucket.productNames.push(prodName);
      const cleanNote = s.note?.trim();
      if (cleanNote && !bucket.notes.includes(cleanNote)) bucket.notes.push(cleanNote);
      collectPaymentAccounts(s.payments, bucket);
    }
  }

  type RawEntry = Omit<PartyLedgerEntry, 'runningBalance'> & { sortOrder: number };
  const rawEntries: RawEntry[] = [];

  for (const [date, bucket] of billByDate.entries()) {
    const invoiceNumber = findInvoiceNumber(date);
    const productSummary = bucket.productNames.join(', ');
    const baseNote = bucket.notes.join('; ');
    const factoryNote =
      bucket.isFactoryOptional && bucket.goodsValue > bucket.totalAmount + 0.005
        ? `Factory supply goods ৳${round2(bucket.goodsValue).toLocaleString('en-US')} (optional payment/payable)`
        : '';
    const combinedNote = [baseNote, factoryNote].filter(Boolean).join(' · ') || undefined;
    rawEntries.push({
      id: `bill-${date}`,
      date,
      entryType: 'charge',
      invoiceNumber,
      productSummary,
      note: combinedNote,
      amount: bucket.totalAmount,
      sortOrder: 0,
    });
    if (bucket.paidNow > 0.005) {
      rawEntries.push({
        id: `initpay-${date}`,
        date,
        entryType: 'payment',
        isInitialPayment: true,
        invoiceNumber,
        accountIds: bucket.accountIds,
        amount: bucket.paidNow,
        sortOrder: 1,
      });
    }
  }

  // Group subsequent settlements for this party's transactions
  const settleKind = role === 'supplier' ? 'ap' : 'ar';
  const settleBuckets = new Map<
    string,
    { date: string; accountId: string; note?: string; createdAt: string; amount: number; discount: number }
  >();
  for (const st of ledger.settlements) {
    if (st.kind !== settleKind || !partyTxIds.has(st.referenceId)) continue;
    const key = `${st.date}::${st.accountId}::${st.note?.trim() || ''}::${st.createdAt || st.id}`;
    const existing = settleBuckets.get(key);
    if (existing) {
      existing.amount = round2(existing.amount + st.amount);
      existing.discount = round2(existing.discount + (st.discount || 0));
    } else {
      settleBuckets.set(key, {
        date: st.date,
        accountId: st.accountId,
        note: st.note?.trim() || undefined,
        createdAt: st.createdAt || st.id,
        amount: round2(st.amount),
        discount: round2(st.discount || 0),
      });
    }
  }

  let stIdx = 0;
  for (const st of settleBuckets.values()) {
    stIdx++;
    rawEntries.push({
      id: `settle-${st.date}-${stIdx}`,
      date: st.date,
      entryType: 'payment',
      isInitialPayment: false,
      accountIds: [st.accountId],
      note: st.note,
      amount: st.amount,
      ...(st.discount > 0.005 ? { discount: st.discount } : {}),
      sortOrder: 2,
    });
  }

  rawEntries.sort(
    (a, b) => a.date.localeCompare(b.date) || a.sortOrder - b.sortOrder
  );

  let totalBilled = 0;
  let totalSettled = 0;
  let running = 0;
  const entries: PartyLedgerEntry[] = rawEntries.map(({ sortOrder: _so, ...rest }) => {
    if (rest.entryType === 'charge') {
      totalBilled = round2(totalBilled + rest.amount);
      running = round2(running + rest.amount);
    } else {
      const settledWithDisc = round2(rest.amount + (rest.discount || 0));
      totalSettled = round2(totalSettled + settledWithDisc);
      running = round2(Math.max(0, running - settledWithDisc));
    }
    return {
      ...rest,
      runningBalance: running,
    };
  });

  const netDue = round2(Math.max(0, totalBilled - totalSettled));

  return {
    name: displayName,
    role,
    entityName: latestEntity,
    phone: latestPhone,
    totalBilled,
    totalSettled,
    netDue,
    entries,
  };
}

export interface PaymentBalanceDeficit {
  accountId: string;
  available: number;
  paying: number;
  deficit: number;
}

/**
 * Returns the closing cash/bank/MFS balances for the month of `date` (YYYY-MM-DD),
 * carrying forward the latest available month closing balances if `date` falls after
 * the last recorded month, or opening balances if `date` precedes the first month.
 */
export function getClosingBalancesAsOfDate(
  ledgerState: ComputedLedgerState,
  date?: string
): AccountBalances {
  const monthKey = date && date.length >= 7 ? date.slice(0, 7) : ledgerState.currentMonthKey;
  if (ledgerState.months[monthKey]) {
    return cloneAccountBalances(ledgerState.months[monthKey].closingBalances);
  }
  const ordered = ledgerState.orderedMonthKeys;
  if (ordered.length === 0) {
    return { cash: 0, bank: 0, bkash: 0, otherMfs: {} };
  }
  let priorKey: string | null = null;
  for (const mk of ordered) {
    if (mk <= monthKey) priorKey = mk;
  }
  if (priorKey && ledgerState.months[priorKey]) {
    return cloneAccountBalances(ledgerState.months[priorKey].closingBalances);
  }
  const firstSnap = ledgerState.months[ordered[0]];
  return firstSnap
    ? cloneAccountBalances(firstSnap.openingBalances)
    : { cash: 0, bank: 0, bkash: 0, otherMfs: {} };
}

/**
 * Restores an original transaction's immediate cash/bank/MFS payments onto
 * available balances when editing an existing record so it does not falsely
 * trigger an insufficient-balance error against its own previous payment.
 */
export function addBackPaymentAllocation(
  balances: AccountBalances,
  payment: PaymentAllocation,
  otherMfsIds: string[]
): AccountBalances {
  const next = cloneAccountBalances(balances);
  if (payment.cash) addToAccount(next, 'cash', payment.cash);
  if (payment.bank) addToAccount(next, 'bank', payment.bank);
  if (payment.bkash) addToAccount(next, 'bkash', payment.bkash);
  for (const id of otherMfsIds) {
    const amt = payment.otherMfs?.[id] || 0;
    if (amt) addToAccount(next, id, amt);
  }
  return next;
}

/**
 * Checks each non-credit payment channel (Cash, Bank, bKash, enabled other MFS)
 * against `availableBalances` and returns any accounts where the payment exceeds
 * available funds along with the exact deficit amount.
 */
export function findPaymentBalanceDeficits(
  payment: PaymentAllocation,
  availableBalances: AccountBalances,
  otherMfsIds: string[]
): PaymentBalanceDeficit[] {
  const deficits: PaymentBalanceDeficit[] = [];
  const channels = ['cash', 'bank', 'bkash', ...otherMfsIds];
  for (const accountId of channels) {
    const paying = round2(
      accountId === 'cash'
        ? payment.cash || 0
        : accountId === 'bank'
        ? payment.bank || 0
        : accountId === 'bkash'
        ? payment.bkash || 0
        : payment.otherMfs?.[accountId] || 0
    );
    if (paying <= 0.005) continue;
    const available = round2(getAccountBalance(availableBalances, accountId));
    if (paying > available + 0.005) {
      deficits.push({
        accountId,
        available,
        paying,
        deficit: round2(paying - available),
      });
    }
  }
  return deficits;
}

/**
 * Checks a single account payment (e.g. Payables settlement or Unpaid Expense settlement)
 * against `availableBalances`.
 */
export function findSingleAccountDeficit(
  accountId: string,
  amount: number,
  availableBalances: AccountBalances
): PaymentBalanceDeficit | null {
  const paying = round2(Number.isFinite(amount) ? amount : 0);
  if (paying <= 0.005) return null;
  const available = round2(getAccountBalance(availableBalances, accountId));
  if (paying > available + 0.005) {
    return {
      accountId,
      available,
      paying,
      deficit: round2(paying - available),
    };
  }
  return null;
}

