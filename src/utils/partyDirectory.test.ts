import assert from 'node:assert/strict';
import test from 'node:test';
import { createDemoLedger } from './demoSeed.ts';
import { applyGlobalPartyUpdate, buildPartyDirectory } from './partyDirectory.ts';

test('buildPartyDirectory assigns 3/2/1-star ranks for monthly and annual views and preserves prospects', () => {
  const ledger = createDemoLedger(new Date('2026-12-10T10:00:00Z'));
  ledger.savedCustomers = [
    ...(ledger.savedCustomers || []),
    {
      id: 'cust-prospect',
      role: 'customer',
      name: 'Faruk Timber Prospect',
      entityName: 'Faruk & Sons',
      phone: '+880 1700-000111',
      status: 'prospect',
      category: 'Timber',
      notes: 'Requested door quotation',
      updatedAt: '2026-12-09T10:00:00Z',
    },
  ];

  // Monthly customers ranking (Dec 2026: Nadia 35000, Rafiq 24400; Hasan & Mizan in prevMonth 2026-11)
  const monthlyCust = buildPartyDirectory(ledger, {
    period: 'monthly',
    monthKey: '2026-12',
    roleFilter: 'customer',
  });

  assert.equal(monthlyCust[0]?.name, 'Nadia Traders');
  assert.equal(monthlyCust[0]?.starRank, 3);
  assert.equal(monthlyCust[1]?.name, 'Rafiq Construction');
  assert.equal(monthlyCust[1]?.starRank, 2);

  const prospect = monthlyCust.find((p) => p.name === 'Faruk Timber Prospect');
  assert.ok(prospect);
  assert.equal(prospect.status, 'prospect');
  assert.equal(prospect.starRank, 0);

  // Annual customers ranking (2026 includes both Nov & Dec: Nadia 35000, Hasan 28700, Rafiq 24400, Mizan 13800)
  const annualCust = buildPartyDirectory(ledger, {
    period: 'annual',
    monthKey: '2026-12',
    roleFilter: 'customer',
  });
  assert.equal(annualCust[0]?.name, 'Nadia Traders');
  assert.equal(annualCust[0]?.starRank, 3);
  assert.equal(annualCust[1]?.name, 'Hasan Store');
  assert.equal(annualCust[1]?.starRank, 2);
  assert.equal(annualCust[2]?.name, 'Rafiq Construction');
  assert.equal(annualCust[2]?.starRank, 1);
  assert.equal(annualCust[3]?.name, 'Mizan Grocery');
  assert.equal(annualCust[3]?.starRank, 0);

  // Monthly suppliers ranking (attributed sales & purchases)
  const monthlySup = buildPartyDirectory(ledger, {
    period: 'monthly',
    monthKey: '2026-12',
    roleFilter: 'supplier',
  });
  assert.ok(monthlySup.some((s) => s.starRank === 3));
});

test('applyGlobalPartyUpdate syncs renames and details across saved parties, transactions, and invoice registry', () => {
  const ledger = createDemoLedger(new Date('2026-12-10T10:00:00Z'));
  const oldDate = ledger.sales[1].date;
  const oldKey = `sale::biz_default::nadia traders::${oldDate}`;
  ledger.invoiceRegistry = {
    salesSeq: 1,
    purchasesSeq: 0,
    entries: {
      [oldKey]: {
        invoiceNumber: 'INV-S-0001',
        createdAt: '2026-12-08T10:00:00Z',
        revisionCount: 1,
      },
    },
  };

  const updated = applyGlobalPartyUpdate(
    ledger,
    {
      role: 'customer',
      originalName: 'Nadia Traders',
      name: 'Nadia Rahman',
      entityName: 'Nadia Timber & Mart',
      phone: '+880 1799-887766',
      address: 'Keraniganj, Dhaka',
      addressType: 'entity',
      category: 'VIP Wholesale',
      notes: 'Prefers morning delivery',
      status: 'active',
    },
    'biz_default'
  );

  // Saved customer updated
  const saved = updated.savedCustomers?.find((c) => c.name === 'Nadia Rahman');
  assert.ok(saved);
  assert.equal(saved.entityName, 'Nadia Timber & Mart');
  assert.equal(saved.phone, '+880 1799-887766');
  assert.equal(saved.category, 'VIP Wholesale');
  assert.equal(saved.notes, 'Prefers morning delivery');
  assert.equal(updated.savedCustomers?.some((c) => c.name === 'Nadia Traders'), false);

  // Sale record updated
  const updatedSale = updated.sales.find((s) => s.id === 'sal-2');
  assert.ok(updatedSale);
  assert.equal(updatedSale.customerName, 'Nadia Rahman');
  assert.equal(updatedSale.customerEntity, 'Nadia Timber & Mart');
  assert.equal(updatedSale.phone, '+880 1799-887766');
  assert.equal(updatedSale.customerAddress, 'Keraniganj, Dhaka');

  // Invoice registry key migrated cleanly
  const newKey = `sale::biz_default::nadia rahman::${oldDate}`;
  assert.equal(updated.invoiceRegistry?.entries[oldKey], undefined);
  assert.equal(updated.invoiceRegistry?.entries[newKey]?.invoiceNumber, 'INV-S-0001');
});

