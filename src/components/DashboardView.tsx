import React from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Boxes,
  Building2,
  ChevronRight,
  Clock,
  FileText,
  Pencil,
  ShoppingCart,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import type { Language, LedgerData, MfsAccount, ModuleId } from '../types/ledger';
import {
  ComputedLedgerState,
  groupPayablesByPartyDate,
  groupReceivablesByPartyDate,
  MonthSnapshot,
} from '../utils/accounting';
import { toAsciiDigits, toBanglaDigits } from '../utils/banglaInput';
import { resolveBusinessEntityInfo, resolveLocalizedRecordField } from '../utils/bilingualEngine';
import { formatDateDDMMYYYY, formatMonthLabel } from '../utils/dateDhaka';
import { formatBDT, formatNumber, t } from '../utils/i18n';
import type { GlobalPartyEditPayload } from '../utils/partyDirectory';
import { AccountsEZDashboardSkeleton } from './AccountsEZLoader';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { PartyProfileModal } from './PartyProfileModal';

interface Props {
  businessName: string;
  ledger?: LedgerData;
  monthSnapshot: MonthSnapshot;
  ledgerState: ComputedLedgerState;
  mfsAccounts: MfsAccount[];
  lang: Language;
  isRefreshing?: boolean;
  onNavigate: (mod: ModuleId) => void;
  onUpdatePartyProfile?: (payload: GlobalPartyEditPayload) => void;
}

