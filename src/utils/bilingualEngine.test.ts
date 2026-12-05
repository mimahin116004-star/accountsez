import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addCustomDictionaryEntries,
  convertBanglaToEnglish,
  convertEnglishToBangla,
  convertTrailingEnglishWordOnSpace,
  getCustomDictionaryEntries,
  localizeLedgerText,
  registerBilingualPair,
  suggestBanglaConversion,
  syncCustomDictionaryEntries,
} from './bilingualEngine.ts';

test('translates mandatory timber, product, person, and Bangladeshi locality terms accurately', () => {
  assert.equal(localizeLedgerText('Shagun', 'bn', 'product'), 'সেগুন');
  assert.equal(localizeLedgerText('সেগুন', 'en', 'product'), 'Shagun');

  assert.equal(localizeLedgerText('Keraniganj', 'bn', 'address'), 'কেরানীগঞ্জ');
  assert.equal(localizeLedgerText('কেরানীগঞ্জ', 'en', 'address'), 'Keraniganj');

  assert.equal(localizeLedgerText('Mahogany', 'bn', 'product'), 'মেহগনি');
  assert.equal(localizeLedgerText('Mahagony', 'bn', 'product'), 'মেহগনি');
  assert.equal(localizeLedgerText('মেহগনি', 'en', 'product'), 'Mahogany');

  assert.equal(localizeLedgerText('Door', 'bn', 'product'), 'দরজা');
  assert.equal(localizeLedgerText('দরজা', 'en', 'product'), 'Door');

  assert.equal(localizeLedgerText('Abdul Karim', 'bn', 'person'), 'আব্দুল করিম');
  assert.equal(localizeLedgerText('আব্দুল করিম', 'en', 'person'), 'Abdul Karim');

  assert.equal(
    localizeLedgerText('Shagun Door, Keraniganj, Dhaka', 'bn', 'generic'),
    'সেগুন দরজা, কেরানীগঞ্জ, ঢাকা'
  );
  assert.equal(
    localizeLedgerText('সেগুন দরজা, কেরানীগঞ্জ, ঢাকা', 'en', 'generic'),
    'Shagun Door, Keraniganj, Dhaka'
  );
});

test('handles domain-aware terms and unseen Bangladeshi locality suffixes cleanly', () => {
  assert.equal(localizeLedgerText('Timber', 'bn', 'product'), 'কাঠ');
  assert.equal(localizeLedgerText('Timber', 'bn', 'business'), 'টিম্বার');

  const unseenPlaceBn = localizeLedgerText('Jhenaidah', 'bn', 'address');
  assert.match(unseenPlaceBn, /^[\u0980-\u09FF]+$/);

  assert.equal(localizeLedgerText('Hariganj', 'bn', 'address'), 'হারিগঞ্জ');
  assert.equal(localizeLedgerText('হারিগঞ্জ', 'en', 'address'), 'Hariganj');
});

test('supports user-defined custom dictionary entries cleanly', () => {
  syncCustomDictionaryEntries([{ en: 'Teak Choukath', bn: 'সেগুন চৌকাঠ' }]);
  addCustomDictionaryEntries([{ en: 'Padma Sawmill', bn: 'পদ্মা সমিল' }]);

  assert.equal(getCustomDictionaryEntries().length, 2);
  assert.equal(localizeLedgerText('Teak Choukath', 'bn', 'product'), 'সেগুন চৌকাঠ');
  assert.equal(localizeLedgerText('সেগুন চৌকাঠ', 'en', 'product'), 'Teak Choukath');
  assert.equal(localizeLedgerText('Padma Sawmill', 'bn', 'business'), 'পদ্মা সমিল');

  syncCustomDictionaryEntries([]);
  assert.equal(getCustomDictionaryEntries().length, 0);
});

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
