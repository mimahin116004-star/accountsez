import type { Language } from '../types/ledger.ts';
import { toAsciiDigits, toBanglaDigits } from './banglaInput.ts';

export const DHAKA_TZ = 'Asia/Dhaka';

/**
 * Returns current date in Bangladesh Standard Time (Asia/Dhaka, UTC+6) as YYYY-MM-DD
 */
export function getDhakaToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: DHAKA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getDhakaMonthKey(now: Date = new Date()): string {
  return getDhakaToday(now).slice(0, 7);
}

export function getDhakaTimeLabel(now: Date = new Date(), lang: Language = 'en'): string {
  return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
    timeZone: DHAKA_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(now);
}

export function getDaysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function formatDateISO(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getDayOfWeekUTC(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun, 5=Fri, 6=Sat
}

export function addMonths(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const totalMonths = y * 12 + (m - 1) + delta;
  const newY = Math.floor(totalMonths / 12);
  const newM = (totalMonths % 12) + 1;
  return `${String(newY).padStart(4, '0')}-${String(newM).padStart(2, '0')}`;
}

export function compareMonthKeys(a: string, b: string): number {
  return a.localeCompare(b);
}

export function monthsBetween(startMonth: string, endMonth: string): string[] {
  const result: string[] = [];
  let cursor = startMonth;
  let guard = 0;
  while (cursor <= endMonth && guard < 120) {
    result.push(cursor);
    cursor = addMonths(cursor, 1);
    guard++;
  }
  return result;
}

export function daysBetween(fromDate: string, toDate: string): number {
  const [y1, m1, d1] = fromDate.split('-').map(Number);
  const [y2, m2, d2] = toDate.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

export function formatMonthLabel(monthKey: string, lang: 'en' | 'bn'): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, 15));
  return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-US', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

/**
 * Formats an ISO YYYY-MM-DD string (or ISO timestamp starting with YYYY-MM-DD)
 * into dd/mm/yyyy for UI display (with Bangla numerals when lang === 'bn').
 */
