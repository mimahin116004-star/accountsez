import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRightLeft, Edit2, Plus, Scale, Trash2, X } from 'lucide-react';
import type {
  BalanceAdjustment,
  ExpenseCategory,
  ExpenseRecord,
  Language,
  LedgerData,
  ModuleId,
  OpeningBalanceEntry,
  PaymentAllocation,
  SettlementRecord,
  TransferRecord,
} from '../types/ledger';
import {
  addBackPaymentAllocation,
  ComputedLedgerState,
  emptyPaymentAllocation,
  findPaymentBalanceDeficits,
  findSingleAccountDeficit,
  getAccountBalance,
  getClosingBalancesAsOfDate,
  MonthSnapshot,
  round2,
  sumAllAccountBalances,
  sumPaymentAllocation,
} from '../utils/accounting';
import { addMonths, formatDateDDMMYYYY, formatMonthLabel, getDhakaToday } from '../utils/dateDhaka';
import { formatBDT, formatDeficitSummary, getAccountDisplayName, t } from '../utils/i18n';
import { DateInput } from './DateInput';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { PaymentAllocationInputs } from './PaymentAllocationInputs';

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  monthSnapshot: MonthSnapshot;
  selectedMonth: string;
  lang: Language;
  onNavigate: (mod: ModuleId) => void;
  onSaveOpeningBalances: (opening: OpeningBalanceEntry) => void;
  onAddAdjustment: (adj: BalanceAdjustment) => void;
  onDeleteAdjustment: (id: string) => void;
  onSaveExpense: (exp: ExpenseRecord, isEdit: boolean) => void;
  onDeleteExpense: (id: string) => void;
  onAddSettlement: (settlement: SettlementRecord) => void;
  onDeleteSettlement: (id: string) => void;
  onSaveExpenseCategories: (cats: ExpenseCategory[]) => void;
  onAddTransfer: (tr: TransferRecord) => void;
  onDeleteTransfer: (id: string) => void;
}

