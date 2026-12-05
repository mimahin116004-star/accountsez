import Fuse from 'fuse.js';
import type { Language } from '../types/ledger.ts';
import { normalizeBanglaNFC } from './banglaInput.ts';
import { convertEnglishToBangla, localizeLedgerText } from './bilingualEngine.ts';
import { damerauLevenshtein } from './fuzzySearch.ts';

export interface WordSuggestion {
  word: string;
  source: 'inventory' | 'dictionary';
  score: number;
}

export interface TrailingWordParts {
  prefixBeforeToken: string;
  token: string;
  hasTrailingSpace: boolean;
}

const ENGLISH_PRODUCT_WORDS = [
  'Drill', 'Machine', 'Door', 'Frame', 'Chowkath', 'Mahogany', 'Shagun', 'Teak', 'Gamari',
  'Shilkoroi', 'Garjan', 'Chapalish', 'Wood', 'Timber', 'Plywood', 'Board', 'Veneer', 'Flush',
  'Plank', 'Hammer', 'Grinder', 'Cutter', 'Saw', 'Wrench', 'Spanner', 'Plier', 'Screwdriver',
  'Screw', 'Nail', 'Bolt', 'Nut', 'Lock', 'Padlock', 'Hinge', 'Handle', 'Latch', 'Rod',
  'Steel', 'Iron', 'Brass', 'Aluminum', 'Glass', 'Sheet', 'Pipe', 'Valve', 'Tap', 'Tank',
  'Pump', 'Motor', 'Switch', 'Socket', 'Cable', 'Wire', 'Breaker', 'Bulb', 'Light', 'Fan',
  'Paint', 'Brush', 'Varnish', 'Putty', 'Glue', 'Adhesive', 'Cement', 'Portland', 'Sand',
  'Brick', 'Stone', 'Tile', 'Electric', 'Cordless', 'Heavy', 'Duty', 'Stainless', 'Hand',
  'Power', 'Concrete', 'White', 'Black', 'Red', 'Green', 'Blue', 'Small', 'Medium', 'Large',
  'Special', 'Premium', 'Standard', 'Miniket', 'Najirshail', 'Chinigura', 'Basmati', 'Rice',
  'Soybean', 'Mustard', 'Oil', 'Sugar', 'Refined', 'Fresh', 'Flour', 'Maida', 'Lentil',
  'Salt', 'Tea', 'Milk', 'Soap', 'Detergent', 'Spice', 'Turmeric', 'Chili', 'Onion',
  'Garlic', 'Potato', 'Sack', 'Bottle', 'Bag', 'Box', 'Carton', 'Pack', 'Packet', 'Piece',
  'Dozen', 'Pair', 'Set', 'Roll', 'Bundle', 'Tin', 'Drum', 'Meter', 'Feet', 'Bit',
  'Angle', 'Cutting', 'Wheel', 'Chisel', 'Clamp', 'Tape', 'Measure', 'Level',
  'Helmet', 'Gloves', 'Ladder', 'Hose', 'Nozzle', 'Shower', 'Basin', 'Sink', 'Faucet',
];

