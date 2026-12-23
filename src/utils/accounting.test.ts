import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addBackPaymentAllocation,
  allocateGroupCreditEdit,
  allocateInvoicePayments,
  buildGroupSettlements,
  buildPartyLedgerStatement,
  buildPartyProfileSummary,
  computeDailyTargetForMonth,
  findPaymentBalanceDeficits,
  findSingleAccountDeficit,
  getClosingBalancesAsOfDate,
  getOutOfStockProducts,
  getSaleAvailabilityMap,
  getSellableProducts,
  groupPayablesByPartyDate,
  groupReceivablesByPartyDate,
  recomputeLedgerState,
  round2,
  sumPaymentAllocation,
  validateSaleStock,
} from './accounting';
import { safeFetchJson } from './api';
import { formatDateDDMMYYYY, parseDDMMYYYYToISO } from './dateDhaka';
import { createDemoLedger, createEmptyLedger } from './demoSeed';
import { mergeLedgers, sanitizeLedgerForCloud } from './ledgerMerge';
import { formatFirebaseAuthError } from './cloudLedger';
import { localDemoAuth, localLogin, localRegister, localUpdateCredentials } from './localAuthFallback';
import {
  FONT_SIZE_OPTIONS,
  FONT_STYLE_OPTIONS,
  getFontSizeBasePx,
  getFontStyleStack,
  normalizeFontSize,
  normalizeFontStyle,
} from './typography';

test('Moving Weighted Average Cost & COGS calculate accurately across purchases and sales', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-11';
  ledger.openingBalances.monthKey = '2026-11';
  ledger.openingBalances.cash = 100000;

  ledger.products = [{ id: 'p1', name: 'Rice', unit: 'KG', createdAt: '2026-11-01T08:00:00Z' }];
  ledger.openingInventory = [
    { id: 'o1', productId: 'p1', monthKey: '2026-11', quantity: 100, totalCost: 6000, date: '2026-11-01' }, // avg 60
  ];
  ledger.purchases = [
    {
      id: 'pur1',
      supplierName: 'Supplier A',
      date: '2026-11-02',
      productId: 'p1',
      quantity: 100,
      totalPrice: 8000, // avg becomes (6000+8000)/200 = 70
      payments: { cash: 8000, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-11-02T09:00:00Z',
      updatedAt: '2026-11-02T09:00:00Z',
    },
  ];
  ledger.sales = [
    {
      id: 'sal1',
      customerName: 'Customer X',
      date: '2026-11-03',
      productId: 'p1',
      quantity: 50,
      totalPrice: 5000, // 100/KG selling price
      payments: { cash: 3000, bank: 0, bkash: 1000, otherMfs: {}, credit: 1000 },
      createdAt: '2026-11-03T10:00:00Z',
      updatedAt: '2026-11-03T10:00:00Z',
    },
  ];

  const state = recomputeLedgerState(ledger, '2026-11-10');
  const sale = state.computedSalesById['sal1'];
  assert.equal(sale.avgCostBeforeSale, 70);
  assert.equal(sale.cogs, 3500);
  assert.equal(sale.grossProfit, 1500);
  assert.equal(sale.grossProfitPerUnit, 30);
  assert.equal(sale.grossMarginPct, 30);
  assert.equal(sale.contribution, null); // no variable cost recorded

  const st = state.currentStockByProduct['p1'];
  assert.equal(st.quantity, 150);
  assert.equal(st.totalValue, 10500);
  assert.equal(st.avgCost, 70);

  // Check cash & bkash & AR
  const snap = state.months['2026-11'];
  assert.equal(snap.closingBalances.cash, 100000 - 8000 + 3000); // 95,000
  assert.equal(snap.closingBalances.bkash, 1000);
  assert.equal(state.receivablesSummary.totalOutstanding, 1000);
});

test('Prevents overselling inventory via validateSaleStock', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-11';
  ledger.products = [{ id: 'p1', name: 'Oil', unit: 'Piece', createdAt: '2026-11-01T08:00:00Z' }];
  ledger.openingInventory = [
    { id: 'o1', productId: 'p1', monthKey: '2026-11', quantity: 20, totalCost: 16000, date: '2026-11-01' },
  ];

  const checkOk = validateSaleStock(ledger, 'p1', '2026-11-05', 20);
  assert.equal(checkOk.valid, true);
  assert.equal(checkOk.availableQty, 20);
  assert.equal(checkOk.currentAvgCost, 800);

  const checkOver = validateSaleStock(ledger, 'p1', '2026-11-05', 21);
  assert.equal(checkOver.valid, false);
  assert.equal(checkOver.availableQty, 20);
});

test('Advance rent is paid immediately in cash but recognized across months, carrying forward balances', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-10';
  ledger.openingBalances.monthKey = '2026-10';
  ledger.openingBalances.bank = 100000;

  ledger.expenses = [
    {
      id: 'exp-rent',
      categoryId: 'rent',
      categoryName: 'Rent',
      monthKey: '2026-10',
      date: '2026-10-02',
      totalAmount: 30000,
      isAdvanceRent: true,
      advanceMonths: 3,
      payments: { cash: 0, bank: 30000, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-10-02T09:00:00Z',
      updatedAt: '2026-10-02T09:00:00Z',
    },
  ];

  const state = recomputeLedgerState(ledger, '2026-12-15');
  const oct = state.months['2026-10'];
  const nov = state.months['2026-11'];
  const dec = state.months['2026-12'];

  // Cash left bank immediately in October
  assert.equal(oct.closingBalances.bank, 70000);
  assert.equal(nov.openingBalances.bank, 70000);
  assert.equal(nov.closingBalances.bank, 70000);

  // Expense recognized 10,000 per month
  assert.equal(oct.recognizedOperatingExpenses, 10000);
  assert.equal(oct.prepaidRentCarriedForward, 20000);
  assert.equal(nov.recognizedOperatingExpenses, 10000);
  assert.equal(nov.prepaidRentCarriedForward, 10000);
  assert.equal(dec.recognizedOperatingExpenses, 10000);
  assert.equal(dec.prepaidRentCarriedForward, 0);
});

test('Transfers move balances between accounts without affecting Accrual Net Profit or Cash Operating Surplus', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-11';
  ledger.openingBalances = { monthKey: '2026-11', cash: 50000, bank: 10000, bkash: 0, otherMfs: {} };
  ledger.transfers = [
    {
      id: 't1',
      fromAccount: 'cash',
      toAccount: 'bank',
      amount: 20000,
      date: '2026-11-05',
      createdAt: '2026-11-05T12:00:00Z',
    },
  ];

  const state = recomputeLedgerState(ledger, '2026-11-10');
  const snap = state.months['2026-11'];
  assert.equal(snap.closingBalances.cash, 30000);
  assert.equal(snap.closingBalances.bank, 30000);
  assert.equal(snap.accrualNetProfit, 0);
  assert.equal(snap.cashOperatingSurplus, 0);
});

test('AP and AR settlements reduce outstanding balances without duplicating revenue or purchases', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-11';
  ledger.openingBalances = { monthKey: '2026-11', cash: 20000, bank: 0, bkash: 0, otherMfs: {} };
  ledger.products = [{ id: 'p1', name: 'Sugar', unit: 'KG', createdAt: '2026-11-01T08:00:00Z' }];
  ledger.openingInventory = [
    { id: 'o1', productId: 'p1', monthKey: '2026-11', quantity: 100, totalCost: 10000, date: '2026-11-01' },
  ];
  ledger.sales = [
    {
      id: 's1',
      customerName: 'Rahim',
      date: '2026-11-05',
      productId: 'p1',
      quantity: 50,
      totalPrice: 7000,
      payments: { cash: 2000, bank: 0, bkash: 0, otherMfs: {}, credit: 5000 },
      expectedCollectionDate: '2026-11-12',
      createdAt: '2026-11-05T10:00:00Z',
      updatedAt: '2026-11-05T10:00:00Z',
    },
  ];
  ledger.settlements = [
    {
      id: 'set1',
      kind: 'ar',
      referenceId: 's1',
      date: '2026-11-10',
      amount: 3000,
      accountId: 'cash',
      createdAt: '2026-11-10T10:00:00Z',
    },
  ];

  const state = recomputeLedgerState(ledger, '2026-11-10');
  const snap = state.months['2026-11'];
  assert.equal(snap.totalSales, 7000); // Not 10,000!
  assert.equal(snap.closingBalances.cash, 25000); // 20000 + 2000 + 3000
  assert.equal(state.receivables[0].outstandingAmount, 2000);
  assert.equal(state.receivables[0].status, 'Partial');
  assert.equal(state.receivables[0].isDueIn3Days, true); // 2 days until 2026-11-12
});

