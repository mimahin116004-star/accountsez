import assert from 'node:assert/strict';
import test from 'node:test';
import type { LedgerData } from '../types/ledger.ts';
import {
  createCloudBusinessWithAdapter,
  runUserCloudBootstrapWithAdapter,
  saveCloudBusinessWorkspaceWithAdapter,
  switchCloudActiveBusinessWithAdapter,
  type CloudBusinessDoc,
  type CloudFirestoreAdapter,
  type CloudUserProfileDoc,
} from './cloudSyncEngine.ts';
import { createDemoLedger, createEmptyLedger } from './demoSeed.ts';
import { getOrAssignInvoiceNumber } from './invoice.ts';
import {
  findUndefinedPaths,
  hydrateCloudLedger,
  mergeLedgers,
  sanitizeLedgerForCloud,
  stripUndefinedDeep,
  validateFirestorePayload,
} from './ledgerMerge.ts';

class FakeServerTimestampSentinel {
  readonly _methodName = 'serverTimestamp';
}

function assertNoUndefinedInFirestorePayload(value: unknown, path = ''): void {
  if (value === undefined) {
    throw new Error(
      `Function setDoc() called with invalid data. Unsupported field value: undefined (found in field ${path})`
    );
  }
  if (value === null || typeof value !== 'object') return;
  if (value instanceof FakeServerTimestampSentinel || value instanceof Date) return;
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertNoUndefinedInFirestorePayload(item, `${path}[${idx}]`));
    return;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const childPath = path ? `${path}.${k}` : k;
    if (v === undefined) {
      throw new Error(
        `Function setDoc() called with invalid data. Unsupported field value: undefined (found in field ${childPath})`
      );
    }
    assertNoUndefinedInFirestorePayload(v, childPath);
  }
}

function resolveSentinels(value: unknown, nowIso: string): unknown {
  if (value instanceof FakeServerTimestampSentinel) return nowIso;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => resolveSentinels(item, nowIso));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = resolveSentinels(v, nowIso);
  }
  return out;
}

class InMemoryStrictFirestore {
  users = new Map<string, Record<string, unknown>>();
  businesses = new Map<string, Map<string, Record<string, unknown>>>();
  writeLog: Array<{ op: string; path: string }> = [];

  createAdapter(): CloudFirestoreAdapter {
    const self = this;
    return {
      async getUserDoc(uid) {
        const doc = self.users.get(uid);
        return doc ? (structuredClone(doc) as unknown as CloudUserProfileDoc) : null;
      },
      async setUserDoc(uid, payload) {
        assertNoUndefinedInFirestorePayload(payload, `users/${uid}`);
        self.writeLog.push({ op: 'setDoc', path: `users/${uid}` });
        self.users.set(
          uid,
          resolveSentinels(payload, new Date().toISOString()) as Record<string, unknown>
        );
      },
      async updateUserDoc(uid, payload, throwOnError = true) {
        assertNoUndefinedInFirestorePayload(payload, `users/${uid}`);
        const existing = self.users.get(uid);
        if (!existing) {
          if (!throwOnError) return false;
          const err = new Error(`No document to update: users/${uid}`) as Error & { code: string };
          err.code = 'not-found';
          throw err;
        }
        self.writeLog.push({ op: 'updateDoc', path: `users/${uid}` });
        const resolved = resolveSentinels(payload, new Date().toISOString()) as Record<
          string,
          unknown
        >;
        self.users.set(uid, { ...existing, ...resolved });
        return true;
      },
      async listBusinessDocs(uid) {
        const map = self.businesses.get(uid);
        if (!map) return [];
        return Array.from(map.entries())
          .filter(([, data]) => data.uid === uid)
          .map(([id, data]) => ({
            id,
            data: structuredClone(data) as unknown as CloudBusinessDoc,
          }));
      },
      async getBusinessDoc(uid, businessId) {
        const doc = self.businesses.get(uid)?.get(businessId);
        return doc ? (structuredClone(doc) as unknown as CloudBusinessDoc) : null;
      },
      async setBusinessDoc(uid, businessId, payload) {
        assertNoUndefinedInFirestorePayload(payload, `users/${uid}/businesses/${businessId}`);
        self.writeLog.push({ op: 'setDoc', path: `users/${uid}/businesses/${businessId}` });
        let map = self.businesses.get(uid);
        if (!map) {
          map = new Map();
          self.businesses.set(uid, map);
        }
        map.set(
          businessId,
          resolveSentinels(payload, new Date().toISOString()) as Record<string, unknown>
        );
      },
      async updateBusinessDoc(uid, businessId, payload) {
        assertNoUndefinedInFirestorePayload(payload, `users/${uid}/businesses/${businessId}`);
        const map = self.businesses.get(uid);
        const existing = map?.get(businessId);
        if (!existing) {
          const err = new Error(
            `No document to update: users/${uid}/businesses/${businessId}`
          ) as Error & { code: string };
          err.code = 'not-found';
          throw err;
        }
        self.writeLog.push({ op: 'updateDoc', path: `users/${uid}/businesses/${businessId}` });
        const resolved = resolveSentinels(payload, new Date().toISOString()) as Record<
          string,
          unknown
        >;
        map!.set(businessId, { ...existing, ...resolved });
      },
      serverTimestamp: () => new FakeServerTimestampSentinel(),
    };
  }
}

