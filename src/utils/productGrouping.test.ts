import assert from 'node:assert/strict';
import test from 'node:test';
import type { Product } from '../types/ledger.ts';
import {
  buildInventoryClusters,
  classifyProductGroup,
  deleteOrDismissProductCluster,
  resolveAutoAssignedGroupKey,
  upsertCustomProductCluster,
} from './productGrouping.ts';

function makeProduct(id: string, name: string, unit: string, groupKey?: string): Product {
  return {
    id,
    name,
    unit,
    ...(groupKey ? { groupKey } : {}),
    createdAt: '2026-12-01T08:00:00Z',
  };
}

test('groups Sunflower Oil, Soybean Oil, and Mustard Oil under Vegetable Oil with multi-unit totals', () => {
  const products: Product[] = [
    makeProduct('p1', 'Sunflower Oil', 'Liter'),
    makeProduct('p2', 'Soybean Oil (5L Bottle)', 'Liter'),
    makeProduct('p3', 'Mustard Oil', 'Gram'),
    makeProduct('p4', 'Portland Cement Bag', 'Piece'),
  ];

  const stockMap: Record<string, { quantity: number; avgCost: number; totalValue: number }> = {
    p1: { quantity: 40, avgCost: 200, totalValue: 8000 },
    p2: { quantity: 60, avgCost: 180, totalValue: 10800 },
    p3: { quantity: 5000, avgCost: 0.5, totalValue: 2500 },
    p4: { quantity: 100, avgCost: 500, totalValue: 50000 },
  };

  const clusters = buildInventoryClusters(products, (id) => stockMap[id]);
  assert.equal(clusters.length, 2);

  const oilGroup = clusters.find((c) => c.key === 'vegetable-oil');
  assert.ok(oilGroup);
  assert.equal(oilGroup.isGroup, true);
  assert.equal(oilGroup.labelEn, 'Vegetable Oil');
  assert.equal(oilGroup.labelBn, 'ভোজ্য তেল');
  assert.equal(oilGroup.items.length, 3);
  assert.equal(oilGroup.totalValueAllUnits, 21300);

  // Multi-unit aggregation: Liter and Gram computed separately
  assert.deepEqual(oilGroup.unitSummaries, [
    { unit: 'Liter', totalQty: 100, totalValue: 18800 },
    { unit: 'Gram', totalQty: 5000, totalValue: 2500 },
  ]);

  // Unmatched singleton remains standalone
  const cement = clusters.find((c) => !c.isGroup);
  assert.ok(cement);
  assert.equal(cement.items[0].product.id, 'p4');
});

test('clusters Bangla product variants cleanly and excludes engine oil from vegetable oil', () => {
  const products: Product[] = [
    makeProduct('b1', 'সূর্যমুখী তেল', 'Liter'),
    makeProduct('b2', 'সয়াবিন তেল', 'Liter'),
    makeProduct('e1', 'Engine Oil 4T', 'Liter'),
  ];

  const clusters = buildInventoryClusters(products, () => ({
    quantity: 10,
    avgCost: 100,
    totalValue: 1000,
  }));

  const veg = clusters.find((c) => c.key === 'vegetable-oil');
  assert.ok(veg);
  assert.equal(veg.items.length, 2);

  const eng = clusters.find((c) => !c.isGroup && c.items[0].product.id === 'e1');
  assert.ok(eng);
});

test('clusters unseen products dynamically by shared headword and auto-assigns new entries', () => {
  const existing: Product[] = [
    makeProduct('h1', 'Sony Wireless Headphone', 'Piece'),
    makeProduct('m1', 'Miniket Rice', 'KG'),
  ];

  const matchForNew = resolveAutoAssignedGroupKey('JBL Bass Headphone', existing);
  assert.ok(matchForNew);
  assert.equal(matchForNew.key, 'head:headphone');
  assert.equal(matchForNew.labelEn, 'Headphone');

  const noMatch = resolveAutoAssignedGroupKey('Samsung Laser Printer', existing);
  assert.equal(noMatch, null);

  // Explicit groupKey keeps custom item in its target group
  const explicitGroupItem = makeProduct('c1', 'Ghee Special', 'Gram', 'vegetable-oil');
  assert.equal(classifyProductGroup(explicitGroupItem)?.key, 'vegetable-oil');
});

