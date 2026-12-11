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
  resolveBusinessEntityInfo,
  resolveLocalizedRecordField,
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

test('converts abbreviations, initialisms, and compact codes intelligently between EN and BN', () => {
  // Mandatory SS / ss -> এস এস (not সস) and bidirectional phrase switching
  assert.equal(localizeLedgerText('SS', 'bn', 'product'), 'এস এস');
  assert.equal(localizeLedgerText('ss', 'bn', 'product'), 'এস এস');
  assert.equal(localizeLedgerText('SS Pipe', 'bn', 'product'), 'এস এস পাইপ');
  assert.equal(localizeLedgerText('ss pipe', 'bn', 'product'), 'এস এস পাইপ');
  assert.equal(localizeLedgerText('এস এস পাইপ', 'en', 'product'), 'SS Pipe');
  assert.equal(localizeLedgerText('এস এস', 'en', 'product'), 'SS');

  // Common hardware/electrical/construction abbreviations
  assert.equal(localizeLedgerText('GI Wire', 'bn', 'product'), 'জি আই তার');
  assert.equal(localizeLedgerText('জি আই তার', 'en', 'product'), 'GI Wire');
  assert.equal(localizeLedgerText('MS Rod', 'bn', 'product'), 'এম এস রড');
  assert.equal(localizeLedgerText('এম এস রড', 'en', 'product'), 'MS Rod');
  assert.equal(localizeLedgerText('PVC Pipe', 'bn', 'product'), 'পিভিসি পাইপ');
  assert.equal(localizeLedgerText('পিভিসি পাইপ', 'en', 'product'), 'PVC Pipe');
  assert.equal(localizeLedgerText('LED Bulb', 'bn', 'product'), 'এলইডি বাল্ব');

  // Dotted initialisms and compact alphanumeric codes
  assert.equal(localizeLedgerText('S.S. Gate', 'bn', 'product'), 'এস এস গেট');
  assert.equal(localizeLedgerText('SS-304', 'bn', 'product'), 'এস এস-৩০৪');
  assert.equal(localizeLedgerText('SS304', 'bn', 'product'), 'এস এস৩০৪');
  assert.equal(localizeLedgerText('এস এস৩০৪', 'en', 'product'), 'SS304');
  assert.equal(localizeLedgerText('A4', 'bn', 'product'), 'এ৪');
  assert.equal(localizeLedgerText('এ৪', 'en', 'product'), 'A4');

  // Unseen vowelless acronyms and space-triggered conversion
  assert.equal(localizeLedgerText('RFL', 'bn', 'business'), 'আরএফএল');
  assert.equal(localizeLedgerText('আরএফএল', 'en', 'business'), 'RFL');
  assert.equal(localizeLedgerText('xyz', 'bn', 'generic'), 'এক্সওয়াইজেড');
  assert.equal(localizeLedgerText('এক্স ওয়াই জেড', 'en', 'generic'), 'XYZ');

  const gboardSs = convertTrailingEnglishWordOnSpace('SS', 'product');
  assert.equal(gboardSs.nextValue, 'এস এস ');
});

test('converts personal honorifics and titles intelligently while preserving uppercase MD', () => {
  assert.equal(localizeLedgerText('Mr. Ahmed', 'bn', 'person'), 'জনাব আহমেদ');
  assert.equal(localizeLedgerText('জনাব আহমেদ', 'en', 'person'), 'Mr. Ahmed');

  assert.equal(localizeLedgerText('Md. Rakib', 'bn', 'person'), 'মুহাম্মাদ রাকিব');
  assert.equal(localizeLedgerText('মুহাম্মাদ রাকিব', 'en', 'person'), 'Md. Rakib');

  assert.equal(localizeLedgerText('Mrs. Fatema', 'bn', 'person'), 'মিসেস ফাতেমা');
  assert.equal(localizeLedgerText('মিসেস ফাতেমা', 'en', 'person'), 'Mrs. Fatema');

  assert.equal(localizeLedgerText('Dr. Karim', 'bn', 'person'), 'ডা. করিম');
  assert.equal(localizeLedgerText('ডা. করিম', 'en', 'person'), 'Dr. Karim');

  assert.equal(localizeLedgerText('Prof. Rahman', 'bn', 'person'), 'অধ্যাপক রহমান');
  assert.equal(localizeLedgerText('Engr. Hasan', 'bn', 'person'), 'প্রকৌশলী হাসান');

  assert.equal(localizeLedgerText('MD', 'bn', 'business'), 'এমডি');
  assert.equal(localizeLedgerText('এমডি', 'en', 'business'), 'MD');
});

