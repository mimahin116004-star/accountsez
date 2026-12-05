import assert from 'node:assert/strict';
import test from 'node:test';
import {
  convertBanglaToEnglish,
  convertEnglishToBangla,
  convertTrailingEnglishWordOnSpace,
  localizeLedgerText,
  registerBilingualPair,
  suggestBanglaConversion,
} from './bilingualEngine.ts';

test('translates and transliterates common names and phrases bidirectionally', () => {
  assert.equal(localizeLedgerText('Abdul Karim', 'bn', 'person'), 'আব্দুল করিম');
  assert.equal(localizeLedgerText('আব্দুল করিম', 'en', 'person'), 'Abdul Karim');

  assert.equal(localizeLedgerText('mahagony door', 'bn', 'product'), 'মেহগনি দরজা');
  assert.equal(localizeLedgerText('মেহগনি দরজা', 'en', 'product'), 'Mahogany Door');

  assert.equal(
    localizeLedgerText('Bismillah Hardware & Traders', 'bn', 'business'),
    'বিসমিল্লাহ হার্ডওয়্যার অ্যান্ড ট্রেডার্স'
  );
  assert.equal(
    localizeLedgerText('বিসমিল্লাহ হার্ডওয়্যার অ্যান্ড ট্রেডার্স', 'en', 'business'),
    'Bismillah Hardware & Traders'
  );
});

test('localizes demo inventory products with numerals and units cleanly', () => {
  assert.equal(
    localizeLedgerText('Miniket Rice (50kg Sack)', 'bn', 'product'),
    'মিনিকেট চাল (৫০কেজি বস্তা)'
  );
  assert.equal(
    localizeLedgerText('মিনিকেট চাল (৫০কেজি বস্তা)', 'en', 'product'),
    'Miniket Rice (50kg Sack)'
  );

  assert.equal(
    localizeLedgerText('Soybean Oil (5L Bottle)', 'bn', 'product'),
    'সয়াবিন তেল (৫লিটার বোতল)'
  );
  assert.equal(
    localizeLedgerText('সয়াবিন তেল (৫লিটার বোতল)', 'en', 'product'),
    'Soybean Oil (5L Bottle)'
  );
});

test('supports Gboard-style space conversion and exact round-trip pair memory', () => {
  const step1 = convertTrailingEnglishWordOnSpace('Abdul', 'person');
  assert.equal(step1.nextValue, 'আব্দুল ');

  const step2 = convertTrailingEnglishWordOnSpace(`${step1.nextValue}karim`, 'person');
  assert.equal(step2.nextValue, 'আব্দুল করিম ');

  registerBilingualPair('mahagony door', 'মেহগনি দরজা');
  assert.equal(convertBanglaToEnglish('মেহগনি দরজা', 'product'), 'mahagony door');
  assert.equal(convertEnglishToBangla('mahagony door', 'product'), 'মেহগনি দরজা');
});

test('suggestBanglaConversion produces clean Bangla phrase without English letters', () => {
  const suggestion = suggestBanglaConversion('drill machine', 'product');
  assert.equal(suggestion, 'ড্রিল মেশিন');
  assert.equal(suggestBanglaConversion('ড্রিল মেশিন', 'product'), null);
});

test('arbitrary unseen phonetic names transliterate cleanly both ways', () => {
  const bn = convertEnglishToBangla('Tarek Mahmud', 'person');
  assert.match(bn, /^[\u0980-\u09FF\s]+$/);
  const enBack = convertBanglaToEnglish('সালাম এন্টারপ্রাইজ', 'business');
  assert.equal(enBack, 'Salam Enterprise');
});