export const DashboardView: React.FC<Props> = ({
  businessName,
  ledger,
  monthSnapshot,
  ledgerState,
  mfsAccounts,
  lang,
  isRefreshing = false,
  onNavigate,
  onUpdatePartyProfile,
}) => {
  const [profileParty, setProfileParty] = React.useState<{
    role: 'customer' | 'supplier';
    name: string;
  } | null>(null);
  const enabledOtherMfs = mfsAccounts.filter((m) => m.enabled && m.id !== 'bkash');
  const { payablesSummary, receivablesSummary, payables, receivables } = ledgerState;
  const dt = monthSnapshot.dailyTarget;

  const entityInfo = React.useMemo(
    () =>
      ledger?.profile
        ? resolveBusinessEntityInfo(ledger.profile, lang)
        : resolveBusinessEntityInfo({ businessName, phone: '' }, lang),
    [ledger?.profile, businessName, lang]
  );

  const partyNameBnLookup = React.useMemo(() => {
    const custMap = new Map<string, string>();
    const supMap = new Map<string, string>();
    for (const c of ledger?.savedCustomers || []) {
      if (c.nameBn) custMap.set(c.name.trim().toLowerCase(), c.nameBn);
    }
    for (const s of ledger?.sales || []) {
      if (s.customerNameBn && !custMap.has(s.customerName.trim().toLowerCase())) {
        custMap.set(s.customerName.trim().toLowerCase(), s.customerNameBn);
      }
    }
    for (const sup of ledger?.savedSuppliers || []) {
      if (sup.nameBn) supMap.set(sup.name.trim().toLowerCase(), sup.nameBn);
    }
    for (const p of ledger?.purchases || []) {
      if (p.supplierNameBn && !supMap.has(p.supplierName.trim().toLowerCase())) {
        supMap.set(p.supplierName.trim().toLowerCase(), p.supplierNameBn);
      }
    }
    return { custMap, supMap };
  }, [ledger?.savedCustomers, ledger?.savedSuppliers, ledger?.sales, ledger?.purchases]);

  const formatReminderPartyName = (rawName: string, role: 'customer' | 'supplier', targetLang: Language) => {
    const bnMap = role === 'customer' ? partyNameBnLookup.custMap : partyNameBnLookup.supMap;
    return resolveLocalizedRecordField(rawName, bnMap.get(rawName.trim().toLowerCase()), targetLang, 'person');
  };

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
                  ? `মেয়াদোত্তীর্ণ দেনা: ${formatReminderPartyName(topUrgentPayable.partyName, 'supplier', 'bn')}-কে ${formatBDT(topUrgentPayable.outstandingAmount, lang)} (${formatDateDDMMYYYY(topUrgentPayable.dueDate, lang)})`
                  : `Overdue Payable: Pay ${formatBDT(topUrgentPayable.outstandingAmount, 'en')} to ${formatReminderPartyName(topUrgentPayable.partyName, 'supplier', 'en')} (due ${formatDateDDMMYYYY(topUrgentPayable.dueDate)})`
                : lang === 'bn'
                ? `পেমেন্ট রিমাইন্ডার (${formatDateDDMMYYYY(topUrgentPayable.dueDate, lang)}): ${formatReminderPartyName(topUrgentPayable.partyName, 'supplier', 'bn')}-কে ${formatBDT(topUrgentPayable.outstandingAmount, lang)}`
                : `Payable Reminder (Due ${formatDateDDMMYYYY(topUrgentPayable.dueDate)}): Pay ${formatBDT(topUrgentPayable.outstandingAmount, 'en')} to ${formatReminderPartyName(topUrgentPayable.partyName, 'supplier', 'en')}`}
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

      {/* Entity Own Business Header + Quick Actions */}
      <div className="aez-card-decorated rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <CardBrushAccents corners="tr" tone="subtle" />
        <div className="relative z-10 flex items-center gap-3.5 min-w-0">
          {entityInfo.logoPngDataUrl ? (
            <img
              data-testid="dashboard-entity-logo"
              src={entityInfo.logoPngDataUrl}
              alt={entityInfo.businessName}
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-contain border border-[var(--border-hairline)] bg-white p-1 shadow-xs shrink-0"
            />
          ) : (
            <div
              data-testid="dashboard-entity-logo-fallback"
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)] flex items-center justify-center shrink-0"
            >
              <Building2 className="w-7 h-7" />
            </div>
          )}
          <div className="min-w-0">
            <h2
              data-testid="dashboard-entity-name"
              className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] tracking-tight truncate"
            >
              {entityInfo.businessName}
            </h2>
            <PageHeaderBrush />
            <p className="mt-0.5 text-xs font-medium text-[var(--text-secondary)]">
              {lang === 'bn' ? 'ব্যবসার বর্তমান অবস্থা' : 'Monthly Business Overview'} ·{' '}
              {formatMonthLabel(monthSnapshot.monthKey, lang)}
              {monthSnapshot.isArchived ? ` · ${lang === 'bn' ? 'আর্কাইভ' : 'Archived'}` : ''}
            </p>
            {(entityInfo.address || entityInfo.phone) && (
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)] truncate">
                {[
                  entityInfo.address,
                  entityInfo.phone
                    ? lang === 'bn'
                      ? toBanglaDigits(entityInfo.phone)
                      : toAsciiDigits(entityInfo.phone)
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </div>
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
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('sales')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigate('sales');
            }
          }}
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
          <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span>
              {formatNumber(monthSnapshot.sales.length, lang)} {lang === 'bn' ? 'টি বিক্রয়' : 'sales'} ·{' '}
              {lang === 'bn' ? 'মোট লাভ' : 'GP'}:{' '}
              <strong className="font-mono-num text-[var(--text-primary)]">
                {formatBDT(monthSnapshot.grossProfit, lang)}
              </strong>
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('sales');
              }}
              className="px-3 py-1 rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent-ink)] hover:text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
            >
              {lang === 'bn' ? 'বিক্রয় দেখুন →' : 'View Sales →'}
            </button>
          </div>
        </div>

        {/* 2. Purchases So Far */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('purchases')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigate('purchases');
            }
          }}
          className="aez-card-decorated text-left rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 hover:border-[var(--accent)] transition-colors cursor-pointer group flex flex-col justify-between min-h-[148px]"
        >
          <CardBrushAccents corners="tr-bl" tone="accent" />
          <div className="relative z-10 flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-[var(--text-muted)]">
                {t('purchasesSoFar', lang)}
              </div>
              <div className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono-num text-[var(--text-primary)]">
                {formatBDT(monthSnapshot.totalPurchases, lang)}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
              <ShoppingCart className="w-5 h-5" />
            </div>
          </div>
          <div className="relative z-10 mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span>
              {formatNumber(monthSnapshot.purchases.length, lang)} {lang === 'bn' ? 'টি ক্রয়' : 'purchases recorded'}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('purchases');
              }}
              className="px-3 py-1 rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent-ink)] hover:text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
            >
              {lang === 'bn' ? 'ক্রয় দেখুন →' : 'View Purchase →'}
            </button>
          </div>
        </div>

        {/* 3. Inventory */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('inventory')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigate('inventory');
            }
          }}
          className="aez-card-decorated text-left rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 hover:border-[var(--accent)] transition-colors cursor-pointer group flex flex-col justify-between min-h-[148px]"
        >
          <CardBrushAccents corners="tr-bl" tone="accent" />
          <div className="relative z-10 flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-[var(--text-muted)]">
                {t('inventoryCard', lang)}
              </div>
              <div className="mt-1.5 text-2xl sm:text-3xl font-bold font-mono-num text-[var(--text-primary)]">
                {formatBDT(monthSnapshot.totalClosingInventoryValue, lang)}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
              <Boxes className="w-5 h-5" />
            </div>
          </div>
          <div className="relative z-10 mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span>
              {t('stockQty', lang)}:{' '}
              <strong className="font-mono-num text-[var(--text-primary)]">
                {formatNumber(monthSnapshot.totalClosingInventoryQty, lang)}
              </strong>{' '}
              {lang === 'bn' ? 'ইউনিট' : 'units'}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('inventory');
              }}
              className="px-3 py-1 rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent-ink)] hover:text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
            >
              {lang === 'bn' ? 'মজুদ দেখুন →' : 'View Inventory →'}
            </button>
          </div>
        </div>

        {/* 4. Cash Balance */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('cash')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigate('cash');
            }
          }}
          className="aez-card-decorated text-left rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 hover:border-[var(--accent)] transition-colors cursor-pointer group flex flex-col justify-between min-h-[148px]"
        >
          <CardBrushAccents corners="tr-bl" tone="accent" />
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
          <div className="relative z-10 mt-3 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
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
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('cash');
              }}
              className="px-3 py-1 rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent-ink)] hover:text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
            >
              {lang === 'bn' ? 'নগদ দেখুন →' : 'Open Cash →'}
            </button>
          </div>
        </div>

        {/* 5. Accounts Payable (দেনা) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('payables')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigate('payables');
            }
          }}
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
          <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs">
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
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('payables');
              }}
              className="px-3 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold shadow-xs shrink-0 cursor-pointer transition-colors"
            >
              {lang === 'bn' ? 'দেনা দেখুন →' : 'View Payables →'}
            </button>
          </div>
        </div>

        {/* 6. Accounts Receivable (পাওনা) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('receivables')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigate('receivables');
            }
          }}
          className="text-left rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 hover:border-emerald-500 transition-colors cursor-pointer group flex flex-col justify-between min-h-[148px]"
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
          <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[var(--text-secondary)]">
              <span>
                {t('dueWithin3Days', lang)}:{' '}
                <strong className="font-mono-num text-emerald-700">
                  {formatBDT(receivablesSummary.dueIn3DaysAmount, lang)}
                </strong>
              </span>
              <span>
                {t('overdue', lang)}:{' '}
                <strong className="font-mono-num text-emerald-800">
                  {formatBDT(receivablesSummary.overdueAmount, lang)}
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onNavigate('receivables');
              }}
              className="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs shrink-0 cursor-pointer transition-colors"
            >
              {lang === 'bn' ? 'পাওনা দেখুন →' : 'View Receivables →'}
            </button>
          </div>
        </div>
      </div>

      {/* Daily Profit Target + Reminders & Reports Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Daily Profit Target Card */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('daily-target')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onNavigate('daily-target');
            }
          }}
          className="aez-card-decorated lg:col-span-5 text-left rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 hover:border-[var(--accent)] transition-colors cursor-pointer flex flex-col justify-between"
        >
          <CardBrushAccents corners="tr-bl" tone="accent" />
          <div className="relative z-10">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
                  <Target className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-[var(--text-primary)]">
                  {t('dailyTarget', lang)}
                </h3>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigate('daily-target');
                }}
                className="px-3 py-1 rounded-lg bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent-ink)] hover:text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
              >
                {lang === 'bn' ? 'দৈনিক লক্ষ্য দেখুন →' : 'View Daily Target →'}
              </button>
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
        </div>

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
                  <div
                    key={`ap-due-${p.id}`}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-50 flex items-center justify-between gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate('payables')}
                      className="flex-1 text-left inline-flex items-center gap-2 text-amber-900 font-medium cursor-pointer min-w-0"
                    >
                      <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                      <span className="truncate">
                        {lang === 'bn'
                          ? `৩ দিনের মধ্যে দেয়: ${formatReminderPartyName(p.partyName, 'supplier', 'bn')}-কে ${formatBDT(p.outstandingAmount, lang)} পরিশোধ করুন।`
                          : `3 Days to Go: Pay Tk ${formatNumber(p.outstandingAmount, 'en')} to ${formatReminderPartyName(p.partyName, 'supplier', 'en')}.`}
                      </span>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      {ledger && (
                        <button
                          type="button"
                          onClick={() => setProfileParty({ role: 'supplier', name: p.partyName })}
                          aria-label={lang === 'bn' ? `${p.partyName} প্রোফাইল` : `${p.partyName} profile`}
                          title={lang === 'bn' ? 'প্রোফাইল দেখুন / এডিট করুন' : 'View / Edit Profile'}
                          className="p-1 rounded border border-amber-300/80 bg-white/80 hover:bg-white text-amber-900 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                      <span className="font-mono-num text-[11px] text-amber-800 shrink-0">
                        {formatDateDDMMYYYY(p.dueDate, lang)}
                      </span>
                    </div>
                  </div>
                ))}

                {upcomingReceivables.map((r) => (
                  <div
                    key={`ar-due-${r.id}`}
                    data-testid="dashboard-receivable-reminder"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50/90 hover:bg-emerald-100/80 flex items-center justify-between gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate('receivables')}
                      className="flex-1 text-left inline-flex items-center gap-2 text-emerald-950 font-medium cursor-pointer min-w-0"
                    >
                      <Clock className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span className="truncate">
                        {lang === 'bn'
                          ? `৩ দিনের মধ্যে প্রাপ্য: ${formatReminderPartyName(r.partyName, 'customer', 'bn')}-এর কাছ থেকে ${formatBDT(r.outstandingAmount, lang)} আদায় করুন।`
                          : `3 Days to Go: Receive Tk ${formatNumber(r.outstandingAmount, 'en')} from ${formatReminderPartyName(r.partyName, 'customer', 'en')}.`}
                      </span>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      {ledger && (
                        <button
                          type="button"
                          onClick={() => setProfileParty({ role: 'customer', name: r.partyName })}
                          aria-label={lang === 'bn' ? `${r.partyName} প্রোফাইল` : `${r.partyName} profile`}
                          title={lang === 'bn' ? 'প্রোফাইল দেখুন / এডিট করুন' : 'View / Edit Profile'}
                          className="p-1 rounded border border-emerald-300 bg-white/80 hover:bg-white text-emerald-900 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                      <span className="font-mono-num text-[11px] text-emerald-800 shrink-0">
                        {formatDateDDMMYYYY(r.dueDate, lang)}
                      </span>
                    </div>
                  </div>
                ))}

                {overduePayables.map((p) => (
                  <div
                    key={`ap-over-${p.id}`}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-red-200 bg-red-50/70 hover:bg-red-50 flex items-center justify-between gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate('payables')}
                      className="flex-1 text-left inline-flex items-center gap-2 text-red-900 font-medium cursor-pointer min-w-0"
                    >
                      <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                      <span className="truncate">
                        {lang === 'bn'
                          ? `মেয়াদোত্তীর্ণ দেনা: ${formatReminderPartyName(p.partyName, 'supplier', 'bn')} · ${formatBDT(p.outstandingAmount, lang)}`
                          : `Overdue Payable: ${formatReminderPartyName(p.partyName, 'supplier', 'en')} · Tk ${formatNumber(p.outstandingAmount, 'en')}`}
                      </span>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      {ledger && (
                        <button
                          type="button"
                          onClick={() => setProfileParty({ role: 'supplier', name: p.partyName })}
                          aria-label={lang === 'bn' ? `${p.partyName} প্রোফাইল` : `${p.partyName} profile`}
                          title={lang === 'bn' ? 'প্রোফাইল দেখুন / এডিট করুন' : 'View / Edit Profile'}
                          className="p-1 rounded border border-red-200 bg-white/80 hover:bg-white text-red-900 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                      <span className="font-mono-num text-[11px] text-red-800 shrink-0">
                        {formatDateDDMMYYYY(p.dueDate, lang)}
                      </span>
                    </div>
                  </div>
                ))}

                {overdueReceivables.map((r) => (
                  <div
                    key={`ar-over-${r.id}`}
                    data-testid="dashboard-receivable-reminder"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-400 bg-emerald-50 hover:bg-emerald-100/80 flex items-center justify-between gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate('receivables')}
                      className="flex-1 text-left inline-flex items-center gap-2 text-emerald-950 font-medium cursor-pointer min-w-0"
                    >
                      <AlertTriangle className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span className="inline-flex items-center gap-1.5 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-bold">
                          {lang === 'bn' ? 'মেয়াদোত্তীর্ণ' : 'Overdue'}
                        </span>
                        <span>
                          {lang === 'bn'
                            ? `পাওনা: ${formatReminderPartyName(r.partyName, 'customer', 'bn')} · ${formatBDT(r.outstandingAmount, lang)}`
                            : `Receivable: ${formatReminderPartyName(r.partyName, 'customer', 'en')} · Tk ${formatNumber(r.outstandingAmount, 'en')}`}
                        </span>
                      </span>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      {ledger && (
                        <button
                          type="button"
                          onClick={() => setProfileParty({ role: 'customer', name: r.partyName })}
                          aria-label={lang === 'bn' ? `${r.partyName} প্রোফাইল` : `${r.partyName} profile`}
                          title={lang === 'bn' ? 'প্রোফাইল দেখুন / এডিট করুন' : 'View / Edit Profile'}
                          className="p-1 rounded border border-emerald-300 bg-white/80 hover:bg-white text-emerald-900 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                      <span className="font-mono-num text-[11px] text-emerald-800 shrink-0">
                        {formatDateDDMMYYYY(r.dueDate, lang)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {profileParty && ledger && (
        <PartyProfileModal
          ledger={ledger}
          ledgerState={ledgerState}
          role={profileParty.role}
          partyName={profileParty.name}
          lang={lang}
          onUpdatePartyProfile={onUpdatePartyProfile}
          onRename={(nextName) =>
            setProfileParty((prev) => (prev ? { ...prev, name: nextName } : null))
          }
          onClose={() => setProfileParty(null)}
        />
      )}
    </div>
  );
};