test('Daily Profit Target conservative deficit rule: deficits increase target, surpluses never lower base target', () => {
  // Month: 2026-11 (30 days, Fridays are 6, 13, 20, 27 => 4 Fridays => 26 working days)
  // Suppose Monthly Fixed Costs = 26,000 => Base Daily Target = 1,000
  const baseParams = {
    monthKey: '2026-11',
    monthlyFixedOperatingCosts: 26000,
    manualAdjustments: [],
    customHolidays: {},
    removedDefaultHolidays: {},
  };

  // Scenario A: Day 1 (2026-11-01, Sunday) earns 0 GP (deficit 1000)
  // On Day 2 (2026-11-02, Monday), remaining working days = 25 (incl Day 2)
  // Target on Day 2 = 1000 + 1000/25 = 1040
  const resDeficit = computeDailyTargetForMonth({
    ...baseParams,
    asOfDate: '2026-11-02',
    monthSales: [],
  });
  assert.equal(resDeficit.totalWorkingDays, 26);
  assert.equal(resDeficit.baseDailyTarget, 1000);
  assert.equal(resDeficit.accumulatedDeficitBeforeToday, 1000);
  assert.equal(resDeficit.remainingWorkingDaysIncludingToday, 25);
  assert.equal(resDeficit.todaysTarget, 1040);

  // Scenario B: Day 1 earns 5000 GP (huge 4000 surplus)
  // Target on Day 2 MUST remain Base Daily Target = 1000 (never lowered!)
  const resSurplus = computeDailyTargetForMonth({
    ...baseParams,
    asOfDate: '2026-11-02',
    monthSales: [
      {
        id: 's1',
        customerName: 'A',
        date: '2026-11-01',
        productId: 'p1',
        quantity: 1,
        totalPrice: 10000,
        payments: { cash: 10000, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
        createdAt: '2026-11-01T10:00:00Z',
        updatedAt: '2026-11-01T10:00:00Z',
        unitPrice: 10000,
        avgCostBeforeSale: 5000,
        cogs: 5000,
        grossProfit: 5000,
        grossProfitPerUnit: 5000,
        grossMarginPct: 50,
        remainingQtyAfterSale: 0,
        remainingValueAfterSale: 0,
        contribution: null,
      },
    ],
  });
  assert.equal(resSurplus.accumulatedDeficitBeforeToday, 0);
  assert.equal(resSurplus.todaysTarget, 1000);
});

test('Demo ledger computes cleanly with zero stock violations and valid AP/AR reminders', () => {
  const demo = createDemoLedger(new Date('2026-11-29T10:00:00Z'));
  const state = recomputeLedgerState(demo, '2026-11-29');
  assert.equal(state.stockViolations.length, 0);
  assert.ok(state.orderedMonthKeys.length >= 2);
  assert.ok(state.payablesSummary.dueIn3DaysCount >= 1);
  assert.ok(state.payablesSummary.overdueCount >= 1);
  assert.ok(state.receivablesSummary.dueIn3DaysCount >= 1);
  assert.ok(state.receivablesSummary.overdueCount >= 1);
  assert.equal(
    round2(sumPaymentAllocation(demo.sales[0].payments, ['nagad'])),
    demo.sales[0].totalPrice
  );
});

test('Deleting Cash Balance items (adjustments, transfers, expense settlements, expenses) reverts balances cleanly', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-11';
  ledger.openingBalances = { monthKey: '2026-11', cash: 10000, bank: 5000, bkash: 0, otherMfs: {} };

  ledger.balanceAdjustments = [
    {
      id: 'adj1',
      account: 'cash',
      date: '2026-11-05',
      amount: 1500,
      reason: 'Petty cash top-up',
      createdAt: '2026-11-05T10:00:00Z',
    },
  ];
  ledger.transfers = [
    {
      id: 'tr1',
      fromAccount: 'cash',
      toAccount: 'bank',
      amount: 2000,
      date: '2026-11-06',
      createdAt: '2026-11-06T10:00:00Z',
    },
  ];
  ledger.expenses = [
    {
      id: 'exp1',
      categoryId: 'rent',
      categoryName: 'Rent',
      monthKey: '2026-11',
      date: '2026-11-07',
      totalAmount: 3000,
      isAdvanceRent: false,
      advanceMonths: 1,
      payments: { cash: 1000, bank: 0, bkash: 0, otherMfs: {}, credit: 2000 },
      createdAt: '2026-11-07T10:00:00Z',
      updatedAt: '2026-11-07T10:00:00Z',
    },
  ];
  ledger.settlements = [
    {
      id: 'set_exp1',
      kind: 'expense',
      referenceId: 'exp1',
      date: '2026-11-10',
      amount: 1000,
      accountId: 'bank',
      createdAt: '2026-11-10T10:00:00Z',
    },
  ];

  const withItems = recomputeLedgerState(ledger, '2026-11-15').months['2026-11'];
  assert.equal(withItems.closingBalances.cash, 10000 + 1500 - 2000 - 1000); // 8500
  assert.equal(withItems.closingBalances.bank, 5000 + 2000 - 1000); // 6000
  assert.equal(withItems.unpaidExpensesTotal, 1000);

  // Delete adjustment & transfer & expense settlement
  ledger.balanceAdjustments = [];
  ledger.transfers = [];
  ledger.settlements = [];
  const afterPartialDelete = recomputeLedgerState(ledger, '2026-11-15').months['2026-11'];
  assert.equal(afterPartialDelete.closingBalances.cash, 9000); // 10000 - 1000
  assert.equal(afterPartialDelete.closingBalances.bank, 5000);
  assert.equal(afterPartialDelete.unpaidExpensesTotal, 2000);

  // Delete expense too
  ledger.expenses = [];
  const afterAllDelete = recomputeLedgerState(ledger, '2026-11-15').months['2026-11'];
  assert.equal(afterAllDelete.closingBalances.cash, 10000);
  assert.equal(afterAllDelete.closingBalances.bank, 5000);
  assert.equal(afterAllDelete.recognizedOperatingExpenses, 0);
  assert.equal(afterAllDelete.unpaidExpensesTotal, 0);
});

test('safeFetchJson marks non-JSON 404 page errors as apiUnavailable=true without masking JSON API errors', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      new Response('The page could not be found', {
        status: 404,
        headers: { 'Content-Type': 'text/plain' },
      });
    const missingApi = await safeFetchJson('/api/auth/login');
    assert.equal(missingApi.ok, false);
    assert.equal(missingApi.status, 404);
    assert.equal(missingApi.apiUnavailable, true);

    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: 'Invalid email or password' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    const realAuthError = await safeFetchJson('/api/auth/login');
    assert.equal(realAuthError.ok, false);
    assert.equal(realAuthError.status, 401);
    assert.equal(realAuthError.apiUnavailable, false);
    assert.equal(realAuthError.error, 'Invalid email or password');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('allocateInvoicePayments distributes multi-item invoice payments accurately without penny drift', () => {
  const mfsIds = ['nagad'];
  const totalPayment = {
    cash: 100,
    bank: 0,
    bkash: 50,
    otherMfs: { nagad: 25 },
    credit: 125,
  };
  const allocations = allocateInvoicePayments(
    [{ totalPrice: 100 }, { totalPrice: 100 }, { totalPrice: 100 }],
    totalPayment,
    mfsIds
  );
  assert.equal(allocations.length, 3);
  assert.equal(sumPaymentAllocation(allocations[0], mfsIds), 100);
  assert.equal(sumPaymentAllocation(allocations[1], mfsIds), 100);
  assert.equal(sumPaymentAllocation(allocations[2], mfsIds), 100);

  const totalCashSum = round2(allocations.reduce((s, a) => s + a.cash, 0));
  const totalBkashSum = round2(allocations.reduce((s, a) => s + a.bkash, 0));
  const totalNagadSum = round2(allocations.reduce((s, a) => s + (a.otherMfs.nagad || 0), 0));
  const totalCreditSum = round2(allocations.reduce((s, a) => s + a.credit, 0));
  assert.equal(totalCashSum, 100);
  assert.equal(totalBkashSum, 50);
  assert.equal(totalNagadSum, 25);
  assert.equal(totalCreditSum, 125);
});

test('buildPartyProfileSummary aggregates saved metadata, phone, entity, purchases, sales, and AP/AR records', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-11';
  ledger.products = [{ id: 'p1', name: 'Basmati Rice', unit: 'KG', createdAt: '2026-11-01T08:00:00Z' }];
  ledger.savedSuppliers = [
    {
      id: 'sup1',
      role: 'supplier',
      name: 'Karim Traders',
      entityName: 'Karim Agro Ltd.',
      phone: '01711002233',
      updatedAt: '2026-11-02T09:00:00Z',
    },
  ];
  ledger.purchases = [
    {
      id: 'pur_k1',
      supplierName: 'Karim Traders',
      supplierEntity: 'Karim Agro Ltd.',
      phone: '01711002233',
      date: '2026-11-03',
      productId: 'p1',
      quantity: 20,
      totalPrice: 2000,
      payments: { cash: 500, bank: 0, bkash: 0, otherMfs: {}, credit: 1500 },
      expectedPaymentDate: '2026-11-28',
      createdAt: '2026-11-03T10:00:00Z',
      updatedAt: '2026-11-03T10:00:00Z',
    },
  ];
  const state = recomputeLedgerState(ledger, '2026-11-29');
  const profile = buildPartyProfileSummary(ledger, state, 'supplier', 'karim traders');
  assert.equal(profile.name, 'Karim Traders');
  assert.equal(profile.entityName, 'Karim Agro Ltd.');
  assert.equal(profile.phone, '01711002233');
  assert.equal(profile.totalPurchases, 2000);
  assert.equal(profile.outstandingPayable, 1500);
  assert.ok(profile.records.some((r) => r.kind === 'purchase' && r.productName === 'Basmati Rice'));
  assert.ok(profile.records.some((r) => r.kind === 'payable' && r.status === 'Unpaid'));
});

