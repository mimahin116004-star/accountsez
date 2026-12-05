import React, { useState } from 'react';
import { CalendarDays, SlidersHorizontal } from 'lucide-react';
import type { Language } from '../types/ledger';
import { MonthSnapshot, round2 } from '../utils/accounting';
import { formatDateDDMMYYYY, formatMonthLabel } from '../utils/dateDhaka';
import { formatBDT, formatNumber, t } from '../utils/i18n';
import { LocalizedNumberInput } from './BanglaInputs';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';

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
  const [adjWarning, setAdjWarning] = useState(false);

  const todaysSalesGp = round2(dt.todaysActualGrossProfit - dt.todaysManualAdjustment);

  const handleAdjSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (lang === 'bn' && adjWarning) return;
    const num = Number(adjAmount) || 0;
    onSetManualAdjustment(
      dt.asOfDate,
      num,
      adjReason.trim() || (lang === 'bn' ? 'হাতে সমন্বয়কৃত গ্রস মুনাফা' : 'Manual GP adjustment')
    );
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
        <PageHeaderBrush />
      </div>

      {/* Primary KPI Cards (with simple live calculation lines below Target & Actual GP) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs text-[var(--text-muted)]">{t('todaysTarget', lang)}</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-[var(--text-primary)]">
            {dt.isHolidayToday ? (lang === 'bn' ? 'ছুটির দিন' : 'Holiday') : formatBDT(dt.todaysTarget, lang)}
          </div>
          <div className="mt-1.5 text-xs text-[var(--text-secondary)] font-mono-num">
            {dt.isHolidayToday ? (
              dt.todayHolidayInfo?.[lang === 'bn' ? 'nameBn' : 'nameEn']
            ) : (
              <span>
                {lang === 'bn' ? 'মূল' : 'Base'} {formatBDT(dt.baseDailyTarget, lang)} + ({lang === 'bn' ? 'ঘাটতি' : 'Deficit'}{' '}
                {formatBDT(dt.accumulatedDeficitBeforeToday, lang)} ÷ {formatNumber(dt.remainingWorkingDaysIncludingToday, lang)}
                {lang === 'bn' ? ' দিন' : 'd'})
              </span>
            )}
          </div>
          {!dt.isHolidayToday && (
            <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              {t('workingDaysLeft', lang)}: {formatNumber(dt.remainingWorkingDaysIncludingToday, lang)}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs text-[var(--text-muted)]">{t('todaysActual', lang)}</div>
          <div className="mt-1.5 text-2xl font-bold font-mono-num text-[var(--accent-ink)]">
            {formatBDT(dt.todaysActualGrossProfit, lang)}
          </div>
          <div className="mt-1.5 text-xs text-[var(--text-secondary)] font-mono-num">
            {lang === 'bn' ? 'বিক্রয় গ্রস লাভ' : 'Sales GP'} {formatBDT(todaysSalesGp, lang)}
            {dt.todaysManualAdjustment !== 0 && (
              <>
                {' '}
                {dt.todaysManualAdjustment >= 0 ? '+' : '−'}{' '}
                {lang === 'bn' ? 'সমন্বয়' : 'Adj'} {formatBDT(Math.abs(dt.todaysManualAdjustment), lang)}
              </>
            )}
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--text-muted)] font-mono-num">{formatDateDDMMYYYY(dt.asOfDate, lang)}</div>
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
          <div className="mt-1.5 text-xs text-[var(--text-secondary)] font-mono-num">
            {formatBDT(dt.todaysActualGrossProfit, lang)} − {formatBDT(dt.isHolidayToday ? 0 : dt.todaysTarget, lang)}
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            {dt.todaysDiff >= 0
              ? lang === 'bn' ? 'আজকের লক্ষ্য অর্জিত' : 'Surplus / On Track'
              : lang === 'bn' ? 'আজকের ঘাটতি' : 'Deficit'}
          </div>
        </div>
      </div>

      {/* Merged Monthly Opening Base Target + Formula Calculation + Manual GP Adjustment & Holiday Calendar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="aez-card-decorated lg:col-span-5 rounded-2xl bg-gradient-to-br from-[var(--accent)] to-[var(--accent-hover)] text-white p-5 sm:p-6 shadow-md ring-2 ring-[var(--accent-border)]/70 space-y-4">
          <CardBrushAccents corners="tr-bl" tone="on-accent" />
          <div className="relative z-10 flex items-start justify-between gap-2">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-white/85">
                {t('monthlyBaseTarget', lang)}
              </span>
              <div className="mt-1 text-3xl font-extrabold font-mono-num tracking-tight text-white">
                {formatBDT(dt.baseDailyTarget, lang)}
              </div>
              <p className="mt-1 text-xs text-white/85 font-mono-num">
                {formatBDT(dt.monthlyFixedOperatingCosts, lang)} ÷ {formatNumber(dt.totalWorkingDays, lang)}{' '}
                {lang === 'bn' ? 'কর্মদিবস' : 'working days'}
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-white/20 text-[10px] font-bold uppercase tracking-wide text-white shrink-0">
              {lang === 'bn' ? 'মূল লক্ষ্য' : 'Anchor'}
            </span>
          </div>

          <div className="pt-3 border-t border-white/20 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-white/95 pb-1">
              <SlidersHorizontal className="w-4 h-4" />
              <span>
                {lang === 'bn'
                  ? 'মাসিক ভিত্তি হিসাব ও লক্ষ্য সূত্র'
                  : 'Monthly Opening Base Calculation & Formula'}
              </span>
            </div>
            <dl className="space-y-2">
              <div className="flex justify-between gap-2">
                <dt className="text-white/80">
                  {lang === 'bn' ? 'মাসিক মোট স্থায়ী খরচ' : 'Monthly Fixed Operating Costs'}
                </dt>
                <dd className="font-mono-num font-semibold text-white">
                  {formatBDT(dt.monthlyFixedOperatingCosts, lang)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-white/80">
                  {lang === 'bn' ? 'মাসের মোট কর্মদিবস' : 'Total Working Days in Month'}
                </dt>
                <dd className="font-mono-num font-semibold text-white">{formatNumber(dt.totalWorkingDays, lang)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-white/80">{t('accumulatedDeficit', lang)}</dt>
                <dd className="font-mono-num font-semibold text-white">
                  {formatBDT(dt.accumulatedDeficitBeforeToday, lang)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-white/80">
                  {lang === 'bn' ? 'পরবর্তী কর্মদিবসের লক্ষ্য' : 'Projected Next Working Day Target'}
                </dt>
                <dd className="font-mono-num font-bold text-white">
                  {formatBDT(dt.nextWorkingDayTarget, lang)}
                </dd>
              </div>
            </dl>
          </div>

          <form onSubmit={handleAdjSubmit} className="pt-3 border-t border-white/20 space-y-2.5">
            <label htmlFor="daily-manual-adj" className="block text-xs font-medium text-white/90">
              {lang === 'bn'
                ? `আজকের (${formatDateDDMMYYYY(dt.asOfDate, lang)}) মোট মুনাফায় ম্যানুয়াল সমন্বয়`
                : `Manual Gross Profit Adjustment for ${formatDateDDMMYYYY(dt.asOfDate, lang)}`}
            </label>
            <div className="flex gap-2 items-start">
              <div className="flex-1 min-w-0">
                <LocalizedNumberInput
                  id="daily-manual-adj"
                  step="any"
                  value={adjAmount}
                  onChangeValue={setAdjAmount}
                  lang={lang}
                  onWarningChange={setAdjWarning}
                  warningClassName="mt-1 text-[11px] font-semibold text-amber-200 leading-snug"
                  placeholder="0"
                  className="w-full min-h-[42px] px-3 rounded-lg border border-white/30 bg-white/15 text-white placeholder:text-white/60 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-white/60"
                />
              </div>
              <button
                type="submit"
                disabled={lang === 'bn' && adjWarning}
                className="min-h-[42px] px-4 rounded-lg bg-white text-[var(--accent)] hover:bg-white/90 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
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
                      ? lang === 'bn'
                        ? `${formatDateDDMMYYYY(row.date, lang)}: কর্মদিবস (লক্ষ্য ${formatBDT(row.adjustedTarget, lang)})`
                        : `${formatDateDDMMYYYY(row.date, lang)}: Working Day (Target ${formatBDT(row.adjustedTarget, lang)})`
                      : lang === 'bn'
                      ? `${formatDateDDMMYYYY(row.date, lang)}: ${row.holidayNameBn || 'ছুটির দিন'}`
                      : `${formatDateDDMMYYYY(row.date, lang)}: ${row.holidayNameEn || 'Holiday'}`
                  }
                  className={`min-h-[48px] p-1.5 rounded-lg border flex flex-col items-center justify-center cursor-pointer transition-colors ${
                    !row.isWorkingDay
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : isToday
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)] font-bold'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span className="font-mono-num text-xs font-semibold">{formatNumber(dayNum, lang)}</span>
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