export const CashBalanceView: React.FC<Props> = ({
  ledger,
  ledgerState,
  monthSnapshot,
  selectedMonth,
  lang,
  onNavigate,
  onSaveOpeningBalances,
  onAddAdjustment,
  onDeleteAdjustment,
  onSaveExpense,
  onDeleteExpense,
  onAddSettlement,
  onDeleteSettlement,
  onSaveExpenseCategories,
  onAddTransfer,
  onDeleteTransfer,
}) => {
  const mfsAccounts = ledger.profile.mfsAccounts;
  const enabledOtherMfs = mfsAccounts.filter((m) => m.enabled && m.id !== 'bkash');
  const otherMfsIds = enabledOtherMfs.map((m) => m.id);
  const isFirstMonth = selectedMonth === ledger.profile.initialMonthKey;

  const accountOptions = [
    { id: 'cash', label: t('cash', lang) },
    { id: 'bank', label: t('bank', lang) },
    { id: 'bkash', label: t('bkash', lang) },
    ...enabledOtherMfs.map((m) => ({
      id: m.id,
      label: lang === 'bn' && m.nameBn ? m.nameBn : m.name,
    })),
  ];

  // Opening balance edit state
  const [editingOpening, setEditingOpening] = useState(false);
  const [openDraft, setOpenDraft] = useState<OpeningBalanceEntry>(ledger.openingBalances);

  // Adjustment modal
  const [showAdjModal, setShowAdjModal] = useState(false);
  const [adjAccount, setAdjAccount] = useState('cash');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjDate, setAdjDate] = useState(getDhakaToday());
  const [adjReason, setAdjReason] = useState('');

  // Transfer form
  const [trFrom, setTrFrom] = useState('cash');
  const [trTo, setTrTo] = useState('bank');
  const [trAmount, setTrAmount] = useState('');
  const [trDate, setTrDate] = useState(getDhakaToday());
  const [trNote, setTrNote] = useState('');
  const [trError, setTrError] = useState('');

  // Expense form
  const [editingExpId, setEditingExpId] = useState<string | null>(null);
  const [expCatId, setExpCatId] = useState(ledger.profile.expenseCategories[0]?.id || 'rent');
  const [expDate, setExpDate] = useState(getDhakaToday());
  const [expTotal, setExpTotal] = useState('');
  const [expIsAdvanceRent, setExpIsAdvanceRent] = useState(false);
  const [expAdvanceMonths, setExpAdvanceMonths] = useState('2');
  const [expPayments, setExpPayments] = useState<PaymentAllocation>(() =>
    emptyPaymentAllocation(mfsAccounts)
  );
  const [expNote, setExpNote] = useState('');
  const [expError, setExpError] = useState('');

  // Category manager modal
  const [showCatModal, setShowCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  // Settle unpaid expense modal
  const [settleExpense, setSettleExpense] = useState<ExpenseRecord | null>(null);
  const [settleAmt, setSettleAmt] = useState('');
  const [settleAccount, setSettleAccount] = useState('cash');
  const [settleDate, setSettleDate] = useState(getDhakaToday());
  const [settleError, setSettleError] = useState('');

  // Previous month recurring suggestions
  const prevMonthKey = addMonths(selectedMonth, -1);
  const prevMonthExpenses = ledger.expenses.filter((e) => e.monthKey === prevMonthKey);
  const currentMonthCatIds = new Set(monthSnapshot.expensesInMonth.map((e) => e.categoryId));
  const recurringSuggestions = prevMonthExpenses.filter(
    (e) =>
      !currentMonthCatIds.has(e.categoryId) &&
      ledger.profile.expenseCategories.find((c) => c.id === e.categoryId)?.isRecurring !== false
  );
  const expenseSettlementsInMonth = ledger.settlements.filter(
    (st) => st.kind === 'expense' && st.date.slice(0, 7) === selectedMonth
  );

  const handleSaveOpeningSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveOpeningBalances({ ...openDraft, monthKey: ledger.profile.initialMonthKey });
    setEditingOpening(false);
  };

  const handleSaveAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(adjAmount);
    if (!Number.isFinite(num) || num === 0 || !adjReason.trim()) return;
    onAddAdjustment({
      id: `adj_${Date.now()}`,
      account: adjAccount,
      date: adjDate,
      amount: round2(num),
      reason: adjReason.trim(),
      createdAt: new Date().toISOString(),
    });
    setAdjAmount('');
    setAdjReason('');
    setShowAdjModal(false);
  };

  const handleTransferSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTrError('');
    const amt = Number(trAmount) || 0;
    if (trFrom === trTo) {
      setTrError(lang === 'bn' ? 'উৎস এবং গন্তব্য অ্যাকাউন্ট ভিন্ন হতে হবে।' : 'Source and destination accounts must differ.');
      return;
    }
    if (amt <= 0) {
      setTrError(lang === 'bn' ? 'সঠিক পরিমাণ লিখুন।' : 'Enter a valid transfer amount.');
      return;
    }
    onAddTransfer({
      id: `tr_${Date.now()}`,
      fromAccount: trFrom,
      toAccount: trTo,
      amount: round2(amt),
      date: trDate,
      note: trNote.trim() || undefined,
      createdAt: new Date().toISOString(),
    });
    setTrAmount('');
    setTrNote('');
  };

  const expTotalNum = Math.max(0, Number(expTotal) || 0);
  const editingExpOrig = editingExpId ? ledger.expenses.find((x) => x.id === editingExpId) : undefined;

  const expAvailableBalances = useMemo(() => {
    const base = getClosingBalancesAsOfDate(ledgerState, expDate);
    if (
      editingExpOrig &&
      editingExpOrig.date.slice(0, 7) <= (expDate.slice(0, 7) || ledgerState.currentMonthKey)
    ) {
      return addBackPaymentAllocation(base, editingExpOrig.payments, otherMfsIds);
    }
    return base;
  }, [ledgerState, expDate, editingExpOrig, otherMfsIds]);

  const settleAvailableBalances = useMemo(
    () => getClosingBalancesAsOfDate(ledgerState, settleDate),
    [ledgerState, settleDate]
  );

  const settleDeficit = useMemo(
    () => findSingleAccountDeficit(settleAccount, Number(settleAmt) || 0, settleAvailableBalances),
    [settleAccount, settleAmt, settleAvailableBalances]
  );

  const handleExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setExpError('');
    const cat = ledger.profile.expenseCategories.find((c) => c.id === expCatId);
    if (!cat) return;
    if (expTotalNum <= 0) {
      setExpError(lang === 'bn' ? 'খরচের পরিমাণ ০-এর বেশি হতে হবে।' : 'Expense amount must be greater than zero.');
      return;
    }
    const deficits = findPaymentBalanceDeficits(expPayments, expAvailableBalances, otherMfsIds);
    if (deficits.length > 0) {
      setExpError(formatDeficitSummary(deficits, mfsAccounts, lang));
      return;
    }
    const allocated = sumPaymentAllocation(expPayments, otherMfsIds);
    if (Math.abs(allocated - expTotalNum) > 0.01) {
      setExpError(t('allocationMismatch', lang));
      return;
    }

    const now = new Date().toISOString();
    const existing = editingExpId ? ledger.expenses.find((x) => x.id === editingExpId) : undefined;
    const isRent = cat.id === 'rent' || cat.name.toLowerCase().includes('rent');
    const monthsCov = isRent && expIsAdvanceRent ? Math.max(2, Number(expAdvanceMonths) || 2) : 1;

    const record: ExpenseRecord = {
      id: editingExpId || `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      categoryId: cat.id,
      categoryName: cat.name,
      monthKey: selectedMonth,
      date: expDate,
      totalAmount: round2(expTotalNum),
      isAdvanceRent: isRent && expIsAdvanceRent,
      advanceMonths: monthsCov,
      payments: expPayments,
      note: expNote.trim() || undefined,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    onSaveExpense(record, !!editingExpId);
    setEditingExpId(null);
    setExpTotal('');
    setExpIsAdvanceRent(false);
    setExpPayments(emptyPaymentAllocation(mfsAccounts));
    setExpNote('');
  };

  const handleSettleExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleExpense) return;
    setSettleError('');
    const amt = Number(settleAmt) || 0;
    if (amt <= 0) return;
    const deficit = findSingleAccountDeficit(settleAccount, amt, settleAvailableBalances);
    if (deficit) {
      setSettleError(formatDeficitSummary([deficit], mfsAccounts, lang));
      return;
    }
    onAddSettlement({
      id: `set_${Date.now()}`,
      kind: 'expense',
      referenceId: settleExpense.id,
      date: settleDate,
      amount: round2(amt),
      accountId: settleAccount,
      note: `Settlement for ${settleExpense.categoryName}`,
      createdAt: new Date().toISOString(),
    });
    setSettleExpense(null);
    setSettleAmt('');
    setSettleError('');
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const id = `cat_${Date.now()}`;
    onSaveExpenseCategories([
      ...ledger.profile.expenseCategories,
      { id, name: newCatName.trim(), nameBn: newCatName.trim(), isRecurring: true },
    ]);
    setNewCatName('');
  };

  const handleDeleteCategory = (id: string) => {
    onSaveExpenseCategories(ledger.profile.expenseCategories.filter((c) => c.id !== id));
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const renderAccountBreakdownRow = (
    label: string,
    balances: MonthSnapshot['openingBalances'],
    toneClass = 'text-[var(--text-primary)]',
    onClick?: () => void
  ) => (
    <tr className="border-b border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]/40 transition-colors">
      <td className="py-2.5 px-4 font-medium text-[var(--text-primary)]">
        {onClick ? (
          <button
            type="button"
            onClick={onClick}
            className="text-left font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer inline-flex items-center gap-1"
          >
            <span>{label}</span>
            <span className="text-[11px] opacity-70">→</span>
          </button>
        ) : (
          label
        )}
      </td>
      {accountOptions.map((acc) => (
        <td key={acc.id} className={`py-2.5 px-4 text-right font-mono-num ${toneClass}`}>
          {formatBDT(getAccountBalance(balances, acc.id), lang)}
        </td>
      ))}
      <td className={`py-2.5 px-4 text-right font-mono-num font-semibold ${toneClass}`}>
        {formatBDT(sumAllAccountBalances(balances, otherMfsIds), lang)}
      </td>
    </tr>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--text-muted)]">
            {formatMonthLabel(selectedMonth, lang)} ·{' '}
            {isFirstMonth
              ? lang === 'bn' ? 'প্রথম মাসের প্রারম্ভিক জের সম্পাদনাযোগ্য' : 'Initial month opening balances editable'
              : lang === 'bn' ? 'পূর্ববর্তী মাস থেকে স্বয়ংক্রিয়ভাবে আনিত জের' : 'Opening balances carried forward automatically'}
          </p>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">{t('cashBalance', lang)}</h2>
          <PageHeaderBrush />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setOpenDraft(ledger.openingBalances);
              setEditingOpening(true);
            }}
            className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            {lang === 'bn' ? 'প্রারম্ভিক ব্যালেন্স সম্পাদনা' : 'Edit Opening Balances'}
          </button>
          <button
            type="button"
            onClick={() => setShowAdjModal(true)}
            className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Scale className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'সমন্বয় (Adjustment)' : 'Record Adjustment'}</span>
          </button>
        </div>
      </div>

      {/* Account Movement Ledger Table (A, B, C, D, E, F) */}
      <div className="aez-card-decorated rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <CardBrushAccents corners="tr" tone="subtle" />
        <div className="relative z-10 px-5 py-3.5 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            {lang === 'bn' ? 'অ্যাকাউন্ট ভিত্তিক নগদ প্রবাহ সারসংক্ষেপ' : 'Cash, Bank & MFS Summary'}
          </h3>
          <span className="text-[11px] text-[var(--text-muted)]">
            {lang === 'bn' ? 'সংশ্লিষ্ট হিসাব দেখতে যেকোনো সারিতে ক্লিক করুন' : 'Click any row label to open or edit its ledger'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
                <th className="py-2.5 px-4 font-semibold">{lang === 'bn' ? 'বিবরণ' : 'Line Item'}</th>
                {accountOptions.map((acc) => (
                  <th key={acc.id} className="py-2.5 px-4 font-semibold text-right">
                    {acc.label}
                  </th>
                ))}
                <th className="py-2.5 px-4 font-semibold text-right">{lang === 'bn' ? 'মোট' : 'Total'}</th>
              </tr>
            </thead>
            <tbody>
              {renderAccountBreakdownRow(
                t('openingBalances', lang),
                monthSnapshot.openingBalances,
                'text-[var(--text-primary)]',
                () => {
                  setOpenDraft(ledger.openingBalances);
                  setEditingOpening(true);
                }
              )}
              {renderAccountBreakdownRow(
                t('salesReceipts', lang),
                monthSnapshot.salesReceiptsByAccount,
                'text-emerald-700',
                () => onNavigate('sales')
              )}
              {renderAccountBreakdownRow(
                t('receiveLaterCollections', lang),
                monthSnapshot.arCollectionsByAccount,
                'text-emerald-700',
                () => onNavigate('receivables')
              )}
              {renderAccountBreakdownRow(
                t('purchasePayments', lang),
                monthSnapshot.purchasePaymentsByAccount,
                'text-amber-700',
                () => onNavigate('purchases')
              )}
              {renderAccountBreakdownRow(
                t('payLaterSettlements', lang),
                monthSnapshot.apPaymentsByAccount,
                'text-amber-700',
                () => onNavigate('payables')
              )}
              {renderAccountBreakdownRow(
                t('monthlyFixedCosts', lang),
                monthSnapshot.expensePaymentsByAccount,
                'text-amber-700',
                () => scrollToSection('monthly-expenses-section')
              )}
              {renderAccountBreakdownRow(
                t('transfers', lang),
                monthSnapshot.transfersNetByAccount,
                'text-[var(--text-primary)]',
                () => scrollToSection('account-transfers-section')
              )}
              {renderAccountBreakdownRow(
                t('balanceAdjustments', lang),
                monthSnapshot.adjustmentsByAccount,
                'text-[var(--text-primary)]',
                () => scrollToSection('balance-adjustments-section')
              )}
              <tr className="bg-[var(--accent-soft)]/50 font-bold">
                <td className="py-3 px-4 text-[var(--text-primary)]">{t('closingBalances', lang)}</td>
                {accountOptions.map((acc) => (
                  <td key={acc.id} className="py-3 px-4 text-right font-mono-num text-[var(--accent-ink)]">
                    {formatBDT(getAccountBalance(monthSnapshot.closingBalances, acc.id), lang)}
                  </td>
                ))}
                <td className="py-3 px-4 text-right font-mono-num text-[var(--accent-ink)]">
                  {formatBDT(sumAllAccountBalances(monthSnapshot.closingBalances, otherMfsIds), lang)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* G. Monthly Profit Information (Accrual vs Cash Surplus strictly separated) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-2">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            1. {t('accrualNetProfit', lang)}
          </div>
          <div
            className={`text-2xl font-bold font-mono-num ${
              monthSnapshot.accrualNetProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatBDT(monthSnapshot.accrualNetProfit, lang)}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {lang === 'bn'
              ? `বিক্রয় (${formatBDT(monthSnapshot.totalSales, lang)}) − COGS (${formatBDT(monthSnapshot.totalCOGS, lang)}) − পরিচালন ব্যয় (${formatBDT(monthSnapshot.recognizedOperatingExpenses, lang)})`
              : `Net Sales (${formatBDT(monthSnapshot.totalSales, lang)}) − COGS (${formatBDT(monthSnapshot.totalCOGS, lang)}) − Operating Expenses (${formatBDT(monthSnapshot.recognizedOperatingExpenses, lang)})`}
          </p>
          {monthSnapshot.prepaidRentCarriedForward > 0 && (
            <p className="text-xs font-medium text-[var(--accent-ink)]">
              {t('prepaidRentCarried', lang)}: {formatBDT(monthSnapshot.prepaidRentCarriedForward, lang)}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-2">
          <div className="text-xs font-medium text-[var(--text-muted)]">
            2. {t('cashOperatingSurplus', lang)}
          </div>
          <div
            className={`text-2xl font-bold font-mono-num ${
              monthSnapshot.cashOperatingSurplus >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatBDT(monthSnapshot.cashOperatingSurplus, lang)}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            {lang === 'bn'
              ? `নগদ প্রাপ্তি (${formatBDT(monthSnapshot.operatingCashReceipts, lang)}) − নগদ প্রদান (${formatBDT(monthSnapshot.operatingCashPayments, lang)}) · ট্রান্সফার বাদে`
              : `Actual Cash Receipts (${formatBDT(monthSnapshot.operatingCashReceipts, lang)}) − Actual Cash Payments (${formatBDT(monthSnapshot.operatingCashPayments, lang)}) · Excludes transfers`}
          </p>
        </div>
      </div>

      {/* D. Monthly Fixed Costs / Operating Expenses (Warm Amber Palette) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          id="monthly-expenses-section"
          onSubmit={handleExpenseSubmit}
          className="xl:col-span-6 rounded-2xl border border-amber-300/80 bg-[var(--bg-surface)] overflow-hidden space-y-0"
        >
          <div className="px-5 py-3.5 bg-amber-50/80 border-b border-amber-200/80 flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-amber-950">
              {editingExpId
                ? lang === 'bn' ? 'ব্যয় সম্পাদনা' : 'Edit Operating Expense'
                : lang === 'bn' ? 'মাসিক স্থায়ী / পরিচালন ব্যয় যোগ করুন' : 'Record Monthly Fixed Cost / Expense'}
            </h3>
            <button
              type="button"
              onClick={() => setShowCatModal(true)}
              className="text-xs font-semibold text-amber-900 hover:underline cursor-pointer"
            >
              {lang === 'bn' ? 'খাত পরিচালনা' : 'Manage Categories'}
            </button>
          </div>
          <div className="p-5 space-y-4">

          {recurringSuggestions.length > 0 && (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 p-3 space-y-2">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">
                {lang === 'bn' ? 'পূর্ববর্তী মাসের নিয়মিত খরচ (এক ক্লিকে পূরণ করুন):' : 'Recurring from last month (click to prefill):'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recurringSuggestions.map((prev) => (
                  <button
                    key={prev.id}
                    type="button"
                    onClick={() => {
                      setExpCatId(prev.categoryId);
                      setExpTotal(String(prev.totalAmount));
                      setExpNote(prev.note || '');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium hover:border-[var(--accent)] cursor-pointer"
                  >
                    + {prev.categoryName} ({formatBDT(prev.totalAmount, lang)})
                  </button>
                ))}
              </div>
            </div>
          )}

          {expError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {expError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="exp-cat" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {lang === 'bn' ? 'খরচের খাত' : 'Category'}
              </label>
              <select
                id="exp-cat"
                value={expCatId}
                onChange={(e) => setExpCatId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
              >
                {ledger.profile.expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === 'bn' ? c.nameBn : c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="exp-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {t('date', lang)}
              </label>
              <DateInput
                id="exp-date"
                required
                value={expDate}
                onChange={setExpDate}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="exp-total" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {lang === 'bn' ? 'মোট পরিমাণ *' : 'Total Amount *'}
              </label>
              <input
                id="exp-total"
                type="number"
                min="0.01"
                step="any"
                required
                value={expTotal}
                onChange={(e) => setExpTotal(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num"
              />
            </div>
          </div>

          {(expCatId === 'rent' ||
            ledger.profile.expenseCategories.find((c) => c.id === expCatId)?.name.toLowerCase().includes('rent')) && (
            <div className="rounded-xl border border-[var(--border-hairline)] p-3 flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={expIsAdvanceRent}
                  onChange={(e) => setExpIsAdvanceRent(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
                <span>{t('advanceRent', lang)}</span>
              </label>
              {expIsAdvanceRent && (
                <div className="flex items-center gap-2 text-xs">
                  <span>{t('advanceMonths', lang)}:</span>
                  <input
                    type="number"
                    min="2"
                    max="24"
                    value={expAdvanceMonths}
                    onChange={(e) => setExpAdvanceMonths(e.target.value)}
                    className="w-20 min-h-[36px] px-2 rounded-lg border border-[var(--border-hairline)] font-mono-num"
                  />
                </div>
              )}
            </div>
          )}

          <PaymentAllocationInputs
            totalAmount={expTotalNum}
            value={expPayments}
            onChange={(next) => {
              setExpPayments(next);
              if (expError) setExpError('');
            }}
            mfsAccounts={mfsAccounts}
            cashLabel={t('cashPaid', lang)}
            bankLabel={t('bankPaid', lang)}
            bkashLabel={t('bkashPaid', lang)}
            creditLabel={lang === 'bn' ? 'বকেয়া খরচ (Pay Later)' : 'Pay Later / Outstanding'}
            allCreditLabel={t('allPayLater', lang)}
            putBalanceCreditLabel={t('putBalancePayLater', lang)}
            paidVerb={lang === 'bn' ? 'প্রদান' : 'Paid'}
            lang={lang}
            availableBalances={expAvailableBalances}
          />

          <input
            type="text"
            value={expNote}
            onChange={(e) => setExpNote(e.target.value)}
            placeholder={lang === 'bn' ? 'নোট (ঐচ্ছিক)' : 'Note (optional)'}
            className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
          />

          <div className="flex gap-2">
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold cursor-pointer"
            >
              {editingExpId ? t('save', lang) : lang === 'bn' ? 'ব্যয় সংরক্ষণ করুন' : 'Save Expense'}
            </button>
            {editingExpId && (
              <button
                type="button"
                onClick={() => {
                  setEditingExpId(null);
                  setExpTotal('');
                  setExpPayments(emptyPaymentAllocation(mfsAccounts));
                  setExpError('');
                }}
                className="min-h-[44px] px-4 rounded-lg border border-[var(--border-hairline)] text-sm cursor-pointer"
              >
                {t('cancel', lang)}
              </button>
            )}
          </div>
          </div>
        </form>

        {/* E. Transfer Between Accounts (Cool Sky/Indigo Palette) + Adjustments */}
        <div className="xl:col-span-6 space-y-6">
          <form
            id="account-transfers-section"
            onSubmit={handleTransferSubmit}
            className="rounded-2xl border border-sky-300/80 bg-[var(--bg-surface)] overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-sky-50/85 border-b border-sky-200/80 flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-sky-700" />
              <h3 className="text-base font-bold text-sky-950">{t('transfers', lang)}</h3>
            </div>
            <div className="p-5 space-y-4">
            {trError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {trError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {lang === 'bn' ? 'কোন অ্যাকাউন্ট থেকে' : 'From Account'}
                </label>
                <select
                  value={trFrom}
                  onChange={(e) => setTrFrom(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
                >
                  {accountOptions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {lang === 'bn' ? 'কোন অ্যাকাউন্টে' : 'To Account'}
                </label>
                <select
                  value={trTo}
                  onChange={(e) => setTrTo(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
                >
                  {accountOptions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {lang === 'bn' ? 'পরিমাণ' : 'Amount'}
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={trAmount}
                  onChange={(e) => setTrAmount(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('date', lang)}
                </label>
                <DateInput
                  required
                  ariaLabel={t('date', lang)}
                  value={trDate}
                  onChange={setTrDate}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num"
                />
              </div>
            </div>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-sm font-semibold cursor-pointer"
            >
              {lang === 'bn' ? 'ট্রান্সফার সম্পন্ন করুন' : 'Record Transfer'}
            </button>

            {monthSnapshot.transfers.length > 0 && (
              <div className="pt-3 border-t border-sky-200/70 space-y-1.5 text-xs">
                {monthSnapshot.transfers.map((tr) => (
                  <div key={tr.id} className="flex items-center justify-between gap-2 py-1">
                    <span>
                      {formatDateDDMMYYYY(tr.date)} · {accountOptions.find((a) => a.id === tr.fromAccount)?.label} →{' '}
                      {accountOptions.find((a) => a.id === tr.toAccount)?.label}
                    </span>
                    <div className="flex items-center gap-2">
                      <strong className="font-mono-num">{formatBDT(tr.amount, lang)}</strong>
                      <button
                        type="button"
                        onClick={() => onDeleteTransfer(tr.id)}
                        aria-label={`Delete transfer ${tr.amount}`}
                        className="text-red-600 hover:bg-red-50 rounded p-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            </div>
          </form>

          {/* Recorded Balance Adjustments list (deletable) */}
          <div
            id="balance-adjustments-section"
            className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-[var(--accent-ink)]" />
                <h3 className="text-base font-bold text-[var(--text-primary)]">
                  {t('balanceAdjustments', lang)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAdjModal(true)}
                className="text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
              >
                + {lang === 'bn' ? 'সমন্বয় যোগ' : 'Add Adjustment'}
              </button>
            </div>
            {monthSnapshot.adjustments.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                {lang === 'bn'
                  ? 'এই মাসে কোনো ব্যালেন্স সমন্বয় নেই।'
                  : 'No balance adjustments recorded for this month.'}
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)] text-xs">
                {monthSnapshot.adjustments.map((adj) => {
                  const accLabel =
                    accountOptions.find((a) => a.id === adj.account)?.label || adj.account;
                  return (
                    <div
                      key={adj.id}
                      className="flex items-center justify-between gap-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--text-primary)] truncate">
                          {adj.reason}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {formatDateDDMMYYYY(adj.date)} · {accLabel}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <strong
                          className={`font-mono-num ${
                            adj.amount >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {adj.amount >= 0 ? '+' : ''}
                          {formatBDT(adj.amount, lang)}
                        </strong>
                        <button
                          type="button"
                          onClick={() => onDeleteAdjustment(adj.id)}
                          aria-label={`Delete adjustment ${adj.reason}`}
                          className="text-red-600 hover:bg-red-50 rounded p-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recognized Expenses & Unpaid Expenses Breakdown (Warm Amber Palette) */}
      <div className="rounded-2xl border border-amber-300/80 bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-5 py-4 bg-amber-50/75 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-amber-950">
            {lang === 'bn' ? 'মাসিক পরিচালন ব্যয় তালিকা' : 'Monthly Recognized Operating Expenses'}
          </h3>
          <span className="text-xs text-[var(--text-secondary)]">
            {lang === 'bn' ? 'অপরিশোধিত ব্যয়' : 'Unpaid Expenses'}:{' '}
            <strong className="font-mono-num text-amber-700">
              {formatBDT(monthSnapshot.unpaidExpensesTotal, lang)}
            </strong>
          </span>
        </div>

        {monthSnapshot.recognizedExpensesBreakdown.length === 0 ? (
          <p className="p-6 text-sm text-[var(--text-muted)] text-center">
            {lang === 'bn' ? 'এই মাসে কোনো ব্যয় রেকর্ড হয়নি।' : 'No operating expenses recorded for this month.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
                  <th className="py-2.5 px-4 font-semibold">{t('date', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold">{lang === 'bn' ? 'খাত' : 'Category'}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{lang === 'bn' ? 'স্বীকৃত ব্যয়' : 'Recognized'}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{lang === 'bn' ? 'পরিশোধিত' : 'Paid'}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{lang === 'bn' ? 'বকেয়া' : 'Unpaid'}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{lang === 'bn' ? 'কার্যক্রম' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {monthSnapshot.recognizedExpensesBreakdown.map((item) => {
                  const fullExp = ledger.expenses.find((e) => e.id === item.expenseId);
                  return (
                    <tr key={`${item.expenseId}-${selectedMonth}`}>
                      <td className="py-2.5 px-4 font-mono-num">{formatDateDDMMYYYY(item.date)}</td>
                      <td className="py-2.5 px-4 font-medium">
                        {item.categoryName}
                        {item.isAdvancePortion && (
                          <span className="ml-1.5 text-[11px] text-[var(--accent-ink)]">
                            ({lang === 'bn' ? 'অগ্রিম ভাড়া অংশ' : 'Advance Rent portion'})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                        {formatBDT(item.recognizedAmount, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700">
                        {formatBDT(item.paidSoFar, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-amber-700">
                        {item.unpaidAmount > 0 ? formatBDT(item.unpaidAmount, lang) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {item.unpaidAmount > 0 && fullExp && (
                          <button
                            type="button"
                            onClick={() => {
                              setSettleExpense(fullExp);
                              setSettleAmt(String(item.unpaidAmount));
                              setSettleError('');
                            }}
                            className="mr-2 px-2.5 py-1 rounded-md bg-[var(--accent-soft)] text-[var(--accent-ink)] text-xs font-semibold cursor-pointer"
                          >
                            {t('makePayment', lang)}
                          </button>
                        )}
                        {fullExp && (fullExp.monthKey === selectedMonth || fullExp.date.slice(0, 7) === selectedMonth) && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingExpId(fullExp.id);
                                setExpCatId(fullExp.categoryId);
                                setExpDate(fullExp.date);
                                setExpTotal(String(fullExp.totalAmount));
                                setExpIsAdvanceRent(!!fullExp.isAdvanceRent);
                                setExpAdvanceMonths(String(fullExp.advanceMonths || 2));
                                setExpPayments(fullExp.payments);
                                setExpNote(fullExp.note || '');
                              }}
                              aria-label={`Edit expense ${item.categoryName}`}
                              className="p-1.5 text-[var(--text-secondary)] cursor-pointer"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteExpense(fullExp.id)}
                              aria-label={`Delete expense ${item.categoryName}`}
                              className="p-1.5 text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {expenseSettlementsInMonth.length > 0 && (
          <div className="border-t border-[var(--border-hairline)] px-5 py-4 space-y-2.5 bg-[var(--bg-subtle)]/30">
            <h4 className="text-xs font-bold text-[var(--text-secondary)] uppercase tracking-wide">
              {lang === 'bn' ? 'বকেয়া খরচ পরিশোধ তালিকা' : 'Expense Payment Settlements'}
            </h4>
            <div className="divide-y divide-[var(--border-hairline)] text-xs">
              {expenseSettlementsInMonth.map((st) => {
                const parentExp = ledger.expenses.find((e) => e.id === st.referenceId);
                const accLabel =
                  accountOptions.find((a) => a.id === st.accountId)?.label || st.accountId;
                return (
                  <div key={st.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <span className="font-medium text-[var(--text-primary)]">
                        {parentExp?.categoryName || st.note || (lang === 'bn' ? 'ব্যয় পরিশোধ' : 'Expense Settlement')}
                      </span>
                      <span className="text-[var(--text-muted)] ml-2">
                        {formatDateDDMMYYYY(st.date)} · {accLabel}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <strong className="font-mono-num text-[var(--text-primary)]">
                        {formatBDT(st.amount, lang)}
                      </strong>
                      <button
                        type="button"
                        onClick={() => onDeleteSettlement(st.id)}
                        aria-label={`Delete expense settlement ${parentExp?.categoryName || st.amount}`}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Opening Balance Modal (Initial Month Only) */}
      {editingOpening && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{t('openingBalances', lang)}</h3>
              <button
                type="button"
                onClick={() => setEditingOpening(false)}
                aria-label={lang === 'bn' ? 'প্রারম্ভিক ব্যালেন্স বন্ধ করুন' : 'Close opening balances'}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveOpeningSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">{t('cash', lang)}</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={openDraft.cash || ''}
                  onChange={(e) => setOpenDraft({ ...openDraft, cash: Number(e.target.value) || 0 })}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm"
                />
                <input
                  type="text"
                  value={openDraft.cashNote || ''}
                  onChange={(e) => setOpenDraft({ ...openDraft, cashNote: e.target.value })}
                  placeholder={lang === 'bn' ? 'উৎস / নোট (ঐচ্ছিক)' : 'Source / note (optional)'}
                  className="mt-1.5 w-full min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t('bank', lang)}</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={openDraft.bank || ''}
                  onChange={(e) => setOpenDraft({ ...openDraft, bank: Number(e.target.value) || 0 })}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t('bkash', lang)}</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={openDraft.bkash || ''}
                  onChange={(e) => setOpenDraft({ ...openDraft, bkash: Number(e.target.value) || 0 })}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm"
                />
              </div>
              {enabledOtherMfs.map((m) => (
                <div key={m.id}>
                  <label className="block text-xs font-medium mb-1">{m.name}</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={openDraft.otherMfs?.[m.id]?.amount || ''}
                    onChange={(e) =>
                      setOpenDraft({
                        ...openDraft,
                        otherMfs: {
                          ...openDraft.otherMfs,
                          [m.id]: { amount: Number(e.target.value) || 0 },
                        },
                      })
                    }
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm"
                  />
                </div>
              ))}
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer"
                >
                  {t('save', lang)}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cleared: OpeningBalanceEntry = {
                      monthKey: ledger.profile.initialMonthKey,
                      cash: 0,
                      bank: 0,
                      bkash: 0,
                      otherMfs: {},
                    };
                    setOpenDraft(cleared);
                    onSaveOpeningBalances(cleared);
                    setEditingOpening(false);
                  }}
                  className="min-h-[44px] px-4 rounded-lg border border-red-200 bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100 cursor-pointer"
                >
                  {lang === 'bn' ? 'সব ০-তে রিসেট করুন' : 'Clear / Reset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Documented Balance Adjustment Modal */}
      {showAdjModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{t('balanceAdjustments', lang)}</h3>
              <button type="button" onClick={() => setShowAdjModal(false)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveAdjustment} className="space-y-3">
              <select
                value={adjAccount}
                onChange={(e) => setAdjAccount(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
              >
                {accountOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="any"
                required
                value={adjAmount}
                onChange={(e) => setAdjAmount(e.target.value)}
                placeholder={lang === 'bn' ? 'সমন্বয় পরিমাণ (+ বা -)' : 'Amount (+ to add, - to deduct)'}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num"
              />
              <DateInput
                required
                ariaLabel={t('date', lang)}
                value={adjDate}
                onChange={setAdjDate}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num"
              />
              <input
                type="text"
                required
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder={lang === 'bn' ? 'সমন্বয়ের কারণ লিখুন *' : 'Reason for adjustment *'}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer"
              >
                {t('save', lang)}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Expense Category Manager Modal */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {lang === 'bn' ? 'ব্যয়ের খাত পরিচালনা' : 'Manage Expense Categories'}
              </h3>
              <button type="button" onClick={() => setShowCatModal(false)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {ledger.profile.expenseCategories.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--border-hairline)] text-sm"
                >
                  <span>{lang === 'bn' ? c.nameBn : c.name}</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(c.id)}
                    aria-label={`Remove ${c.name}`}
                    className="p-1 text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddCategory} className="flex gap-2">
              <input
                type="text"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder={lang === 'bn' ? 'নতুন খাতের নাম' : 'New category name'}
                className="flex-1 min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
              />
              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-lg bg-[var(--accent)] text-white text-sm font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === 'bn' ? 'যোগ' : 'Add'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Settle Unpaid Expense Modal */}
      {settleExpense && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{t('makePayment', lang)} · {settleExpense.categoryName}</h3>
              <button
                type="button"
                onClick={() => {
                  setSettleExpense(null);
                  setSettleError('');
                }}
                aria-label="Close"
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {settleError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
              >
                {settleError}
              </div>
            )}
            <form onSubmit={handleSettleExpenseSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">
                  {lang === 'bn' ? 'পরিমাণ' : 'Amount'} *
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={settleAmt}
                  onChange={(e) => {
                    setSettleAmt(e.target.value);
                    if (settleError) setSettleError('');
                  }}
                  className={`w-full min-h-[44px] px-3 rounded-lg border font-mono-num text-sm ${
                    settleDeficit ? 'border-red-400' : 'border-[var(--border-hairline)]'
                  }`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {lang === 'bn' ? 'অ্যাকাউন্ট' : 'Account'}
                </label>
                <select
                  value={settleAccount}
                  onChange={(e) => {
                    setSettleAccount(e.target.value);
                    if (settleError) setSettleError('');
                  }}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
                >
                  {accountOptions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label} ({lang === 'bn' ? 'আছে' : 'Available'}:{' '}
                      {formatBDT(getAccountBalance(settleAvailableBalances, a.id), lang)})
                    </option>
                  ))}
                </select>
                <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                  {lang === 'bn' ? 'বর্তমান ব্যালেন্স' : 'Available Balance'}:{' '}
                  <strong className="font-mono-num text-[var(--text-primary)]">
                    {formatBDT(getAccountBalance(settleAvailableBalances, settleAccount), lang)}
                  </strong>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">{t('date', lang)}</label>
                <DateInput
                  required
                  ariaLabel={t('date', lang)}
                  value={settleDate}
                  onChange={(nextIso) => {
                    setSettleDate(nextIso);
                    if (settleError) setSettleError('');
                  }}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm"
                />
              </div>
              {settleDeficit && (
                <div
                  role="alert"
                  data-testid="settle-expense-deficit-alert"
                  className="rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-xs text-red-900 space-y-1"
                >
                  <div className="flex items-center gap-1.5 font-bold text-red-800">
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                    <span>
                      {lang === 'bn'
                        ? 'অ্যাকাউন্টে পর্যাপ্ত ব্যালেন্স নেই'
                        : 'Insufficient account balance'}
                    </span>
                  </div>
                  <div>
                    {getAccountDisplayName(settleDeficit.accountId, mfsAccounts, lang)}:{' '}
                    <strong className="font-mono-num text-red-800">
                      {lang === 'bn' ? 'ঘাটতি পরিমাণ' : 'Deficit Amount'}:{' '}
                      {formatBDT(settleDeficit.deficit, lang)}
                    </strong>{' '}
                    <span className="font-mono-num text-red-800/80">
                      ({lang === 'bn' ? 'আছে' : 'Available'}:{' '}
                      {formatBDT(settleDeficit.available, lang)},{' '}
                      {lang === 'bn' ? 'প্রদান' : 'Paying'}:{' '}
                      {formatBDT(settleDeficit.paying, lang)})
                    </span>
                  </div>
                </div>
              )}
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer"
              >
                {t('save', lang)}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