test('Recomputed AP/AR due date extension and credit amount adjustment update outstanding and due urgency flags', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-11';
  ledger.products = [{ id: 'p1', name: 'Flour', unit: 'KG', createdAt: '2026-11-01T08:00:00Z' }];
  ledger.purchases = [
    {
      id: 'pur_ap',
      supplierName: 'Dhaka Mills',
      date: '2026-11-10',
      productId: 'p1',
      quantity: 100,
      totalPrice: 5000,
      payments: { cash: 2000, bank: 0, bkash: 0, otherMfs: {}, credit: 3000 },
      expectedPaymentDate: '2026-11-25', // Overdue as of 2026-11-29
      createdAt: '2026-11-10T10:00:00Z',
      updatedAt: '2026-11-10T10:00:00Z',
    },
  ];

  const before = recomputeLedgerState(ledger, '2026-11-29');
  assert.equal(before.payables[0].isOverdue, true);
  assert.equal(before.payables[0].outstandingAmount, 3000);

  // Simulate due date extension + reduced credit adjustment
  ledger.purchases[0].expectedPaymentDate = '2026-12-05';
  ledger.purchases[0].payments.credit = 2000;
  ledger.purchases[0].payments.cash = 3000;
  const after = recomputeLedgerState(ledger, '2026-11-29');
  assert.equal(after.payables[0].isOverdue, false);
  assert.equal(after.payables[0].isDueIn3Days, false);
  assert.equal(after.payables[0].outstandingAmount, 2000);
});

test('mergeLedgers merges transactions across two browsers without overwriting newer data and honors deletions', () => {
  const cloudLedger = createEmptyLedger({
    setupCompleted: true,
    businessName: 'Cloud Updated Shop',
  });
  cloudLedger.lastModifiedAt = '2026-11-29T12:00:00Z';
  cloudLedger.sales = [
    {
      id: 'sale_browser_b',
      customerName: 'Browser B Customer',
      date: '2026-11-29',
      productId: 'p1',
      quantity: 2,
      totalPrice: 500,
      payments: { cash: 500, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-11-29T11:55:00Z',
      updatedAt: '2026-11-29T11:55:00Z',
    },
    {
      id: 'sale_deleted_offline',
      customerName: 'Deleted Sale',
      date: '2026-11-29',
      productId: 'p1',
      quantity: 1,
      totalPrice: 200,
      payments: { cash: 200, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-11-29T09:00:00Z',
      updatedAt: '2026-11-29T09:00:00Z',
    },
  ];

  const offlineClientLedger = createEmptyLedger({
    setupCompleted: true,
    businessName: 'Older Offline Name',
  });
  offlineClientLedger.lastModifiedAt = '2026-11-29T10:30:00Z';
  offlineClientLedger.sales = [
    {
      id: 'sale_offline_a',
      customerName: 'Offline Device A Customer',
      date: '2026-11-29',
      productId: 'p1',
      quantity: 3,
      totalPrice: 900,
      payments: { cash: 900, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-11-29T10:25:00Z',
      updatedAt: '2026-11-29T10:25:00Z',
    },
  ];

  const merged = mergeLedgers(cloudLedger, offlineClientLedger, {
    sale_deleted_offline: '2026-11-29T10:28:00Z',
  });

  // Newer cloud profile name wins, while offline sale from Browser A AND cloud sale from Browser B are both kept
  assert.equal(merged.profile.businessName, 'Cloud Updated Shop');
  assert.equal(merged.lastModifiedAt, '2026-11-29T12:00:00Z');
  assert.ok(merged.sales.some((s) => s.id === 'sale_browser_b'));
  assert.ok(merged.sales.some((s) => s.id === 'sale_offline_a'));
  assert.equal(
    merged.sales.some((s) => s.id === 'sale_deleted_offline'),
    false
  );
});

test('sanitizeLedgerForCloud strips undefined properties deeply and bounds auditLog', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.savedCustomers = [
    {
      id: 'c1',
      role: 'customer',
      name: 'Nabil',
      entityName: undefined,
      phone: undefined,
      updatedAt: '2026-11-29T10:00:00Z',
    },
  ];
  ledger.auditLog = Array.from({ length: 300 }, (_, i) => ({
    id: `aud_${i}`,
    timestamp: '2026-11-29T10:00:00Z',
    action: 'create',
    entityType: 'Sale',
    summary: `Entry ${i}`,
  }));

  const clean = sanitizeLedgerForCloud(ledger);
  assert.equal('entityName' in clean.savedCustomers![0], false);
  assert.equal('phone' in clean.savedCustomers![0], false);
  assert.equal(clean.auditLog.length, 250);
  assert.equal(clean.auditLog[0].id, 'aud_50');
  assert.equal(clean.profile.fontSize, 'medium');
  assert.equal(clean.profile.fontStyle, 'modern');
});

test('typography helpers normalize presets, return valid px scales, and support English & Bangla font stacks', () => {
  assert.equal(normalizeFontSize(undefined), 'medium');
  assert.equal(normalizeFontSize('huge'), 'medium');
  assert.equal(normalizeFontSize('xlarge'), 'xlarge');

  assert.equal(normalizeFontStyle(undefined), 'modern');
  assert.equal(normalizeFontStyle('comic'), 'modern');
  assert.equal(normalizeFontStyle('classic'), 'classic');

  assert.equal(FONT_SIZE_OPTIONS.length, 4);
  assert.equal(getFontSizeBasePx('small'), 14);
  assert.equal(getFontSizeBasePx('medium'), 16);
  assert.equal(getFontSizeBasePx('large'), 18);
  assert.equal(getFontSizeBasePx('xlarge'), 20);

  assert.equal(FONT_STYLE_OPTIONS.length, 4);
  assert.ok(getFontStyleStack('classic').includes('Lora'));
  assert.ok(getFontStyleStack('classic').includes('Noto Serif Bengali'));
  assert.ok(getFontStyleStack('rounded').includes('Baloo Da 2'));
});

test('sanitizeLedgerForCloud preserves valid custom fontSize and fontStyle across sync', () => {
  const ledger = createEmptyLedger({
    setupCompleted: true,
    fontSize: 'large',
    fontStyle: 'classic',
  });
  const clean = sanitizeLedgerForCloud(ledger);
  assert.equal(clean.profile.fontSize, 'large');
  assert.equal(clean.profile.fontStyle, 'classic');
});

test('localUpdateCredentials updates email and password without requiring old password', async () => {
  const reg = await localRegister({
    fullName: 'Test Owner',
    email: 'owner1@example.com',
    password: 'initialPassword1',
    confirmPassword: 'initialPassword1',
  });
  assert.equal(reg.ok, true);

  // Set another existing account to verify duplicate email guard
  await localRegister({
    fullName: 'Other Owner',
    email: 'taken@example.com',
    password: 'otherPassword1',
    confirmPassword: 'otherPassword1',
  });

  // Short password rejected
  const shortRes = await localUpdateCredentials({
    currentEmail: 'owner1@example.com',
    newEmail: 'owner1@example.com',
    newPassword: 'short',
  });
  assert.equal(shortRes.ok, false);

  // Duplicate target email rejected
  const dupRes = await localUpdateCredentials({
    currentEmail: 'owner1@example.com',
    newEmail: 'taken@example.com',
    newPassword: 'newPassword123',
  });
  assert.equal(dupRes.ok, false);

  // Valid update of both email and password with zero old password
  const okRes = await localUpdateCredentials({
    currentEmail: 'owner1@example.com',
    newEmail: 'OwnerUpdated@Example.com',
    newPassword: 'newPassword123',
  });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.updatedEmail, 'ownerupdated@example.com');
  }

  // New email + password works on subsequent login, old credentials rejected
  const oldLogin = await localLogin({
    email: 'owner1@example.com',
    password: 'initialPassword1',
  });
  assert.equal(oldLogin.ok, false);

  const newLogin = await localLogin({
    email: 'ownerupdated@example.com',
    password: 'newPassword123',
  });
  assert.equal(newLogin.ok, true);

  // Demo account password can also be set cleanly without old password
  await localDemoAuth();
  const demoUpd = await localUpdateCredentials({
    currentEmail: 'demo@accountsez.local',
    newEmail: 'demo@accountsez.local',
    newPassword: 'demoPassword99',
  });
  assert.equal(demoUpd.ok, true);
});