test('buildPartyDirectory tracks factories, ranks factories alongside suppliers, and syncs sourceType globally', () => {
  const ledger = createDemoLedger(new Date('2026-12-10T10:00:00Z'));

  // Factories filter returns Karim Agro Mills and Padma Sugar Refinery
  const factories = buildPartyDirectory(ledger, {
    period: 'annual',
    monthKey: '2026-12',
    roleFilter: 'factory',
  });
  assert.equal(factories.length, 2);
  assert.ok(factories.every((f) => f.sourceType === 'factory'));
  assert.ok(factories.some((f) => f.name === 'Karim Agro Mills' && f.starRank > 0));
  assert.ok(factories.some((f) => f.name === 'Padma Sugar Refinery' && f.starRank > 0));

  // Combined all directory retains separate customer & supplier/factory top star tiers
  const allDir = buildPartyDirectory(ledger, {
    period: 'annual',
    monthKey: '2026-12',
    roleFilter: 'all',
  });
  const topFactoryOrSup = allDir.find((r) => r.name === 'Meghna Edible Oil Co.');
  assert.equal(topFactoryOrSup?.starRank, 3);

  // Convert Meghna Edible Oil Co. to a factory and rename globally
  const synced = applyGlobalPartyUpdate(
    ledger,
    {
      role: 'supplier',
      sourceType: 'factory',
      originalName: 'Meghna Edible Oil Co.',
      name: 'Meghna Refining Factory',
      entityName: 'Meghna Edible Oil Industries',
      phone: '+880 1911-000999',
      address: 'Narayanganj, Dhaka',
      addressType: 'entity',
      status: 'active',
    },
    'biz_default'
  );

  const savedFactory = synced.savedSuppliers?.find((s) => s.name === 'Meghna Refining Factory');
  assert.ok(savedFactory);
  assert.equal(savedFactory.sourceType, 'factory');
  const updatedPur = synced.purchases.find((p) => p.id === 'pur-2');
  assert.ok(updatedPur);
  assert.equal(updatedPur.supplierName, 'Meghna Refining Factory');
  assert.equal(updatedPur.supplySourceType, 'factory');
});

test('applyGlobalPartyUpdate propagates explicit Bangla *Bn fields across saved parties, ledger transactions, and directory', () => {
  const ledger = createDemoLedger(new Date('2026-12-10T10:00:00Z'));
  const updated = applyGlobalPartyUpdate(
    ledger,
    {
      role: 'customer',
      originalName: 'Nadia Traders',
      name: 'Nadia Traders',
      nameBn: 'নাদিয়া ট্রেডার্স (হালনাগাদ)',
      entityName: 'Nadia Trading Corp',
      entityNameBn: 'নাদিয়া ট্রেডিং কর্পোরেশন',
      address: 'Keraniganj, Dhaka',
      addressBn: 'নতুন বাজার, কেরানীগঞ্জ',
      status: 'active',
    },
    'biz_default'
  );

  const saved = updated.savedCustomers?.find((c) => c.name === 'Nadia Traders');
  assert.equal(saved?.nameBn, 'নাদিয়া ট্রেডার্স (হালনাগাদ)');
  assert.equal(saved?.entityNameBn, 'নাদিয়া ট্রেডিং কর্পোরেশন');
  assert.equal(saved?.addressBn, 'নতুন বাজার, কেরানীগঞ্জ');

  const sale = updated.sales.find((s) => s.id === 'sal-2');
  assert.equal(sale?.customerName, 'Nadia Traders');
  assert.equal(sale?.customerNameBn, 'নাদিয়া ট্রেডার্স (হালনাগাদ)');
  assert.equal(sale?.customerEntityBn, 'নাদিয়া ট্রেডিং কর্পোরেশন');
  assert.equal(sale?.customerAddressBn, 'নতুন বাজার, কেরানীগঞ্জ');

  const dir = buildPartyDirectory(updated, {
    period: 'monthly',
    monthKey: '2026-12',
    roleFilter: 'customer',
  });
  const entry = dir.find((r) => r.name === 'Nadia Traders');
  assert.equal(entry?.nameBn, 'নাদিয়া ট্রেডার্স (হালনাগাদ)');
  assert.equal(entry?.entityNameBn, 'নাদিয়া ট্রেডিং কর্পোরেশন');
  assert.equal(entry?.addressBn, 'নতুন বাজার, কেরানীগঞ্জ');
});

