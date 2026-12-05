import assert from 'node:assert/strict';
import test from 'node:test';
import type { Product } from '../types/ledger.ts';
import {
  buildProductSearchItems,
  deriveProductCode,
  fuzzySearchItems,
} from './fuzzySearch.ts';

const SAMPLE_PRODUCTS: Product[] = [
  { id: 'prod-rice', name: 'Miniket Rice (50kg)', unit: 'KG', createdAt: '2026-01-01T00:00:00Z' },
  { id: 'prod-oil', name: 'Soybean Oil (5L)', unit: 'Piece', createdAt: '2026-01-01T00:00:00Z' },
  { id: 'prod-sugar', name: 'Fresh Refined Sugar', unit: 'KG', createdAt: '2026-01-01T00:00:00Z' },
  { id: 'prod-cement', name: 'Portland Cement (50kg)', unit: 'Piece', createdAt: '2026-01-01T00:00:00Z' },
];

const SEARCH_ITEMS = buildProductSearchItems(SAMPLE_PRODUCTS, (id) => {
  if (id === 'prod-rice') return { quantity: 120, avgCost: 70 };
  if (id === 'prod-oil') return { quantity: 25, avgCost: 900 };
  if (id === 'prod-sugar') return { quantity: 150, avgCost: 120 };
  if (id === 'prod-cement') return { quantity: 80, avgCost: 500 };
  return undefined;
});

test('deriveProductCode returns readable uppercase SKU codes for demo and timestamp IDs', () => {
  assert.equal(deriveProductCode(SAMPLE_PRODUCTS[0]), 'SKU-RICE');
  assert.equal(
    deriveProductCode({
      id: 'prod_1733381234567_ab12',
      name: 'Olive Oil',
      unit: 'Piece',
      createdAt: '',
    }),
    'SKU-67AB12'
  );
  assert.equal(
    deriveProductCode({
      id: 'prod-custom',
      name: 'Wire',
      unit: 'Meter',
      createdAt: '',
      sku: 'el-99',
    } as Product & { sku: string }),
    'EL-99'
  );
});

test('fuzzySearchItems handles missing letters, spelling mistakes, and swapped characters', () => {
  // Missing letters
  const riceHits = fuzzySearchItems(SEARCH_ITEMS, 'minket');
  assert.equal(riceHits[0]?.id, 'prod-rice');

  const oilHits = fuzzySearchItems(SEARCH_ITEMS, 'soyben');
  assert.equal(oilHits[0]?.id, 'prod-oil');

  // Swapped adjacent characters
  const sugarHits = fuzzySearchItems(SEARCH_ITEMS, 'suagr');
  assert.equal(sugarHits[0]?.id, 'prod-sugar');

  const cementHits = fuzzySearchItems(SEARCH_ITEMS, 'cmeent');
  assert.equal(cementHits[0]?.id, 'prod-cement');

  // Extra / wrong character spelling mistake
  const typoCement = fuzzySearchItems(SEARCH_ITEMS, 'portlnd cemnt');
  assert.equal(typoCement[0]?.id, 'prod-cement');
});

test('fuzzySearchItems supports searching by SKU/Code and ranks exact matches first', () => {
  const codeHits = fuzzySearchItems(SEARCH_ITEMS, 'SKU-OIL');
  assert.equal(codeHits[0]?.id, 'prod-oil');

  const idHits = fuzzySearchItems(SEARCH_ITEMS, 'prod-sugar');
  assert.equal(idHits[0]?.id, 'prod-sugar');
});

test('fuzzySearchItems returns all items on empty query and empty array when nothing matches', () => {
  const all = fuzzySearchItems(SEARCH_ITEMS, '');
  assert.equal(all.length, SAMPLE_PRODUCTS.length);

  const none = fuzzySearchItems(SEARCH_ITEMS, 'zzzzqwertynomatch');
  assert.deepEqual(none, []);
});

test('fuzzySearchItems normalizes composite Bangla (NFC/NFD) and matches Bangla typos accurately', () => {
  const banglaProducts: Product[] = [
    { id: 'bn-1', name: 'মিনিকেট চাল (৫০ কেজি)', unit: 'KG', createdAt: '2026-01-01T00:00:00Z' },
    { id: 'bn-2', name: 'পেঁয়াজ ও আদা', unit: 'KG', createdAt: '2026-01-01T00:00:00Z' },
    { id: 'bn-3', name: 'সরিষার তেল', unit: 'Liter', createdAt: '2026-01-01T00:00:00Z' },
  ];
  const bnItems = buildProductSearchItems(banglaProducts, () => ({ quantity: 40, avgCost: 120 }));

  // NFD decomposed query ("য়" written as য + ়) matches NFC stored item "পেঁয়াজ ও আদা"
  const nfdQuery = 'পে\u0981\u09AF\u09BCাজ';
  const nfcHits = fuzzySearchItems(bnItems, nfdQuery);
  assert.equal(nfcHits[0]?.id, 'bn-2');

  // Missing matra / minor spelling mistake ("মিনকেট" -> "মিনিকেট চাল")
  const typoHits = fuzzySearchItems(bnItems, 'মিনকেট');
  assert.equal(typoHits[0]?.id, 'bn-1');

  // Minor typo in mustard oil ("সরষার" -> "সরিষার তেল")
  const oilTypoHits = fuzzySearchItems(bnItems, 'সরষার');
  assert.equal(oilTypoHits[0]?.id, 'bn-3');
});