test('formatFirebaseAuthError maps credential-already-in-use, provider-already-linked, and requires-recent-login in EN and BN', () => {
  const dupEn = formatFirebaseAuthError({ code: 'auth/credential-already-in-use' }, 'en');
  assert.ok(dupEn.message.toLowerCase().includes('already linked'));
  const dupBn = formatFirebaseAuthError({ code: 'auth/credential-already-in-use' }, 'bn');
  assert.ok(dupBn.message.includes('যুক্ত'));

  const linkedEn = formatFirebaseAuthError({ code: 'auth/provider-already-linked' }, 'en');
  assert.ok(linkedEn.message.toLowerCase().includes('already linked'));
  const linkedBn = formatFirebaseAuthError({ code: 'auth/provider-already-linked' }, 'bn');
  assert.ok(linkedBn.message.includes('যুক্ত'));

  const recentEn = formatFirebaseAuthError({ code: 'auth/requires-recent-login' }, 'en');
  assert.ok(recentEn.message.toLowerCase().includes('without an old password'));
  const recentBn = formatFirebaseAuthError({ code: 'auth/requires-recent-login' }, 'bn');
  assert.ok(recentBn.message.includes('নিরাপত্তার'));
});

test('Zero-unit products are excluded from getSellableProducts, flagged in getOutOfStockProducts, and restored on purchase or edit', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-11';
  ledger.openingBalances.monthKey = '2026-11';
  ledger.openingBalances.cash = 50000;
  ledger.products = [
    { id: 'p1', name: 'Rice', unit: 'KG', createdAt: '2026-11-01T08:00:00Z' },
    { id: 'p2', name: 'Sugar', unit: 'KG', createdAt: '2026-11-01T08:00:00Z' },
    { id: 'p3', name: 'Never Bought', unit: 'Piece', createdAt: '2026-11-01T08:00:00Z' },
  ];
  ledger.openingInventory = [
    { id: 'o1', productId: 'p1', monthKey: '2026-11', quantity: 10, totalCost: 800, date: '2026-11-01' },
    { id: 'o2', productId: 'p2', monthKey: '2026-11', quantity: 5, totalCost: 500, date: '2026-11-01' },
  ];
  ledger.sales = [
    {
      id: 'sal-zero',
      customerName: 'Customer A',
      date: '2026-11-02',
      productId: 'p2',
      quantity: 5,
      totalPrice: 650,
      payments: { cash: 650, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-11-02T10:00:00Z',
      updatedAt: '2026-11-02T10:00:00Z',
    },
  ];

  const stateBefore = recomputeLedgerState(ledger, '2026-11-05');
  const availMap = getSaleAvailabilityMap(ledger, '2026-11-05');
  assert.equal(availMap.p1.availableQty, 10);
  assert.equal(availMap.p1.currentAvgCost, 80);
  assert.equal(availMap.p2.availableQty, 0);
  assert.equal(availMap.p3.availableQty, 0);

  // Only p1 is sellable; p2 (sold out to 0) and p3 (0 opening/purchases) are excluded
  const sellable = getSellableProducts(ledger, '2026-11-05');
  assert.deepEqual(
    sellable.map((p) => p.id),
    ['p1']
  );

  // Purchase reminder lists both 0-unit items
  const outOfStock = getOutOfStockProducts(ledger, stateBefore);
  assert.deepEqual(
    outOfStock.map((p) => p.id),
    ['p2', 'p3']
  );

  // Editing sal-zero keeps p2 selectable and restores its 5 units of availability
  const availEdit = getSaleAvailabilityMap(ledger, '2026-11-02', 'sal-zero');
  assert.equal(availEdit.p2.availableQty, 5);
  const sellableEdit = getSellableProducts(ledger, '2026-11-02', 'sal-zero', ['p2']);
  assert.deepEqual(
    sellableEdit.map((p) => p.id),
    ['p1', 'p2']
  );

  // Purchasing p2 brings it back to Sales list and removes it from Purchase restock reminder
  ledger.purchases.push({
    id: 'pur-restock',
    supplierName: 'Supplier B',
    date: '2026-11-06',
    productId: 'p2',
    quantity: 12,
    totalPrice: 1200,
    payments: { cash: 1200, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
    createdAt: '2026-11-06T09:00:00Z',
    updatedAt: '2026-11-06T09:00:00Z',
  });
  const stateAfter = recomputeLedgerState(ledger, '2026-11-06');
  assert.deepEqual(
    getSellableProducts(ledger, '2026-11-06').map((p) => p.id),
    ['p1', 'p2']
  );
  assert.deepEqual(
    getOutOfStockProducts(ledger, stateAfter).map((p) => p.id),
    ['p3']
  );
});

test('groupPayablesByPartyDate & groupReceivablesByPartyDate combine same-party same-date entries across products and settle/edit cleanly', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-11';
  ledger.openingBalances = { monthKey: '2026-11', cash: 100000, bank: 0, bkash: 0, otherMfs: {} };
  ledger.products = [
    { id: 'p1', name: 'Rice', unit: 'KG', createdAt: '2026-11-01T08:00:00Z' },
    { id: 'p2', name: 'Oil', unit: 'Piece', createdAt: '2026-11-01T08:00:00Z' },
  ];
  ledger.openingInventory = [
    { id: 'o1', productId: 'p1', monthKey: '2026-11', quantity: 100, totalCost: 5000, date: '2026-11-01' },
    { id: 'o2', productId: 'p2', monthKey: '2026-11', quantity: 50, totalCost: 5000, date: '2026-11-01' },
  ];

  // Two supplier purchases on 2026-11-10 for same supplier ("Dhaka Mills" vs "dhaka mills ") across 2 products
  // plus another purchase on 2026-11-11 (different date -> stays separate)
  ledger.purchases = [
    {
      id: 'pur1',
      supplierName: 'Dhaka Mills',
      date: '2026-11-10',
      productId: 'p1',
      quantity: 20,
      totalPrice: 2000,
      payments: { cash: 500, bank: 0, bkash: 0, otherMfs: {}, credit: 1500 },
      expectedPaymentDate: '2026-11-15',
      createdAt: '2026-11-10T09:00:00Z',
      updatedAt: '2026-11-10T09:00:00Z',
    },
    {
      id: 'pur2',
      supplierName: 'dhaka mills ',
      date: '2026-11-10',
      productId: 'p2',
      quantity: 10,
      totalPrice: 3000,
      payments: { cash: 1000, bank: 0, bkash: 0, otherMfs: {}, credit: 2000 },
      expectedPaymentDate: '2026-11-15',
      createdAt: '2026-11-10T09:00:00Z',
      updatedAt: '2026-11-10T09:00:00Z',
    },
    {
      id: 'pur3',
      supplierName: 'Dhaka Mills',
      date: '2026-11-11',
      productId: 'p1',
      quantity: 10,
      totalPrice: 1000,
      payments: { cash: 0, bank: 0, bkash: 0, otherMfs: {}, credit: 1000 },
      expectedPaymentDate: '2026-11-20',
      createdAt: '2026-11-11T09:00:00Z',
      updatedAt: '2026-11-11T09:00:00Z',
    },
  ];

  // Two customer sales on 2026-11-12 to Rahim across Rice & Oil + one to Karim on same date
  ledger.sales = [
    {
      id: 'sal1',
      customerName: 'Rahim',
      date: '2026-11-12',
      productId: 'p1',
      quantity: 10,
      totalPrice: 1500,
      payments: { cash: 500, bank: 0, bkash: 0, otherMfs: {}, credit: 1000 },
      expectedCollectionDate: '2026-11-18',
      createdAt: '2026-11-12T10:00:00Z',
      updatedAt: '2026-11-12T10:00:00Z',
    },
    {
      id: 'sal2',
      customerName: 'Rahim',
      date: '2026-11-12',
      productId: 'p2',
      quantity: 5,
      totalPrice: 2500,
      payments: { cash: 500, bank: 0, bkash: 0, otherMfs: {}, credit: 2000 },
      expectedCollectionDate: '2026-11-18',
      createdAt: '2026-11-12T10:00:00Z',
      updatedAt: '2026-11-12T10:00:00Z',
    },
    {
      id: 'sal3',
      customerName: 'Karim',
      date: '2026-11-12',
      productId: 'p1',
      quantity: 5,
      totalPrice: 800,
      payments: { cash: 0, bank: 0, bkash: 0, otherMfs: {}, credit: 800 },
      createdAt: '2026-11-12T11:00:00Z',
      updatedAt: '2026-11-12T11:00:00Z',
    },
  ];

  const state = recomputeLedgerState(ledger, '2026-11-14');

  // Payables grouped: 2026-11-11 (1000) and 2026-11-10 combined (total 5000, outstanding 3500)
  const groupedAP = groupPayablesByPartyDate(state.payables);
  assert.equal(groupedAP.length, 2);
  const nov10AP = groupedAP.find((g) => g.date === '2026-11-10')!;
  assert.equal(nov10AP.totalAmount, 5000);
  assert.equal(nov10AP.amountAlreadySettled, 1500);
  assert.equal(nov10AP.outstandingAmount, 3500);
  assert.deepEqual(nov10AP.itemIds, ['pur1', 'pur2']);
  assert.equal(nov10AP.productSummary, 'Rice, Oil');
  assert.equal(nov10AP.isDueIn3Days, true);

  // Receivables grouped: Rahim on 2026-11-12 combined (total 4000, outstanding 3000) & Karim separate (800)
  const groupedAR = groupReceivablesByPartyDate(state.receivables);
  assert.equal(groupedAR.length, 2);
  const rahimAR = groupedAR.find((g) => g.partyName === 'Rahim')!;
  assert.equal(rahimAR.totalAmount, 4000);
  assert.equal(rahimAR.amountAlreadySettled, 1000);
  assert.equal(rahimAR.outstandingAmount, 3000);
  assert.deepEqual(rahimAR.itemIds, ['sal1', 'sal2']);

  // Partial settlement of 1750 on Rahim's grouped AR splits cleanly across sal1 (1000) and sal2 (750)
  const settlements = buildGroupSettlements({
    group: rahimAR,
    amount: 1750,
    accountId: 'cash',
    date: '2026-11-14',
    nowIso: '2026-11-14T12:00:00Z',
    idPrefix: 'set_grp',
  });
  assert.equal(settlements.length, 2);
  assert.equal(settlements[0].referenceId, 'sal1');
  assert.equal(settlements[0].amount, 1000);
  assert.equal(settlements[1].referenceId, 'sal2');
  assert.equal(settlements[1].amount, 750);

  ledger.settlements.push(...settlements);
  const afterSettle = recomputeLedgerState(ledger, '2026-11-14');
  const rahimAfter = groupReceivablesByPartyDate(afterSettle.receivables).find(
    (g) => g.partyName === 'Rahim'
  )!;
  assert.equal(rahimAfter.outstandingAmount, 1250);
  assert.equal(rahimAfter.status, 'Partial');

  // PartyProfileModal summary also groups payable/receivable records per date
  const rahimProfile = buildPartyProfileSummary(ledger, afterSettle, 'customer', 'Rahim');
  const arRecords = rahimProfile.records.filter((r) => r.kind === 'receivable');
  assert.equal(arRecords.length, 1);
  assert.equal(arRecords[0].outstandingAmount, 1250);

  // Editing total & credit on grouped AR distributes across items while honoring settledLater floors
  const editedAllocs = allocateGroupCreditEdit(rahimAfter, 4500, 3500);
  assert.equal(
    round2(editedAllocs.reduce((s, a) => s + a.totalAmount, 0)),
    4500
  );
  assert.equal(
    round2(editedAllocs.reduce((s, a) => s + a.creditAmount, 0)),
    3500
  );
  assert.ok(editedAllocs[0].creditAmount >= 1000); // sal1 already had 1000 settledLater
  assert.ok(editedAllocs[1].creditAmount >= 750); // sal2 already had 750 settledLater
});

