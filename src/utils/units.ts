import type { Language } from '../types/ledger.ts';
import { toBanglaDigits } from './banglaInput.ts';

export interface UnitOption {
  value: string;
  labelEn: string;
  labelBn: string;
}

export const COMMON_UNITS: UnitOption[] = [
  { value: 'Piece', labelEn: 'Piece (pcs)', labelBn: 'পিস' },
  { value: 'KG', labelEn: 'KG (Kilogram)', labelBn: 'কেজি' },
  { value: 'Gram', labelEn: 'Gram (g)', labelBn: 'গ্রাম' },
  { value: 'Liter', labelEn: 'Liter (L)', labelBn: 'লিটার' },
  { value: 'ml', labelEn: 'Milliliter (ml)', labelBn: 'মিলিলিটার' },
  { value: 'Oz', labelEn: 'Ounce (oz)', labelBn: 'আউন্স' },
  { value: 'Lb', labelEn: 'Pound (lb)', labelBn: 'পাউন্ড' },
  { value: 'Box', labelEn: 'Box', labelBn: 'বক্স' },
  { value: 'Carton', labelEn: 'Carton', labelBn: 'কার্টন' },
  { value: 'Pack', labelEn: 'Pack', labelBn: 'প্যাক' },
  { value: 'Bag', labelEn: 'Bag', labelBn: 'ব্যাগ' },
  { value: 'Sack', labelEn: 'Sack (Bosta)', labelBn: 'বস্তা' },
  { value: 'Bottle', labelEn: 'Bottle', labelBn: 'বোতল' },
  { value: 'Tin', labelEn: 'Tin / Can', labelBn: 'টিন / ক্যান' },
  { value: 'Dozen', labelEn: 'Dozen (12 pcs)', labelBn: 'ডজন' },
  { value: 'Pair', labelEn: 'Pair', labelBn: 'জোড়া' },
  { value: 'Set', labelEn: 'Set', labelBn: 'সেট' },
  { value: 'Meter', labelEn: 'Meter (m)', labelBn: 'মিটার' },
  { value: 'Feet', labelEn: 'Feet (ft)', labelBn: 'ফুট' },
];

export function isPresetUnit(unit: string): boolean {
  return COMMON_UNITS.some((u) => u.value.toLowerCase() === unit.trim().toLowerCase());
}

export function getUnitDisplayLabel(unit: string, lang: Language = 'en'): string {
  const trimmed = String(unit ?? '').trim();
  if (!trimmed) return '';
  if (lang !== 'bn') return trimmed;
  const matched = COMMON_UNITS.find(
    (u) => u.value.toLowerCase() === trimmed.toLowerCase()
  );
  if (matched) return matched.labelBn;
  return toBanglaDigits(trimmed);
}

