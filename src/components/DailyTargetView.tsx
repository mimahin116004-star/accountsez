import React, { useState } from 'react';
import { CalendarDays, SlidersHorizontal } from 'lucide-react';
import type { Language } from '../types/ledger';
import type { MonthSnapshot } from '../utils/accounting';
import { formatMonthLabel } from '../utils/dateDhaka';
import { formatBDT, t } from '../utils/i18n';

interface Props {
  monthSnapshot: MonthSnapshot;
  selectedMonth: string;
  lang: Language;
  onToggleHoliday: (monthKey: string, date: string, currentlyHoliday: boolean) => void;
  onSetManualAdjustment: (date: string, amount: number, reason: string) => void;
}

export const DailyTargetView: React.FC<Props> = ({
  monthSnapshot,
  selectedMonth,
  lang,
  onToggleHoliday,
  onSetManualAdjustment,
}) => {
  const dt = monthSnapshot.dailyTarget;
  const [adjAmount, setAdjAmount] = useState(String(dt.todaysManualAdjustment || ''));
  const [adjReason, setAdjReason] = useState('');

  const handleAdjSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(adjAmount) || 0;
    onSetManualAdjustment(dt.asOfDate, num, adjReason.trim() || 'Manual GP adjustment');
    setAdjReason('');
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-[var(--text-muted)]">
          {formatMonthLabel(selectedMonth, lang)} ·{' '}
          {lang === 'bn'
            ? 'শুক্রবার সাপ্তাহিক ছুটি · ঘাটতি পরবর্তী কর্মদিবসে সমন্বয় হয়'
            : 'Conservative Daily Target · Deficits increase future targets, surpluses never reduce base target'}
        </p>
        <h2 className="text-xl font-bold text-[var(--text-primary)]">{t('dailyTarget', lang)}</h2>
      </div>

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs text-[var(--text-muted)]">{t('todaysTarget', lang)}</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-[var(--text-primary)]">
            {dt.isHolidayToday ? (lang === 'bn' ? 'ছুটির দিন' : 'Holiday') : formatBDT(dt.todaysTarget, lang)}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {dt.isHolidayToday
              ? dt.todayHolidayInfo?.[lang === 'bn' ? 'nameBn' : 'nameEn']
              : `${t('workingDaysLeft', lang)}: ${dt.remainingWorkingDaysIncludingToday}`}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs text-[var(--text-muted)]">{t('todaysActual', lang)}</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-[var(--accent-ink)]">
            {formatBDT(dt.todaysActualGrossProfit, lang)}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {dt.asOfDate}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs text-[var(--text-muted)]">{t('todaysDiff', lang)}</div>
          <div
            className={`mt-1.5 text-2xl font-bold font-mono-num ${
              dt.todaysDiff >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {dt.todaysDiff >= 0 ? `+${formatBDT(dt.todaysDiff, lang)}` : formatBDT(dt.todaysDiff, lang)}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {dt.todaysDiff >= 0
              ? lang === 'bn' ? 'আজকের লক্ষ্য অর্জিত' : 'Surplus / On Track'
              : lang === 'bn' ? 'আজকের ঘাটতি' : 'Deficit'}
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-[var(--accent)] to-[var(--accent-hover)] text-white p-5 shadow-md ring-2 ring-[var(--accent-border)]/70 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-white/90">
              {t('monthlyBaseTarget', lang)}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-white/20 text-[10px] font-bold uppercase tracking-wide text-white">
              {lang === 'bn' ? 'মূল লক্ষ্য' : 'Anchor'}
            </span>
          </div>
          <div className="mt-2 text-3xl font-extrabold font-mono-num tracking-tight text-white">
            {formatBDT(dt.baseDailyTarget, lang)}
          </div>
          <div className="mt-2 pt-2 border-t border-white/20 flex items-center justify-between gap-2 text-[11px] text-white/90">
            <span>
              {lang === 'bn' ? 'স্থায়ী খরচ ÷ কর্মদিবস' : `${formatBDT(dt.monthlyFixedOperatingCosts, lang)} ÷ ${dt.totalWorkingDays}d`}
            </span>
            <span className="font-mono-num font-semibold">
              {t('accumulatedDeficit', lang)}: {formatBDT(dt.accumulatedDeficitBeforeToday, lang)}
            </span>
          </div>
        </div>
      </div>

      {/* Formula & Manual GP Adjustment */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[var(--accent-ink)]" />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {lang === 'bn' ? 'হিসাবের ভিত্তি ও ম্যানুয়াল সমন্বয়' : 'Target Formula & Manual GP Adjustment'}
            </h3>
          </div>
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between">
              <dt className="text-[var(--text-secondary)]">
                {lang === 'bn' ? 'মাসিক মোট স্থায়ী খরচ' : 'Monthly Fixed Operating Costs'}
              </dt>
              <dd className="font-mono-num font-semibold">{formatBDT(dt.monthlyFixedOperatingCosts, lang)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--text-secondary)]">
                {lang === 'bn' ? 'মাসের মোট কর্মদিবস' : 'Total Working Days in Month'}
              </dt>
              <dd className="font-mono-num font-semibold">{dt.totalWorkingDays}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[var(--text-secondary)]">
                {lang === 'bn' ? 'পরবর্তী কর্মদিবসের লক্ষ্য' : 'Projected Next Working Day Target'}
              </dt>
              <dd className="font-mono-num font-bold text-[var(--accent-ink)]">
                {formatBDT(dt.nextWorkingDayTarget, lang)}
              </dd>
            </div>
          </dl>

          <form onSubmit={handleAdjSubmit} className="pt-3 border-t border-[var(--border-hairline)] space-y-2.5">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              {lang === 'bn'
                ? `আজকের (${dt.asOfDate}) মোট মুনাফায় ম্যানুয়াল সমন্বয়`
                : `Manual Gross Profit Adjustment for ${dt.asOfDate}`}
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                step="any"
                value={adjAmount}
                onChange={(e) => setAdjAmount(e.target.value)}
                placeholder="0"
                className="flex-1 min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num"
              />
              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer"
              >
                {t('save', lang)}
              </button>
            </div>
          </form>
        </div>

        {/* Monthly Holiday Calendar */}
        <div className="lg:col-span-7 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[var(--accent-ink)]" />
              <h3 className="text-sm font-bold text-[var(--text-primary)]">{t('holidayCalendar', lang)}</h3>
            </div>
            <span className="text-xs text-[var(--text-muted)]">
              {lang === 'bn'
                ? 'যেকোনো তারিখে ক্লিক করে ছুটি যোগ বা বাদ দিন'
                : 'Click any date to toggle Holiday / Working Day'}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
            {dt.dayRows.map((row) => {
              const dayNum = Number(row.date.slice(8, 10));
              const isToday = row.date === dt.asOfDate;
              return (
                <button
                  key={row.date}
                  type="button"
                  onClick={() => onToggleHoliday(selectedMonth, row.date, !row.isWorkingDay)}
                  title={
                    row.isWorkingDay
                      ? `${row.date}: Working Day (Target ${formatBDT(row.adjustedTarget, lang)})`
                      : `${row.date}: ${row.holidayNameEn || 'Holiday'}`
                  }
                  className={`min-h-[48px] p-1.5 rounded-lg border flex flex-col items-center justify-center cursor-pointer transition-colors ${
                    !row.isWorkingDay
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : isToday
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)] font-bold'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span className="font-mono-num text-xs font-semibold">{dayNum}</span>
                  <span className="text-[9px] leading-tight truncate max-w-full">
                    {!row.isWorkingDay
                      ? lang === 'bn' ? 'ছুটি' : 'Off'
                      : row.actualGrossProfit > 0
                      ? formatBDT(row.actualGrossProfit, lang)
                      : '·'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