const BANGLA_PRODUCT_WORDS = [
  'ড্রিল', 'মেশিন', 'দরজা', 'চৌকাঠ', 'মেহগনি', 'সেগুন', 'গামারি', 'শিলকড়াই', 'গর্জন',
  'চাপালিশ', 'কাঠ', 'প্লাইউড', 'বোর্ড', 'ভিনিয়ার', 'ফ্লাশ', 'তক্তা', 'হাতুড়ি', 'গ্রাইন্ডার',
  'কাটার', 'করাত', 'রেঞ্চ', 'স্প্যানার', 'প্লায়ার্স', 'স্ক্রুড্রাইভার', 'স্ক্রু', 'পেরেক', 'বোল্ট',
  'নাট', 'তালা', 'কব্জা', 'হ্যান্ডেল', 'ছিটকিনি', 'রড', 'স্টিল', 'লোহা', 'পিতল', 'অ্যালুমিনিয়াম',
  'কাঁচ', 'শিট', 'পাইপ', 'ভালভ', 'ট্যাপ', 'ট্যাংক', 'পাম্প', 'মোটর', 'সুইচ', 'সকেট',
  'কেবল', 'তার', 'ব্রেকার', 'বাল্ব', 'লাইট', 'ফ্যান', 'রং', 'ব্রাশ', 'বার্নিশ', 'পুটিং',
  'আঠা', 'সিমেন্ট', 'পোর্টল্যান্ড', 'বালি', 'ইট', 'পাথর', 'টাইলস', 'ইলেকট্রিক', 'কর্ডলেস',
  'স্টেইনলেস', 'হ্যান্ড', 'পাওয়ার', 'কংক্রিট', 'সাদা', 'কালো', 'লাল', 'সবুজ', 'নীল',
  'ছোট', 'মাঝারি', 'বড়', 'স্পেশাল', 'প্রিমিয়াম', 'স্ট্যান্ডার্ড', 'মিনিকেট', 'নাজিরশাইল',
  'চিনিগুঁড়া', 'বাসমতী', 'চাল', 'সয়াবিন', 'সরিষা', 'তেল', 'চিনি', 'পরিশোধিত', 'ফ্রেশ',
  'আটা', 'ময়দা', 'ডাল', 'লবণ', 'চা', 'দুধ', 'সাবান', 'ডিটারজেন্ট', 'মসলা', 'হলুদ',
  'মরিচ', 'পেঁয়াজ', 'রসুন', 'আলু', 'বস্তা', 'বোতল', 'ব্যাগ', 'বক্স', 'কার্টন', 'প্যাক',
  'প্যাকেট', 'পিস', 'ডজন', 'জোড়া', 'সেট', 'রোল', 'বান্ডিল', 'টিন', 'ড্রাম', 'মিটার',
  'ফুট', 'বিট',
];

export function parseTrailingWordToken(value: string): TrailingWordParts {
  const nfc = normalizeBanglaNFC(value);
  if (!nfc || /\s$/.test(nfc)) {
    return {
      prefixBeforeToken: nfc,
      token: '',
      hasTrailingSpace: Boolean(nfc),
    };
  }
  const match = /^(.*\s)?([^\s]+)$/.exec(nfc);
  if (!match) {
    return { prefixBeforeToken: '', token: nfc, hasTrailingSpace: false };
  }
  return {
    prefixBeforeToken: match[1] || '',
    token: match[2] || '',
    hasTrailingSpace: false,
  };
}

