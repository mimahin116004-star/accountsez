import React, { useId } from 'react';
import type { Language, MfsAccount, PaymentAllocation } from '../types/ledger';
import { round2, sumPaymentAllocation } from '../utils/accounting';
import { formatBDT } from '../utils/i18n';

interface Props {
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
}

export const PaymentAllocationInputs: React.FC<Props> = ({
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
}) => {
  const uid = useId();
  const otherMfs = mfsAccounts.filter((m) => m.enabled && m.id !== 'bkash');
  const otherMfsIds = otherMfs.map((m) => m.id);
  const allocated = sumPaymentAllocation(value, otherMfsIds);
  const diff = round2(totalAmount - allocated);
  const hasPartialAmount = allocated > 0.005 && Math.abs(diff) > 0.01;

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

  return (
    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-[var(--text-primary)]">
          {lang === 'bn' ? 'পেমেন্ট বিভাজন' : 'Payment Allocation'}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => fillRemainderTo('cash')}
            className="px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            {hasPartialAmount
              ? lang === 'bn' ? 'বাকি নগদে দিন' : 'Put Balance in Cash'
              : lang === 'bn' ? 'সম্পূর্ণ নগদ' : 'All Cash'}
          </button>
          <button
            type="button"
            onClick={() => fillRemainderTo('credit')}
            className="px-2.5 py-1 text-xs font-medium rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            {hasPartialAmount
              ? putBalanceCreditLabel || (lang === 'bn' ? 'বাকি অংশ বকেয়া' : 'Put Balance in Credit')
              : allCreditLabel || (lang === 'bn' ? 'সম্পূর্ণ বাকি' : 'All Credit')}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div>
          <label htmlFor={`${uid}-cash`} className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            {cashLabel}
          </label>
          <input
            id={`${uid}-cash`}
            type="number"
            min="0"
            step="any"
            value={value.cash || ''}
            placeholder="0"
            onChange={(e) => setNum('cash', e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
        </div>

        <div>
          <label htmlFor={`${uid}-bank`} className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            {bankLabel}
          </label>
          <input
            id={`${uid}-bank`}
            type="number"
            min="0"
            step="any"
            value={value.bank || ''}
            placeholder="0"
            onChange={(e) => setNum('bank', e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
        </div>

        <div>
          <label htmlFor={`${uid}-bkash`} className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            {bkashLabel}
          </label>
          <input
            id={`${uid}-bkash`}
            type="number"
            min="0"
            step="any"
            value={value.bkash || ''}
            placeholder="0"
            onChange={(e) => setNum('bkash', e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
        </div>

        {otherMfs.map((m) => (
          <div key={m.id}>
            <label htmlFor={`${uid}-mfs-${m.id}`} className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              {lang === 'bn' && m.nameBn ? `${m.nameBn} ${paidVerb}` : `${m.name} ${paidVerb}`}
            </label>
            <input
              id={`${uid}-mfs-${m.id}`}
              type="number"
              min="0"
              step="any"
              value={value.otherMfs?.[m.id] || ''}
              placeholder="0"
              onChange={(e) => setOtherMfs(m.id, e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>
        ))}

        <div>
          <label htmlFor={`${uid}-credit`} className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
            {creditLabel}
          </label>
          <input
            id={`${uid}-credit`}
            type="number"
            min="0"
            step="any"
            value={value.credit || ''}
            placeholder="0"
            onChange={(e) => setNum('credit', e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)] text-xs">
        <span className="text-[var(--text-secondary)]">
          {lang === 'bn' ? 'মোট বিভাজিত' : 'Allocated Total'}:{' '}
          <strong className="font-mono-num text-[var(--text-primary)]">{formatBDT(allocated, lang)}</strong>
          {' / '}
          <span className="font-mono-num">{formatBDT(totalAmount, lang)}</span>
        </span>
        {Math.abs(diff) <= 0.01 ? (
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