test('supports custom editable clusters, empty custom groups, dismissed auto-groups, and totalQtyAllUnits', () => {
  const products: Product[] = [
    makeProduct('p1', 'Sunflower Oil', 'Liter'),
    makeProduct('p2', 'Soybean Oil', 'Liter'),
    makeProduct('p3', 'Mustard Oil', 'Gram'),
    makeProduct('p4', 'Custom Cable', 'Piece'),
  ];
  const stockMap: Record<string, { quantity: number; avgCost: number; totalValue: number }> = {
    p1: { quantity: 10, avgCost: 200, totalValue: 2000 },
    p2: { quantity: 20, avgCost: 180, totalValue: 3600 },
    p3: { quantity: 500, avgCost: 1, totalValue: 500 },
    p4: { quantity: 5, avgCost: 100, totalValue: 500 },
  };

  // Promote auto group into custom group with only p1 & p4, leaving p2 & p3 standalone
  const clusters = buildInventoryClusters(products, (id) => stockMap[id], {
    customClusters: [
      {
        id: 'grp_custom_1',
        name: 'Cooking Essentials',
        nameBn: 'রান্নার সামগ্রী',
        productIds: ['p1', 'p4'],
        autoKey: 'vegetable-oil',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 'grp_empty',
        name: 'New Empty Group',
        nameBn: 'নতুন খালি গ্রুপ',
        productIds: [],
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ],
  });

  const customGrp = clusters.find((c) => c.customClusterId === 'grp_custom_1');
  assert.ok(customGrp);
  assert.equal(customGrp.source, 'custom');
  assert.equal(customGrp.totalQtyAllUnits, 15);
  assert.equal(customGrp.totalValueAllUnits, 2500);
  assert.equal(customGrp.items.length, 2);

  // Empty custom cluster stays visible as a group
  const emptyGrp = clusters.find((c) => c.customClusterId === 'grp_empty');
  assert.ok(emptyGrp);
  assert.equal(emptyGrp.isGroup, true);
  assert.equal(emptyGrp.items.length, 0);

  // p2 & p3 didn't re-spawn duplicate 'vegetable-oil' auto group
  assert.equal(clusters.some((c) => c.source === 'auto' && c.key === 'vegetable-oil'), false);

  // Dismissed auto-group ungroups all items into standalone without deleting products
  const afterDismiss = buildInventoryClusters(products, (id) => stockMap[id], {
    dismissedAutoClusterKeys: ['vegetable-oil'],
  });
  assert.equal(afterDismiss.every((c) => !c.isGroup && c.source === 'standalone'), true);
  assert.equal(afterDismiss.length, 4);

  // New canola oil auto-assigns into the custom cluster owning vegetable-oil
  const autoTarget = resolveAutoAssignedGroupKey('Canola Oil', products, {
    customClusters: [
      {
        id: 'grp_custom_1',
        name: 'Cooking Essentials',
        nameBn: 'রান্নার সামগ্রী',
        productIds: ['p1', 'p4'],
        autoKey: 'vegetable-oil',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ],
  });
  assert.equal(autoTarget?.key, 'grp_custom_1');
});

test('upsertCustomProductCluster and deleteOrDismissProductCluster manage custom and auto groups safely without deleting products', () => {
  const products: Product[] = [
    makeProduct('p1', 'Sunflower Oil', 'Liter'),
    makeProduct('p2', 'Soybean Oil', 'Liter'),
    makeProduct('p3', 'Miniket Rice', 'KG'),
  ];

  // Create a custom group containing p1 and p3
  const created = upsertCustomProductCluster({
    name: 'Kitchen Pack',
    nameBn: 'রান্নার প্যাক',
    productIds: ['p1', 'p3'],
    customClusters: [],
    dismissedAutoClusterKeys: [],
    products,
    nowIso: '2026-12-01T10:00:00Z',
  });
  assert.equal(created.customProductClusters.length, 1);
  const newGrpId = created.customProductClusters[0].id;
  assert.deepEqual(created.customProductClusters[0].productIds, ['p1', 'p3']);
  assert.equal(created.products.find((p) => p.id === 'p1')?.groupKey, newGrpId);
  assert.equal(created.products.find((p) => p.id === 'p3')?.groupKey, newGrpId);

  // Move p1 to a newly promoted auto group (rice -> Grain Pack) and verify p1 leaves Kitchen Pack
  const promoted = upsertCustomProductCluster({
    autoKeyToPromote: 'rice',
    name: 'Grain Pack',
    nameBn: 'শস্য প্যাক',
    productIds: ['p1', 'p3'],
    customClusters: created.customProductClusters,
    dismissedAutoClusterKeys: created.dismissedAutoClusterKeys,
    products: created.products,
    nowIso: '2026-12-01T11:00:00Z',
  });
  assert.equal(promoted.customProductClusters.length, 2);
  const oldGrp = promoted.customProductClusters.find((c) => c.id === newGrpId)!;
  const grainGrp = promoted.customProductClusters.find((c) => c.autoKey === 'rice')!;
  assert.deepEqual(oldGrp.productIds, []);
  assert.deepEqual(grainGrp.productIds, ['p1', 'p3']);

  // Deleting Grain Pack keeps all 3 products intact and dismisses autoKey 'rice'
  const deleted = deleteOrDismissProductCluster({
    clusterId: grainGrp.id,
    customClusters: promoted.customProductClusters,
    dismissedAutoClusterKeys: promoted.dismissedAutoClusterKeys,
    products: promoted.products,
  });
  assert.equal(deleted.products.length, 3);
  assert.equal(deleted.customProductClusters.some((c) => c.id === grainGrp.id), false);
  assert.equal(deleted.dismissedAutoClusterKeys.includes('rice'), true);
  assert.equal(deleted.products.find((p) => p.id === 'p3')?.groupKey, undefined);
});


