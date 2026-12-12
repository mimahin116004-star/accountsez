import React, { useMemo, useState } from 'react';
import { AlertTriangle, Edit2, Plus, Trash2, Wallet, X } from 'lucide-react';
import type {
  ExpenseCategory,
  ExpenseRecord,
  Language,
  LedgerData,
  ModuleId,
  PaymentAllocation,
  SettlementRecord,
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
import {
  BANGLA_ONLY_WARNING,
  isStrictBanglaTextValid,
  normalizeBanglaNFC,
} from '../utils/banglaInput';
import { localizeLedgerText } from '../utils/bilingualEngine';
import { addMonths, formatDateDDMMYYYY, formatMonthLabel, getDhakaToday } from '../utils/dateDhaka';
import { formatBDT, formatDeficitSummary, getAccountDisplayName, t } from '../utils/i18n';
import { FormFieldError, fieldHighlightClass, scrollAndFocusField } from '../utils/formErrorHelper';
import { BanglaTextInput, LocalizedNumberInput } from './BanglaInputs';
import { PageHeaderBrush } from './BrandDecoration';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { DateInput } from './DateInput';
import { DismissibleOverlay } from './DismissibleOverlay';
import { FormErrorBanner } from './FormErrorBanner';
import { PaymentAllocationInputs } from './PaymentAllocationInputs';

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  monthSnapshot: MonthSnapshot;
  selectedMonth: string;
  lang: Language;
  onNavigate: (mod: ModuleId) => void;
  onSaveExpense: (exp: ExpenseRecord, isEdit: boolean) => void;
  onDeleteExpense: (id: string) => void;
  onAddSettlement: (settlement: SettlementRecord) => void;
  onDeleteSettlement: (id: string) => void;
  onSaveExpenseCategories: (cats: ExpenseCategory[]) => void;
}

