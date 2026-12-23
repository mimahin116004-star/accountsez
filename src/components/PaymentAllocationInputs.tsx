import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Banknote, Clock } from 'lucide-react';
import type { Language, MfsAccount, PaymentAllocation } from '../types/ledger';
import {
  AccountBalances,
  findPaymentBalanceDeficits,
  getAccountBalance,
  round2,
  sumPaymentAllocation,
} from '../utils/accounting';
import { formatBDT, getAccountDisplayName } from '../utils/i18n';
import { LocalizedNumberInput } from './BanglaInputs';

interface Props {
  id?: string;
  className?: string;
  totalAmount: number;
  value: PaymentAllocation;
  onChange: (next: PaymentAllocation) => void;
  mfsAccounts: MfsAccount[];
  creditLabel: string;
  allCreditLabel?: string;
  putBalanceCreditLabel?: string;
  cashLabel: string;
  bankLabel: string;
  bkashLabel: string;
  paidVerb: string;
  lang: Language;
  availableBalances?: AccountBalances;
  onWarningChange?: (hasWarning: boolean) => void;
  optional?: boolean;
}

export const PaymentAllocationInputs: React.FC<Props> = ({
  id,
  className = '',
  totalAmount,
  value,
  onChange,
  mfsAccounts,
  creditLabel,
  allCreditLabel,
  putBalanceCreditLabel,
  cashLabel,
  bankLabel,
  bkashLabel,
  paidVerb,
  lang,
  availableBalances,
  onWarningChange,
  optional = false,
}) => {
  const uid = useId();
  const [fieldWarnings, setFieldWarnings] = useState<Record<string, boolean>>({});
  const onWarningChangeRef = useRef(onWarningChange);
  onWarningChangeRef.current = onWarningChange;
  const lastReportedWarningRef = useRef(false);

  const updateFieldWarning = (fieldKey: string, next: boolean) => {
    setFieldWarnings((prev) => {
      if (Boolean(prev[fieldKey]) === next) return prev;
      return { ...prev, [fieldKey]: next };
    });
  };

  const anyFieldWarning = Object.values(fieldWarnings).some(Boolean);
  useEffect(() => {
    if (lastReportedWarningRef.current !== anyFieldWarning) {
      lastReportedWarningRef.current = anyFieldWarning;
      onWarningChangeRef.current?.(anyFieldWarning);
    }
  }, [anyFieldWarning]);

  const otherMfs = mfsAccounts.filter((m) => m.enabled && m.id !== 'bkash');
  const otherMfsIds = otherMfs.map((m) => m.id);
  const allocated = sumPaymentAllocation(value, otherMfsIds);
  const diff = round2(totalAmount - allocated);
  const hasPartialAmount = allocated > 0.005 && Math.abs(diff) > 0.01;

  const deficits = useMemo(
    () =>
      availableBalances
        ? findPaymentBalanceDeficits(value, availableBalances, otherMfsIds)
        : [],
    [availableBalances, value, otherMfsIds]
  );

  const deficitByAccount = useMemo(() => {
    const map = new Map<string, (typeof deficits)[number]>();
    for (const d of deficits) {
      map.set(d.accountId, d);
    }
    return map;
  }, [deficits]);

  const setNum = (field: 'cash' | 'bank' | 'bkash' | 'credit', raw: string) => {
    const num = Math.max(0, Number(raw) || 0);
    onChange({ ...value, [field]: num });
  };

  const setOtherMfs = (id: string, raw: string) => {
    const num = Math.max(0, Number(raw) || 0);
    onChange({
      ...value,
      otherMfs: { ...value.otherMfs, [id]: num },
    });
  };

  const fillRemainderTo = (target: 'cash' | 'bank' | 'bkash' | 'credit' | string) => {
    if (totalAmount <= 0) return;
    if (diff === 0) {
      // Replace entire allocation to target
      const cleared: PaymentAllocation = {
        cash: 0,
        bank: 0,
        bkash: 0,
        otherMfs: Object.fromEntries(otherMfsIds.map((id) => [id, 0])),
        credit: 0,
      };
      if (target === 'cash' || target === 'bank' || target === 'bkash' || target === 'credit') {
        cleared[target] = round2(totalAmount);
      } else {
        cleared.otherMfs[target] = round2(totalAmount);
      }
      onChange(cleared);
      return;
    }
    const next = { ...value, otherMfs: { ...value.otherMfs } };
    if (target === 'cash' || target === 'bank' || target === 'bkash' || target === 'credit') {
      next[target] = round2(Math.max(0, (next[target] || 0) + diff));
    } else {
      next.otherMfs[target] = round2(Math.max(0, (next.otherMfs[target] || 0) + diff));
    }
    onChange(next);
  };

  const clearAllAllocation = () => {
    onChange({
      cash: 0,
      bank: 0,
      bkash: 0,
      otherMfs: Object.fromEntries(otherMfsIds.map((mId) => [mId, 0])),
      credit: 0,
    });
  };

  const renderBalanceHint = (accountId: string) => {
    if (!availableBalances) return null;
    const avail = round2(getAccountBalance(availableBalances, accountId));
    const deficit = deficitByAccount.get(accountId);
    return (
      <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px]">
        <span className="text-[var(--text-muted)]">
          {lang === 'bn' ? 'আছে' : 'Available'}:{' '}
          <strong className="font-mono-num text-[var(--text-secondary)]">
            {formatBDT(avail, lang)}
          </strong>
        </span>
        {deficit && (
          <span className="font-semibold text-red-700 font-mono-num">
            {lang === 'bn' ? 'ঘাটতি' : 'Deficit'}: {formatBDT(deficit.deficit, lang)}
          </span>
        )}
      </div>
    );
  };

  const inputClass = (accountId?: string) => {
    const hasDeficit = accountId ? deficitByAccount.has(accountId) : false;
    return `w-full min-h-[44px] px-3 rounded-lg border bg-[var(--bg-surface)] text-sm font-mono-num text-[var(--text-primary)] focus:outline-none focus:ring-2 ${
      hasDeficit
        ? 'border-red-400 focus:ring-red-500'
        : 'border-[var(--border-hairline)] focus:ring-[var(--accent)]'
    }`;
  };

  return (
    <div
      id={id}
      className={`rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 p-4 space-y-3 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-[var(--text-primary)]">
          {optional
            ? lang === 'bn'
              ? 'পেমেন্ট ও বকেয়া বিভাজন (ঐচ্ছিক)'
              : 'Payment & Payable (Optional for Factory)'
            : lang === 'bn'
            ? 'পেমেন্ট বিভাজন'
            : 'Payment Allocation'}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {optional && (
            <button
              type="button"
              data-testid="payment-optional-none-btn"
              onClick={clearAllAllocation}
              className={`min-h-[42px] px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg border-2 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                allocated <= 0.005
                  ? 'border-purple-600 bg-purple-100 text-purple-950 shadow-sm'
                  : 'border-purple-300 bg-white hover:bg-purple-50 text-purple-800'
              }`}
            >
              <span>
                {lang === 'bn' ? 'পেমেন্ট ও বাকি নেই' : 'No Payment / Payable'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => fillRemainderTo('cash')}
            className="min-h-[42px] px-4 py-2 text-xs sm:text-sm font-bold rounded-lg border-2 border-emerald-600/80 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 shadow-sm inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Banknote className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              {hasPartialAmount
                ? lang === 'bn' ? 'বাকি নগদে দিন' : 'Put Balance in Cash'
                : lang === 'bn' ? 'সম্পূর্ণ নগদ' : 'All Cash'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => fillRemainderTo('credit')}
            className="min-h-[42px] px-4 py-2 text-xs sm:text-sm font-bold rounded-lg border-2 border-amber-600/80 bg-amber-50 hover:bg-amber-100 text-amber-950 shadow-sm inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Clock className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              {hasPartialAmount
                ? putBalanceCreditLabel || (lang === 'bn' ? 'বাকি অংশ বকেয়া' : 'Put Balance in Credit')
                : allCreditLabel || (lang === 'bn' ? 'সম্পূর্ণ বাকি' : 'All Credit')}
            </span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div>
          <label htmlFor={`${uid}-cash`} className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            {cashLabel}
          </label>
          <LocalizedNumberInput
            id={`${uid}-cash`}
            lang={lang}
            min="0"
            step="any"
            value={value.cash || ''}
            placeholder="0"
            onChangeValue={(val) => setNum('cash', val)}
            onWarningChange={(w) => updateFieldWarning('cash', w)}
            className={inputClass('cash')}
          />
          {renderBalanceHint('cash')}
        </div>

        <div>
          <label htmlFor={`${uid}-bank`} className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            {bankLabel}
          </label>
          <LocalizedNumberInput
            id={`${uid}-bank`}
            lang={lang}
            min="0"
            step="any"
            value={value.bank || ''}
            placeholder="0"
            onChangeValue={(val) => setNum('bank', val)}
            onWarningChange={(w) => updateFieldWarning('bank', w)}
            className={inputClass('bank')}
          />
          {renderBalanceHint('bank')}
        </div>

        <div>
          <label htmlFor={`${uid}-bkash`} className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            {bkashLabel}
          </label>
          <LocalizedNumberInput
            id={`${uid}-bkash`}
            lang={lang}
            min="0"
            step="any"
            value={value.bkash || ''}
            placeholder="0"
            onChangeValue={(val) => setNum('bkash', val)}
            onWarningChange={(w) => updateFieldWarning('bkash', w)}
            className={inputClass('bkash')}
          />
          {renderBalanceHint('bkash')}
        </div>

        {otherMfs.map((m) => (
          <div key={m.id}>
            <label htmlFor={`${uid}-mfs-${m.id}`} className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              {lang === 'bn' && m.nameBn ? `${m.nameBn} ${paidVerb}` : `${m.name} ${paidVerb}`}
            </label>
            <LocalizedNumberInput
              id={`${uid}-mfs-${m.id}`}
              lang={lang}
              min="0"
              step="any"
              value={value.otherMfs?.[m.id] || ''}
              placeholder="0"
              onChangeValue={(val) => setOtherMfs(m.id, val)}
              onWarningChange={(w) => updateFieldWarning(`mfs-${m.id}`, w)}
              className={inputClass(m.id)}
            />
            {renderBalanceHint(m.id)}
          </div>
        ))}

        <div>
          <label htmlFor={`${uid}-credit`} className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            {creditLabel}
          </label>
          <LocalizedNumberInput
            id={`${uid}-credit`}
            lang={lang}
            min="0"
            step="any"
            value={value.credit || ''}
            placeholder="0"
            onChangeValue={(val) => setNum('credit', val)}
            onWarningChange={(w) => updateFieldWarning('credit', w)}
            className={inputClass()}
          />
        </div>
      </div>

      {deficits.length > 0 && (
        <div
          role="alert"
          data-testid="payment-deficit-alert"
          className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900 space-y-1.5"
        >
          <div className="flex items-center gap-1.5 font-bold text-red-800">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
            <span>
              {lang === 'bn'
                ? 'অ্যাকাউন্টে পর্যাপ্ত ব্যালেন্স নেই — পেমেন্ট সম্পন্ন করা যাবে না'
                : 'Insufficient balance — payment cannot be completed'}
            </span>
          </div>
          <ul className="space-y-1 pl-5 list-disc">
            {deficits.map((d) => {
              const label = getAccountDisplayName(d.accountId, mfsAccounts, lang);
              return (
                <li key={d.accountId}>
                  <span className="font-semibold">{label}:</span>{' '}
                  <span className="font-bold font-mono-num text-red-800">
                    {lang === 'bn' ? 'ঘাটতি পরিমাণ' : 'Deficit Amount'}: {formatBDT(d.deficit, lang)}
                  </span>{' '}
                  <span className="text-red-800/80 font-mono-num">
                    ({lang === 'bn' ? 'আছে' : 'Available'}: {formatBDT(d.available, lang)},{' '}
                    {lang === 'bn' ? 'প্রদান' : 'Paying'}: {formatBDT(d.paying, lang)})
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="text-[11px] text-red-800">
            {lang === 'bn'
              ? 'পর্যাপ্ত ব্যালেন্সের মধ্যে পেমেন্ট পরিমাণ সমন্বয় করুন অথবা বাকি অংশ বকেয়ায় রাখুন।'
              : 'Adjust the payment amounts to stay within available balances or put the remainder on credit.'}
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)] text-xs">
        <span className="text-[var(--text-secondary)]">
          {lang === 'bn' ? 'মোট বিভাজিত' : 'Allocated Total'}:{' '}
          <strong className="font-mono-num text-[var(--text-primary)]">{formatBDT(allocated, lang)}</strong>
          {' / '}
          <span className="font-mono-num">{formatBDT(totalAmount, lang)}</span>
        </span>
        {optional ? (
          diff < -0.01 ? (
            <span className="font-semibold text-red-700">
              {lang === 'bn' ? 'অতিরিক্ত' : 'Exceeds goods price by'}: {formatBDT(Math.abs(diff), lang)}
            </span>
          ) : allocated <= 0.005 ? (
            <span data-testid="payment-optional-status" className="font-medium text-purple-800">
              {lang === 'bn'
                ? 'ঐচ্ছিক — কোনো পেমেন্ট বা বকেয়া নেই (পণ্যের খরচ মজুদে যুক্ত হবে)'
                : 'Optional — No payment or payable (goods cost still counts in inventory)'}
            </span>
          ) : Math.abs(diff) <= 0.01 ? (
            <span className="font-medium text-emerald-700">
              {lang === 'bn' ? 'সঠিক মিল রয়েছে' : 'Matched'}
            </span>
          ) : (
            <span data-testid="payment-optional-status" className="font-medium text-[var(--text-secondary)]">
              {lang === 'bn'
                ? `আংশিক বিভাজন · বাকি ${formatBDT(diff, lang)}-এ কোনো বকেয়া নেই`
                : `Partial · Remaining ${formatBDT(diff, lang)} without payable`}
            </span>
          )
        ) : Math.abs(diff) <= 0.01 ? (
          <span className="font-medium text-emerald-700">
            {lang === 'bn' ? 'সঠিক মিল রয়েছে' : 'Matched'}
          </span>
        ) : (
          <span className="font-medium text-amber-700">
            {diff > 0
              ? `${lang === 'bn' ? 'আরও বাকি' : 'Remaining'}: ${formatBDT(diff, lang)}`
              : `${lang === 'bn' ? 'অতিরিক্ত' : 'Excess'}: ${formatBDT(Math.abs(diff), lang)}`}
          </span>
        )}
      </div>
    </div>
  );
};