test('Validation helpers preserve null, 0, false, and "" while stripping undefined and catching paths', () => {
  const sample = {
    uid: 'u_1',
    fullName: 'Tariqul',
    email: 'tariq@gmail.com',
    activeBusinessId: 'biz_default',
    nested: {
      zeroBalance: 0,
      flagFalse: false,
      emptyString: '',
      nullableField: null,
      badUndefined: undefined,
      arr: [1, undefined, { x: undefined, y: 0 }],
    },
    ts: new FakeServerTimestampSentinel(),
  };

  const paths = findUndefinedPaths(sample);
  assert.deepEqual(paths, ['nested.badUndefined', 'nested.arr[1]', 'nested.arr[2].x']);

  const cleaned = stripUndefinedDeep(sample);
  assert.equal(cleaned.nested.zeroBalance, 0);
  assert.equal(cleaned.nested.flagFalse, false);
  assert.equal(cleaned.nested.emptyString, '');
  assert.equal(cleaned.nested.nullableField, null);
  assert.equal('badUndefined' in cleaned.nested, false);
  assert.deepEqual(cleaned.nested.arr, [1, { y: 0 }]);
  assert.ok(cleaned.ts instanceof FakeServerTimestampSentinel);
  assert.deepEqual(findUndefinedPaths(cleaned), []);
});

test('Regression: createEmptyLedger and sanitizeLedgerForCloud never leave ledger.invoiceRegistry undefined', () => {
  const empty = createEmptyLedger();
  assert.deepEqual(empty.invoiceRegistry, { salesSeq: 0, purchasesSeq: 0, entries: {} });

  const demo = createDemoLedger();
  assert.deepEqual(demo.invoiceRegistry, { salesSeq: 0, purchasesSeq: 0, entries: {} });

  // Simulate legacy ledger object missing invoiceRegistry entirely
  const legacy = { ...createEmptyLedger() } as Partial<LedgerData>;
  delete legacy.invoiceRegistry;

  const sanitized = sanitizeLedgerForCloud(legacy as LedgerData);
  assert.deepEqual(sanitized.invoiceRegistry, { salesSeq: 0, purchasesSeq: 0, entries: {} });
  assert.deepEqual(findUndefinedPaths(sanitized), []);
});

test('Scenario 1: New Google account registration initializes user & biz_default cleanly without undefined', async () => {
  const firestore = new InMemoryStrictFirestore();
  const adapter = firestore.createAdapter();

  const boot = await runUserCloudBootstrapWithAdapter(adapter, {
    uid: 'google_uid_new_1',
    email: 'NewSeller@Gmail.com',
    displayName: 'Rahim Mia',
  });

  assert.equal(boot.user.id, 'google_uid_new_1');
  assert.equal(boot.user.email, 'newseller@gmail.com');
  assert.equal(boot.activeBusinessId, 'biz_default');
  assert.deepEqual(boot.ledgersByBusiness.biz_default.invoiceRegistry, {
    salesSeq: 0,
    purchasesSeq: 0,
    entries: {},
  });

  const savedUser = firestore.users.get('google_uid_new_1');
  const savedBiz = firestore.businesses.get('google_uid_new_1')?.get('biz_default');
  assert.ok(savedUser);
  assert.ok(savedBiz);
  assert.equal(savedBiz.uid, 'google_uid_new_1');
  assert.equal(savedBiz.businessId, 'biz_default');
  assert.deepEqual(
    (savedBiz.ledger as LedgerData).invoiceRegistry,
    { salesSeq: 0, purchasesSeq: 0, entries: {} }
  );
  assert.deepEqual(findUndefinedPaths(savedBiz), []);
});

