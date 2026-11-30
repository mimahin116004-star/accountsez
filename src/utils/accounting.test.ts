import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateInvoicePayments,
  buildPartyProfileSummary,
  computeDailyTargetForMonth,
  recomputeLedgerState,
  round2,
  sumPaymentAllocation,
  validateSaleStock,
} from './accounting';
import { safeFetchJson } from './api';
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
