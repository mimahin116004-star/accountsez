import assert from 'node:assert/strict';
import test from 'node:test';
import type { Product } from '../types/ledger.ts';
import {
  buildInventoryClusters,
  classifyProductGroup,
  resolveAutoAssignedGroupKey,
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