test('translates factory and industrial terms naturally between English and Bangla', () => {
  assert.equal(
    localizeLedgerText('Bengal Steel Foundry', 'bn', 'person'),
    'বেঙ্গল স্টিল ফাউন্ড্রি'
  );
  assert.equal(
    localizeLedgerText('Bengal Steel Factory', 'bn', 'business'),
    'বেঙ্গল স্টিল ফ্যাক্টরি'
  );
  assert.equal(
    localizeLedgerText('বেঙ্গল স্টিল ফাউন্ড্রি', 'en', 'business'),
    'Bengal Steel Foundry'
  );
  assert.equal(localizeLedgerText('Mild Steel Rod', 'bn', 'product'), 'মাইল্ড স্টিল রড');
});

test('resolveLocalizedRecordField locks explicit Bangla overrides while keeping English intact', () => {
  // Auto-translates when no explicit Bangla override was saved
  assert.equal(resolveLocalizedRecordField('Shagun Door', undefined, 'bn', 'product'), 'সেগুন দরজা');

  // Custom pre-record edited Bangla overrides auto-translation permanently
  assert.equal(
    resolveLocalizedRecordField('Shagun Door', 'বিশেষ সেগুন পাল্লা', 'bn', 'product'),
    'বিশেষ সেগুন পাল্লা'
  );
  // English mode preserves original English string cleanly
  assert.equal(
    resolveLocalizedRecordField('Shagun Door', 'বিশেষ সেগুন পাল্লা', 'en', 'product'),
    'Shagun Door'
  );

  // Bangla digits conversion works on explicit values containing ASCII numerals
  assert.equal(
    resolveLocalizedRecordField('Plot 5 Dhaka', 'প্লট 5 ঢাকা', 'bn', 'address'),
    'প্লট ৫ ঢাকা'
  );
});

test('resolveBusinessEntityInfo resolves Settings entity info cleanly in EN and BN', () => {
  const withoutBn = {
    businessName: 'Delta Wood Works',
    businessNameBn: '',
    address: 'Keraniganj, Dhaka',
    addressBn: '',
    phone: '01711-223344',
    email: 'info@deltawood.example',
    logoPngDataUrl: 'data:image/png;base64,AAA',
  };
  const enView = resolveBusinessEntityInfo(withoutBn, 'en');
  assert.equal(enView.businessName, 'Delta Wood Works');
  assert.equal(enView.address, 'Keraniganj, Dhaka');
  assert.equal(enView.phone, '01711-223344');

  const bnFallback = resolveBusinessEntityInfo(withoutBn, 'bn');
  assert.equal(bnFallback.address, 'কেরানীগঞ্জ, ঢাকা');
  assert.equal(bnFallback.phone, '০১৭১১-২২৩৩৪৪');

  const withSavedBn = {
    ...withoutBn,
    businessNameBn: 'ডেল্টা উড ওয়ার্কস (কারখানা)'.normalize('NFC'),
    addressBn: 'কোনাখোলা, কেরানীগঞ্জ',
  };
  const bnCustom = resolveBusinessEntityInfo(withSavedBn, 'bn');
  assert.equal(bnCustom.businessName, 'ডেল্টা উড ওয়ার্কস (কারখানা)'.normalize('NFC'));
  assert.equal(bnCustom.address, 'কোনাখোলা, কেরানীগঞ্জ');

  const enStillIntact = resolveBusinessEntityInfo(withSavedBn, 'en');
  assert.equal(enStillIntact.businessName, 'Delta Wood Works');
  assert.equal(enStillIntact.address, 'Keraniganj, Dhaka');
});


