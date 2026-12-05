import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyWordCompletion,
  extractVocabularyWords,
  suggestWordCompletions,
} from './wordAutocomplete.ts';

test('completes "dril" -> "Drill " and "Drill meshin" -> "Drill Machine "', () => {
  const step1 = suggestWordCompletions('dril', [], 'en', { threshold: 0.4 });
  assert.ok(step1.some((s) => s.word === 'Drill'), 'Expected "Drill" suggestion for "dril"');
  assert.equal(step1[0].word, 'Drill');

  const afterDrill = applyWordCompletion('dril', step1[0].word);
  assert.equal(afterDrill, 'Drill ');

  // Trailing space means no active token until user starts typing next word
  assert.deepEqual(suggestWordCompletions(afterDrill, [], 'en'), []);

  const step2 = suggestWordCompletions(`${afterDrill}meshin`, [], 'en', { threshold: 0.4 });
  assert.ok(step2.some((s) => s.word === 'Machine'), 'Expected "Machine" suggestion for "meshin"');
  assert.equal(step2[0].word, 'Machine');

  const afterMachine = applyWordCompletion(`${afterDrill}meshin`, step2[0].word);
  assert.equal(afterMachine, 'Drill Machine ');
});

test('prioritizes words from existing inventory products and supports Bangla typos', () => {
  const corpus = extractVocabularyWords(['Miniket Rice (50kg Sack)', 'Mahogany Door'], 'en');
  const hits = suggestWordCompletions('mahagny', corpus, 'en');
  assert.equal(hits[0].word, 'Mahogany');

  const bnHits = suggestWordCompletions('মিনিকে', ['মিনিকেট', 'সয়াবিন', 'দরজা'], 'bn');
  assert.equal(bnHits[0].word, 'মিনিকেট');

  // Typing English phonetic typo in Bangla mode suggests localized Bangla product word
  const bnFromEn = suggestWordCompletions('dril', [], 'bn');
  assert.ok(bnFromEn.some((s) => s.word === 'ড্রিল'));
});