export const MonthlyFixedExpenseView: React.FC<Props> = ({
  ledger,
  ledgerState,
  monthSnapshot,
  selectedMonth,
  lang,
  onNavigate,
  onSaveExpense,
  onDeleteExpense,
  onAddSettlement,
  onDeleteSettlement,
  onSaveExpenseCategories,
}) => {
  const mfsAccounts = ledger.profile.mfsAccounts;
  const enabledOtherMfs = mfsAccounts.filter((m) => m.enabled && m.id !== 'bkash');
  const otherMfsIds = enabledOtherMfs.map((m) => m.id);

  const accountOptions = [
    { id: 'cash', label: t('cash', lang) },
    { id: 'bank', label: t('bank', lang) },
    { id: 'bkash', label: t('bkash', lang) },
    ...enabledOtherMfs.map((m) => ({
      id: m.id,
      label:
        lang === 'bn'
          ? m.nameBn || localizeLedgerText(m.name, 'bn', 'business')
          : localizeLedgerText(m.name, 'en', 'business'),
    })),
  ];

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
  const [expError, setExpError] = useState<FormFieldError | null>(null);
  const [expWarnings, setExpWarnings] = useState({
    total: false,
    advMonths: false,
    payments: false,
    note: false,
  });

  // Category manager modal
  const [showCatModal, setShowCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [catWarning, setCatWarning] = useState(false);
  const [catError, setCatError] = useState<FormFieldError | null>(null);

  // Settle unpaid expense modal
  const [settleExpense, setSettleExpense] = useState<ExpenseRecord | null>(null);
  const [settleAmt, setSettleAmt] = useState('');
  const [settleAccount, setSettleAccount] = useState('cash');
  const [settleDate, setSettleDate] = useState(getDhakaToday());
  const [settleError, setSettleError] = useState<FormFieldError | null>(null);
  const [settleWarning, setSettleWarning] = useState(false);

  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'expense' | 'settlement' | 'category';
    id: string;
    label: string;
  } | null>(null);

  const hasExpBanglaWarning = lang === 'bn' && Object.values(expWarnings).some(Boolean);

  const getCategoryDisplayName = (categoryId: string, fallbackName: string) => {
    const found = ledger.profile.expenseCategories.find((c) => c.id === categoryId);
    if (lang === 'bn') {
      return found?.nameBn || localizeLedgerText(found?.name || fallbackName, 'bn', 'note');
    }
    return found?.name || localizeLedgerText(fallbackName, 'en', 'note');
  };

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

  const reportExpError = (err: FormFieldError) => {
    setExpError(err);
    scrollAndFocusField(err.fieldId);
  };

  const reportSettleError = (err: FormFieldError) => {
    setSettleError(err);
    scrollAndFocusField(err.fieldId);
  };

  const reportCatError = (err: FormFieldError) => {
    setCatError(err);
    scrollAndFocusField(err.fieldId);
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

  const cashOutflowForExpenses = sumAllAccountBalances(
    monthSnapshot.expensePaymentsByAccount,
    otherMfsIds
  );

  const handleExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setExpError(null);
    const cat = ledger.profile.expenseCategories.find((c) => c.id === expCatId);
    if (!cat) {
      reportExpError({
        fieldId: 'exp-cat',
        message: lang === 'bn' ? 'খরচের খাত নির্বাচন করুন।' : 'Please select an expense category.',
        suggestion: lang === 'bn' ? 'তালিকা থেকে একটি খরচের খাত বাছাই করুন।' : 'Choose an expense category.',
      });
      return;
    }
    const cleanNote = normalizeBanglaNFC(expNote.trim());
    if (lang === 'bn' && expWarnings.total) {
      reportExpError({
        fieldId: 'exp-total',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'মোট পরিমাণ বাংলা সংখ্যায় (০-৯) লিখুন।',
      });
      return;
    }
    if (lang === 'bn' && expWarnings.payments) {
      reportExpError({
        fieldId: 'exp-payments-section',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'পেমেন্টের পরিমাণ শুধুমাত্র বাংলা সংখ্যায় (০-৯) লিখুন।',
      });
      return;
    }
    if (lang === 'bn' && (expWarnings.note || (cleanNote && !isStrictBanglaTextValid(cleanNote)))) {
      reportExpError({
        fieldId: 'exp-note',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'নোটের ঘরে বাংলায় লিখুন অথবা খালি রাখুন।',
      });
      return;
    }
    if (expTotalNum <= 0) {
      reportExpError({
        fieldId: 'exp-total',
        message:
          lang === 'bn' ? 'খরচের পরিমাণ ০-এর বেশি হতে হবে।' : 'Expense amount must be greater than zero.',
        suggestion:
          lang === 'bn'
            ? '০-এর বেশি একটি বৈধ খরচের পরিমাণ লিখুন।'
            : 'Enter a positive expense amount greater than 0.',
      });
      return;
    }
    if (!expDate) {
      reportExpError({
        fieldId: 'exp-date',
        message: lang === 'bn' ? 'তারিখ নির্বাচন করুন।' : 'Please select an expense date.',
        suggestion: lang === 'bn' ? 'তারিখের ঘরে ক্লিক করে একটি বৈধ তারিখ দিন।' : 'Pick a valid date.',
      });
      return;
    }
    const deficits = findPaymentBalanceDeficits(expPayments, expAvailableBalances, otherMfsIds);
    if (deficits.length > 0) {
      reportExpError({
        fieldId: 'exp-payments-section',
        message: formatDeficitSummary(deficits, mfsAccounts, lang),
        suggestion:
          lang === 'bn'
            ? 'অ্যাকাউন্টে পর্যাপ্ত ব্যালেন্স নেই—বকেয়া বা অন্য অ্যাকাউন্ট ব্যবহার করুন।'
            : 'Adjust payment split to accounts with sufficient balance or use Pay Later.',
      });
      return;
    }
    const allocated = sumPaymentAllocation(expPayments, otherMfsIds);
    if (Math.abs(allocated - expTotalNum) > 0.01) {
      reportExpError({
        fieldId: 'exp-payments-section',
        message: t('allocationMismatch', lang),
        suggestion:
          lang === 'bn'
            ? 'নগদ, ব্যাংক, এমএফএস ও বকেয়ার যোগফল যেন মোট খরচের সমান হয়।'
            : 'Ensure the payment breakdown adds up to the Total Amount (use All Cash or All Pay Later if needed).',
      });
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
      note: cleanNote || undefined,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    onSaveExpense(record, !!editingExpId);
    setEditingExpId(null);
    setExpTotal('');
    setExpIsAdvanceRent(false);
    setExpPayments(emptyPaymentAllocation(mfsAccounts));
    setExpNote('');
    setExpError(null);
    setExpWarnings({ total: false, advMonths: false, payments: false, note: false });
  };

  const handleSettleExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleExpense) return;
    setSettleError(null);
    if (lang === 'bn' && settleWarning) {
      reportSettleError({
        fieldId: 'settle-amt',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'পরিমাণ শুধুমাত্র বাংলা সংখ্যায় (০-৯) লিখুন।',
      });
      return;
    }
    const amt = Number(settleAmt) || 0;
    if (amt <= 0) {
      reportSettleError({
        fieldId: 'settle-amt',
        message:
          lang === 'bn'
            ? 'পরিশোধের পরিমাণ ০-এর বেশি হতে হবে।'
            : 'Settlement amount must be greater than zero.',
        suggestion: lang === 'bn' ? '০-এর বেশি একটি বৈধ পরিমাণ লিখুন।' : 'Enter an amount greater than 0.',
      });
      return;
    }
    if (!settleDate) {
      reportSettleError({
        fieldId: 'settle-date',
        message: lang === 'bn' ? 'তারিখ নির্বাচন করুন।' : 'Please select a date.',
        suggestion: lang === 'bn' ? 'একটি বৈধ তারিখ বাছাই করুন।' : 'Pick a valid date.',
      });
      return;
    }
    const deficit = findSingleAccountDeficit(settleAccount, amt, settleAvailableBalances);
    if (deficit) {
      reportSettleError({
        fieldId: 'settle-account',
        message: formatDeficitSummary([deficit], mfsAccounts, lang),
        suggestion:
          lang === 'bn'
            ? 'পর্যাপ্ত ব্যালেন্স আছে এমন অ্যাকাউন্ট নির্বাচন করুন অথবা পরিমাণ কমান।'
            : 'Choose an account with sufficient balance or reduce the amount.',
      });
      return;
    }
    onAddSettlement({
      id: `set_${Date.now()}`,
      kind: 'expense',
      referenceId: settleExpense.id,
      date: settleDate,
      amount: round2(amt),
      accountId: settleAccount,
      note:
        lang === 'bn'
          ? `${getCategoryDisplayName(settleExpense.categoryId, settleExpense.categoryName)} পরিশোধ`
          : `Settlement for ${settleExpense.categoryName}`,
      createdAt: new Date().toISOString(),
    });
    setSettleExpense(null);
    setSettleAmt('');
    setSettleError(null);
    setSettleWarning(false);
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    setCatError(null);
    const cleanName = normalizeBanglaNFC(newCatName.trim());
    if (!cleanName) {
      reportCatError({
        fieldId: 'cat-new-name',
        message: lang === 'bn' ? 'নতুন খাতের নাম লিখুন।' : 'Please enter a category name.',
        suggestion:
          lang === 'bn'
            ? 'যেমন: যাতায়াত বা আপ্যায়ন লিখে যোগ বাটনে ক্লিক করুন।'
            : 'Type a category name such as Transport or Utilities before clicking Add.',
      });
      return;
    }
    if (lang === 'bn' && (catWarning || !isStrictBanglaTextValid(cleanName))) {
      reportCatError({
        fieldId: 'cat-new-name',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'বাংলা মোডে খাতের নাম বাংলায় লিখুন।',
      });
      return;
    }
    const id = `cat_${Date.now()}`;
    onSaveExpenseCategories([
      ...ledger.profile.expenseCategories,
      { id, name: cleanName, nameBn: cleanName, isRecurring: true },
    ]);
    setNewCatName('');
    setCatWarning(false);
    setCatError(null);
  };

  const handleDeleteCategory = (id: string) => {
    onSaveExpenseCategories(ledger.profile.expenseCategories.filter((c) => c.id !== id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--text-muted)]">
            {formatMonthLabel(selectedMonth, lang)} ·{' '}
            {lang === 'bn'
              ? 'স্থায়ী ও পরিচালন ব্যয় সংরক্ষণ এবং বকেয়া পরিশোধ'
              : 'Record recurring fixed costs, advance rent, and settle unpaid expenses'}
          </p>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">{t('fixedExpenses', lang)}</h2>
          <PageHeaderBrush />
        </div>

        <button
          type="button"
          onClick={() => onNavigate('cash')}
          className="min-h-[42px] px-4 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 hover:border-[var(--accent)] cursor-pointer self-start sm:self-auto"
        >
          <Wallet className="w-4 h-4 text-[var(--accent-ink)]" />
          <span>{lang === 'bn' ? 'নগদ ও ব্যাংক ব্যালেন্স দেখুন' : 'Back to Cash Balance'}</span>
        </button>
      </div>

      {/* Expense Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-amber-200/80 bg-[var(--bg-surface)] p-4">
          <div className="text-xs text-[var(--text-muted)]">
            {lang === 'bn' ? 'মাসিক স্বীকৃত পরিচালন ব্যয়' : 'Recognized Operating Expenses'}
          </div>
          <div className="mt-1 text-xl font-bold font-mono-num text-amber-800">
            {formatBDT(monthSnapshot.recognizedOperatingExpenses, lang)}
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs text-[var(--text-muted)]">
            {lang === 'bn' ? 'এই মাসে পরিশোধিত খরচ' : 'Expense Cash Outflows This Month'}
          </div>
          <div className="mt-1 text-xl font-bold font-mono-num text-[var(--text-primary)]">
            {formatBDT(cashOutflowForExpenses, lang)}
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs text-[var(--text-muted)]">
            {lang === 'bn' ? 'অপরিশোধিত ব্যয় (বকেয়া)' : 'Unpaid Expenses'}
          </div>
          <div className="mt-1 text-xl font-bold font-mono-num text-amber-700">
            {formatBDT(monthSnapshot.unpaidExpensesTotal, lang)}
          </div>
          {monthSnapshot.prepaidRentCarriedForward > 0 && (
            <div className="mt-1 text-[11px] font-medium text-[var(--accent-ink)]">
              {t('prepaidRentCarried', lang)}: {formatBDT(monthSnapshot.prepaidRentCarriedForward, lang)}
            </div>
          )}
        </div>
      </div>

      {/* Monthly Fixed Costs / Operating Expenses Form */}
      <form
        id="monthly-expenses-section"
        noValidate
        onSubmit={handleExpenseSubmit}
        className="rounded-2xl border border-amber-300/80 bg-[var(--bg-surface)] overflow-hidden space-y-0"
      >
        <div className="px-5 py-3.5 bg-amber-50/80 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-amber-950">
            {editingExpId
              ? lang === 'bn' ? 'ব্যয় সম্পাদনা' : 'Edit Operating Expense'
              : lang === 'bn' ? 'মাসিক স্থায়ী / পরিচালন ব্যয় যোগ করুন' : 'Record Monthly Fixed Cost / Expense'}
          </h3>
          <button
            type="button"
            onClick={() => setShowCatModal(true)}
            className="min-h-[38px] px-3.5 py-1.5 rounded-lg border-2 border-amber-500/70 bg-white hover:bg-amber-50 text-amber-950 text-xs font-bold shadow-xs cursor-pointer transition-colors"
          >
            {lang === 'bn' ? 'খাত পরিচালনা' : 'Manage Categories'}
          </button>
        </div>

        <div className="p-5 space-y-4">
          {recurringSuggestions.length > 0 && (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 p-3 space-y-2">
              <div className="text-xs font-semibold text-[var(--text-secondary)]">
                {lang === 'bn'
                  ? 'পূর্ববর্তী মাসের নিয়মিত খরচ (এক ক্লিকে পূরণ করুন):'
                  : 'Recurring from last month (click to prefill):'}
              </div>
              <div className="flex flex-wrap gap-2">
                {recurringSuggestions.map((prev) => (
                  <button
                    key={prev.id}
                    type="button"
                    onClick={() => {
                      setExpCatId(prev.categoryId);
                      setExpTotal(String(prev.totalAmount));
                      setExpNote(prev.note ? localizeLedgerText(prev.note, lang, 'note') : '');
                      if (expError) setExpError(null);
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border-2 border-amber-300 bg-white text-xs font-bold hover:border-[var(--accent)] shadow-xs cursor-pointer transition-colors"
                  >
                    + {getCategoryDisplayName(prev.categoryId, prev.categoryName)} ({formatBDT(prev.totalAmount, lang)})
                  </button>
                ))}
              </div>
            </div>
          )}

          <FormErrorBanner error={expError} lang={lang} />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="exp-cat" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {lang === 'bn' ? 'খরচের খাত' : 'Category'}
              </label>
              <select
                id="exp-cat"
                value={expCatId}
                onChange={(e) => {
                  setExpCatId(e.target.value);
                  if (expError) setExpError(null);
                }}
                className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('exp-cat', expError?.fieldId)}`}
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
                openCalendarOnClick
                lang={lang}
                value={expDate}
                onChange={(val) => {
                  setExpDate(val);
                  if (expError) setExpError(null);
                }}
                className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num ${fieldHighlightClass('exp-date', expError?.fieldId)}`}
              />
            </div>
            <div>
              <label htmlFor="exp-total" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {lang === 'bn' ? 'মোট পরিমাণ *' : 'Total Amount *'}
              </label>
              <LocalizedNumberInput
                id="exp-total"
                min="0.01"
                step="any"
                required
                value={expTotal}
                onChangeValue={(val) => {
                  setExpTotal(val);
                  if (expError) setExpError(null);
                }}
                lang={lang}
                onWarningChange={(w) => setExpWarnings((p) => ({ ...p, total: w }))}
                className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num ${fieldHighlightClass('exp-total', expError?.fieldId)}`}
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
                  <div className="w-24">
                    <LocalizedNumberInput
                      id="exp-advance-months"
                      min="2"
                      max="24"
                      value={expAdvanceMonths}
                      onChangeValue={setExpAdvanceMonths}
                      lang={lang}
                      onWarningChange={(w) => setExpWarnings((p) => ({ ...p, advMonths: w }))}
                      className="w-full min-h-[36px] px-2 rounded-lg border border-[var(--border-hairline)] font-mono-num"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <PaymentAllocationInputs
            id="exp-payments-section"
            className={
              expError?.fieldId === 'exp-payments-section'
                ? 'border-red-500 ring-2 ring-red-500/30'
                : ''
            }
            totalAmount={expTotalNum}
            value={expPayments}
            onChange={(next) => {
              setExpPayments(next);
              if (expError) setExpError(null);
            }}
            mfsAccounts={mfsAccounts}
            cashLabel={t('cashPaid', lang)}
            bankLabel={t('bankPaid', lang)}
            bkashLabel={t('bkashPaid', lang)}
            creditLabel={lang === 'bn' ? 'বকেয়া খরচ' : 'Pay Later / Outstanding'}
            allCreditLabel={t('allPayLater', lang)}
            putBalanceCreditLabel={t('putBalancePayLater', lang)}
            paidVerb={lang === 'bn' ? 'প্রদান' : 'Paid'}
            lang={lang}
            availableBalances={expAvailableBalances}
            onWarningChange={(w) => setExpWarnings((p) => ({ ...p, payments: w }))}
          />

          <BanglaTextInput
            id="exp-note"
            value={expNote}
            onChangeValue={(val) => {
              setExpNote(val);
              if (expError) setExpError(null);
            }}
            lang={lang}
            domainHint="note"
            onWarningChange={(w) => setExpWarnings((p) => ({ ...p, note: w }))}
            placeholder={lang === 'bn' ? 'নোট (ঐচ্ছিক)' : 'Note (optional)'}
            className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('exp-note', expError?.fieldId)}`}
          />

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={hasExpBanglaWarning}
              className="min-h-[48px] px-6 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-bold shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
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
                  setExpError(null);
                }}
                className="min-h-[44px] px-4 rounded-lg border border-[var(--border-hairline)] text-sm cursor-pointer"
              >
                {t('cancel', lang)}
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Recognized Expenses & Unpaid Expenses Breakdown */}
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
                      <td className="py-2.5 px-4 font-mono-num">{formatDateDDMMYYYY(item.date, lang)}</td>
                      <td className="py-2.5 px-4 font-medium">
                        {getCategoryDisplayName(item.categoryId, item.categoryName)}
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
                              setSettleError(null);
                              setSettleWarning(false);
                            }}
                            className="mr-2 min-h-[40px] px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer transition-colors"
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
                                setExpNote(fullExp.note ? localizeLedgerText(fullExp.note, lang, 'note') : '');
                              }}
                              aria-label={`${lang === 'bn' ? 'ব্যয় সম্পাদনা' : 'Edit expense'} ${getCategoryDisplayName(item.categoryId, item.categoryName)}`}
                              className="p-1.5 text-[var(--text-secondary)] cursor-pointer"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDelete({
                                  kind: 'expense',
                                  id: fullExp.id,
                                  label: `${getCategoryDisplayName(item.categoryId, item.categoryName)} (${formatBDT(fullExp.totalAmount, lang)})`,
                                })
                              }
                              aria-label={`${lang === 'bn' ? 'ব্যয় মুছুন' : 'Delete expense'} ${getCategoryDisplayName(item.categoryId, item.categoryName)}`}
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
                const parentCatLabel = parentExp
                  ? getCategoryDisplayName(parentExp.categoryId, parentExp.categoryName)
                  : st.note
                  ? localizeLedgerText(st.note, lang, 'note')
                  : lang === 'bn' ? 'ব্যয় পরিশোধ' : 'Expense Settlement';
                const accLabel =
                  accountOptions.find((a) => a.id === st.accountId)?.label || st.accountId;
                return (
                  <div key={st.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <span className="font-medium text-[var(--text-primary)]">
                        {parentCatLabel}
                      </span>
                      <span className="text-[var(--text-muted)] ml-2">
                        {formatDateDDMMYYYY(st.date, lang)} · {accLabel}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <strong className="font-mono-num text-[var(--text-primary)]">
                        {formatBDT(st.amount, lang)}
                      </strong>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({
                            kind: 'settlement',
                            id: st.id,
                            label: `${parentCatLabel} (${formatBDT(st.amount, lang)})`,
                          })
                        }
                        aria-label={`${lang === 'bn' ? 'ব্যয় পরিশোধ মুছুন' : 'Delete expense settlement'} ${parentCatLabel}`}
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

      {/* Expense Category Manager Modal */}
      {showCatModal && (
        <DismissibleOverlay
          onClose={() => {
            setShowCatModal(false);
            setCatError(null);
          }}
          ariaLabel={lang === 'bn' ? 'ব্যয়ের খাত পরিচালনা' : 'Manage Expense Categories'}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {lang === 'bn' ? 'ব্যয়ের খাত পরিচালনা' : 'Manage Expense Categories'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowCatModal(false);
                  setCatError(null);
                }}
                aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                className="p-1 cursor-pointer"
              >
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
                    onClick={() =>
                      setPendingDelete({
                        kind: 'category',
                        id: c.id,
                        label: lang === 'bn' ? c.nameBn : c.name,
                      })
                    }
                    aria-label={`${lang === 'bn' ? 'মুছুন' : 'Remove'} ${lang === 'bn' ? c.nameBn : c.name}`}
                    className="p-1 text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
            <FormErrorBanner error={catError} lang={lang} />
            <form noValidate onSubmit={handleAddCategory} className="flex gap-2 items-start">
              <div className="flex-1 min-w-0">
                <BanglaTextInput
                  id="cat-new-name"
                  value={newCatName}
                  onChangeValue={(val) => {
                    setNewCatName(val);
                    if (catError) setCatError(null);
                  }}
                  lang={lang}
                  domainHint="business"
                  onWarningChange={setCatWarning}
                  placeholder={lang === 'bn' ? 'নতুন খাতের নাম' : 'New category name'}
                  className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('cat-new-name', catError?.fieldId)}`}
                />
              </div>
              <button
                type="submit"
                disabled={lang === 'bn' && catWarning}
                className="min-h-[42px] px-4 rounded-lg bg-[var(--accent)] text-white text-sm font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === 'bn' ? 'যোগ' : 'Add'}</span>
              </button>
            </form>
          </div>
        </DismissibleOverlay>
      )}

      {/* Settle Unpaid Expense Modal */}
      {settleExpense && (
        <DismissibleOverlay
          onClose={() => {
            setSettleExpense(null);
            setSettleError(null);
            setSettleWarning(false);
          }}
          ariaLabel={`${t('makePayment', lang)} · ${getCategoryDisplayName(settleExpense.categoryId, settleExpense.categoryName)}`}
        >
          <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {t('makePayment', lang)} · {getCategoryDisplayName(settleExpense.categoryId, settleExpense.categoryName)}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSettleExpense(null);
                  setSettleError(null);
                  setSettleWarning(false);
                }}
                aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <FormErrorBanner error={settleError} lang={lang} />
            <form noValidate onSubmit={handleSettleExpenseSubmit} className="space-y-3">
              <div>
                <label htmlFor="settle-amt" className="block text-xs font-medium mb-1">
                  {lang === 'bn' ? 'পরিমাণ' : 'Amount'} *
                </label>
                <LocalizedNumberInput
                  id="settle-amt"
                  min="0.01"
                  step="any"
                  required
                  value={settleAmt}
                  onChangeValue={(val) => {
                    setSettleAmt(val);
                    if (settleError) setSettleError(null);
                  }}
                  lang={lang}
                  onWarningChange={setSettleWarning}
                  className={`w-full min-h-[44px] px-3 rounded-lg border font-mono-num text-sm ${
                    settleDeficit ? 'border-red-400' : 'border-[var(--border-hairline)]'
                  } ${fieldHighlightClass('settle-amt', settleError?.fieldId)}`}
                />
              </div>
              <div>
                <label htmlFor="settle-account" className="block text-xs font-medium mb-1">
                  {lang === 'bn' ? 'অ্যাকাউন্ট' : 'Account'}
                </label>
                <select
                  id="settle-account"
                  value={settleAccount}
                  onChange={(e) => {
                    setSettleAccount(e.target.value);
                    if (settleError) setSettleError(null);
                  }}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('settle-account', settleError?.fieldId)}`}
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
                <label htmlFor="settle-date" className="block text-xs font-medium mb-1">{t('date', lang)}</label>
                <DateInput
                  id="settle-date"
                  required
                  openCalendarOnClick
                  lang={lang}
                  ariaLabel={t('date', lang)}
                  value={settleDate}
                  onChange={(nextIso) => {
                    setSettleDate(nextIso);
                    if (settleError) setSettleError(null);
                  }}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm ${fieldHighlightClass('settle-date', settleError?.fieldId)}`}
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
                disabled={lang === 'bn' && settleWarning}
                className="w-full min-h-[44px] rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {t('save', lang)}
              </button>
            </form>
          </div>
        </DismissibleOverlay>
      )}

      <ConfirmDeleteModal
        open={pendingDelete !== null}
        lang={lang}
        message={
          pendingDelete
            ? lang === 'bn'
              ? `আপনি কি "${pendingDelete.label}" মুছে ফেলতে চান? এই কাজটি বাতিল করা যাবে না।`
              : `Are you sure you want to delete "${pendingDelete.label}"? This action cannot be undone.`
            : ''
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          if (pendingDelete.kind === 'expense') onDeleteExpense(pendingDelete.id);
          else if (pendingDelete.kind === 'settlement') onDeleteSettlement(pendingDelete.id);
          else if (pendingDelete.kind === 'category') handleDeleteCategory(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </div>
  );
};