test('getOutOfStockProducts excludes dismissed product IDs and sanitizeLedgerForCloud preserves dismissedOutOfStockIds', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-11';
  ledger.products = [
    { id: 'p1', name: 'Zero A', unit: 'KG', createdAt: '2026-11-01T08:00:00Z' },
    { id: 'p2', name: 'Zero B', unit: 'Piece', createdAt: '2026-11-01T08:00:00Z' },
  ];
  const state = recomputeLedgerState(ledger, '2026-11-10');
  assert.deepEqual(
    getOutOfStockProducts(ledger, state).map((p) => p.id),
    ['p1', 'p2']
  );

  ledger.profile.dismissedOutOfStockIds = ['p1'];
  assert.deepEqual(
    getOutOfStockProducts(ledger, state).map((p) => p.id),
    ['p2']
  );

  const sanitized = sanitizeLedgerForCloud(ledger);
  assert.deepEqual(sanitized.profile.dismissedOutOfStockIds, ['p1']);
});

test('Payment balance deficit helpers flag insufficient cash/bank/MFS accounts with exact deficit and pass once adjusted', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-11';
  ledger.openingBalances = {
    monthKey: '2026-11',
    cash: 2000,
    bank: 5000,
    bkash: 500,
    otherMfs: { nagad: { amount: 300 } },
  };
  ledger.profile.mfsAccounts = [
    { id: 'bkash', name: 'bKash', nameBn: 'বিকাশ', enabled: true },
    { id: 'nagad', name: 'Nagad', nameBn: 'নগদ (MFS)', enabled: true },
  ];

  const state = recomputeLedgerState(ledger, '2026-11-15');
  // Current month and carried-forward future month return accurate balances
  const novBal = getClosingBalancesAsOfDate(state, '2026-11-15');
  assert.equal(novBal.cash, 2000);
  assert.equal(novBal.bank, 5000);
  assert.equal(novBal.bkash, 500);
  assert.equal(novBal.otherMfs.nagad, 300);

  const futureBal = getClosingBalancesAsOfDate(state, '2026-12-01');
  assert.equal(futureBal.cash, 2000);
  assert.equal(futureBal.otherMfs.nagad, 300);

  // Insufficient Cash (paying 3500 vs 2000 -> deficit 1500) + Nagad (paying 800 vs 300 -> deficit 500), Bank ok, credit ignored
  const deficits = findPaymentBalanceDeficits(
    { cash: 3500, bank: 4000, bkash: 0, otherMfs: { nagad: 800 }, credit: 99999 },
    novBal,
    ['nagad']
  );
  assert.deepEqual(deficits, [
    { accountId: 'cash', available: 2000, paying: 3500, deficit: 1500 },
    { accountId: 'nagad', available: 300, paying: 800, deficit: 500 },
  ]);

  // Adjust payment within available balances (putting excess on credit / Pay Later) -> 0 deficits
  const adjustedDeficits = findPaymentBalanceDeficits(
    { cash: 2000, bank: 4000, bkash: 0, otherMfs: { nagad: 300 }, credit: 2000 },
    novBal,
    ['nagad']
  );
  assert.equal(adjustedDeficits.length, 0);

  // Edit mode: addBackPaymentAllocation lets existing payment re-save without false self-deficit
  const existingPay = { cash: 2000, bank: 0, bkash: 0, otherMfs: {}, credit: 0 };
  ledger.expenses = [
    {
      id: 'exp1',
      categoryId: 'rent',
      categoryName: 'Rent',
      monthKey: '2026-11',
      date: '2026-11-10',
      totalAmount: 2000,
      isAdvanceRent: false,
      advanceMonths: 1,
      payments: existingPay,
      createdAt: '2026-11-10T09:00:00Z',
      updatedAt: '2026-11-10T09:00:00Z',
    },
  ];
  const stateAfterExp = recomputeLedgerState(ledger, '2026-11-15');
  const afterClosing = getClosingBalancesAsOfDate(stateAfterExp, '2026-11-10');
  assert.equal(afterClosing.cash, 0);
  const editBalances = addBackPaymentAllocation(afterClosing, existingPay, ['nagad']);
  assert.equal(editBalances.cash, 2000);
  assert.equal(findPaymentBalanceDeficits(existingPay, editBalances, ['nagad']).length, 0);

  // Single-account settlement deficit (Payables / Unpaid Expense)
  const singleDeficit = findSingleAccountDeficit('bkash', 1250, novBal);
  assert.deepEqual(singleDeficit, {
    accountId: 'bkash',
    available: 500,
    paying: 1250,
    deficit: 750,
  });
  assert.equal(findSingleAccountDeficit('bkash', 500, novBal), null);
});