test('Scenario 2 & 3: Existing Google account login & cross-browser login load exact cloud data without overwriting', async () => {
  const firestore = new InMemoryStrictFirestore();
  const adapterBrowserA = firestore.createAdapter();

  // Browser A: First login and record real business data
  await runUserCloudBootstrapWithAdapter(adapterBrowserA, {
    uid: 'uid_existing_shop',
    email: 'shopowner@gmail.com',
    displayName: 'Karim Enterprise',
  });

  const populated = createEmptyLedger({
    businessName: 'Karim Enterprise',
    phone: '01711000000',
    email: 'billing@karim.com',
    address: 'Motijheel, Dhaka',
    setupCompleted: true,
  });
  populated.openingBalances.cash = 50000;
  populated.sales.push({
    id: 'sale_1',
    date: '2026-12-01',
    productId: 'prod_1',
    quantity: 5,
    totalPrice: 10000,
    payments: { cash: 6000, bank: 0, bkash: 0, otherMfs: {}, credit: 4000 },
    customerName: 'Jamal Store',
    phone: '01811000000',
    customerEmail: 'jamal@example.com',
    customerAddress: 'Mirpur-10',
    expectedCollectionDate: '2026-12-10',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  });

  await saveCloudBusinessWorkspaceWithAdapter(
    adapterBrowserA,
    'uid_existing_shop',
    'biz_default',
    populated,
    {}
  );

  // Browser B: Clean adapter, same Firebase uid logs in from another browser
  const adapterBrowserB = firestore.createAdapter();
  const writeCountBefore = firestore.writeLog.length;

  const bootBrowserB = await runUserCloudBootstrapWithAdapter(adapterBrowserB, {
    uid: 'uid_existing_shop',
    email: 'shopowner@gmail.com',
    displayName: 'Karim Enterprise',
  });

  // Zero workspace overwrite writes happened during existing user login
  assert.equal(firestore.writeLog.length, writeCountBefore);
  assert.equal(bootBrowserB.ledgersByBusiness.biz_default.profile.businessName, 'Karim Enterprise');
  assert.equal(bootBrowserB.ledgersByBusiness.biz_default.openingBalances.cash, 50000);
  assert.equal(bootBrowserB.ledgersByBusiness.biz_default.sales.length, 1);
  assert.equal(bootBrowserB.ledgersByBusiness.biz_default.sales[0].customerName, 'Jamal Store');

  // Verify user isolation: another UID sees none of Karim's records
  const bootOther = await runUserCloudBootstrapWithAdapter(adapterBrowserB, {
    uid: 'uid_other_user',
    email: 'other@gmail.com',
    displayName: 'Other Owner',
  });
  assert.equal(bootOther.ledgersByBusiness.biz_default.sales.length, 0);
  assert.equal(bootOther.ledgersByBusiness.biz_default.openingBalances.cash, 0);
});