test('deletePartyFromLedger deletes prospect without touching transactions', async () => {
  const { deletePartyFromLedger } = await import('./partyDirectory.ts');
  const ledger = createDemoLedger(new Date('2026-12-10T10:00:00Z'));
  ledger.savedCustomers = [
    ...(ledger.savedCustomers || []),
    {
      id: 'cust-prospect-del',
      role: 'customer',
      name: 'Prospect To Remove',
      status: 'prospect',
      updatedAt: '2026-12-09T10:00:00Z',
    },
  ];
  const initialSalesCount = ledger.sales.length;
  const res = deletePartyFromLedger(ledger, 'customer', 'Prospect To Remove');
  assert.equal(res.removedTransactionCount, 0);
  assert.deepEqual(res.removedIds, ['cust-prospect-del']);
  assert.equal(res.nextLedger.sales.length, initialSalesCount);
  assert.equal(
    res.nextLedger.savedCustomers?.some((c) => c.id === 'cust-prospect-del'),
    false
  );
  const dir = buildPartyDirectory(res.nextLedger, {
    period: 'annual',
    monthKey: '2026-12',
    roleFilter: 'customer',
  });
  assert.equal(dir.some((p) => p.name === 'Prospect To Remove'), false);
});

test('deletePartyFromLedger cascades sales, AR settlements, and invoice registry entries for a customer', async () => {
  const { deletePartyFromLedger } = await import('./partyDirectory.ts');
  const ledger = createDemoLedger(new Date('2026-12-10T10:00:00Z'));
  const targetSale = ledger.sales.find((s) => s.customerName === 'Nadia Traders');
  assert.ok(targetSale);

  ledger.savedCustomers = [
    ...(ledger.savedCustomers || []),
    {
      id: 'cust-nadia-1',
      role: 'customer',
      name: 'Nadia Traders',
      status: 'active',
      updatedAt: '2026-12-09T10:00:00Z',
    },
  ];
  ledger.settlements = [
    ...ledger.settlements,
    {
      id: 'set-ar-nadia',
      kind: 'ar',
      referenceId: targetSale.id,
      date: targetSale.date,
      amount: 500,
      accountId: 'cash',
      createdAt: '2026-12-10T10:00:00Z',
    },
  ];
  const regKey = `sale::biz_default::nadia traders::${targetSale.date}`;
  ledger.invoiceRegistry = {
    salesSeq: 1,
    purchasesSeq: 0,
    entries: {
      [regKey]: {
        invoiceNumber: 'INV-S-0001',
        createdAt: '2026-12-08T10:00:00Z',
        revisionCount: 0,
      },
    },
  };

  const res = deletePartyFromLedger(ledger, 'customer', 'nadia traders');
  assert.ok(res.removedIds.includes('cust-nadia-1'));
  assert.ok(res.removedIds.includes(targetSale.id));
  assert.ok(res.removedIds.includes('set-ar-nadia'));
  assert.equal(res.removedSettlementCount, 1);
  assert.equal(res.nextLedger.sales.some((s) => s.customerName === 'Nadia Traders'), false);
  assert.equal(res.nextLedger.settlements.some((st) => st.id === 'set-ar-nadia'), false);
  assert.equal(res.nextLedger.invoiceRegistry?.entries[regKey], undefined);

  const dir = buildPartyDirectory(res.nextLedger, {
    period: 'annual',
    monthKey: '2026-12',
    roleFilter: 'customer',
  });
  assert.equal(dir.some((p) => p.name === 'Nadia Traders'), false);
});

test('deletePartyFromLedger cascades purchases and AP settlements for a supplier', async () => {
  const { deletePartyFromLedger } = await import('./partyDirectory.ts');
  const ledger = createDemoLedger(new Date('2026-12-10T10:00:00Z'));
  const targetPur = ledger.purchases[0];
  assert.ok(targetPur);
  ledger.settlements = [
    ...ledger.settlements,
    {
      id: 'set-ap-del',
      kind: 'ap',
      referenceId: targetPur.id,
      date: targetPur.date,
      amount: 1000,
      accountId: 'cash',
      createdAt: '2026-12-10T10:00:00Z',
    },
  ];

  const res = deletePartyFromLedger(ledger, 'supplier', targetPur.supplierName);
  assert.ok(res.removedTransactionCount >= 1);
  assert.ok(res.removedIds.includes(targetPur.id));
  assert.ok(res.removedIds.includes('set-ap-del'));
  const dir = buildPartyDirectory(res.nextLedger, {
    period: 'annual',
    monthKey: '2026-12',
    roleFilter: 'supplier',
  });
  assert.equal(dir.some((p) => p.name === targetPur.supplierName), false);
});