test('dd/mm/yyyy date formatter and parser convert cleanly and reject invalid calendar dates', () => {
  assert.equal(formatDateDDMMYYYY('2026-12-01'), '01/12/2026');
  assert.equal(formatDateDDMMYYYY('2026-11-28T10:30:00.000Z'), '28/11/2026');
  assert.equal(formatDateDDMMYYYY('1/2/2026'), '01/02/2026');
  assert.equal(formatDateDDMMYYYY(''), '');
  assert.equal(formatDateDDMMYYYY(undefined), '');
  assert.equal(formatDateDDMMYYYY(null), '');

  assert.equal(parseDDMMYYYYToISO('01/12/2026'), '2026-12-01');
  assert.equal(parseDDMMYYYYToISO('1/2/2026'), '2026-02-01');
  assert.equal(parseDDMMYYYYToISO('05-11-2026'), '2026-11-05');
  assert.equal(parseDDMMYYYYToISO('01122026'), '2026-12-01');
  assert.equal(parseDDMMYYYYToISO('29/02/2024'), '2024-02-29'); // leap year
  assert.equal(parseDDMMYYYYToISO('29/02/2026'), null); // non-leap year
  assert.equal(parseDDMMYYYYToISO('31/02/2026'), null);
  assert.equal(parseDDMMYYYYToISO('32/13/2026'), null);
  assert.equal(parseDDMMYYYYToISO('01/12'), null);
  assert.equal(parseDDMMYYYYToISO(''), null);
});

test('buildPartyLedgerStatement computes 3 summary totals and 4-column running balance entries cleanly', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-11';
  ledger.products = [
    { id: 'p1', name: 'Soybean Oil', unit: 'Liter', createdAt: '2026-11-01T08:00:00Z' },
    { id: 'p2', name: 'Refined Sugar', unit: 'KG', createdAt: '2026-11-01T08:00:00Z' },
  ];
  ledger.invoiceRegistry = {
    salesSeq: 1,
    purchasesSeq: 1,
    entries: {
      'purchase::biz_default::meghna traders::2026-11-10': {
        invoiceNumber: 'INV-P-0001',
        createdAt: '2026-11-10T10:00:00Z',
      },
      'sale::biz_default::nadia store::2026-11-12': {
        invoiceNumber: 'INV-S-0001',
        createdAt: '2026-11-12T10:00:00Z',
      },
    },
  };

  ledger.purchases = [
    {
      id: 'pur1',
      supplierName: 'Meghna Traders',
      supplierEntity: 'Meghna Co.',
      phone: '01711111111',
      date: '2026-11-10',
      productId: 'p1',
      quantity: 10,
      totalPrice: 2000,
      payments: { cash: 500, bank: 0, bkash: 0, otherMfs: {}, credit: 1500 },
      createdAt: '2026-11-10T10:00:00Z',
      updatedAt: '2026-11-10T10:00:00Z',
    },
    {
      id: 'pur2',
      supplierName: 'Meghna Traders',
      date: '2026-11-10',
      productId: 'p2',
      quantity: 10,
      totalPrice: 1000,
      payments: { cash: 0, bank: 500, bkash: 0, otherMfs: {}, credit: 500 },
      createdAt: '2026-11-10T10:00:01Z',
      updatedAt: '2026-11-10T10:00:01Z',
    },
  ];
  ledger.settlements = [
    {
      id: 'st1',
      kind: 'ap',
      referenceId: 'pur1',
      date: '2026-11-15',
      amount: 750,
      accountId: 'bkash',
      note: 'Partial settlement',
      createdAt: '2026-11-15T12:00:00Z',
    },
    {
      id: 'st2',
      kind: 'ap',
      referenceId: 'pur2',
      date: '2026-11-15',
      amount: 250,
      accountId: 'bkash',
      note: 'Partial settlement',
      createdAt: '2026-11-15T12:00:00Z',
    },
  ];

  const apStmt = buildPartyLedgerStatement(ledger, 'supplier', 'meghna traders');
  assert.equal(apStmt.totalBilled, 3000);
  assert.equal(apStmt.totalSettled, 2000); // 1000 at purchase + 1000 settlement
  assert.equal(apStmt.netDue, 1000);
  assert.equal(apStmt.entries.length, 3);
  assert.equal(apStmt.entries[0].entryType, 'charge');
  assert.equal(apStmt.entries[0].invoiceNumber, 'INV-P-0001');
  assert.equal(apStmt.entries[0].amount, 3000);
  assert.equal(apStmt.entries[0].runningBalance, 3000);
  assert.equal(apStmt.entries[1].entryType, 'payment');
  assert.equal(apStmt.entries[1].isInitialPayment, true);
  assert.equal(apStmt.entries[1].amount, 1000);
  assert.equal(apStmt.entries[1].runningBalance, 2000);
  assert.equal(apStmt.entries[2].entryType, 'payment');
  assert.equal(apStmt.entries[2].isInitialPayment, false);
  assert.equal(apStmt.entries[2].amount, 1000); // batch consolidated
  assert.equal(apStmt.entries[2].note, 'Partial settlement');
  assert.equal(apStmt.entries[2].runningBalance, 1000);

  // Customer statement
  ledger.sales = [
    {
      id: 'sal1',
      customerName: 'Nadia Store',
      date: '2026-11-12',
      productId: 'p1',
      quantity: 5,
      totalPrice: 1200,
      payments: { cash: 1200, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-11-12T10:00:00Z',
      updatedAt: '2026-11-12T10:00:00Z',
    },
  ];
  const arStmt = buildPartyLedgerStatement(ledger, 'customer', 'Nadia Store');
  assert.equal(arStmt.totalBilled, 1200);
  assert.equal(arStmt.totalSettled, 1200);
  assert.equal(arStmt.netDue, 0);
  assert.equal(arStmt.entries.length, 2);
  assert.equal(arStmt.entries[0].invoiceNumber, 'INV-S-0001');
  assert.equal(arStmt.entries[1].runningBalance, 0);
});

import { computeSaleDraftDailyTargetCascade } from './accounting.ts';

