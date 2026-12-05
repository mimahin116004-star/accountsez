import React from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Boxes,
  ChevronRight,
  Clock,
  FileText,
  ShoppingCart,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import type { Language, MfsAccount, ModuleId } from '../types/ledger';
import {
  ComputedLedgerState,
  groupPayablesByPartyDate,
  groupReceivablesByPartyDate,
  MonthSnapshot,
} from '../utils/accounting';
import { localizeLedgerText } from '../utils/bilingualEngine';
import { formatDateDDMMYYYY, formatMonthLabel } from '../utils/dateDhaka';
import { formatBDT, formatNumber, t } from '../utils/i18n';
import { AccountsEZDashboardSkeleton } from './AccountsEZLoader';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';

interface Props {
  businessName: string;
  monthSnapshot: MonthSnapshot;
  ledgerState: ComputedLedgerState;
  mfsAccounts: MfsAccount[];
  lang: Language;
  isRefreshing?: boolean;
  onNavigate: (mod: ModuleId) => void;
}

export const DashboardView: React.FC<Props> = ({
  businessName,
  monthSnapshot,
  ledgerState,
  mfsAccounts,
  lang,
  isRefreshing = false,
  onNavigate,
}) => {
  const enabledOtherMfs = mfsAccounts.filter((m) => m.enabled && m.id !== 'bkash');
  const { payablesSummary, receivablesSummary, payables, receivables } = ledgerState;
  const dt = monthSnapshot.dailyTarget;

  const groupedPayables = React.useMemo(() => groupPayablesByPartyDate(payables), [payables]);
  const groupedReceivables = React.useMemo(
    () => groupReceivablesByPartyDate(receivables),
    [receivables]
  );

  const upcomingPayables = groupedPayables.filter((p) => p.isDueIn3Days);
  const overduePayables = groupedPayables.filter((p) => p.isOverdue);
  const upcomingReceivables = groupedReceivables.filter((r) => r.isDueIn3Days);
  const overdueReceivables = groupedReceivables.filter((r) => r.isOverdue);

  const [dismissedPayableIds, setDismissedPayableIds] = React.useState<string[]>([]);
  const [swipeDx, setSwipeDx] = React.useState(0);
  const swipeStartXRef = React.useRef<number | null>(null);
  const swipedRef = React.useRef(false);

  const urgentPayables = [...overduePayables, ...upcomingPayables].filter(
    (p) => !dismissedPayableIds.includes(p.id)
  );
  const topUrgentPayable = urgentPayables[0] || null;

  const dismissTopPayable = () => {
    if (!topUrgentPayable) return;
    setDismissedPayableIds((prev) => [...prev, topUrgentPayable.id]);
    setSwipeDx(0);
    swipeStartXRef.current = null;
  };

  return (
    <div className="space-y-6">
      {/* Single-Line Swipeable / Cross-Dismissible Payable Reminder Banner */}
      {topUrgentPayable && (
        <div
          role="region"
          aria-label={lang === 'bn' ? 'বকেয়া পরিশোধের রিমাইন্ডার' : 'Payable payment reminder'}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button[data-dismiss]')) return;
            swipeStartXRef.current = e.clientX;
            swipedRef.current = false;
          }}
          onPointerMove={(e) => {
            if (swipeStartXRef.current === null) return;
            const dx = e.clientX - swipeStartXRef.current;
            if (Math.abs(dx) > 8) swipedRef.current = true;
            setSwipeDx(dx);
          }}
          onPointerUp={() => {
            if (swipeStartXRef.current === null) return;
            if (Math.abs(swipeDx) >= 72) {
              dismissTopPayable();
            } else {
              setSwipeDx(0);
              swipeStartXRef.current = null;
            }
          }}
          onPointerCancel={() => {
            setSwipeDx(0);
            swipeStartXRef.current = null;
          }}
          style={{
            transform: `translateX(${swipeDx}px)`,
            opacity: Math.max(0.25, 1 - Math.abs(swipeDx) / 180),
          }}
          className={`touch-pan-y select-none transition-transform duration-150 rounded-xl border px-3.5 py-2 flex items-center justify-between gap-2 text-xs ${
            topUrgentPayable.isOverdue
              ? 'border-red-300 bg-red-50 text-red-900'
              : 'border-amber-300 bg-amber-50 text-amber-950'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (!swipedRef.current) onNavigate('payables');
            }}
            className="flex-1 min-w-0 flex items-center gap-2 text-left truncate cursor-pointer"
          >
            {topUrgentPayable.isOverdue ? (
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
            ) : (
              <Clock className="w-4 h-4 text-amber-700 shrink-0" />
            )}
            <span className="truncate font-medium">
              {topUrgentPayable.isOverdue
                ? lang === 'bn'
                  ? `মেয়াদোত্তীর্ণ দেনা: ${localizeLedgerText(topUrgentPayable.partyName, 'bn', 'person')}-কে ${formatBDT(topUrgentPayable.outstandingAmount, lang)} (${formatDateDDMMYYYY(topUrgentPayable.dueDate, lang)})`
                  : `Overdue Payable: Pay ${formatBDT(topUrgentPayable.outstandingAmount, 'en')} to ${localizeLedgerText(topUrgentPayable.partyName, 'en', 'person')} (due ${formatDateDDMMYYYY(topUrgentPayable.dueDate)})`
                : lang === 'bn'
                ? `পেমেন্ট রিমাইন্ডার (${formatDateDDMMYYYY(topUrgentPayable.dueDate, lang)}): ${localizeLedgerText(topUrgentPayable.partyName, 'bn', 'person')}-কে ${formatBDT(topUrgentPayable.outstandingAmount, lang)}`
                : `Payable Reminder (Due ${formatDateDDMMYYYY(topUrgentPayable.dueDate)}): Pay ${formatBDT(topUrgentPayable.outstandingAmount, 'en')} to ${localizeLedgerText(topUrgentPayable.partyName, 'en', 'person')}`}
              {urgentPayables.length > 1
                ? lang === 'bn'
                  ? ` (+আরও ${formatNumber(urgentPayables.length - 1, lang)}টি)`
                  : ` (+${urgentPayables.length - 1} more)`
                : ''}
            </span>
          </button>
          <button
            type="button"
            data-dismiss="true"
            onClick={dismissTopPayable}
            aria-label={lang === 'bn' ? 'রিমাইন্ডার বন্ধ করুন' : 'Dismiss payment reminder'}
            className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-black/10 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Context Header + Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[var(--text-muted)]">
            {localizeLedgerText(businessName, lang, 'business')} · {formatMonthLabel(monthSnapshot.monthKey, lang)}
            {monthSnapshot.isArchived ? ` · ${lang === 'bn' ? 'আর্কাইভ' : 'Archived'}` : ''}
          </p>
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] tracking-tight">
            {lang === 'bn' ? 'ব্যবসার বর্তমান অবস্থা' : 'Monthly Business Overview'}
          </h2>
          <PageHeaderBrush />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="aez-btn-brush min-h-[44px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <BarChart3 className="w-4 h-4" />
            <span>{lang === 'bn' ? '+ বিক্রয় লিখুন' : '+ Record Sale'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('purchases')}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>{lang === 'bn' ? '+ ক্রয় লিখুন' : '+ Record Purchase'}</span>
          </button>
        </div>
      </div>

      {isRefreshing && (
        <AccountsEZDashboardSkeleton
          label={
            lang === 'bn'
              ? 'ড্যাশবোর্ডের হিসাব ও ব্যালেন্স হালনাগাদ হচ্ছে...'
              : 'Syncing dashboard balances & metrics...'
          }
        />
      )}

      {/* 6 Main Clickable Dashboard Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* 1. Sales So Far */}
        <button
          type="button"
          onClick={() => onNavigate('sales')}
          className="aez-card-decorated text-left rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 hover:border-[var(--accent)] transition-colors cursor-pointer group flex flex-col justify-between min-h-[148px]"
        >
          <CardBrushAccents corners="tr-bl" tone="accent" />
          <div className="relative z-10 flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-[var(--text-muted)]">
                {t('salesSoFar', lang)}
              </div>
              <div className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono-num text-[var(--text-primary)]">
                {formatBDT(monthSnapshot.totalSales, lang)}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>
              {formatNumber(monthSnapshot.sales.length, lang)} {lang === 'bn' ? 'টি বিক্রয়' : 'sales'} ·{' '}
              {lang === 'bn' ? 'মোট লাভ' : 'GP'}:{' '}
              <strong className="font-mono-num text-[var(--text-primary)]">
                {formatBDT(monthSnapshot.grossProfit, lang)}
              </strong>
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] group-hover:translate-x-0.5 transition-transform" />
          </div>
        </button>

        {/* 2. Purchases So Far */}
        <button
          type="button"
          onClick={() => onNavigate('purchases')}
          className="text-left rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 hover:border-[var(--accent)] transition-colors cursor-pointer group flex flex-col justify-between min-h-[148px]"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-[var(--text-muted)]">
                {t('purchasesSoFar', lang)}
              </div>
              <div className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono-num text-[var(--text-primary)]">
                {formatBDT(monthSnapshot.totalPurchases, lang)}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-[var(--bg-subtle)] text-[var(--text-primary)] flex items-center justify-center shrink-0">
              <ShoppingCart className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>
              {formatNumber(monthSnapshot.purchases.length, lang)} {lang === 'bn' ? 'টি ক্রয়' : 'purchases recorded'}
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] group-hover:translate-x-0.5 transition-transform" />
          </div>
        </button>

        {/* 3. Inventory */}
        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 hover:border-[var(--accent)] transition-colors cursor-pointer group flex flex-col justify-between min-h-[148px]"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-[var(--text-muted)]">
                {t('inventoryCard', lang)}
              </div>
              <div className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono-num text-[var(--text-primary)]">
                {formatBDT(monthSnapshot.totalClosingInventoryValue, lang)}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-[var(--bg-subtle)] text-[var(--text-primary)] flex items-center justify-center shrink-0">
              <Boxes className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>
              {t('stockQty', lang)}:{' '}
              <strong className="font-mono-num text-[var(--text-primary)]">
                {formatNumber(monthSnapshot.totalClosingInventoryQty, lang)}
              </strong>{' '}
              {lang === 'bn' ? 'ইউনিট' : 'units'}
            </span>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] group-hover:translate-x-0.5 transition-transform" />
          </div>
        </button>

        {/* 4. Cash Balance */}
        <button
          type="button"
          onClick={() => onNavigate('cash')}
          className="aez-card-decorated text-left rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 hover:border-[var(--accent)] transition-colors cursor-pointer group flex flex-col justify-between min-h-[148px]"
        >
          <CardBrushAccents corners="tr" tone="subtle" />
          <div className="relative z-10 flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-[var(--text-muted)]">
                {t('cashBalanceCard', lang)}
              </div>
              <div className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono-num text-[var(--text-primary)]">
                {formatBDT(monthSnapshot.closingBalances.cash, lang)}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {lang === 'bn' ? 'বর্তমান নগদ ক্যাশ' : 'Available Cash in Hand'}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              <span>
                {t('bank', lang)}:{' '}
                <strong className="font-mono-num text-[var(--text-primary)]">
                  {formatBDT(monthSnapshot.closingBalances.bank, lang)}
                </strong>
              </span>
              <span>
                {t('bkash', lang)}:{' '}
                <strong className="font-mono-num text-[var(--text-primary)]">
                  {formatBDT(monthSnapshot.closingBalances.bkash, lang)}
                </strong>
              </span>
              {enabledOtherMfs.map((m) => (
                <span key={m.id}>
                  {lang === 'bn' && m.nameBn ? m.nameBn : m.name}:{' '}
                  <strong className="font-mono-num text-[var(--text-primary)]">
                    {formatBDT(monthSnapshot.closingBalances.otherMfs[m.id] || 0, lang)}
                  </strong>
                </span>
              ))}
            </div>
            <span className="px-3 py-1 rounded-lg bg-[var(--accent)] text-white text-xs font-bold shadow-xs shrink-0">
              {lang === 'bn' ? 'নগদ ব্যালেন্স →' : 'Open Cash →'}
            </span>
          </div>
        </button>

        {/* 5. Accounts Payable (দেনা) */}
        <button
          type="button"
          onClick={() => onNavigate('payables')}
          className="text-left rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 hover:border-[var(--accent)] transition-colors cursor-pointer group flex flex-col justify-between min-h-[148px]"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-[var(--text-muted)]">
                {t('payablesCard', lang)}
              </div>
              <div className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono-num text-[var(--text-primary)]">
                {formatBDT(payablesSummary.totalOutstanding, lang)}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs">
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[var(--text-secondary)]">
              <span>
                {t('dueWithin3Days', lang)}:{' '}
                <strong className="font-mono-num text-amber-700">
                  {formatBDT(payablesSummary.dueIn3DaysAmount, lang)}
                </strong>
              </span>
              <span>
                {t('overdue', lang)}:{' '}
                <strong className="font-mono-num text-red-700">
                  {formatBDT(payablesSummary.overdueAmount, lang)}
                </strong>
              </span>
            </div>
            <span className="px-3 py-1 rounded-lg bg-amber-700 text-white text-xs font-bold shadow-xs shrink-0">
              {lang === 'bn' ? 'দেনা দেখুন →' : 'View Payables →'}
            </span>
          </div>
        </button>

        {/* 6. Accounts Receivable (পাওনা) */}
        <button
          type="button"
          onClick={() => onNavigate('receivables')}
          className="text-left rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 hover:border-[var(--accent)] transition-colors cursor-pointer group flex flex-col justify-between min-h-[148px]"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-[var(--text-muted)]">
                {t('receivablesCard', lang)}
              </div>
              <div className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono-num text-[var(--text-primary)]">
                {formatBDT(receivablesSummary.totalOutstanding, lang)}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <ArrowDownLeft className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs">
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[var(--text-secondary)]">
              <span>
                {t('dueWithin3Days', lang)}:{' '}
                <strong className="font-mono-num text-amber-700">
                  {formatBDT(receivablesSummary.dueIn3DaysAmount, lang)}
                </strong>
              </span>
              <span>
                {t('overdue', lang)}:{' '}
                <strong className="font-mono-num text-red-700">
                  {formatBDT(receivablesSummary.overdueAmount, lang)}
                </strong>
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          </div>
        </button>
      </div>

      {/* Daily Profit Target + Reminders & Reports Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Daily Profit Target Card */}
        <button
          type="button"
          onClick={() => onNavigate('daily-target')}
          className="aez-card-decorated lg:col-span-5 text-left rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 hover:border-[var(--accent)] transition-colors cursor-pointer flex flex-col justify-between"
        >
          <CardBrushAccents corners="tr" tone="subtle" />
          <div className="relative z-10">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <Target className="w-5 h-5 text-[var(--accent-ink)]" />
                <h3 className="text-base font-bold text-[var(--text-primary)]">
                  {t('dailyTarget', lang)}
                </h3>
              </div>
              <span className="text-xs font-medium text-[var(--accent-ink)]">
                {lang === 'bn' ? 'বিস্তারিত দেখুন →' : 'Open Calendar →'}
              </span>
            </div>

            {dt.isHolidayToday ? (
              <div className="rounded-xl bg-[var(--bg-subtle)] p-4 mb-3">
                <div className="text-sm font-semibold text-[var(--text-primary)]">
                  {lang === 'bn'
                    ? `আজ ছুটির দিন: ${dt.todayHolidayInfo?.nameBn}`
                    : `Holiday Today: ${dt.todayHolidayInfo?.nameEn}`}
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {lang === 'bn'
                    ? `পরবর্তী কর্মদিবসের লক্ষ্য: ${formatBDT(dt.nextWorkingDayTarget, lang)}`
                    : `Next working day target: ${formatBDT(dt.nextWorkingDayTarget, lang)}`}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-xs text-[var(--text-muted)]">{t('todaysTarget', lang)}</div>
                  <div className="mt-1 text-xl font-bold font-mono-num text-[var(--text-primary)]">
                    {formatBDT(dt.todaysTarget, lang)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[var(--text-muted)]">{t('todaysActual', lang)}</div>
                  <div className="mt-1 text-xl font-bold font-mono-num text-[var(--accent-ink)]">
                    {formatBDT(dt.todaysActualGrossProfit, lang)}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] grid grid-cols-2 gap-3 text-xs text-[var(--text-secondary)] items-center">
            <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2">
              <div className="text-[11px] font-semibold text-[var(--accent-ink)]">
                {t('monthlyBaseTarget', lang)}
              </div>
              <strong className="text-sm font-extrabold font-mono-num text-[var(--accent)]">
                {formatBDT(dt.baseDailyTarget, lang)}
              </strong>
            </div>
            <div className="px-1">
              <div className="text-[var(--text-muted)]">{t('accumulatedDeficit', lang)}</div>
              <strong
                className={`font-mono-num text-sm ${
                  dt.accumulatedDeficitBeforeToday > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {formatBDT(dt.accumulatedDeficitBeforeToday, lang)}
              </strong>
            </div>
          </div>
        </button>

        {/* Payment & Collection Reminders */}
        <div className="lg:col-span-7 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {t('remindersTitle', lang)}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{t('reports', lang)}</span>
              </button>
            </div>

            {upcomingPayables.length === 0 &&
            overduePayables.length === 0 &&
            upcomingReceivables.length === 0 &&
            overdueReceivables.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)] py-4">{t('noReminders', lang)}</p>
            ) : (
              <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                {upcomingPayables.map((p) => (
                  <button
                    key={`ap-due-${p.id}`}
                    type="button"
                    onClick={() => onNavigate('payables')}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-amber-900 font-medium">
                      <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>
                        {lang === 'bn'
                          ? `৩ দিনের মধ্যে দেয়: ${localizeLedgerText(p.partyName, 'bn', 'person')}-কে ${formatBDT(p.outstandingAmount, lang)} পরিশোধ করুন।`
                          : `3 Days to Go: Pay Tk ${formatNumber(p.outstandingAmount, 'en')} to ${localizeLedgerText(p.partyName, 'en', 'person')}.`}
                      </span>
                    </span>
                    <span className="font-mono-num text-[11px] text-amber-800 shrink-0">
                      {formatDateDDMMYYYY(p.dueDate, lang)}
                    </span>
                  </button>
                ))}

                {upcomingReceivables.map((r) => (
                  <button
                    key={`ar-due-${r.id}`}
                    type="button"
                    onClick={() => onNavigate('receivables')}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-amber-900 font-medium">
                      <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>
                        {lang === 'bn'
                          ? `৩ দিনের মধ্যে প্রাপ্য: ${localizeLedgerText(r.partyName, 'bn', 'person')}-এর কাছ থেকে ${formatBDT(r.outstandingAmount, lang)} আদায় করুন।`
                          : `3 Days to Go: Receive Tk ${formatNumber(r.outstandingAmount, 'en')} from ${localizeLedgerText(r.partyName, 'en', 'person')}.`}
                      </span>
                    </span>
                    <span className="font-mono-num text-[11px] text-amber-800 shrink-0">
                      {formatDateDDMMYYYY(r.dueDate, lang)}
                    </span>
                  </button>
                ))}

                {overduePayables.map((p) => (
                  <button
                    key={`ap-over-${p.id}`}
                    type="button"
                    onClick={() => onNavigate('payables')}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl border border-red-200 bg-red-50/70 hover:bg-red-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-red-900 font-medium">
                      <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                      <span>
                        {lang === 'bn'
                          ? `মেয়াদোত্তীর্ণ দেনা: ${localizeLedgerText(p.partyName, 'bn', 'person')} · ${formatBDT(p.outstandingAmount, lang)}`
                          : `Overdue Payable: ${localizeLedgerText(p.partyName, 'en', 'person')} · Tk ${formatNumber(p.outstandingAmount, 'en')}`}
                      </span>
                    </span>
                    <span className="font-mono-num text-[11px] text-red-800 shrink-0">
                      {formatDateDDMMYYYY(p.dueDate, lang)}
                    </span>
                  </button>
                ))}

                {overdueReceivables.map((r) => (
                  <button
                    key={`ar-over-${r.id}`}
                    type="button"
                    onClick={() => onNavigate('receivables')}
                    className="w-full text-left px-3.5 py-2.5 rounded-xl border border-red-200 bg-red-50/70 hover:bg-red-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-red-900 font-medium">
                      <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                      <span>
                        {lang === 'bn'
                          ? `মেয়াদোত্তীর্ণ পাওনা: ${localizeLedgerText(r.partyName, 'bn', 'person')} · ${formatBDT(r.outstandingAmount, lang)}`
                          : `Overdue Receivable: ${localizeLedgerText(r.partyName, 'en', 'person')} · Tk ${formatNumber(r.outstandingAmount, 'en')}`}
                      </span>
                    </span>
                    <span className="font-mono-num text-[11px] text-red-800 shrink-0">
                      {formatDateDDMMYYYY(r.dueDate, lang)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
