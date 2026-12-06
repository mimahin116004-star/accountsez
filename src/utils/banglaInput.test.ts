import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BANGLA_ONLY_WARNING,
  containsEnglishLetters,
  isStrictBanglaTextValid,
  isValidFlexibleEmail,
  normalizeBanglaNFC,
  sanitizeStrictBanglaNumber,
  sanitizeStrictBanglaPhone,
  sanitizeStrictBanglaText,
  toAsciiDigits,
  toBanglaDigits,
} from './banglaInput.ts';

test('toBanglaDigits and toAsciiDigits convert numerals round-trip cleanly', () => {
  assert.equal(toBanglaDigits('12345.67'), '১২৩৪৫.৬৭');
  assert.equal(toBanglaDigits(2026), '২০২৬');
  assert.equal(toAsciiDigits('১২৩৪৫.৬৭'), '12345.67');
  assert.equal(toAsciiDigits('০৪/১২/২০২৬'), '04/12/2026');
});

test('sanitizeStrictBanglaText blocks English letters and normalizes composite Bangla NFC', () => {
  // NFD decomposed 'য়' (\u09AF + \u09BC) and 'ড়' (\u09A1 + \u09BC) -> NFC
  const nfdSample = 'পে\u0981\u09AF\u09BCাজ ও গ\u09C1\u09A1\u09BC';
  const resValid = sanitizeStrictBanglaText(nfdSample);
  assert.equal(resValid.hadDisallowed, false);
  assert.equal(resValid.value, normalizeBanglaNFC(nfdSample));
  assert.equal(resValid.value, 'পেঁয়াজ ও গুড়');
  assert.equal(isStrictBanglaTextValid(resValid.value), true);

  // Mixed English and Bangla text
  const mixed = sanitizeStrictBanglaText('মিনিকেট চাল Rice 50 কেজি।');
  assert.equal(mixed.hadDisallowed, true);
  assert.equal(mixed.value, 'মিনিকেট চাল  ৫০ কেজি।');
  assert.equal(containsEnglishLetters('Rice'), true);
  assert.equal(BANGLA_ONLY_WARNING.length > 0, true);

  // Pure English command rejected completely
  const pureEnglish = sanitizeStrictBanglaText('Sugar 10 kg');
  assert.equal(pureEnglish.hadDisallowed, true);
  assert.equal(pureEnglish.value, ' ১০ ');
});

test('sanitizeStrictBanglaText preserves Avro/Ridmik/Gboard ZWJ/ZWNJ, NBSP, and typographic punctuation without false warnings', () => {
  // র‍্যাম contains ZWJ (\u200D) between র and ্য; খণ্ড-ত / বিসর্গ combinations may use ZWNJ (\u200C)
  const zwjSample = 'র\u200D্যাম\u00A0(৳৫০০)—ত\u09CD\u200Cস‘নতুন’';
  const res = sanitizeStrictBanglaText(zwjSample);
  assert.equal(res.hadDisallowed, false);
  assert.equal(res.value, 'র\u200D্যাম (৳৫০০)—ত\u09CD\u200Cস‘নতুন’');
  assert.equal(isStrictBanglaTextValid(res.value), true);
});

test('isValidFlexibleEmail accepts standard Latin and Bangla emails and rejects invalid formats', () => {
  assert.equal(isValidFlexibleEmail(''), true);
  assert.equal(isValidFlexibleEmail('karim@gmail.com'), true);
  assert.equal(isValidFlexibleEmail('করিম@বাংলা.কম'), true);
  assert.equal(isValidFlexibleEmail('invalid-email'), false);
  assert.equal(isValidFlexibleEmail('a@b'), false);
});

test('sanitizeStrictBanglaNumber handles Bangla numerals, decimals, negatives, and blocks English', () => {
  const num1 = sanitizeStrictBanglaNumber('১২৫.৫০', false);
  assert.equal(num1.hadDisallowed, false);
  assert.equal(num1.asciiValue, '125.50');
  assert.equal(num1.displayValue, '১২৫.৫০');

  const neg = sanitizeStrictBanglaNumber('-৪০০', true);
  assert.equal(neg.hadDisallowed, false);
  assert.equal(neg.asciiValue, '-400');
  assert.equal(neg.displayValue, '-৪০০');

  const blocked = sanitizeStrictBanglaNumber('১২abc', false);
  assert.equal(blocked.hadDisallowed, true);
  assert.equal(blocked.asciiValue, '12');
  assert.equal(blocked.displayValue, '১২');
});

test('sanitizeStrictBanglaPhone accepts Bangla numerals and phone punctuation while blocking English', () => {
  const valid = sanitizeStrictBanglaPhone('+৮৮০ ১৭১২-৩৪৫৬৭৮');
  assert.equal(valid.hadDisallowed, false);
  assert.equal(valid.value, '+৮৮০ ১৭১২-৩৪৫৬৭৮');

  const invalid = sanitizeStrictBanglaPhone('০১৭abc১২৩');
  assert.equal(invalid.hadDisallowed, true);
  assert.equal(invalid.value, '০১৭১২৩');
});