test('Monthly Target Profit combines with monthly fixed expense and persists across months', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-08';
  ledger.profile.monthlyTargetProfit = 13000;
  // Rent of 13,000 in 2026-08 -> totalMonthlyTargetPool = 26,000; Aug 2026 has 27 working days (31 - 4 Fridays) -> 962.96
  // Next month 2026-09 with 0 fixed expenses still carries monthlyTargetProfit = 13,000 -> Sep 2026 has 26 working days -> 500/day
  ledger.expenses = [
    {
      id: 'exp-1',
      categoryId: 'rent',
      categoryName: 'Rent',
      monthKey: '2026-08',
      date: '2026-08-01',
      totalAmount: 13000,
      payments: { cash: 0, bank: 0, bkash: 0, otherMfs: {}, credit: 13000 },
      createdAt: '2026-08-01T09:00:00Z',
      updatedAt: '2026-08-01T09:00:00Z',
    },
  ];
  ledger.openingInventory = [
    { id: 'oi-1', productId: 'p1', monthKey: '2026-08', quantity: 50, totalCost: 5000, date: '2026-08-01' },
  ];
  ledger.products = [
    { id: 'p1', name: 'Rice', unit: 'KG', createdAt: '2026-08-01T08:00:00Z' },
  ];
  ledger.sales = [
    {
      id: 's-sep',
      customerName: 'Rahim',
      date: '2026-09-02',
      productId: 'p1',
      quantity: 1,
      totalPrice: 120,
      payments: { cash: 120, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-09-02T10:00:00Z',
      updatedAt: '2026-09-02T10:00:00Z',
    },
  ];

  const state = recomputeLedgerState(ledger, '2026-09-02');
  const augTarget = state.months['2026-08'].dailyTarget;
  assert.equal(augTarget.monthlyFixedOperatingCosts, 13000);
  assert.equal(augTarget.monthlyTargetProfit, 13000);
  assert.equal(augTarget.totalMonthlyTargetPool, 26000);
  assert.equal(augTarget.baseDailyTarget, Math.round((26000 / augTarget.totalWorkingDays) * 100) / 100);

  const sepTarget = state.months['2026-09'].dailyTarget;
  assert.equal(sepTarget.monthlyFixedOperatingCosts, 0);
  assert.equal(sepTarget.monthlyTargetProfit, 13000);
  assert.equal(sepTarget.totalMonthlyTargetPool, 13000);
  assert.equal(sepTarget.totalWorkingDays, 26); // Sep 2026: 30 days, 4 Fridays
  assert.equal(sepTarget.baseDailyTarget, 500);
});

test('computeSaleDraftDailyTargetCascade reduces remaining target cumulatively only when sales occur', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-09';
  ledger.profile.monthlyTargetProfit = 26000; // Sep 2026 = 26 working days -> 1000/day base target
  ledger.products = [
    { id: 'p1', name: 'Item A', unit: 'Piece', createdAt: '2026-09-01T08:00:00Z' },
  ];
  ledger.openingInventory = [
    { id: 'oi-1', productId: 'p1', monthKey: '2026-09', quantity: 100, totalCost: 10000, date: '2026-09-01' },
  ]; // avgCost = 100
  // Existing sale on 2026-09-01 earned 300 GP (sold 2 @ net 500 -> GP 300)
  ledger.sales = [
    {
      id: 'sal-existing',
      customerName: 'Karim',
      date: '2026-09-01',
      productId: 'p1',
      quantity: 2,
      totalPrice: 500,
      payments: { cash: 500, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-09-01T09:00:00Z',
      updatedAt: '2026-09-01T09:00:00Z',
    },
  ];
  const state = recomputeLedgerState(ledger, '2026-09-02');

  // 1) On 2026-09-01 with existing 300 GP: target = 1000 -> start remaining = 700
  // Row 0: GP 400 -> remainingAfterRow = 300 (red)
  // Row 1 (no price entered yet!): must NOT reduce target -> remainingAfterRow stays 300
  // Row 2: GP 450 -> surplusAfterRow = 150 (green)
  const cascadeWithPrior = computeSaleDraftDailyTargetCascade({
    ledger,
    ledgerState: state,
    saleDate: '2026-09-01',
    lines: [
      { hasPriceEntry: true, grossProfit: 400 },
      { hasPriceEntry: false, grossProfit: -100 },
      { hasPriceEntry: true, grossProfit: 450 },
    ],
  });
  assert.equal(cascadeWithPrior.targetForDate, 1000);
  assert.equal(cascadeWithPrior.savedGpOnDate, 300);
  assert.equal(cascadeWithPrior.rows[0].remainingAfterRow, 300);
  assert.equal(cascadeWithPrior.rows[0].surplusAfterRow, 0);
  assert.equal(cascadeWithPrior.rows[1].remainingAfterRow, 300);
  assert.equal(cascadeWithPrior.rows[2].remainingAfterRow, 0);
  assert.equal(cascadeWithPrior.rows[2].surplusAfterRow, 150);

  // 2) Editing `sal-existing` excludes its own 300 GP so it doesn't double-count
  const cascadeEdit = computeSaleDraftDailyTargetCascade({
    ledger,
    ledgerState: state,
    saleDate: '2026-09-01',
    excludeSaleIds: ['sal-existing'],
    lines: [{ hasPriceEntry: true, grossProfit: 300 }],
  });
  assert.equal(cascadeEdit.savedGpOnDate, 0);
  assert.equal(cascadeEdit.rows[0].remainingAfterRow, 700);

  // 3) Date with no sales yet (2026-09-02): prior missed target adds deficit (1000 + 700/25 = 1028),
  //    and with no draft prices entered yet, target stays completely unreduced
  const cascadeNoSale = computeSaleDraftDailyTargetCascade({
    ledger,
    ledgerState: state,
    saleDate: '2026-09-02',
    lines: [{ hasPriceEntry: false, grossProfit: 0 }],
  });
  assert.equal(cascadeNoSale.savedGpOnDate, 0);
  assert.equal(cascadeNoSale.rows[0].remainingAfterRow, cascadeNoSale.targetForDate);
});

test('AR collection discount settles receivable and reduces accrualNetProfit without inflating Cash', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-10';
  ledger.products = [{ id: 'p1', name: 'Oil', unit: 'Piece', createdAt: '2026-10-01T08:00:00Z' }];
  ledger.openingInventory = [
    { id: 'oi-1', productId: 'p1', monthKey: '2026-10', quantity: 10, totalCost: 1000, date: '2026-10-01' },
  ];
  // Sale with gross 1700 - 200 sale discount = 1500 net totalPrice, 500 cash + 1000 AR
  ledger.sales = [
    {
      id: 'sal-1',
      customerName: 'Nadia Store',
      date: '2026-10-02',
      productId: 'p1',
      quantity: 5,
      totalPrice: 1500,
      discount: 200,
      payments: { cash: 500, bank: 0, bkash: 0, otherMfs: {}, credit: 1000 },
      createdAt: '2026-10-02T10:00:00Z',
      updatedAt: '2026-10-02T10:00:00Z',
    },
  ];
  const beforeSettle = recomputeLedgerState(ledger, '2026-10-05');
  const grouped = groupReceivablesByPartyDate(beforeSettle.receivables);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].outstandingAmount, 1000);

  // Collect 920 cash + 80 discount on 2026-10-05 -> full 1000 settled
  const settlements = buildGroupSettlements({
    group: grouped[0],
    amount: 920,
    discount: 80,
    accountId: 'cash',
    date: '2026-10-05',
    idPrefix: 'set-ar-1',
  });
  assert.equal(settlements.length, 1);
  assert.equal(settlements[0].amount, 920);
  assert.equal(settlements[0].discount, 80);

  ledger.settlements = settlements;
  const afterSettle = recomputeLedgerState(ledger, '2026-10-05');
  assert.equal(afterSettle.receivables[0].outstandingAmount, 0);
  assert.equal(afterSettle.receivables[0].status, 'Received');
  // Cash = 500 immediate + 920 AR cash collection = 1420 (NOT 1500!)
  assert.equal(afterSettle.months['2026-10'].closingBalances.cash, 1420);
  // Gross profit = 1500 - 500 COGS = 1000; AR collection discount = 80; Net Profit = 920
  assert.equal(afterSettle.months['2026-10'].grossProfit, 1000);
  assert.equal(afterSettle.months['2026-10'].arCollectionDiscounts, 80);
  assert.equal(afterSettle.months['2026-10'].accrualNetProfit, 920);

  const stmt = buildPartyLedgerStatement(ledger, 'customer', 'Nadia Store');
  assert.equal(stmt.totalBilled, 1500);
  assert.equal(stmt.totalSettled, 1500);
  assert.equal(stmt.netDue, 0);
});