export function formatDateDDMMYYYY(
  isoDate?: string | null,
  lang: Language = 'en'
): string {
  if (!isoDate) return '';
  const trimmed = toAsciiDigits(String(isoDate).trim());
  let formatted = trimmed;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    formatted = `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  } else {
    const ddmmyyyyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
    if (ddmmyyyyMatch) {
      formatted = `${ddmmyyyyMatch[1].padStart(2, '0')}/${ddmmyyyyMatch[2].padStart(2, '0')}/${ddmmyyyyMatch[3]}`;
    }
  }
  return lang === 'bn' ? toBanglaDigits(formatted) : formatted;
}

/**
 * Parses a dd/mm/yyyy (or d/m/yyyy, dd-mm-yyyy, ddmmyyyy) string into canonical YYYY-MM-DD.
 * Supports both ASCII and Bangla numerals (০-৯).
 * Returns null if the input is incomplete or not a valid calendar date.
 */
export function parseDDMMYYYYToISO(input: string): string | null {
  const trimmed = toAsciiDigits(input).trim();
  if (!trimmed) return null;

  let day: number;
  let month: number;
  let year: number;

  const slashMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (slashMatch) {
    day = Number(slashMatch[1]);
    month = Number(slashMatch[2]);
    year = Number(slashMatch[3]);
  } else {
    const compactMatch = /^(\d{2})(\d{2})(\d{4})$/.exec(trimmed);
    if (!compactMatch) return null;
    day = Number(compactMatch[1]);
    month = Number(compactMatch[2]);
    year = Number(compactMatch[3]);
  }

  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }

  return formatDateISO(year, month, day);
}

export interface HolidayInfo {
  date: string;
  nameEn: string;
  nameBn: string;
}

/**
 * Standard fixed-date and key Bangladesh public holidays (pre-filled; user can add or remove any date manually)
 */
export const BANGLADESH_FIXED_HOLIDAYS: Array<{ monthDay: string; nameEn: string; nameBn: string }> = [
  { monthDay: '02-21', nameEn: 'International Mother Language Day', nameBn: 'শহীদ দিবস ও আন্তর্জাতিক মাতৃভাষা দিবস' },
  { monthDay: '03-26', nameEn: 'Independence Day', nameBn: 'স্বাধীনতা দিবস' },
  { monthDay: '04-14', nameEn: 'Pohela Boishakh', nameBn: 'পহেলা বৈশাখ' },
  { monthDay: '05-01', nameEn: 'May Day', nameBn: 'মে দিবস' },
  { monthDay: '08-05', nameEn: 'July Mass Uprising Day', nameBn: 'জুলাই গণঅভ্যুত্থান দিবস' },
  { monthDay: '12-16', nameEn: 'Victory Day', nameBn: 'বিজয় দিবস' },
  { monthDay: '12-25', nameEn: 'Christmas Day', nameBn: 'বড়দিন' },
];

export const BANGLADESH_DATED_HOLIDAYS: Record<string, { nameEn: string; nameBn: string }> = {
  '2025-03-31': { nameEn: 'Eid-ul-Fitr Holiday', nameBn: 'ঈদুল ফিতর' },
  '2025-04-01': { nameEn: 'Eid-ul-Fitr Holiday', nameBn: 'ঈদুল ফিতর' },
  '2025-06-07': { nameEn: 'Eid-ul-Adha Holiday', nameBn: 'ঈদুল আজহা' },
  '2025-10-02': { nameEn: 'Durga Puja (Dashami)', nameBn: 'দুর্গাপূজা (বিজয়া দশমী)' },
  '2026-03-20': { nameEn: 'Eid-ul-Fitr Holiday', nameBn: 'ঈদুল ফিতর' },
  '2026-03-21': { nameEn: 'Eid-ul-Fitr Holiday', nameBn: 'ঈদুল ফিতর' },
  '2026-05-27': { nameEn: 'Eid-ul-Adha Holiday', nameBn: 'ঈদুল আজহা' },
  '2026-06-26': { nameEn: 'Ashura', nameBn: 'আশুরা' },
  '2026-10-21': { nameEn: 'Durga Puja (Dashami)', nameBn: 'দুর্গাপূজা (বিজয়া দশমী)' },
  '2027-03-10': { nameEn: 'Eid-ul-Fitr Holiday', nameBn: 'ঈদুল ফিতর' },
  '2027-05-17': { nameEn: 'Eid-ul-Adha Holiday', nameBn: 'ঈদুল আজহা' },
};

export function getEffectiveMonthHolidays(
  monthKey: string,
  customHolidays: Record<string, string[]> = {},
  removedDefaults: Record<string, string[]> = {}
): Map<string, HolidayInfo> {
  const map = new Map<string, HolidayInfo>();
  const days = getDaysInMonth(monthKey);
  const [y, m] = monthKey.split('-').map(Number);
  const removed = new Set(removedDefaults[monthKey] ?? []);

  for (let d = 1; d <= days; d++) {
    const iso = formatDateISO(y, m, d);
    const dow = getDayOfWeekUTC(iso);
    const md = iso.slice(5);
    const fixed = BANGLADESH_FIXED_HOLIDAYS.find((h) => h.monthDay === md);
    const dated = BANGLADESH_DATED_HOLIDAYS[iso];

    if (!removed.has(iso)) {
      if (dated) {
        map.set(iso, { date: iso, nameEn: dated.nameEn, nameBn: dated.nameBn });
      } else if (fixed) {
        map.set(iso, { date: iso, nameEn: fixed.nameEn, nameBn: fixed.nameBn });
      } else if (dow === 5) {
        map.set(iso, { date: iso, nameEn: 'Weekly Holiday (Friday)', nameBn: 'সাপ্তাহিক ছুটি (শুক্রবার)' });
      }
    }
  }

  for (const iso of customHolidays[monthKey] ?? []) {
    if (iso.startsWith(monthKey) && !map.has(iso)) {
      map.set(iso, { date: iso, nameEn: 'Custom Holiday', nameBn: 'ঐচ্ছিক ছুটি' });
    }
  }

  return map;
}
