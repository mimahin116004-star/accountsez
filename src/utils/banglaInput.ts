export const BANGLA_ONLY_WARNING = 'অনুগ্রহ করে বাংলায় লিখুন — ইংরেজি গ্রহণযোগ্য নয়';

const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

export function normalizeBanglaNFC(value: string): string {
  return String(value ?? '').normalize('NFC');
}

export function toBanglaDigits(value: string | number): string {
  return String(value ?? '').replace(/[0-9]/g, (d) => BANGLA_DIGITS[Number(d)] ?? d);
}

export function toAsciiDigits(value: string): string {
  return String(value ?? '').replace(/[\u09E6-\u09EF]/g, (ch) =>
    String(ch.charCodeAt(0) - 0x09e6)
  );
}

export function containsEnglishLetters(value: string): boolean {
  return /[A-Za-z]/.test(value);
}

/**
 * Allowed characters in strict Bangla Mode text/search fields:
 * - Bangla Unicode block: \u0980-\u09FF (includes letters, vowel signs, hasanta, ০-৯, ৳, etc.)
 * - Devanagari Danda / Double Danda used by Avro, Ridmik, and Gboard: \u0964-\u0965 (।, ॥)
 * - Phonetic/mobile keyboard joiners used for Bangla ligatures (e.g. র‍্যা, ত্‍): \u200C (ZWNJ), \u200D (ZWJ)
 * - Whitespace & non-breaking space: \s, \u00A0
 * - Standard & typographic punctuation & common ledger symbols
 */
const ALLOWED_BANGLA_CHAR_RE =
  /[\u0980-\u09FF\u0964\u0965\u200C\u200D\s\u00A0.,;:!?'"()[\]{}<>/\\+\-*%@#&_—–~|=‘’“”…·•]/;

const INVISIBLE_FORMAT_CHAR_RE = /[\u200B\u200E\u200F\u2060\uFEFF]/;

export interface BanglaSanitizeResult {
  value: string;
  hadDisallowed: boolean;
}

/**
 * Sanitizes text for Strict Bangla Mode:
 * - Applies Unicode NFC normalization so composite characters (যুক্তবর্ণ) match reliably
 * - Converts any ASCII digits (0-9) to Bangla numerals (০-৯)
 * - Preserves Avro/Ridmik/Gboard joiner characters (\u200C, \u200D) without false warnings
 * - Rejects English letters (A-Z, a-z) and non-Bangla script characters
 */
export function sanitizeStrictBanglaText(raw: string): BanglaSanitizeResult {
  const nfc = normalizeBanglaNFC(raw);
  let out = '';
  let hadDisallowed = false;

  for (const ch of nfc) {
    if (ch >= '0' && ch <= '9') {
      out += BANGLA_DIGITS[Number(ch)];
      continue;
    }
    if (INVISIBLE_FORMAT_CHAR_RE.test(ch)) {
      continue;
    }
    if (ALLOWED_BANGLA_CHAR_RE.test(ch)) {
      out += ch === '\u00A0' ? ' ' : ch;
      continue;
    }
    hadDisallowed = true;
  }

  return {
    value: out.normalize('NFC'),
    hadDisallowed,
  };
}

/**
 * Sanitizes phone numbers in Strict Bangla Mode:
 * accepts Bangla numerals (০-৯), maps 0-9 -> ০-৯, spaces, +, -, (, ).
 * Rejects English letters (A-Z, a-z) and other non-phone characters.
 */
export function sanitizeStrictBanglaPhone(raw: string): BanglaSanitizeResult {
  const nfc = normalizeBanglaNFC(raw);
  let out = '';
  let hadDisallowed = false;

  for (const ch of nfc) {
    if (ch >= '0' && ch <= '9') {
      out += BANGLA_DIGITS[Number(ch)];
      continue;
    }
    if (INVISIBLE_FORMAT_CHAR_RE.test(ch) || ch === '\u200C' || ch === '\u200D') {
      continue;
    }
    if (/[\u09E6-\u09EF\s\u00A0+\-()]/.test(ch)) {
      out += ch === '\u00A0' ? ' ' : ch;
      continue;
    }
    hadDisallowed = true;
  }

  return {
    value: out,
    hadDisallowed,
  };
}

export function isStrictBanglaTextValid(value: string): boolean {
  const nfc = normalizeBanglaNFC(value);
  if (containsEnglishLetters(nfc)) return false;
  for (const ch of nfc) {
    if (INVISIBLE_FORMAT_CHAR_RE.test(ch)) continue;
    if (!ALLOWED_BANGLA_CHAR_RE.test(ch)) {
      return false;
    }
  }
  return true;
}

/**
 * Flexible email validation supporting both standard Latin emails (user@domain.com)
 * and Bangla-script / internationalized email addresses in Bangla Mode.
 * Returns true for blank strings (let `required` check handle emptiness separately).
 */
export function isValidFlexibleEmail(email: string): boolean {
  const trimmed = normalizeBanglaNFC(email).trim();
  if (!trimmed) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(trimmed);
}

export interface BanglaNumberSanitizeResult {
  asciiValue: string;
  displayValue: string;
  hadDisallowed: boolean;
}

/**
 * Sanitizes numeric input in Strict Bangla Mode.
 * Accepts Bangla numerals (০-৯), ASCII digits (0-9 -> mapped to ০-৯ visually),
 * a single decimal point '.', and an optional leading '-' when allowNegative is true.
 * Rejects English letters (A-Z, a-z) and other non-numeric characters.
 */
export function sanitizeStrictBanglaNumber(
  raw: string,
  allowNegative = false
): BanglaNumberSanitizeResult {
  const nfc = normalizeBanglaNFC(raw);
  let ascii = '';
  let seenDot = false;
  let hadDisallowed = false;

  for (let i = 0; i < nfc.length; i++) {
    const ch = nfc[i];
    if (ch >= '0' && ch <= '9') {
      ascii += ch;
      continue;
    }
    if (ch >= '\u09E6' && ch <= '\u09EF') {
      ascii += String(ch.charCodeAt(0) - 0x09e6);
      continue;
    }
    if (ch === '.' && !seenDot) {
      seenDot = true;
      ascii += '.';
      continue;
    }
    if (ch === '-' && allowNegative && ascii.length === 0) {
      ascii += '-';
      continue;
    }
    if (/[\s\u00A0]/.test(ch) || INVISIBLE_FORMAT_CHAR_RE.test(ch) || ch === '\u200C' || ch === '\u200D') {
      continue;
    }
    hadDisallowed = true;
  }

  return {
    asciiValue: ascii,
    displayValue: toBanglaDigits(ascii),
    hadDisallowed,
  };
}
