export interface UnitOption {
  value: string;
  labelEn: string;
  labelBn: string;
}

export const COMMON_UNITS: UnitOption[] = [
  { value: 'Piece', labelEn: 'Piece (pcs)', labelBn: 'পিস (Piece)' },
  { value: 'KG', labelEn: 'KG (Kilogram)', labelBn: 'কেজি (KG)' },
  { value: 'Gram', labelEn: 'Gram (g)', labelBn: 'গ্রাম (Gram)' },
  { value: 'Liter', labelEn: 'Liter (L)', labelBn: 'লিটার (Liter)' },
  { value: 'ml', labelEn: 'Milliliter (ml)', labelBn: 'মিলিলিটার (ml)' },
  { value: 'Oz', labelEn: 'Ounce (oz)', labelBn: 'আউন্স (Oz)' },
  { value: 'Lb', labelEn: 'Pound (lb)', labelBn: 'পাউন্ড (Lb)' },
  { value: 'Box', labelEn: 'Box', labelBn: 'বক্স (Box)' },
  { value: 'Carton', labelEn: 'Carton', labelBn: 'কার্টন (Carton)' },
  { value: 'Pack', labelEn: 'Pack', labelBn: 'প্যাক (Pack)' },
  { value: 'Bag', labelEn: 'Bag', labelBn: 'ব্যাগ (Bag)' },
  { value: 'Sack', labelEn: 'Sack (Bosta)', labelBn: 'বস্তা (Sack)' },
  { value: 'Bottle', labelEn: 'Bottle', labelBn: 'বোতল (Bottle)' },
  { value: 'Tin', labelEn: 'Tin / Can', labelBn: 'টিন / ক্যান (Tin)' },
  { value: 'Dozen', labelEn: 'Dozen (12 pcs)', labelBn: 'ডজন (Dozen)' },
  { value: 'Pair', labelEn: 'Pair', labelBn: 'জোড়া (Pair)' },
  { value: 'Set', labelEn: 'Set', labelBn: 'সেট (Set)' },
  { value: 'Meter', labelEn: 'Meter (m)', labelBn: 'মিটার (Meter)' },
  { value: 'Feet', labelEn: 'Feet (ft)', labelBn: 'ফুট (Feet)' },
];

export function isPresetUnit(unit: string): boolean {
  return COMMON_UNITS.some((u) => u.value.toLowerCase() === unit.trim().toLowerCase());
}
