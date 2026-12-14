import type { Language } from '../types/ledger.ts';

export const DEFAULT_BUSINESS_OPEN_TIME = '09:00';
export const DEFAULT_BUSINESS_CLOSE_TIME = '22:00';
export const CLOSING_WINDOW_MINUTES = 180; // Last 3 hours before close

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidTimeHHMM(val: unknown): val is string {
  return typeof val === 'string' && TIME_RE.test(val.trim());
}

export function normalizeTimeHHMM(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return TIME_RE.test(trimmed) ? trimmed : fallback;
}

export function parseTimeToMinutes(hhmm: string): number {
  const m = TIME_RE.exec(hhmm.trim());
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

function toBanglaDigits(str: string): string {
  const digits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return str.replace(/\d/g, (d) => digits[Number(d)]);
}

export function formatTime12h(hhmm: string, lang: Language = 'en'): string {
  const safe = normalizeTimeHHMM(hhmm, DEFAULT_BUSINESS_OPEN_TIME);
  const [hStr, mStr] = safe.split(':');
  const h24 = Number(hStr);
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const paddedMin = mStr.padStart(2, '0');
  if (lang === 'bn') {
    const period =
      h24 < 5 ? 'রাত' : h24 < 12 ? 'সকাল' : h24 < 16 ? 'দুপুর' : h24 < 19 ? 'বিকাল' : 'রাত';
    return `${period} ${toBanglaDigits(`${h12}:${paddedMin}`)}`;
  }
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  return `${h12}:${paddedMin} ${ampm}`;
}

export function formatDurationMinutes(totalMinutes: number, lang: Language = 'en'): string {
  const clamped = Math.max(0, Math.round(totalMinutes));
  const hrs = Math.floor(clamped / 60);
  const mins = clamped % 60;
  if (lang === 'bn') {
    if (hrs > 0 && mins > 0) {
      return `${toBanglaDigits(String(hrs))} ঘণ্টা ${toBanglaDigits(String(mins))} মিনিট`;
    }
    if (hrs > 0) return `${toBanglaDigits(String(hrs))} ঘণ্টা`;
    return `${toBanglaDigits(String(mins))} মিনিট`;
  }
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

export function getDhakaTimeInfo(now: Date = new Date()): {
  todayIso: string;
  minutesOfDay: number;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hourNum = Number(map.hour || '0') % 24;
  const minNum = Number(map.minute || '0');
  const todayIso = `${map.year}-${map.month}-${map.day}`;
  return {
    todayIso,
    minutesOfDay: hourNum * 60 + minNum,
  };
}

export interface ClosingWindowEvaluation {
  isOpen: boolean;
  isInLastThreeHours: boolean;
  minutesUntilClose: number;
  openTime: string;
  closeTime: string;
  isOvernight: boolean;
}

/**
 * Evaluates whether `nowMinutes` falls within the configured business operation window
 * AND specifically inside the last 3 hours (up to 180 minutes) before closing time.
 * Supports both same-day hours (e.g. 09:00 -> 22:00) and overnight hours (e.g. 16:00 -> 02:00).
 */
export function evaluateLastThreeHoursWindow(params: {
  openTime?: string;
  closeTime?: string;
  nowMinutes: number;
  windowMinutes?: number;
}): ClosingWindowEvaluation {
  const openTime = normalizeTimeHHMM(params.openTime, DEFAULT_BUSINESS_OPEN_TIME);
  const closeTime = normalizeTimeHHMM(params.closeTime, DEFAULT_BUSINESS_CLOSE_TIME);
  const windowMins = params.windowMinutes ?? CLOSING_WINDOW_MINUTES;

  const openMin = parseTimeToMinutes(openTime);
  const closeMin = parseTimeToMinutes(closeTime);
  const nowMin = ((Math.floor(params.nowMinutes) % 1440) + 1440) % 1440;

  // Guard against degenerate equal open & close (treat as not active to avoid false alerts)
  if (openMin === closeMin) {
    return {
      isOpen: false,
      isInLastThreeHours: false,
      minutesUntilClose: 0,
      openTime,
      closeTime,
      isOvernight: false,
    };
  }

  const isOvernight = closeMin < openMin;
  let isOpen = false;
  let minutesUntilClose = 0;

  if (!isOvernight) {
    isOpen = nowMin >= openMin && nowMin < closeMin;
    minutesUntilClose = isOpen ? closeMin - nowMin : 0;
  } else {
    isOpen = nowMin >= openMin || nowMin < closeMin;
    if (isOpen) {
      minutesUntilClose = nowMin >= openMin ? 1440 - nowMin + closeMin : closeMin - nowMin;
    }
  }

  const totalOpenDuration = isOvernight ? 1440 - openMin + closeMin : closeMin - openMin;
  const effectiveWindow = Math.min(windowMins, totalOpenDuration);
  const isInLastThreeHours =
    isOpen && minutesUntilClose > 0 && minutesUntilClose <= effectiveWindow;

  return {
    isOpen,
    isInLastThreeHours,
    minutesUntilClose,
    openTime,
    closeTime,
    isOvernight,
  };
}
