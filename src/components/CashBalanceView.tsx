import React, { useState } from 'react';
import { ArrowRightLeft, Scale, Trash2, X } from 'lucide-react';
import type {
  BalanceAdjustment,
  Language,
  LedgerData,
  ModuleId,
  OpeningBalanceEntry,
  TransferRecord,
} from '../types/ledger';
import {
  ComputedLedgerState,
  getAccountBalance,
  MonthSnapshot,
  round2,
  sumAllAccountBalances,
} from '../utils/accounting';
import {
  BANGLA_ONLY_WARNING,
  isStrictBanglaTextValid,
  normalizeBanglaNFC,
} from '../utils/banglaInput';
import { formatDateDDMMYYYY, formatMonthLabel, getDhakaToday } from '../utils/dateDhaka';
import { localizeLedgerText } from '../utils/bilingualEngine';
import { formatBDT, formatNumber, t } from '../utils/i18n';
import { BanglaTextInput, LocalizedNumberInput } from './BanglaInputs';
import { DateInput } from './DateInput';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { DismissibleOverlay } from './DismissibleOverlay';
import { FormErrorBanner } from './FormErrorBanner';
import {
  FormFieldError,
  fieldHighlightClass,
  scrollAndFocusField,
} from '../utils/formErrorHelper';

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
  onAddTransfer: (tr: TransferRecord) => void;
  onDeleteTransfer: (id: string) => void;
}

