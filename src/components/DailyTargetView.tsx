import React, { useEffect, useState } from 'react';
import { CalendarDays, Clock, SlidersHorizontal, Target } from 'lucide-react';
import type { Language } from '../types/ledger';
import { MonthSnapshot, round2 } from '../utils/accounting';
import { formatDateDDMMYYYY, formatMonthLabel } from '../utils/dateDhaka';
import { formatBDT, formatNumber, t } from '../utils/i18n';
import {
  DEFAULT_BUSINESS_CLOSE_TIME,
  DEFAULT_BUSINESS_OPEN_TIME,
  evaluateLastThreeHoursWindow,
  formatTime12h,
  getDhakaTimeInfo,
  normalizeTimeHHMM,
} from '../utils/operationHours';
import { LocalizedNumberInput } from './BanglaInputs';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';

interface Props {
  monthSnapshot: MonthSnapshot;
  selectedMonth: string;
  lang: Language;
  businessOpenTime?: string;
  businessCloseTime?: string;
  onToggleHoliday: (monthKey: string, date: string, currentlyHoliday: boolean) => void;
  onSaveMonthlyTargetProfit: (amount: number) => void;
  onSaveBusinessHours?: (openTime: string, closeTime: string) => void;
}

export const DailyTargetView: React.FC<Props> = ({
  monthSnapshot,
  selectedMonth,
  lang,
  businessOpenTime,
  businessCloseTime,
  onToggleHoliday,
  onSaveMonthlyTargetProfit,
  onSaveBusinessHours,
}) => {
  const dt = monthSnapshot.dailyTarget;
  const [targetProfitInput, setTargetProfitInput] = useState(
    dt.monthlyTargetProfit > 0 ? String(dt.monthlyTargetProfit) : ''
  );
  const [targetProfitWarning, setTargetProfitWarning] = useState(false);
  const [targetProfitError, setTargetProfitError] = useState('');
  const [targetProfitSaved, setTargetProfitSaved] = useState(false);

  const normalizedOpen = normalizeTimeHHMM(businessOpenTime, DEFAULT_BUSINESS_OPEN_TIME);
  const normalizedClose = normalizeTimeHHMM(businessCloseTime, DEFAULT_BUSINESS_CLOSE_TIME);
  const [openTimeInput, setOpenTimeInput] = useState(normalizedOpen);
  const [closeTimeInput, setCloseTimeInput] = useState(normalizedClose);
  const [hoursError, setHoursError] = useState('');
  const [hoursSaved, setHoursSaved] = useState(false);

  useEffect(() => {
    setTargetProfitInput(dt.monthlyTargetProfit > 0 ? String(dt.monthlyTargetProfit) : '');
    setTargetProfitError('');
  }, [dt.monthlyTargetProfit]);

  useEffect(() => {
    setOpenTimeInput(normalizedOpen);
    setCloseTimeInput(normalizedClose);
    setHoursError('');
  }, [normalizedOpen, normalizedClose]);

  const todaysSalesGp = round2(dt.todaysActualGrossProfit - dt.todaysManualAdjustment);

  const handleTargetProfitSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (lang === 'bn' && targetProfitWarning) return;
    const raw = targetProfitInput.trim();
    const num = raw === '' ? 0 : round2(Number(raw));
    if (!Number.isFinite(num) || num < 0) {
      setTargetProfitError(
        lang === 'bn'
          ? 'মাসিক লক্ষ্য মুনাফা ০ বা তার বেশি হতে হবে।'
          : 'Monthly Target Profit must be 0 or greater.'
      );
      return;
    }
    setTargetProfitError('');
    onSaveMonthlyTargetProfit(num);
    setTargetProfitSaved(true);
    window.setTimeout(() => setTargetProfitSaved(false), 2600);
  };

  const handleHoursSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveBusinessHours) return;
    if (!openTimeInput || !closeTimeInput) {
      setHoursError(
        lang === 'bn' ? 'খোলা ও বন্ধের উভয় সময় নির্বাচন করুন।' : 'Please enter both opening and closing times.'
      );
      return;
    }
    if (openTimeInput === closeTimeInput) {
      setHoursError(
        lang === 'bn'
          ? 'খোলার সময় এবং বন্ধের সময় একই হতে পারবে না।'
          : 'Opening and closing times cannot be identical.'
      );
      return;
    }
    setHoursError('');
    onSaveBusinessHours(openTimeInput, closeTimeInput);
    setHoursSaved(true);
    window.setTimeout(() => setHoursSaved(false), 2600);
  };

  const dhakaNow = getDhakaTimeInfo();
  const closingEval = evaluateLastThreeHoursWindow({
    openTime: openTimeInput,
    closeTime: closeTimeInput,
    nowMinutes: dhakaNow.minutesOfDay,
  });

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

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="text-xs text-[var(--text-muted)]">{t('todaysTarget', lang)}</div>
          <div
            data-testid="daily-todays-target"
            className="mt-1.5 text-2xl font-bold font-mono-num text-[var(--text-primary)]"
          >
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

      {/* Monthly Opening Base Target + Monthly Target Profit + Business Hours + Holiday Calendar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-5">
          <div className="aez-card-decorated rounded-2xl bg-gradient-to-br from-[var(--accent)] to-[var(--accent-hover)] text-white p-5 sm:p-6 shadow-md ring-2 ring-[var(--accent-border)]/70 space-y-4">
            <CardBrushAccents corners="tr-bl" tone="on-accent" />
            <div className="relative z-10 flex items-start justify-between gap-2">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-white/85">
                  {t('monthlyBaseTarget', lang)}
                </span>
                <div
                  data-testid="daily-base-target"
                  className="mt-1 text-3xl font-extrabold font-mono-num tracking-tight text-white"
                >
                  {formatBDT(dt.baseDailyTarget, lang)}
                </div>
                <p className="mt-1 text-xs text-white/85 font-mono-num">
                  ({formatBDT(dt.monthlyFixedOperatingCosts, lang)} + {formatBDT(dt.monthlyTargetProfit, lang)}) ÷{' '}
                  {formatNumber(dt.totalWorkingDays, lang)} {lang === 'bn' ? 'কর্মদিবস' : 'working days'}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-md bg-white/20 text-[10px] font-bold uppercase tracking-wide text-white shrink-0">
                {lang === 'bn' ? 'মূল লক্ষ্য' : 'Anchor'}
              </span>
            </div>

            <div className="relative z-10 pt-3 border-t border-white/20 space-y-2 text-xs">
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
                  <dt className="text-white/80">{t('monthlyTargetProfit', lang)}</dt>
                  <dd data-testid="daily-summary-target-profit" className="font-mono-num font-semibold text-white">
                    {formatBDT(dt.monthlyTargetProfit, lang)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2 pt-1 border-t border-white/15">
                  <dt className="text-white/90 font-medium">
                    {lang === 'bn' ? 'মোট মাসিক লক্ষ্য তহবিল' : 'Combined Monthly Target Pool'}
                  </dt>
                  <dd className="font-mono-num font-bold text-white">
                    {formatBDT(dt.totalMonthlyTargetPool, lang)}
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

            <form onSubmit={handleTargetProfitSubmit} className="relative z-10 pt-3 border-t border-white/20 space-y-2">
              <label htmlFor="daily-target-profit-input" className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Target className="w-3.5 h-3.5" />
                <span>{t('monthlyTargetProfit', lang)}</span>
              </label>
              <p className="text-[11px] text-white/80 leading-relaxed">
                {lang === 'bn'
                  ? 'পরিবর্তন না করা পর্যন্ত প্রতি মাসে এই মাসিক লক্ষ্য মুনাফা অপরিবর্তিত থাকবে এবং স্থায়ী খরচের সাথে যোগ হয়ে দৈনিক লক্ষ্য নির্ধারণ করবে।'
                  : 'Stays active every month until changed. Added to Monthly Fixed Expenses and divided by working days to compute your daily target.'}
              </p>
              <div className="flex gap-2 items-start">
                <div className="flex-1 min-w-0">
                  <LocalizedNumberInput
                    id="daily-target-profit-input"
                    data-testid="monthly-target-profit-input"
                    min="0"
                    step="any"
                    value={targetProfitInput}
                    onChangeValue={(val) => {
                      setTargetProfitInput(val);
                      if (targetProfitError) setTargetProfitError('');
                    }}
                    lang={lang}
                    onWarningChange={setTargetProfitWarning}
                    warningClassName="mt-1 text-[11px] font-semibold text-amber-200 leading-snug"
                    placeholder="0"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-white/30 bg-white/15 text-white placeholder:text-white/60 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-white/60"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="save-monthly-target-profit-btn"
                  disabled={lang === 'bn' && targetProfitWarning}
                  className="min-h-[42px] px-4 rounded-lg bg-white text-[var(--accent)] hover:bg-white/90 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                >
                  {t('save', lang)}
                </button>
              </div>
              {targetProfitError && (
                <p role="alert" className="text-[11px] font-semibold text-amber-200">
                  {targetProfitError}
                </p>
              )}
              {targetProfitSaved && (
                <p role="status" className="text-[11px] font-semibold text-emerald-100">
                  {lang === 'bn'
                    ? 'মাসিক লক্ষ্য মুনাফা সংরক্ষিত হয়েছে — সব মাসের জন্য সক্রিয়।'
                    : 'Monthly Target Profit saved for all months.'}
                </p>
              )}
            </form>
          </div>

          {/* Business Operation Hours Card */}
          {onSaveBusinessHours && (
            <form
              onSubmit={handleHoursSubmit}
              className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      {t('businessOperationHours', lang)}
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {lang === 'bn'
                        ? 'বন্ধের শেষ ৩ ঘণ্টায় শীর্ষ বিজ্ঞপ্তিতে আজকের বাকি লক্ষ্য মুনাফা দেখাবে'
                        : 'Last 3 hours before close shows a live top alert for remaining target profit'}
                    </p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-ink)] text-[10px] font-bold shrink-0">
                  {formatTime12h(openTimeInput, lang)} – {formatTime12h(closeTimeInput, lang)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="daily-open-time" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {t('openTime', lang)}
                  </label>
                  <input
                    id="daily-open-time"
                    data-testid="daily-open-time"
                    type="time"
                    value={openTimeInput}
                    onChange={(e) => {
                      setOpenTimeInput(e.target.value);
                      if (hoursError) setHoursError('');
                    }}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
                <div>
                  <label htmlFor="daily-close-time" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {t('closeTime', lang)}
                  </label>
                  <input
                    id="daily-close-time"
                    data-testid="daily-close-time"
                    type="time"
                    value={closeTimeInput}
                    onChange={(e) => {
                      setCloseTimeInput(e.target.value);
                      if (hoursError) setHoursError('');
                    }}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
              </div>

              {hoursError && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {hoursError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-[var(--text-muted)]">
                  {closingEval.isInLastThreeHours
                    ? lang === 'bn'
                      ? 'এখন সমাপনী শেষ ৩ ঘণ্টার মধ্যে — শীর্ষ বিজ্ঞপ্তি সক্রিয়'
                      : 'Currently inside final 3 hours — top alert active'
                    : lang === 'bn'
                    ? `বন্ধের ৩ ঘণ্টা আগে থেকে রিমাইন্ডার চালু হবে`
                    : `Reminder activates 3 hours before ${formatTime12h(closeTimeInput, lang)}`}
                </span>
                <button
                  type="submit"
                  data-testid="save-business-hours-btn"
                  className="min-h-[38px] px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  {hoursSaved
                    ? lang === 'bn' ? 'সংরক্ষিত' : 'Saved'
                    : lang === 'bn' ? 'সময় সংরক্ষণ' : 'Save Hours'}
                </button>
              </div>
            </form>
          )}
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
