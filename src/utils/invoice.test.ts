import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConsolidatedInvoices,
  buildInvoicePdfFileName,
  computeInvoiceContentHash,
  findConsolidatedInvoiceForRow,
  getOrAssignInvoiceNumber,
  makeInvoiceGroupKey,
  paginateInvoiceItems,
  recordInvoicePreviewOrExport,
} from './invoice';
import { createEmptyLedger } from './demoSeed';

test('Consolidates multiple same-party same-date sales (including repeat product) and separates different dates/customers', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.products = [
    { id: 'prod_1', name: 'Product X', unit: 'Piece', createdAt: '2026-12-01T00:00:00Z' },
    { id: 'prod_2', name: 'Product Y', unit: 'KG', createdAt: '2026-12-01T00:00:00Z' },
  ];
  ledger.savedCustomers = [
    {
      id: 'cust_a',
      role: 'customer',
      name: 'Customer A',
      entityName: 'A Traders',
      phone: '01711111111',
      email: 'a@example.com',
      address: 'House 10, Dhaka',
      addressType: 'home',
      updatedAt: '2026-12-01T08:00:00Z',
    },
  ];
  ledger.sales = [
    {
      id: 'sale_1',
      customerName: 'Customer A',
      date: '2026-12-02',
      productId: 'prod_1',
      quantity: 2,
      totalPrice: 500,
      payments: { cash: 500, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-12-02T09:00:00Z',
      updatedAt: '2026-12-02T09:00:00Z',
    },
    {
      id: 'sale_2',
      customerName: ' customer a ', // same customer, differing whitespace/casing
      customerEmail: 'updated@example.com',
      date: '2026-12-02',
      productId: 'prod_2',
      quantity: 3,
      totalPrice: 300,
      payments: { cash: 300, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-12-02T10:00:00Z',
      updatedAt: '2026-12-02T10:00:00Z',
    },
    {
      id: 'sale_3',
      customerName: 'Customer A',
      date: '2026-12-02',
      productId: 'prod_1', // repeat product on same date with different unit price
      quantity: 1,
      totalPrice: 280,
      payments: { cash: 280, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-12-02T11:00:00Z',
      updatedAt: '2026-12-02T11:00:00Z',
    },
    {
      id: 'sale_4',
      customerName: 'Customer A',
      date: '2026-12-03', // different date -> separate invoice
      productId: 'prod_1',
      quantity: 1,
      totalPrice: 250,
      payments: { cash: 250, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-12-03T09:00:00Z',
      updatedAt: '2026-12-03T09:00:00Z',
    },
    {
      id: 'sale_5',
      customerName: 'Customer B',
      date: '2026-12-02', // different customer -> separate invoice
      productId: 'prod_2',
      quantity: 4,
      totalPrice: 400,
      payments: { cash: 400, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-12-02T12:00:00Z',
      updatedAt: '2026-12-02T12:00:00Z',
    },
  ];

  const invoices = buildConsolidatedInvoices(ledger, 'sale', 'biz_main');
  assert.equal(invoices.length, 3);

  const custADec2 = findConsolidatedInvoiceForRow(ledger, 'sale', 'biz_main', 'sale_2');
  assert.ok(custADec2);
  assert.equal(custADec2.items.length, 3);
  assert.deepEqual(
    custADec2.items.map((i) => [i.sl, i.productName, i.quantity, i.unitPrice, i.totalPrice]),
    [
      [1, 'Product X', 2, 250, 500],
      [2, 'Product Y', 3, 100, 300],
      [3, 'Product X', 1, 280, 280],
    ]
  );
  assert.equal(custADec2.subtotal, 1080);
  assert.equal(custADec2.grandTotal, 1080);
  assert.equal(custADec2.partyEmail, 'updated@example.com');
  assert.equal(custADec2.partyAddress, 'House 10, Dhaka');
  assert.equal(custADec2.partyAddressType, 'home');
  assert.equal(custADec2.partyPhone, '01711111111');
  assert.equal(custADec2.partyEntity, 'A Traders');
});

test('Consolidates multiple same-supplier same-date purchases and omits missing optional email/address', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.products = [
    { id: 'p1', name: 'Flour', unit: 'KG', createdAt: '2026-12-01T00:00:00Z' },
    { id: 'p2', name: 'Sugar', unit: 'KG', createdAt: '2026-12-01T00:00:00Z' },
  ];
  ledger.purchases = [
    {
      id: 'pur_1',
      supplierName: 'Supplier B',
      phone: '01800000000',
      supplierEmail: '   ',
      supplierAddress: '',
      date: '2026-12-02',
      productId: 'p1',
      quantity: 10,
      totalPrice: 700,
      payments: { cash: 700, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-12-02T08:00:00Z',
      updatedAt: '2026-12-02T08:00:00Z',
    },
    {
      id: 'pur_2',
      supplierName: 'Supplier B',
      date: '2026-12-02',
      productId: 'p2',
      quantity: 5,
      totalPrice: 400,
      payments: { cash: 0, bank: 0, bkash: 0, otherMfs: {}, credit: 400 },
      createdAt: '2026-12-02T09:00:00Z',
      updatedAt: '2026-12-02T09:00:00Z',
    },
  ];

  const invoices = buildConsolidatedInvoices(ledger, 'purchase', 'biz_1');
  assert.equal(invoices.length, 1);
  assert.equal(invoices[0].items.length, 2);
  assert.equal(invoices[0].grandTotal, 1100);
  assert.equal(invoices[0].partyEmail, undefined);
  assert.equal(invoices[0].partyAddress, undefined);
  assert.equal(invoices[0].partyAddressType, undefined);
  assert.equal(invoices[0].partyPhone, '01800000000');
});

test('Separate sequential numbering for Sales vs Purchases & idempotent reuse without duplicates', () => {
  const kSale1 = makeInvoiceGroupKey('sale', 'biz_1', 'Rahim', '2026-12-02');
  const kSale2 = makeInvoiceGroupKey('sale', 'biz_1', 'Karim', '2026-12-02');
  const kPur1 = makeInvoiceGroupKey('purchase', 'biz_1', 'Rahim', '2026-12-02');

  const r1 = getOrAssignInvoiceNumber(undefined, 'sale', kSale1, '2026-12-02T10:00:00Z');
  assert.equal(r1.invoiceNumber, 'INV-S-0001');
  assert.equal(r1.changed, true);

  // Repeated download of exact same group reuses INV-S-0001 with changed: false
  const r1Repeat = getOrAssignInvoiceNumber(r1.registry, 'sale', kSale1, '2026-12-02T10:05:00Z');
  assert.equal(r1Repeat.invoiceNumber, 'INV-S-0001');
  assert.equal(r1Repeat.changed, false);

  // Purchase uses separate sequence starting at INV-P-0001
  const rPur1 = getOrAssignInvoiceNumber(r1Repeat.registry, 'purchase', kPur1, '2026-12-02T10:06:00Z');
  assert.equal(rPur1.invoiceNumber, 'INV-P-0001');
  assert.equal(rPur1.changed, true);

  // Second sale increments sales sequence independently to INV-S-0002
  const r2 = getOrAssignInvoiceNumber(rPur1.registry, 'sale', kSale2, '2026-12-02T10:07:00Z');
  assert.equal(r2.invoiceNumber, 'INV-S-0002');
  assert.equal(r2.changed, true);
  assert.equal(r2.registry.salesSeq, 2);
  assert.equal(r2.registry.purchasesSeq, 1);
});

test('Multi-page invoice pagination splits rows cleanly with no clipping and valid filenames', () => {
  const items = Array.from({ length: 30 }, (_, i) => i + 1);
  const pages = paginateInvoiceItems(items, 11, 16);
  assert.equal(pages.length, 3);
  assert.equal(pages[0].length, 11);
  assert.equal(pages[1].length, 16);
  assert.equal(pages[2].length, 3);
  assert.deepEqual(pages.flat(), items);

  const fileName = buildInvoicePdfFileName('INV-S-0001', 'Tariqul Islam / Shop', '2026-12-02');
  assert.equal(fileName, 'INV-S-0001_Tariqul_Islam_Shop_2026-12-02.pdf');
});

test('Aggregates split payments, other MFS, AR/AP credit, and expected receive/pay dates per consolidated invoice', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.products = [
    { id: 'p1', name: 'Item One', unit: 'Piece', createdAt: '2026-12-01T00:00:00Z' },
    { id: 'p2', name: 'Item Two', unit: 'KG', createdAt: '2026-12-01T00:00:00Z' },
  ];
  ledger.sales = [
    {
      id: 's1',
      customerName: 'Nabil Store',
      date: '2026-12-02',
      productId: 'p1',
      quantity: 2,
      totalPrice: 1000,
      payments: { cash: 300, bank: 200, bkash: 100, otherMfs: { nagad: 150 }, credit: 250 },
      expectedCollectionDate: '2026-12-15',
      createdAt: '2026-12-02T09:00:00Z',
      updatedAt: '2026-12-02T09:00:00Z',
    },
    {
      id: 's2',
      customerName: 'Nabil Store',
      date: '2026-12-02',
      productId: 'p2',
      quantity: 1,
      totalPrice: 500,
      payments: { cash: 100, bank: 0, bkash: 50, otherMfs: { nagad: 50 }, credit: 300 },
      expectedCollectionDate: '2026-12-10',
      createdAt: '2026-12-02T10:00:00Z',
      updatedAt: '2026-12-02T10:00:00Z',
    },
  ];
  ledger.purchases = [
    {
      id: 'pu1',
      supplierName: 'Padma Mills',
      date: '2026-12-02',
      productId: 'p1',
      quantity: 10,
      totalPrice: 2000,
      payments: { cash: 500, bank: 500, bkash: 0, otherMfs: {}, credit: 1000 },
      expectedPaymentDate: '2026-12-20',
      createdAt: '2026-12-02T08:00:00Z',
      updatedAt: '2026-12-02T08:00:00Z',
    },
  ];

  const saleInv = buildConsolidatedInvoices(ledger, 'sale', 'biz_1')[0];
  assert.equal(saleInv.paymentSummary.cash, 400);
  assert.equal(saleInv.paymentSummary.bank, 200);
  assert.equal(saleInv.paymentSummary.bkash, 150);
  assert.deepEqual(saleInv.paymentSummary.otherMfs, { nagad: 200 });
  assert.equal(saleInv.paymentSummary.immediateTotal, 950);
  assert.equal(saleInv.paymentSummary.credit, 550);
  assert.deepEqual(saleInv.paymentSummary.expectedDates, ['2026-12-10', '2026-12-15']);

  const purInv = buildConsolidatedInvoices(ledger, 'purchase', 'biz_1')[0];
  assert.equal(purInv.paymentSummary.cash, 500);
  assert.equal(purInv.paymentSummary.bank, 500);
  assert.equal(purInv.paymentSummary.bkash, 0);
  assert.equal(purInv.paymentSummary.immediateTotal, 1000);
  assert.equal(purInv.paymentSummary.credit, 1000);
  assert.deepEqual(purInv.paymentSummary.expectedDates, ['2026-12-20']);
});

test('Detects order edits via contentHash and marks regenerated invoice as Revised cleanly', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.products = [
    { id: 'p1', name: 'Shagun Door', unit: 'Piece', createdAt: '2026-12-01T00:00:00Z' },
  ];
  ledger.sales = [
    {
      id: 's1',
      customerName: 'Abdul Karim',
      date: '2026-12-02',
      productId: 'p1',
      quantity: 2,
      totalPrice: 10000,
      payments: { cash: 10000, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-12-02T09:00:00Z',
      updatedAt: '2026-12-02T09:00:00Z',
    },
  ];

  const inv1 = buildConsolidatedInvoices(ledger, 'sale', 'biz_1')[0];
  const hash1 = computeInvoiceContentHash(inv1);
  assert.equal(hash1.length, 16);

  const firstGen = recordInvoicePreviewOrExport(
    ledger.invoiceRegistry,
    'sale',
    inv1.groupKey,
    hash1,
    '2026-12-02T09:05:00Z'
  );
  assert.equal(firstGen.invoiceNumber, 'INV-S-0001');
  assert.equal(firstGen.revisionCount, 0);
  assert.equal(firstGen.isRevised, false);
  assert.equal(firstGen.changed, true);

  // Re-opening unchanged order does NOT mark Revised
  const repeatGen = recordInvoicePreviewOrExport(
    firstGen.registry,
    'sale',
    inv1.groupKey,
    hash1,
    '2026-12-02T09:06:00Z'
  );
  assert.equal(repeatGen.revisionCount, 0);
  assert.equal(repeatGen.isRevised, false);
  assert.equal(repeatGen.changed, false);

  // Edit quantity/price in ledger
  ledger.invoiceRegistry = repeatGen.registry;
  ledger.sales[0] = {
    ...ledger.sales[0],
    quantity: 3,
    totalPrice: 15000,
    payments: { cash: 10000, bank: 0, bkash: 0, otherMfs: {}, credit: 5000 },
    expectedCollectionDate: '2026-12-20',
  };

  // Even before recording again, consolidated invoice flags isRevised: true
  const invEdited = buildConsolidatedInvoices(ledger, 'sale', 'biz_1')[0];
  assert.equal(invEdited.isRevised, true);
  assert.equal(invEdited.revisionCount, 1);

  const hash2 = computeInvoiceContentHash(invEdited);
  assert.notEqual(hash2, hash1);

  const secondGen = recordInvoicePreviewOrExport(
    ledger.invoiceRegistry,
    'sale',
    invEdited.groupKey,
    hash2,
    '2026-12-02T09:10:00Z'
  );
  assert.equal(secondGen.invoiceNumber, 'INV-S-0001');
  assert.equal(secondGen.revisionCount, 1);
  assert.equal(secondGen.isRevised, true);
  assert.equal(secondGen.changed, true);
});

test('Propagates locked *Bn fields for product, party name, entity, and address to consolidated invoices', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.products = [
    {
      id: 'prod_bn_1',
      name: 'Teak Frame',
      nameBn: 'বিশেষ সেগুন ফ্রেম',
      unit: 'Piece',
      createdAt: '2026-12-01T00:00:00Z',
    },
  ];
  ledger.savedCustomers = [
    {
      id: 'cust_bn_1',
      role: 'customer',
      name: 'Nadia Traders',
      nameBn: 'নাদিয়া ট্রেডার্স (কাস্টম)',
      entityName: 'Nadia Ent',
      entityNameBn: 'নাদিয়া এন্টারপ্রাইজ লি.',
      address: 'Keraniganj, Dhaka',
      addressBn: 'কোনাখোলা, কেরানীগঞ্জ, ঢাকা',
      updatedAt: '2026-12-01T09:00:00Z',
    },
  ];
  ledger.sales = [
    {
      id: 'sal_bn_1',
      customerName: 'Nadia Traders',
      customerNameBn: 'নাদিয়া ট্রেডার্স (কাস্টম)',
      customerEntity: 'Nadia Ent',
      customerEntityBn: 'নাদিয়া এন্টারপ্রাইজ লি.',
      customerAddress: 'Keraniganj, Dhaka',
      customerAddressBn: 'কোনাখোলা, কেরানীগঞ্জ, ঢাকা',
      date: '2026-12-05',
      productId: 'prod_bn_1',
      quantity: 2,
      totalPrice: 4000,
      payments: { cash: 4000, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-12-05T09:00:00Z',
      updatedAt: '2026-12-05T09:00:00Z',
    },
  ];

  const inv = buildConsolidatedInvoices(ledger, 'sale', 'biz_1')[0];
  assert.equal(inv.partyNameBn, 'নাদিয়া ট্রেডার্স (কাস্টম)');
  assert.equal(inv.partyEntityBn, 'নাদিয়া এন্টারপ্রাইজ লি.');
  assert.equal(inv.partyAddressBn, 'কোনাখোলা, কেরানীগঞ্জ, ঢাকা');
  assert.equal(inv.items[0]?.productNameBn, 'বিশেষ সেগুন ফ্রেম');
});

test('Attaches customNote from invoiceRegistry without forcing isRevised', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.products = [
    { id: 'p1', name: 'Cement Bag', unit: 'Piece', createdAt: '2026-12-01T00:00:00Z' },
  ];
  ledger.sales = [
    {
      id: 's1',
      customerName: 'Karim',
      date: '2026-12-05',
      productId: 'p1',
      quantity: 5,
      totalPrice: 2500,
      payments: { cash: 2500, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-12-05T08:00:00Z',
      updatedAt: '2026-12-05T08:00:00Z',
    },
  ];
  const baseInv = buildConsolidatedInvoices(ledger, 'sale', 'biz_1')[0];
  const hash = computeInvoiceContentHash(baseInv);
  const recorded = recordInvoicePreviewOrExport(
    ledger.invoiceRegistry,
    'sale',
    baseInv.groupKey,
    hash
  );
  recorded.registry.entries[baseInv.groupKey] = {
    ...recorded.registry.entries[baseInv.groupKey],
    customNote: 'Deliver before 5 PM at gate 2.',
  };
  ledger.invoiceRegistry = recorded.registry;

  const invWithNote = buildConsolidatedInvoices(ledger, 'sale', 'biz_1')[0];
  assert.equal(invWithNote.customNote, 'Deliver before 5 PM at gate 2.');
  assert.equal(invWithNote.isRevised, false);
});

test('Attaches customImageDataUrl from invoiceRegistry without forcing isRevised', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.products = [
    { id: 'p1', name: 'Steel Pipe', unit: 'Piece', createdAt: '2026-12-01T00:00:00Z' },
  ];
  ledger.sales = [
    {
      id: 's1',
      customerName: 'Hasan',
      date: '2026-12-06',
      productId: 'p1',
      quantity: 3,
      totalPrice: 1500,
      payments: { cash: 1500, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-12-06T08:00:00Z',
      updatedAt: '2026-12-06T08:00:00Z',
    },
  ];
  const baseInv = buildConsolidatedInvoices(ledger, 'sale', 'biz_1')[0];
  const hash = computeInvoiceContentHash(baseInv);
  const recorded = recordInvoicePreviewOrExport(
    ledger.invoiceRegistry,
    'sale',
    baseInv.groupKey,
    hash
  );
  const sampleImg = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  recorded.registry.entries[baseInv.groupKey] = {
    ...recorded.registry.entries[baseInv.groupKey],
    customImageDataUrl: sampleImg,
    customImageScale: 165,
  };
  ledger.invoiceRegistry = recorded.registry;

  const invWithImage = buildConsolidatedInvoices(ledger, 'sale', 'biz_1')[0];
  assert.equal(invWithImage.customImageDataUrl, sampleImg);
  assert.equal(invWithImage.customImageScale, 165);
  assert.equal(invWithImage.customImages?.length, 1);
  assert.equal(invWithImage.isRevised, false);

  recorded.registry.entries[baseInv.groupKey] = {
    ...recorded.registry.entries[baseInv.groupKey],
    customImages: [
      { id: 'img-a', dataUrl: sampleImg, xPx: 40, yPx: 620, scale: 95, naturalWidth: 200, naturalHeight: 120 },
      { id: 'img-b', dataUrl: sampleImg, xPx: 320, yPx: 1180, scale: 125, naturalWidth: 240, naturalHeight: 140 },
    ],
  };
  ledger.invoiceRegistry = recorded.registry;
  const invMulti = buildConsolidatedInvoices(ledger, 'sale', 'biz_1')[0];
  assert.equal(invMulti.customImages?.length, 2);
  assert.equal(invMulti.customImages?.[1]?.yPx, 1180);
  assert.equal(invMulti.isRevised, false);
});

test('Propagates per-item sale discount into ConsolidatedInvoice subtotal, totalDiscount, and grandTotal', () => {
  const ledger = createEmptyLedger({ setupCompleted: true });
  ledger.products = [
    { id: 'p1', name: 'Rice Bag', unit: 'Piece', createdAt: '2026-12-01T00:00:00Z' },
  ];
  ledger.sales = [
    {
      id: 's-disc-1',
      customerName: 'Nadia Store',
      date: '2026-12-10',
      productId: 'p1',
      quantity: 2,
      totalPrice: 2800, // net after 200 discount (gross 3000)
      discount: 200,
      payments: { cash: 2800, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
      createdAt: '2026-12-10T08:00:00Z',
      updatedAt: '2026-12-10T08:00:00Z',
    },
  ];
  const inv = buildConsolidatedInvoices(ledger, 'sale', 'biz_1')[0];
  assert.equal(inv.subtotal, 3000);
  assert.equal(inv.totalDiscount, 200);
  assert.equal(inv.grandTotal, 2800);
  assert.equal(inv.items[0]?.unitPrice, 1500);
  assert.equal(inv.items[0]?.discount, 200);
  assert.equal(inv.items[0]?.grossTotalPrice, 3000);
  assert.equal(inv.items[0]?.totalPrice, 2800);
});







