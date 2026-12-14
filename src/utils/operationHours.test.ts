import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BUSINESS_CLOSE_TIME,
  DEFAULT_BUSINESS_OPEN_TIME,
  evaluateLastThreeHoursWindow,
  formatDurationMinutes,
  formatTime12h,
  getDhakaTimeInfo,
  isValidTimeHHMM,
  parseTimeToMinutes,
} from './operationHours.ts';

test('parseTimeToMinutes & isValidTimeHHMM validate and convert 24h strings', () => {
  assert.equal(isValidTimeHHMM('09:00'), true);
  assert.equal(isValidTimeHHMM('22:00'), true);
  assert.equal(isValidTimeHHMM('24:00'), false);
  assert.equal(isValidTimeHHMM('9:00'), false);
  assert.equal(parseTimeToMinutes('09:00'), 540);
  assert.equal(parseTimeToMinutes('22:00'), 1320);
  assert.equal(DEFAULT_BUSINESS_OPEN_TIME, '09:00');
  assert.equal(DEFAULT_BUSINESS_CLOSE_TIME, '22:00');
});

test('evaluateLastThreeHoursWindow handles same-day schedule (09:00 to 22:00)', () => {
  // 18:59 -> 181 min left -> outside last 3 hours
  const beforeWindow = evaluateLastThreeHoursWindow({
    openTime: '09:00',
    closeTime: '22:00',
    nowMinutes: 18 * 60 + 59,
  });
  assert.equal(beforeWindow.isOpen, true);
  assert.equal(beforeWindow.isInLastThreeHours, false);

  // 19:00 -> exactly 180 min left -> inside last 3 hours
  const atStart = evaluateLastThreeHoursWindow({
    openTime: '09:00',
    closeTime: '22:00',
    nowMinutes: 19 * 60,
  });
  assert.equal(atStart.isOpen, true);
  assert.equal(atStart.isInLastThreeHours, true);
  assert.equal(atStart.minutesUntilClose, 180);

  // 21:15 -> 45 min left -> inside last 3 hours
  const nearClose = evaluateLastThreeHoursWindow({
    openTime: '09:00',
    closeTime: '22:00',
    nowMinutes: 21 * 60 + 15,
  });
  assert.equal(nearClose.isInLastThreeHours, true);
  assert.equal(nearClose.minutesUntilClose, 45);

  // 22:00 -> closed
  const atClose = evaluateLastThreeHoursWindow({
    openTime: '09:00',
    closeTime: '22:00',
    nowMinutes: 22 * 60,
  });
  assert.equal(atClose.isOpen, false);
  assert.equal(atClose.isInLastThreeHours, false);
});

test('evaluateLastThreeHoursWindow handles overnight schedule (16:00 to 02:00)', () => {
  // 23:30 -> 150 min until 02:00 -> in last 3 hours
  const lateNight = evaluateLastThreeHoursWindow({
    openTime: '16:00',
    closeTime: '02:00',
    nowMinutes: 23 * 60 + 30,
  });
  assert.equal(lateNight.isOvernight, true);
  assert.equal(lateNight.isOpen, true);
  assert.equal(lateNight.isInLastThreeHours, true);
  assert.equal(lateNight.minutesUntilClose, 150);

  // 01:15 AM -> 45 min until 02:00 -> in last 3 hours
  const postMidnight = evaluateLastThreeHoursWindow({
    openTime: '16:00',
    closeTime: '02:00',
    nowMinutes: 1 * 60 + 15,
  });
  assert.equal(postMidnight.isOpen, true);
  assert.equal(postMidnight.isInLastThreeHours, true);
  assert.equal(postMidnight.minutesUntilClose, 45);

  // 10:00 AM -> closed
  const daytimeClosed = evaluateLastThreeHoursWindow({
    openTime: '16:00',
    closeTime: '02:00',
    nowMinutes: 10 * 60,
  });
  assert.equal(daytimeClosed.isOpen, false);
  assert.equal(daytimeClosed.isInLastThreeHours, false);
});

test('formatTime12h, formatDurationMinutes & getDhakaTimeInfo format cleanly in EN/BN', () => {
  assert.equal(formatTime12h('09:00', 'en'), '9:00 AM');
  assert.equal(formatTime12h('22:00', 'en'), '10:00 PM');
  assert.equal(formatTime12h('09:00', 'bn'), 'সকাল ৯:০০');
  assert.equal(formatTime12h('22:00', 'bn'), 'রাত ১০:০০');
  assert.equal(formatDurationMinutes(135, 'en'), '2h 15m');
  assert.equal(formatDurationMinutes(135, 'bn'), '২ ঘণ্টা ১৫ মিনিট');

  // 2026-12-14T14:30:00Z = 20:30 Asia/Dhaka (UTC+6)
  const info = getDhakaTimeInfo(new Date('2026-12-14T14:30:00Z'));
  assert.equal(info.todayIso, '2026-12-14');
  assert.equal(info.minutesOfDay, 20 * 60 + 30);
});