test('Factory-sourced purchase allows goods price with zero payment and zero payable without creating debt or cash outflow', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-10';
  ledger.openingBalances = { monthKey: '2026-10', cash: 10000, bank: 0, bkash: 0, otherMfs: {} };
  ledger.products = [{ id: 'p1', name: 'Cotton Yarn', unit: 'KG', createdAt: '2026-10-01T08:00:00Z' }];
  ledger.purchases = [
    {
      id: 'pur-fac-1',
      supplierName: 'Dhaka Textile Mill',
      supplySourceType: 'factory',
      date: '2026-10-03',
      productId: 'p1',
      quantity: 50,
      totalPrice: 5000,
      payments: { cash: 0, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-10-03T10:00:00Z',
      updatedAt: '2026-10-03T10:00:00Z',
    },
  ];

  const state = recomputeLedgerState(ledger, '2026-10-10');
  // Inventory valuation & avg cost MUST include the factory goods price
  assert.equal(state.currentStockByProduct.p1.quantity, 50);
  assert.equal(state.currentStockByProduct.p1.totalValue, 5000);
  assert.equal(state.currentStockByProduct.p1.avgCost, 100);
  // Cash & AP MUST remain untouched when no payment or payable was recorded
  assert.equal(state.months['2026-10'].closingBalances.cash, 10000);
  assert.equal(state.months['2026-10'].operatingCashPayments, 0);
  assert.equal(state.payables.length, 0);
  assert.equal(state.payablesSummary.totalOutstanding, 0);

  const profile = buildPartyProfileSummary(ledger, state, 'supplier', 'Dhaka Textile Mill');
  assert.equal(profile.totalPurchases, 5000);
  assert.equal(profile.outstandingPayable, 0);
  const purRecord = profile.records.find((r) => r.kind === 'purchase');
  assert.ok(purRecord);
  assert.equal(purRecord.outstandingAmount, 0);
  assert.equal(purRecord.isNoPayable, true);

  const stmt = buildPartyLedgerStatement(ledger, 'supplier', 'Dhaka Textile Mill');
  assert.equal(stmt.totalBilled, 0);
  assert.equal(stmt.totalSettled, 0);
  assert.equal(stmt.netDue, 0);
});

test('Factory-sourced purchase with partial payment and partial payable tracks exact AP without inflating paid amount', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-10';
  ledger.openingBalances = { monthKey: '2026-10', cash: 10000, bank: 0, bkash: 0, otherMfs: {} };
  ledger.products = [{ id: 'p1', name: 'Denim Fabric', unit: 'Meter', createdAt: '2026-10-01T08:00:00Z' }];
  ledger.purchases = [
    {
      id: 'pur-fac-partial',
      supplierName: 'Padma Spinning',
      supplySourceType: 'factory',
      date: '2026-10-04',
      productId: 'p1',
      quantity: 100,
      totalPrice: 10000,
      payments: { cash: 2000, bank: 0, bkash: 0, otherMfs: {}, credit: 3000 },
      createdAt: '2026-10-04T10:00:00Z',
      updatedAt: '2026-10-04T10:00:00Z',
    },
  ];

  const state = recomputeLedgerState(ledger, '2026-10-10');
  assert.equal(state.months['2026-10'].closingBalances.cash, 8000);
  assert.equal(state.payables.length, 1);
  assert.equal(state.payables[0].amountAlreadyPaid, 2000);
  assert.equal(state.payables[0].outstandingAmount, 3000);

  const stmt = buildPartyLedgerStatement(ledger, 'supplier', 'Padma Spinning');
  assert.equal(stmt.totalBilled, 5000);
  assert.equal(stmt.totalSettled, 2000);
  assert.equal(stmt.netDue, 3000);
});

test('allocateInvoicePayments preserves zero and partial allocations without forcing credit on multi-line factory orders', () => {
  const mfsIds = ['nagad'];
  const items = [{ totalPrice: 400 }, { totalPrice: 800 }];

  const zeroAlloc = allocateInvoicePayments(
    items,
    { cash: 0, bank: 0, bkash: 0, otherMfs: { nagad: 0 }, credit: 0 },
    mfsIds
  );
  assert.equal(zeroAlloc.length, 2);
  assert.equal(sumPaymentAllocation(zeroAlloc[0], mfsIds), 0);
  assert.equal(sumPaymentAllocation(zeroAlloc[1], mfsIds), 0);

  const partialAlloc = allocateInvoicePayments(
    items,
    { cash: 300, bank: 0, bkash: 0, otherMfs: { nagad: 0 }, credit: 150 },
    mfsIds
  );
  assert.equal(partialAlloc[0].cash, 100);
  assert.equal(partialAlloc[0].credit, 50);
  assert.equal(partialAlloc[1].cash, 200);
  assert.equal(partialAlloc[1].credit, 100);
});

test('Multi-item factory purchase with no payment/payable updates inventory, moving-average cost, and subsequent sale COGS like a normal purchase', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.profile.initialMonthKey = '2026-10';
  ledger.openingBalances = { monthKey: '2026-10', cash: 25000, bank: 0, bkash: 0, otherMfs: {} };
  ledger.products = [
    { id: 'p1', name: 'Steel Rod', unit: 'KG', createdAt: '2026-10-01T08:00:00Z' },
    { id: 'p2', name: 'Copper Wire', unit: 'Coil', createdAt: '2026-10-01T08:00:00Z' },
  ];
  ledger.purchases = [
    // Normal vendor purchase of 10 KG Steel Rod @ 100 = 1000
    {
      id: 'pur-vendor-1',
      supplierName: 'Rahman Traders',
      supplySourceType: 'vendor',
      date: '2026-10-02',
      productId: 'p1',
      quantity: 10,
      totalPrice: 1000,
      payments: { cash: 1000, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-10-02T09:00:00Z',
      updatedAt: '2026-10-02T09:00:00Z',
    },
    // Factory purchase (no payment, no payable) of 10 KG Steel Rod @ 200 = 2000 & 5 Coil Copper Wire @ 400 = 2000
    {
      id: 'pur-fac-a',
      invoiceGroupId: 'inv-fac-1',
      supplierName: 'Apex Rolling Mill',
      supplySourceType: 'factory',
      date: '2026-10-05',
      productId: 'p1',
      quantity: 10,
      totalPrice: 2000,
      payments: { cash: 0, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-10-05T10:00:00Z',
      updatedAt: '2026-10-05T10:00:00Z',
    },
    {
      id: 'pur-fac-b',
      invoiceGroupId: 'inv-fac-1',
      supplierName: 'Apex Rolling Mill',
      supplySourceType: 'factory',
      date: '2026-10-05',
      productId: 'p2',
      quantity: 5,
      totalPrice: 2000,
      payments: { cash: 0, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-10-05T10:00:00Z',
      updatedAt: '2026-10-05T10:00:00Z',
    },
  ];
  ledger.sales = [
    {
      id: 'sale-1',
      customerName: 'Karim Enterprise',
      date: '2026-10-06',
      productId: 'p1',
      quantity: 8,
      totalPrice: 2000,
      payments: { cash: 2000, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-10-06T12:00:00Z',
      updatedAt: '2026-10-06T12:00:00Z',
    },
    {
      id: 'sale-2',
      customerName: 'Karim Enterprise',
      date: '2026-10-06',
      productId: 'p2',
      quantity: 2,
      totalPrice: 1100,
      payments: { cash: 1100, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-10-06T12:05:00Z',
      updatedAt: '2026-10-06T12:05:00Z',
    },
  ];

  const state = recomputeLedgerState(ledger, '2026-10-10');
  const sale1 = state.months['2026-10'].sales.find((s) => s.id === 'sale-1');
  const sale2 = state.months['2026-10'].sales.find((s) => s.id === 'sale-2');
  assert.ok(sale1 && sale2);

  // Steel Rod moving average: (1000 + 2000) / (10 + 10) = 150/KG; 8 sold -> COGS 1200, remaining 12 KG = 1800
  assert.equal(sale1.cogs, 1200);
  assert.equal(sale1.grossProfit, 800);
  assert.equal(state.currentStockByProduct.p1.quantity, 12);
  assert.equal(state.currentStockByProduct.p1.avgCost, 150);
  assert.equal(state.currentStockByProduct.p1.totalValue, 1800);

  // Copper Wire: 5 * 400 = 2000; 2 sold -> COGS 800, GP 300, remaining 3 Coil = 1200
  assert.equal(sale2.cogs, 800);
  assert.equal(sale2.grossProfit, 300);
  assert.equal(state.currentStockByProduct.p2.quantity, 3);
  assert.equal(state.currentStockByProduct.p2.avgCost, 400);
  assert.equal(state.currentStockByProduct.p2.totalValue, 1200);

  // Cash: 25000 - 1000 (vendor) + 2000 + 1100 (sales) = 27100; 0 AP created
  assert.equal(state.months['2026-10'].closingBalances.cash, 27100);
  assert.equal(state.months['2026-10'].totalPurchases, 5000);
  assert.equal(state.payables.length, 0);
});



