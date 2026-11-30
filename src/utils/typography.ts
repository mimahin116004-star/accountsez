import type { FontSizeId, FontStyleId } from '../types/ledger';

export interface FontSizeOption {
  id: FontSizeId;
  basePx: number;
  labelEn: string;
  labelBn: string;
  badge: string;
}

export interface FontStyleOption {
  id: FontStyleId;
  fontFamily: string;
  pairLabel: string;
  labelEn: string;
  labelBn: string;
  descEn: string;
  descBn: string;
}

export const FONT_SIZE_OPTIONS: FontSizeOption[] = [
  {
    id: 'small',
    basePx: 14,
    labelEn: 'Compact',
    labelBn: 'ছোট',
    badge: '14px',
  },
  {
    id: 'medium',
    basePx: 16,
    labelEn: 'Standard',
    labelBn: 'স্বাভাবিক',
    badge: '16px',
  },
  {
    id: 'large',
    basePx: 18,
    labelEn: 'Large',
    labelBn: 'বড়',
    badge: '18px',
  },
  {
    id: 'xlarge',
    basePx: 20,
    labelEn: 'Extra Large',
    labelBn: 'অতিরিক্ত বড়',
    badge: '20px',
  },
];

export const FONT_STYLE_OPTIONS: FontStyleOption[] = [
  {
    id: 'modern',
    fontFamily: "'Plus Jakarta Sans', 'Hind Siliguri', system-ui, -apple-system, sans-serif",
    pairLabel: 'Plus Jakarta Sans · Hind Siliguri',
    labelEn: 'Modern Sans',
    labelBn: 'আধুনিক স্যান্স',
    descEn: 'Balanced geometric clarity for daily ledger work',
    descBn: 'দৈনন্দিন হিসাবের জন্য পরিষ্কার আধুনিক ফন্ট',
  },
  {
    id: 'clean',
    fontFamily: "'DM Sans', 'Noto Sans Bengali', system-ui, -apple-system, sans-serif",
    pairLabel: 'DM Sans · Noto Sans Bengali',
    labelEn: 'Clean Readable',
    labelBn: 'সহজ পাঠ্য',
    descEn: 'High-legibility humanist letters in English & Bangla',
    descBn: 'ইংরেজি ও বাংলায় ঝকঝকে স্পষ্ট অক্ষর',
  },
  {
    id: 'classic',
    fontFamily: "'Lora', 'Noto Serif Bengali', Georgia, serif",
    pairLabel: 'Lora · Noto Serif Bengali',
    labelEn: 'Classic Serif',
    labelBn: 'ক্লাসিক সেরিফ',
    descEn: 'Traditional bookkeeping serif feel for formal reports',
    descBn: 'খাতা ও রিপোর্টের জন্য ঐতিহ্যবাহী সেরিফ শৈলী',
  },
  {
    id: 'rounded',
    fontFamily: "'Outfit', 'Baloo Da 2', system-ui, -apple-system, sans-serif",
    pairLabel: 'Outfit · Baloo Da 2',
    labelEn: 'Friendly Soft',
    labelBn: 'সাবলীল গোল',
    descEn: 'Warm, approachable curves comfortable on mobile screens',
    descBn: 'মোবাইল স্ক্রিনে পড়তে আরামদায়ক কোমল ফন্ট',
  },
];

const VALID_FONT_SIZES = new Set<FontSizeId>(['small', 'medium', 'large', 'xlarge']);
const VALID_FONT_STYLES = new Set<FontStyleId>(['modern', 'clean', 'classic', 'rounded']);

export function normalizeFontSize(value: unknown): FontSizeId {
  if (typeof value === 'string' && VALID_FONT_SIZES.has(value as FontSizeId)) {
    return value as FontSizeId;
  }
  return 'medium';
}

export function normalizeFontStyle(value: unknown): FontStyleId {
  if (typeof value === 'string' && VALID_FONT_STYLES.has(value as FontStyleId)) {
    return value as FontStyleId;
  }
  return 'modern';
}

export function getFontSizeBasePx(id: FontSizeId): number {
  return FONT_SIZE_OPTIONS.find((opt) => opt.id === id)?.basePx ?? 16;
}

export function getFontStyleStack(id: FontStyleId): string {
  return (
    FONT_STYLE_OPTIONS.find((opt) => opt.id === id)?.fontFamily ??
    FONT_STYLE_OPTIONS[0].fontFamily
  );
}

export function applyDocumentTypography(fontSize: FontSizeId, fontStyle: FontStyleId): void {
  if (typeof document === 'undefined') return;
  const safeSize = normalizeFontSize(fontSize);
  const safeStyle = normalizeFontStyle(fontStyle);
  document.documentElement.setAttribute('data-font-size', safeSize);
  document.documentElement.setAttribute('data-font-style', safeStyle);
}