test('Scenario 4 & 5: Legacy empty/undefined invoiceRegistry & populated invoiceRegistry records are preserved cleanly', async () => {
  const firestore = new InMemoryStrictFirestore();
  const adapter = firestore.createAdapter();

  // Seed legacy cloud user doc whose business ledger completely omits invoiceRegistry
  const legacyLedger = createEmptyLedger({ businessName: 'Legacy Shop', setupCompleted: true });
  delete (legacyLedger as Partial<LedgerData>).invoiceRegistry;
  legacyLedger.openingBalances.bank = 25000;

  firestore.users.set('uid_legacy', {
    uid: 'uid_legacy',
    fullName: 'Legacy Owner',
    email: 'legacy@gmail.com',
    activeBusinessId: 'biz_default',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  });
  firestore.businesses.set(
    'uid_legacy',
    new Map([
      [
        'biz_default',
        {
          uid: 'uid_legacy',
          businessId: 'biz_default',
          businessName: 'Legacy Shop',
          theme: 'emerald',
          language: 'en',
          setupCompleted: true,
          ledger: legacyLedger as unknown as Record<string, unknown>,
          deletedIds: {},
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    ])
  );

  // Scenario 4: Bootstrapping legacy doc hydrates invoiceRegistry without touching balances
  const bootLegacy = await runUserCloudBootstrapWithAdapter(adapter, {
    uid: 'uid_legacy',
    email: 'legacy@gmail.com',
  });
  assert.deepEqual(bootLegacy.ledgersByBusiness.biz_default.invoiceRegistry, {
    salesSeq: 0,
    purchasesSeq: 0,
    entries: {},
  });
  assert.equal(bootLegacy.ledgersByBusiness.biz_default.openingBalances.bank, 25000);

  // Scenario 5: Populated invoiceRegistry entries & counters preserved verbatim across login & merges
  const withInvoices = bootLegacy.ledgersByBusiness.biz_default;
  withInvoices.invoiceRegistry = {
    salesSeq: 4,
    purchasesSeq: 2,
    entries: {
      'sale:2026-12-01:jamal': {
        invoiceNumber: 'INV-S-0004',
        createdAt: '2026-12-01T11:00:00.000Z',
      },
      'purchase:2026-12-01:dhaka_mills': {
        invoiceNumber: 'INV-P-0002',
        createdAt: '2026-12-01T12:00:00.000Z',
      },
    },
  };
  await saveCloudBusinessWorkspaceWithAdapter(adapter, 'uid_legacy', 'biz_default', withInvoices, {});

  const reBoot = await runUserCloudBootstrapWithAdapter(adapter, {
    uid: 'uid_legacy',
    email: 'legacy@gmail.com',
  });
  assert.equal(reBoot.ledgersByBusiness.biz_default.invoiceRegistry?.salesSeq, 4);
  assert.equal(reBoot.ledgersByBusiness.biz_default.invoiceRegistry?.purchasesSeq, 2);
  assert.equal(
    reBoot.ledgersByBusiness.biz_default.invoiceRegistry?.entries['sale:2026-12-01:jamal']
      ?.invoiceNumber,
    'INV-S-0004'
  );
  assert.equal(
    reBoot.ledgersByBusiness.biz_default.invoiceRegistry?.entries['purchase:2026-12-01:dhaka_mills']
      ?.invoiceNumber,
    'INV-P-0002'
  );
});

test('Scenario 6: Missing optional fields hydrate safely while preserving 0 balances, false, "", and null', () => {
  const partialLedger = {
    profile: {
      businessName: 'Zero Balance Shop',
      phone: '',
      email: '',
      address: '',
      mfsAccounts: [],
      language: 'en' as const,
      theme: 'emerald' as const,
      setupCompleted: false,
      initialMonthKey: '2026-12',
    },
    products: [],
    openingBalances: {
      monthKey: '2026-12',
      cash: 0,
      bank: 0,
      bkash: 0,
      otherMfs: {},
    },
    openingInventory: [],
    sales: [
      {
        id: 's_zero',
        date: '2026-12-02',
        productId: 'p1',
        quantity: 2,
        totalPrice: 200,
        payments: { cash: 0, bank: 0, bkash: 0, otherMfs: {}, credit: 200 },
        customerName: 'Walk-in',
        phone: '',
        customerEmail: undefined,
        customerAddress: undefined,
        expectedCollectionDate: null as unknown as string,
        createdAt: '2026-12-02T08:00:00.000Z',
        updatedAt: '2026-12-02T08:00:00.000Z',
      },
    ],
    purchases: [],
    settlements: [],
    expenses: [],
    transfers: [],
    balanceAdjustments: [],
    dailyTargetAdjustments: [],
    auditLog: [],
    lastModifiedAt: '2026-12-02T08:00:00.000Z',
  } as unknown as LedgerData;

  const hydrated = hydrateCloudLedger(partialLedger);
  assert.deepEqual(hydrated.savedCustomers, []);
  assert.deepEqual(hydrated.savedSuppliers, []);
  assert.deepEqual(hydrated.invoiceRegistry, { salesSeq: 0, purchasesSeq: 0, entries: {} });
  assert.equal(hydrated.profile.setupCompleted, false);
  assert.equal(hydrated.profile.phone, '');
  assert.equal(hydrated.openingBalances.cash, 0);

  const sanitized = sanitizeLedgerForCloud(hydrated);
  assert.equal(sanitized.profile.email, '');
  assert.equal(sanitized.profile.address, '');
  assert.equal(sanitized.sales[0].payments.cash, 0);
  assert.equal(sanitized.sales[0].phone, '');
  assert.equal(sanitized.sales[0].expectedCollectionDate, null);
  assert.equal('customerEmail' in sanitized.sales[0], false);
  assert.deepEqual(findUndefinedPaths(sanitized), []);

  const payload = validateFirestorePayload(
    {
      businessName: sanitized.profile.businessName,
      theme: sanitized.profile.theme,
      language: sanitized.profile.language,
      setupCompleted: sanitized.profile.setupCompleted,
      ledger: sanitized,
      deletedIds: {},
      updatedAt: new FakeServerTimestampSentinel(),
    },
    'updateDoc',
    'users/u_test/businesses/biz_default',
    'workspace_update'
  );
  assert.equal(payload.setupCompleted, false);
  assert.equal((payload.ledger as LedgerData).openingBalances.cash, 0);
});

test('Scenario 7: Saving new sales & purchase invoices assigns sequential invoice numbers and persists to Firestore', async () => {
  const firestore = new InMemoryStrictFirestore();
  const adapter = firestore.createAdapter();

  const boot = await runUserCloudBootstrapWithAdapter(adapter, {
    uid: 'uid_invoice_save',
    email: 'invoices@gmail.com',
    displayName: 'Invoice Seller',
  });

  let working = boot.ledgersByBusiness.biz_default;

  const saleInv = getOrAssignInvoiceNumber(
    working.invoiceRegistry,
    'sale',
    'sale:2026-12-02:abc',
    '2026-12-02T10:00:00.000Z'
  );
  working = { ...working, invoiceRegistry: saleInv.registry };

  const purchaseInv = getOrAssignInvoiceNumber(
    working.invoiceRegistry,
    'purchase',
    'purchase:2026-12-02:xyz',
    '2026-12-02T10:05:00.000Z'
  );
  working = { ...working, invoiceRegistry: purchaseInv.registry };

  assert.equal(saleInv.invoiceNumber, 'INV-S-0001');
  assert.equal(purchaseInv.invoiceNumber, 'INV-P-0001');

  await saveCloudBusinessWorkspaceWithAdapter(
    adapter,
    'uid_invoice_save',
    'biz_default',
    working,
    {}
  );

  // Also test mergeWithServerFirst + not-found recovery on secondary business
  await saveCloudBusinessWorkspaceWithAdapter(
    adapter,
    'uid_invoice_save',
    'biz_secondary',
    working,
    {},
    true
  );

  const cloudDoc = firestore.businesses.get('uid_invoice_save')?.get('biz_default');
  assert.ok(cloudDoc);
  const savedReg = (cloudDoc.ledger as LedgerData).invoiceRegistry!;
  assert.equal(savedReg.salesSeq, 1);
  assert.equal(savedReg.purchasesSeq, 1);
  assert.equal(savedReg.entries['sale:2026-12-02:abc'].invoiceNumber, 'INV-S-0001');
  assert.equal(savedReg.entries['purchase:2026-12-02:xyz'].invoiceNumber, 'INV-P-0001');
  assert.ok(firestore.businesses.get('uid_invoice_save')?.get('biz_secondary'));
});

test('Scenario 8: Logout and re-login multiple times is idempotent and preserves all records & extra businesses', async () => {
  const firestore = new InMemoryStrictFirestore();
  const adapter = firestore.createAdapter();

  const firstBoot = await runUserCloudBootstrapWithAdapter(adapter, {
    uid: 'uid_repeat_login',
    email: 'repeat@gmail.com',
    displayName: 'Repeat Owner',
  });

  // Record sale + create second business + switch active business
  const updatedDefault = structuredClone(firstBoot.ledgersByBusiness.biz_default);
  updatedDefault.profile.businessName = 'Main Store';
  updatedDefault.profile.setupCompleted = true;
  updatedDefault.openingBalances.cash = 12000;
  updatedDefault.sales.push({
    id: 'sale_persist_1',
    date: '2026-12-02',
    productId: 'p1',
    quantity: 10,
    totalPrice: 750,
    payments: { cash: 750, bank: 0, bkash: 0, otherMfs: {}, credit: 0 },
    customerName: 'Nabil',
    createdAt: '2026-12-02T09:00:00.000Z',
    updatedAt: '2026-12-02T09:00:00.000Z',
  });
  await saveCloudBusinessWorkspaceWithAdapter(
    adapter,
    'uid_repeat_login',
    'biz_default',
    updatedDefault,
    {}
  );

  const created = await createCloudBusinessWithAdapter(adapter, 'uid_repeat_login', {
    businessName: 'Branch Two',
    phone: '01900000000',
    email: 'branch@mainstore.com',
    address: 'Chattogram',
    mfsAccounts: [],
    language: 'en',
    theme: 'indigo',
    setupCompleted: true,
    initialMonthKey: '2026-12',
    customHolidays: {},
    removedDefaultHolidays: {},
    expenseCategories: [],
  });

  await switchCloudActiveBusinessWithAdapter(adapter, 'uid_repeat_login', created.activeBusinessId);

  // Simulate Logout + Login #1, #2, #3
  for (let attempt = 1; attempt <= 3; attempt++) {
    const writesBefore = firestore.writeLog.length;
    const reLoginBoot = await runUserCloudBootstrapWithAdapter(adapter, {
      uid: 'uid_repeat_login',
      email: 'repeat@gmail.com',
      displayName: 'Repeat Owner',
    });

    assert.equal(firestore.writeLog.length, writesBefore, `Attempt ${attempt} must not write/reset docs`);
    assert.equal(reLoginBoot.activeBusinessId, created.activeBusinessId);
    assert.equal(reLoginBoot.businesses.length, 2);
    assert.equal(reLoginBoot.ledgersByBusiness.biz_default.sales.length, 1);
    assert.equal(reLoginBoot.ledgersByBusiness.biz_default.openingBalances.cash, 12000);
    assert.equal(reLoginBoot.ledgersByBusiness[created.activeBusinessId].profile.businessName, 'Branch Two');
    assert.equal(reLoginBoot.ledgersByBusiness[created.activeBusinessId].profile.email, 'branch@mainstore.com');
  }
});

test('mergeLedgers combines invoice registries and transactions cleanly across devices', () => {
  const server = createEmptyLedger({ businessName: 'Merged Shop', setupCompleted: true });
  server.invoiceRegistry = {
    salesSeq: 3,
    purchasesSeq: 1,
    entries: {
      'sale:a': { invoiceNumber: 'INV-S-0003', createdAt: '2026-12-01T10:00:00.000Z' },
    },
  };
  server.lastModifiedAt = '2026-12-01T10:00:00.000Z';

  const client = createEmptyLedger({ businessName: 'Merged Shop', setupCompleted: true });
  client.invoiceRegistry = {
    salesSeq: 2,
    purchasesSeq: 4,
    entries: {
      'purchase:b': { invoiceNumber: 'INV-P-0004', createdAt: '2026-12-02T10:00:00.000Z' },
    },
  };
  client.lastModifiedAt = '2026-12-02T10:00:00.000Z';

  const merged = mergeLedgers(server, client, {});
  assert.equal(merged.invoiceRegistry?.salesSeq, 3);
  assert.equal(merged.invoiceRegistry?.purchasesSeq, 4);
  assert.equal(merged.invoiceRegistry?.entries['sale:a'].invoiceNumber, 'INV-S-0003');
  assert.equal(merged.invoiceRegistry?.entries['purchase:b'].invoiceNumber, 'INV-P-0004');
});

test('sanitizeLedgerForCloud and hydrateCloudLedger preserve extraSignatureBlanks, PDF blank-space images, and image scales safely', () => {
  const sampleImg = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const ledger = createEmptyLedger({ businessName: 'Font & Sig Shop', setupCompleted: true });
  ledger.profile.fontStyle = 'classic';
  ledger.profile.reportCustomImageDataUrl = sampleImg;
  ledger.profile.reportCustomImageScale = 185;
  ledger.profile.extraSignatureBlanks = [
    { id: 'sig-1', label: 'Accounts Officer', labelBn: 'হিসাবরক্ষক' },
    { id: 'invalid-empty', label: '   ' },
  ];
  ledger.invoiceRegistry = {
    salesSeq: 1,
    purchasesSeq: 0,
    entries: {
      'sale:2026-12-06:rahim': {
        invoiceNumber: 'INV-S-0001',
        createdAt: '2026-12-06T08:00:00.000Z',
        customImageDataUrl: sampleImg,
        customImageScale: 140,
      },
      'sale:2026-12-06:orphan_scale': {
        invoiceNumber: 'INV-S-0002',
        createdAt: '2026-12-06T09:00:00.000Z',
        customImageScale: 160,
      },
    },
  };

  const sanitized = sanitizeLedgerForCloud(ledger);
  assert.equal(findUndefinedPaths(sanitized).length, 0);
  assert.equal(sanitized.profile.fontStyle, 'classic');
  assert.equal(sanitized.profile.reportCustomImageDataUrl, sampleImg);
  assert.equal(sanitized.profile.reportCustomImageScale, 185);
  assert.equal(sanitized.profile.extraSignatureBlanks?.length, 1);
  assert.deepEqual(sanitized.profile.extraSignatureBlanks?.[0], {
    id: 'sig-1',
    label: 'Accounts Officer',
    labelBn: 'হিসাবরক্ষক',
  });
  assert.equal(
    sanitized.invoiceRegistry?.entries['sale:2026-12-06:rahim']?.customImageDataUrl,
    sampleImg
  );
  assert.equal(
    sanitized.invoiceRegistry?.entries['sale:2026-12-06:rahim']?.customImageScale,
    140
  );
  assert.equal(
    'customImageScale' in (sanitized.invoiceRegistry?.entries['sale:2026-12-06:orphan_scale'] || {}),
    false
  );

  const hydrated = hydrateCloudLedger(sanitized);
  assert.equal(hydrated.profile.reportCustomImageDataUrl, sampleImg);
  assert.equal(hydrated.profile.reportCustomImageScale, 185);
  assert.equal(hydrated.profile.extraSignatureBlanks?.length, 1);
  assert.equal(
    hydrated.invoiceRegistry?.entries['sale:2026-12-06:rahim']?.customImageDataUrl,
    sampleImg
  );
  assert.equal(
    hydrated.invoiceRegistry?.entries['sale:2026-12-06:rahim']?.customImageScale,
    140
  );

  // Multi-image free-placed PDF attachments survive sanitize + hydrate cleanly
  ledger.profile.reportCustomImages = [
    { id: 'r-1', dataUrl: sampleImg, xPx: 50, yPx: 840, scale: 110, naturalWidth: 220, naturalHeight: 140 },
    { id: 'r-2', dataUrl: sampleImg, xPx: 380, yPx: 1200, scale: 90, naturalWidth: 200, naturalHeight: 100 },
  ];
  ledger.invoiceRegistry.entries['sale:2026-12-06:rahim'].customImages = [
    { id: 'i-1', dataUrl: sampleImg, xPx: 30, yPx: 410, scale: 100 },
    { id: 'i-2', dataUrl: sampleImg, xPx: 290, yPx: 1160, scale: 130 },
  ];
  const multiSanitized = sanitizeLedgerForCloud(ledger);
  assert.equal(findUndefinedPaths(multiSanitized).length, 0);
  assert.equal(multiSanitized.profile.reportCustomImages?.length, 2);
  assert.equal(multiSanitized.profile.reportCustomImages?.[1]?.yPx, 1200);
  assert.equal(
    multiSanitized.invoiceRegistry?.entries['sale:2026-12-06:rahim']?.customImages?.length,
    2
  );
  const multiHydrated = hydrateCloudLedger(multiSanitized);
  assert.equal(multiHydrated.profile.reportCustomImages?.length, 2);
  assert.equal(
    multiHydrated.invoiceRegistry?.entries['sale:2026-12-06:rahim']?.customImages?.[1]?.xPx,
    290
  );
});
