import assert from 'node:assert/strict';
import test from 'node:test';
import {
  autoCapitalizeCompletedWordsLive,
  autoCapitalizeProfileText,
  normalizeAndAutoCorrectProfileText,
  suggestProfileSpelling,
} from './textNormalization.ts';

test('autoCapitalizeProfileText applies Title Case & clean honorifics while preserving Bangla', () => {
  assert.equal(autoCapitalizeProfileText('abdul karim', 'person'), 'Abdul Karim');
  assert.equal(autoCapitalizeProfileText('md. tariqul islam', 'person'), 'Md. Tariqul Islam');
  assert.equal(autoCapitalizeProfileText('mr. rafiq hossain', 'person'), 'Mr. Rafiq Hossain');
  assert.equal(autoCapitalizeProfileText('keraniganj, dhaka', 'address'), 'Keraniganj, Dhaka');
  assert.equal(autoCapitalizeProfileText('house of timber', 'business'), 'House of Timber');
  assert.equal(autoCapitalizeProfileText('আব্দুল করিম কেরানীগঞ্জ', 'person'), 'আব্দুল করিম কেরানীগঞ্জ');
  assert.equal(autoCapitalizeProfileText('r.k. traders', 'business'), 'R.K. Traders');
});

test('autoCapitalizeCompletedWordsLive only normalizes words before trailing spaces', () => {
  assert.equal(autoCapitalizeCompletedWordsLive('abdul ', 'person'), 'Abdul ');
  assert.equal(autoCapitalizeCompletedWordsLive('abdul kar', 'person'), 'Abdul kar');
  assert.equal(autoCapitalizeCompletedWordsLive('md. abdul ', 'person'), 'Md. Abdul ');
  assert.equal(autoCapitalizeCompletedWordsLive('abdul', 'person'), 'abdul');
});

test('normalizeAndAutoCorrectProfileText fixes known misspellings without mangling uncommon names', () => {
  assert.equal(
    normalizeAndAutoCorrectProfileText('keranigonj sawmil road', 'address'),
    'Keraniganj Sawmil Road'
  );
  assert.equal(
    normalizeAndAutoCorrectProfileText('mahagony door & shagoon frame', 'product'),
    'Mahogany Door & Shagun Frame'
  );
  assert.equal(
    normalizeAndAutoCorrectProfileText('bismilah hardwere & treders', 'business'),
    'Bismillah Hardware & Traders'
  );
  // Uncommon valid surname should only get Title Case, never forcibly overwritten
  assert.equal(
    normalizeAndAutoCorrectProfileText('zafarul mushfiq', 'person'),
    'Zafarul Mushfiq'
  );
});

test('suggestProfileSpelling proposes fuzzy and exact corrections from domain and ledger corpus', () => {
  const locHits = suggestProfileSpelling('keranigonj market', 'address');
  assert.ok(locHits.some((h) => h.replacement === 'Keraniganj'));
  assert.equal(locHits[0]?.fullSuggestion, 'Keraniganj Market');

  const fuzzyParty = suggestProfileSpelling('karim agro milz', 'business', ['Karim Agro Mills']);
  assert.ok(fuzzyParty.some((h) => h.replacement === 'Mills' || h.fullSuggestion.includes('Mills')));

  assert.equal(
    normalizeAndAutoCorrectProfileText('bengal stiel factry & industris', 'business'),
    'Bengal Steel Factory & Industries'
  );
});