export const CashBalanceView: React.FC<Props> = ({
  ledger,
  monthSnapshot,
  selectedMonth,
  lang,
  onNavigate,
  onSaveOpeningBalances,
  onAddAdjustment,
  onDeleteAdjustment,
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
      label:
        lang === 'bn'
          ? m.nameBn || localizeLedgerText(m.name, 'bn', 'business')
          : localizeLedgerText(m.name, 'en', 'business'),
    })),
  ];

  // Opening balance edit state
  const [editingOpening, setEditingOpening] = useState(false);
  const [openDraft, setOpenDraft] = useState<OpeningBalanceEntry>(ledger.openingBalances);
  const [openWarnings, setOpenWarnings] = useState<Record<string, boolean>>({});
  const [openError, setOpenError] = useState<FormFieldError | null>(null);

  // Adjustment modal
  const [showAdjModal, setShowAdjModal] = useState(false);
  const [adjAccount, setAdjAccount] = useState('cash');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjDate, setAdjDate] = useState(getDhakaToday());
  const [adjReason, setAdjReason] = useState('');
  const [adjWarnings, setAdjWarnings] = useState({ amount: false, reason: false });
  const [adjError, setAdjError] = useState<FormFieldError | null>(null);

  // Transfer form
  const [trFrom, setTrFrom] = useState('cash');
  const [trTo, setTrTo] = useState('bank');
  const [trAmount, setTrAmount] = useState('');
  const [trDate, setTrDate] = useState(getDhakaToday());
  const [trNote, setTrNote] = useState('');
  const [trError, setTrError] = useState<FormFieldError | null>(null);
  const [trAmountWarning, setTrAmountWarning] = useState(false);

  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'transfer' | 'adjustment';
    id: string;
    label: string;
  } | null>(null);

  const hasOpenBanglaWarning = lang === 'bn' && Object.values(openWarnings).some(Boolean);
  const hasAdjBanglaWarning = lang === 'bn' && (adjWarnings.amount || adjWarnings.reason);

  const reportOpenError = (err: FormFieldError) => {
    setOpenError(err);
    scrollAndFocusField(err.fieldId);
  };

  const reportAdjError = (err: FormFieldError) => {
    setAdjError(err);
    scrollAndFocusField(err.fieldId);
  };

  const reportTrError = (err: FormFieldError) => {
    setTrError(err);
    scrollAndFocusField(err.fieldId);
  };

  const handleSaveOpeningSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setOpenError(null);
    if (hasOpenBanglaWarning) {
      const warnKey = Object.keys(openWarnings).find((k) => openWarnings[k]);
      const fieldId =
        warnKey === 'cashNote'
          ? 'open-cash-note'
          : warnKey === 'cash'
          ? 'open-cash'
          : warnKey === 'bank'
          ? 'open-bank'
          : warnKey === 'bkash'
          ? 'open-bkash'
          : warnKey
          ? `open-mfs-${warnKey}`
          : 'open-cash';
      reportOpenError({
        fieldId,
        message: BANGLA_ONLY_WARNING,
        suggestion: 'বাংলা মোডে অনুগ্রহ করে বাংলা সংখ্যা ও অক্ষর ব্যবহার করুন।',
      });
      return;
    }
    const cleanCashNote = normalizeBanglaNFC((openDraft.cashNote || '').trim());
    if (lang === 'bn' && cleanCashNote && !isStrictBanglaTextValid(cleanCashNote)) {
      reportOpenError({
        fieldId: 'open-cash-note',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'নগদ নোটের ঘরে বাংলায় লিখুন অথবা খালি রাখুন।',
      });
      return;
    }
    onSaveOpeningBalances({
      ...openDraft,
      cashNote: cleanCashNote || undefined,
      monthKey: ledger.profile.initialMonthKey,
    });
    setEditingOpening(false);
  };

  const handleSaveAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    setAdjError(null);
    if (lang === 'bn' && adjWarnings.amount) {
      reportAdjError({
        fieldId: 'adj-amount',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'সমন্বয়ের পরিমাণ বাংলা সংখ্যায় (০-৯) লিখুন।',
      });
      return;
    }
    if (lang === 'bn' && adjWarnings.reason) {
      reportAdjError({
        fieldId: 'adj-reason',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'সমন্বয়ের কারণ বাংলায় লিখুন।',
      });
      return;
    }
    const num = Number(adjAmount);
    const cleanReason = normalizeBanglaNFC(adjReason.trim());
    if (!Number.isFinite(num) || num === 0) {
      reportAdjError({
        fieldId: 'adj-amount',
        message:
          lang === 'bn'
            ? 'সমন্বয়ের জন্য ০ বাদে সঠিক পরিমাণ লিখুন।'
            : 'Enter a valid non-zero adjustment amount.',
        suggestion:
          lang === 'bn'
            ? 'ব্যালেন্স বাড়াতে ধনাত্মক (+) বা কমাতে ঋণাত্মক (-) সংখ্যা লিখুন।'
            : 'Enter a positive (+) amount to add or negative (-) amount to deduct.',
      });
      return;
    }
    if (!adjDate) {
      reportAdjError({
        fieldId: 'adj-date',
        message: lang === 'bn' ? 'সমন্বয়ের তারিখ নির্বাচন করুন।' : 'Please select an adjustment date.',
        suggestion: lang === 'bn' ? 'তারিখের ঘরে ক্লিক করে একটি বৈধ তারিখ দিন।' : 'Pick a valid date.',
      });
      return;
    }
    if (!cleanReason) {
      reportAdjError({
        fieldId: 'adj-reason',
        message: lang === 'bn' ? 'সমন্বয়ের কারণ লিখুন।' : 'Reason for adjustment is required.',
        suggestion:
          lang === 'bn'
            ? 'কেন ব্যালেন্স সমন্বয় করছেন তা সংক্ষেপে লিখুন।'
            : 'Enter a short explanation for why this balance is being adjusted.',
      });
      return;
    }
    if (lang === 'bn' && !isStrictBanglaTextValid(cleanReason)) {
      reportAdjError({
        fieldId: 'adj-reason',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'বাংলা মোডে সমন্বয়ের কারণ বাংলায় লিখুন।',
      });
      return;
    }
    onAddAdjustment({
      id: `adj_${Date.now()}`,
      account: adjAccount,
      date: adjDate,
      amount: round2(num),
      reason: cleanReason,
      createdAt: new Date().toISOString(),
    });
    setAdjAmount('');
    setAdjReason('');
    setAdjWarnings({ amount: false, reason: false });
    setAdjError(null);
    setShowAdjModal(false);
  };

  const handleTransferSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTrError(null);
    if (lang === 'bn' && trAmountWarning) {
      reportTrError({
        fieldId: 'tr-amount',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'ট্রান্সফারের পরিমাণ বাংলা সংখ্যায় (০-৯) লিখুন।',
      });
      return;
    }
    const amt = Number(trAmount) || 0;
    if (trFrom === trTo) {
      reportTrError({
        fieldId: 'tr-to',
        message:
          lang === 'bn'
            ? 'উৎস এবং গন্তব্য অ্যাকাউন্ট ভিন্ন হতে হবে।'
            : 'Source and destination accounts must differ.',
        suggestion:
          lang === 'bn'
            ? 'অর্থ স্থানান্তরের জন্য গন্তব্য অ্যাকাউন্ট হিসেবে অন্য একটি অ্যাকাউন্ট নির্বাচন করুন।'
            : 'Select a different destination account for the transfer.',
      });
      return;
    }
    if (amt <= 0) {
      reportTrError({
        fieldId: 'tr-amount',
        message: lang === 'bn' ? 'সঠিক পরিমাণ লিখুন।' : 'Enter a valid transfer amount.',
        suggestion:
          lang === 'bn'
            ? '০-এর বেশি একটি বৈধ পরিমাণ লিখুন।'
            : 'Enter a transfer amount greater than 0.',
      });
      return;
    }
    if (!trDate) {
      reportTrError({
        fieldId: 'tr-date',
        message: lang === 'bn' ? 'ট্রান্সফারের তারিখ দিন।' : 'Please select a transfer date.',
        suggestion: lang === 'bn' ? 'একটি বৈধ তারিখ নির্বাচন করুন।' : 'Pick a valid date.',
      });
      return;
    }
    onAddTransfer({
      id: `tr_${Date.now()}`,
      fromAccount: trFrom,
      toAccount: trTo,
      amount: round2(amt),
      date: trDate,
      note: normalizeBanglaNFC(trNote.trim()) || undefined,
      createdAt: new Date().toISOString(),
    });
    setTrAmount('');
    setTrNote('');
    setTrAmountWarning(false);
    setTrError(null);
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

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => {
              setOpenDraft({
                ...ledger.openingBalances,
                cashNote: ledger.openingBalances.cashNote
                  ? localizeLedgerText(ledger.openingBalances.cashNote, lang, 'note')
                  : undefined,
              });
              setEditingOpening(true);
            }}
            className="min-h-[46px] px-4 py-2.5 rounded-xl border-2 border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)] text-sm font-bold shadow-sm hover:brightness-95 cursor-pointer transition-all"
          >
            {lang === 'bn' ? 'প্রারম্ভিক ব্যালেন্স সম্পাদনা' : 'Edit Opening Balances'}
          </button>
          <button
            type="button"
            onClick={() => setShowAdjModal(true)}
            className="min-h-[46px] px-4 py-2.5 rounded-xl border-2 border-slate-300 bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm font-bold shadow-sm inline-flex items-center gap-2 hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)] cursor-pointer transition-all"
          >
            <Scale className="w-4 h-4 text-[var(--accent-ink)]" />
            <span>{lang === 'bn' ? 'ব্যালেন্স সমন্বয়' : 'Record Adjustment'}</span>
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
                  setOpenDraft({
                    ...ledger.openingBalances,
                    cashNote: ledger.openingBalances.cashNote
                      ? localizeLedgerText(ledger.openingBalances.cashNote, lang, 'note')
                      : undefined,
                  });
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
                () => onNavigate('fixed-expenses')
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
            {formatNumber(1, lang)}. {t('accrualNetProfit', lang)}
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
              ? `বিক্রয় (${formatBDT(monthSnapshot.totalSales, lang)}) − বিক্রীত পণ্যের ব্যয় (${formatBDT(monthSnapshot.totalCOGS, lang)}) − পরিচালন ব্যয় (${formatBDT(monthSnapshot.recognizedOperatingExpenses, lang)})`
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
            {formatNumber(2, lang)}. {t('cashOperatingSurplus', lang)}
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

      {/* Transfer Between Accounts (Cool Sky/Indigo Palette) + Adjustments */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-6">
          <form
            id="account-transfers-section"
            noValidate
            onSubmit={handleTransferSubmit}
            className="rounded-2xl border border-sky-300/80 bg-[var(--bg-surface)] overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-sky-50/85 border-b border-sky-200/80 flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-sky-700" />
              <h3 className="text-base font-bold text-sky-950">{t('transfers', lang)}</h3>
            </div>
            <div className="p-5 space-y-4">
            <FormErrorBanner error={trError} lang={lang} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="tr-from" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {lang === 'bn' ? 'কোন অ্যাকাউন্ট থেকে' : 'From Account'}
                </label>
                <select
                  id="tr-from"
                  value={trFrom}
                  onChange={(e) => {
                    setTrFrom(e.target.value);
                    if (trError) setTrError(null);
                  }}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('tr-from', trError?.fieldId)}`}
                >
                  {accountOptions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="tr-to" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {lang === 'bn' ? 'কোন অ্যাকাউন্টে' : 'To Account'}
                </label>
                <select
                  id="tr-to"
                  value={trTo}
                  onChange={(e) => {
                    setTrTo(e.target.value);
                    if (trError) setTrError(null);
                  }}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('tr-to', trError?.fieldId)}`}
                >
                  {accountOptions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="tr-amount" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {lang === 'bn' ? 'পরিমাণ' : 'Amount'}
                </label>
                <LocalizedNumberInput
                  id="tr-amount"
                  min="0.01"
                  step="any"
                  required
                  value={trAmount}
                  onChangeValue={(val) => {
                    setTrAmount(val);
                    if (trError) setTrError(null);
                  }}
                  lang={lang}
                  onWarningChange={setTrAmountWarning}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num ${fieldHighlightClass('tr-amount', trError?.fieldId)}`}
                />
              </div>
              <div>
                <label htmlFor="tr-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('date', lang)}
                </label>
                <DateInput
                  id="tr-date"
                  required
                  openCalendarOnClick
                  lang={lang}
                  ariaLabel={t('date', lang)}
                  value={trDate}
                  onChange={(val) => {
                    setTrDate(val);
                    if (trError) setTrError(null);
                  }}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num ${fieldHighlightClass('tr-date', trError?.fieldId)}`}
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={lang === 'bn' && trAmountWarning}
              className="min-h-[48px] px-6 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {lang === 'bn' ? 'ট্রান্সফার সম্পন্ন করুন' : 'Record Transfer'}
            </button>

            {monthSnapshot.transfers.length > 0 && (
              <div className="pt-3 border-t border-sky-200/70 space-y-1.5 text-xs">
                {monthSnapshot.transfers.map((tr) => (
                  <div key={tr.id} className="flex items-center justify-between gap-2 py-1">
                    <span>
                      {formatDateDDMMYYYY(tr.date, lang)} · {accountOptions.find((a) => a.id === tr.fromAccount)?.label} →{' '}
                      {accountOptions.find((a) => a.id === tr.toAccount)?.label}
                    </span>
                    <div className="flex items-center gap-2">
                      <strong className="font-mono-num">{formatBDT(tr.amount, lang)}</strong>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({
                            kind: 'transfer',
                            id: tr.id,
                            label: `${accountOptions.find((a) => a.id === tr.fromAccount)?.label} → ${accountOptions.find((a) => a.id === tr.toAccount)?.label} (${formatBDT(tr.amount, lang)})`,
                          })
                        }
                        aria-label={`${lang === 'bn' ? 'ট্রান্সফার মুছুন' : 'Delete transfer'} ${formatBDT(tr.amount, lang)}`}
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
        </div>

        {/* Recorded Balance Adjustments list (deletable) */}
        <div className="xl:col-span-6">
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
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg border-2 border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)] text-xs font-bold shadow-xs hover:brightness-95 cursor-pointer transition-all"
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
                          {localizeLedgerText(adj.reason, lang, 'note')}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {formatDateDDMMYYYY(adj.date, lang)} · {accLabel}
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
                          onClick={() =>
                            setPendingDelete({
                              kind: 'adjustment',
                              id: adj.id,
                              label: `${localizeLedgerText(adj.reason, lang, 'note')} (${formatBDT(adj.amount, lang)})`,
                            })
                          }
                          aria-label={`${lang === 'bn' ? 'সমন্বয় মুছুন' : 'Delete adjustment'} ${localizeLedgerText(adj.reason, lang, 'note')}`}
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

      {/* Opening Balance Modal (Initial Month Only) */}
      {editingOpening && (
        <DismissibleOverlay
          onClose={() => setEditingOpening(false)}
          ariaLabel={t('openingBalances', lang)}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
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
            <FormErrorBanner error={openError} lang={lang} />
            <form noValidate onSubmit={handleSaveOpeningSubmit} className="space-y-3">
              <div>
                <label htmlFor="open-cash" className="block text-xs font-medium mb-1">{t('cash', lang)}</label>
                <LocalizedNumberInput
                  id="open-cash"
                  min="0"
                  step="any"
                  value={openDraft.cash || ''}
                  onChangeValue={(val) => {
                    setOpenDraft({ ...openDraft, cash: Number(val) || 0 });
                    if (openError) setOpenError(null);
                  }}
                  lang={lang}
                  onWarningChange={(w) => setOpenWarnings((p) => ({ ...p, cash: w }))}
                  className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm ${fieldHighlightClass('open-cash', openError?.fieldId)}`}
                />
                <div className="mt-1.5">
                  <BanglaTextInput
                    id="open-cash-note"
                    value={openDraft.cashNote || ''}
                    onChangeValue={(val) => {
                      setOpenDraft({ ...openDraft, cashNote: val });
                      if (openError) setOpenError(null);
                    }}
                    lang={lang}
                    domainHint="note"
                    onWarningChange={(w) => setOpenWarnings((p) => ({ ...p, cashNote: w }))}
                    placeholder={lang === 'bn' ? 'উৎস / নোট (ঐচ্ছিক)' : 'Source / note (optional)'}
                    className={`w-full min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs ${fieldHighlightClass('open-cash-note', openError?.fieldId)}`}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="open-bank" className="block text-xs font-medium mb-1">{t('bank', lang)}</label>
                <LocalizedNumberInput
                  id="open-bank"
                  min="0"
                  step="any"
                  value={openDraft.bank || ''}
                  onChangeValue={(val) => {
                    setOpenDraft({ ...openDraft, bank: Number(val) || 0 });
                    if (openError) setOpenError(null);
                  }}
                  lang={lang}
                  onWarningChange={(w) => setOpenWarnings((p) => ({ ...p, bank: w }))}
                  className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm ${fieldHighlightClass('open-bank', openError?.fieldId)}`}
                />
              </div>
              <div>
                <label htmlFor="open-bkash" className="block text-xs font-medium mb-1">{t('bkash', lang)}</label>
                <LocalizedNumberInput
                  id="open-bkash"
                  min="0"
                  step="any"
                  value={openDraft.bkash || ''}
                  onChangeValue={(val) => {
                    setOpenDraft({ ...openDraft, bkash: Number(val) || 0 });
                    if (openError) setOpenError(null);
                  }}
                  lang={lang}
                  onWarningChange={(w) => setOpenWarnings((p) => ({ ...p, bkash: w }))}
                  className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm ${fieldHighlightClass('open-bkash', openError?.fieldId)}`}
                />
              </div>
              {enabledOtherMfs.map((m) => (
                <div key={m.id}>
                  <label htmlFor={`open-mfs-${m.id}`} className="block text-xs font-medium mb-1">
                    {lang === 'bn' && m.nameBn ? m.nameBn : m.name}
                  </label>
                  <LocalizedNumberInput
                    id={`open-mfs-${m.id}`}
                    min="0"
                    step="any"
                    value={openDraft.otherMfs?.[m.id]?.amount || ''}
                    onChangeValue={(val) => {
                      setOpenDraft({
                        ...openDraft,
                        otherMfs: {
                          ...openDraft.otherMfs,
                          [m.id]: { amount: Number(val) || 0 },
                        },
                      });
                      if (openError) setOpenError(null);
                    }}
                    lang={lang}
                    onWarningChange={(w) => setOpenWarnings((p) => ({ ...p, [m.id]: w }))}
                    className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm ${fieldHighlightClass(`open-mfs-${m.id}`, openError?.fieldId)}`}
                  />
                </div>
              ))}
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="submit"
                  disabled={hasOpenBanglaWarning}
                  className="flex-1 min-h-[44px] rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
                  {lang === 'bn' ? `সব ${formatNumber(0, lang)}-তে রিসেট করুন` : 'Clear / Reset'}
                </button>
              </div>
            </form>
          </div>
        </DismissibleOverlay>
      )}

      {/* Documented Balance Adjustment Modal */}
      {showAdjModal && (
        <DismissibleOverlay
          onClose={() => {
            setShowAdjModal(false);
            setAdjError(null);
          }}
          ariaLabel={t('balanceAdjustments', lang)}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{t('balanceAdjustments', lang)}</h3>
              <button
                type="button"
                onClick={() => {
                  setShowAdjModal(false);
                  setAdjError(null);
                }}
                aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <FormErrorBanner error={adjError} lang={lang} />
            <form noValidate onSubmit={handleSaveAdjustment} className="space-y-3">
              <select
                id="adj-account"
                value={adjAccount}
                onChange={(e) => {
                  setAdjAccount(e.target.value);
                  if (adjError) setAdjError(null);
                }}
                className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('adj-account', adjError?.fieldId)}`}
              >
                {accountOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
              <LocalizedNumberInput
                id="adj-amount"
                step="any"
                required
                value={adjAmount}
                onChangeValue={(val) => {
                  setAdjAmount(val);
                  if (adjError) setAdjError(null);
                }}
                lang={lang}
                onWarningChange={(w) => setAdjWarnings((p) => ({ ...p, amount: w }))}
                placeholder={lang === 'bn' ? 'সমন্বয় পরিমাণ (+ বা -)' : 'Amount (+ to add, - to deduct)'}
                className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num ${fieldHighlightClass('adj-amount', adjError?.fieldId)}`}
              />
              <DateInput
                id="adj-date"
                required
                openCalendarOnClick
                lang={lang}
                ariaLabel={t('date', lang)}
                value={adjDate}
                onChange={(val) => {
                  setAdjDate(val);
                  if (adjError) setAdjError(null);
                }}
                className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num ${fieldHighlightClass('adj-date', adjError?.fieldId)}`}
              />
              <BanglaTextInput
                id="adj-reason"
                required
                value={adjReason}
                onChangeValue={(val) => {
                  setAdjReason(val);
                  if (adjError) setAdjError(null);
                }}
                lang={lang}
                domainHint="note"
                onWarningChange={(w) => setAdjWarnings((p) => ({ ...p, reason: w }))}
                placeholder={lang === 'bn' ? 'সমন্বয়ের কারণ লিখুন *' : 'Reason for adjustment *'}
                className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('adj-reason', adjError?.fieldId)}`}
              />
              <button
                type="submit"
                disabled={hasAdjBanglaWarning}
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
          if (pendingDelete.kind === 'transfer') onDeleteTransfer(pendingDelete.id);
          else if (pendingDelete.kind === 'adjustment') onDeleteAdjustment(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </div>
  );
};