export function extractVocabularyWords(
  texts: string[],
  lang: Language
): string[] {
  const seen = new Set<string>();
  const words: string[] = [];

  for (const raw of texts) {
    const localized = localizeLedgerText(raw, lang, 'product');
    const tokens = localized
      .split(/[\s,()[\]{}/\\:;'"!?&+]+/)
      .map((t) => normalizeBanglaNFC(t.trim()))
      .filter((t) => t.length >= 2 && !/^\d+$/.test(t));
    for (const tok of tokens) {
      const key = tok.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        words.push(tok);
      }
    }
  }
  return words;
}

/**
 * Returns typo-tolerant word-level suggestions for the trailing token currently being typed.
 * In Bangla Mode (`lang === 'bn'`), also converts English phonetic typos like "dril" or "meshin"
 * directly into accurate Bangla product words ("ড্রিল", "মেশিন").
 */
export function suggestWordCompletions(
  inputValue: string,
  extraCorpusWords: string[] = [],
  lang: Language = 'en',
  options: { threshold?: number; limit?: number } = {}
): WordSuggestion[] {
  const threshold = options.threshold ?? 0.4;
  const limit = options.limit ?? 6;
  const { token } = parseTrailingWordToken(inputValue);
  const cleanToken = normalizeBanglaNFC(token).replace(/^[("']+|[)"'.,;!?]+$/g, '');

  if (cleanToken.length < 2) {
    return [];
  }

  const invSet = new Set<string>();
  const vocab: Array<{ word: string; lower: string; enAlias?: string; source: 'inventory' | 'dictionary' }> = [];
  const seenWords = new Set<string>();

  const addWord = (word: string, source: 'inventory' | 'dictionary', enAlias?: string) => {
    const norm = normalizeBanglaNFC(word.trim());
    if (!norm || norm.length < 2) return;
    const key = norm.toLowerCase();
    if (seenWords.has(key)) return;
    seenWords.add(key);
    if (source === 'inventory') invSet.add(key);
    vocab.push({ word: norm, lower: key, enAlias: enAlias?.toLowerCase(), source });
  };

  for (const w of extraCorpusWords) {
    addWord(w, 'inventory');
  }

  if (lang === 'bn') {
    for (const w of BANGLA_PRODUCT_WORDS) {
      addWord(w, 'dictionary');
    }
    // Also map English dictionary words -> Bangla equivalents so typing "dril" in BN mode
    // can suggest "ড্রিল"!
    for (const enW of ENGLISH_PRODUCT_WORDS) {
      const bnW = convertEnglishToBangla(enW, 'product');
      const existing = vocab.find((v) => v.lower === bnW.toLowerCase());
      if (existing) {
        existing.enAlias = enW.toLowerCase();
      } else {
        addWord(bnW, 'dictionary', enW);
      }
    }
  } else {
    for (const w of ENGLISH_PRODUCT_WORDS) {
      addWord(w, 'dictionary');
    }
  }

  const qLower = cleanToken.toLowerCase();
  const isBanglaTypedInEn = lang === 'en' && /[\u0980-\u09FF]/.test(qLower);
  const effectiveQuery = isBanglaTypedInEn ? localizeLedgerText(qLower, 'en', 'product').toLowerCase() : qLower;

  const fuse = new Fuse(vocab, {
    threshold,
    ignoreLocation: true,
    includeScore: true,
    minMatchCharLength: 1,
    keys: [
      { name: 'word', weight: 0.75 },
      { name: 'enAlias', weight: 0.25 },
    ],
  });

  const scored = new Map<string, WordSuggestion>();

  for (const hit of fuse.search(effectiveQuery)) {
    const score = typeof hit.score === 'number' ? hit.score : 0.3;
    const entry = hit.item;
    scored.set(entry.lower, {
      word: entry.word,
      source: entry.source,
      score: entry.source === 'inventory' ? Math.max(0, score - 0.03) : score,
    });
  }

  // Augment with Damerau-Levenshtein & prefix check for short/swapped-letter words (e.g. dril -> Drill, meshin -> Machine)
  const qLen = Array.from(effectiveQuery).length;
  for (const entry of vocab) {
    let bestScore: number | null = null;
    const candidates = entry.enAlias ? [entry.lower, entry.enAlias] : [entry.lower];

    for (const cand of candidates) {
      if (cand === effectiveQuery) {
        bestScore = 0;
        break;
      }
      if (cand.startsWith(effectiveQuery)) {
        bestScore = bestScore === null ? 0.04 : Math.min(bestScore, 0.04);
        continue;
      }
      const maxLen = Math.max(qLen, Array.from(cand).length);
      const dist = damerauLevenshtein(effectiveQuery, cand);
      const ratio = dist / Math.max(1, maxLen);
      if (ratio <= threshold) {
        bestScore = bestScore === null ? ratio : Math.min(bestScore, ratio);
      }
    }

    if (bestScore !== null) {
      const adjusted = entry.source === 'inventory' ? Math.max(0, bestScore - 0.03) : bestScore;
      const existing = scored.get(entry.lower);
      if (!existing || adjusted < existing.score) {
        scored.set(entry.lower, {
          word: entry.word,
          source: entry.source,
          score: adjusted,
        });
      }
    }
  }

  return Array.from(scored.values())
    .sort((a, b) => a.score - b.score || a.word.localeCompare(b.word))
    .slice(0, limit);
}

/**
 * Replaces the trailing partial/misspelled word with `chosenWord` and automatically
 * appends a single trailing space so the user can immediately type the next word.
 */
export function applyWordCompletion(currentValue: string, chosenWord: string): string {
  const { prefixBeforeToken } = parseTrailingWordToken(currentValue);
  const cleanChosen = normalizeBanglaNFC(chosenWord.trim());
  if (!cleanChosen) return currentValue;
  return `${prefixBeforeToken}${cleanChosen} `;
}
