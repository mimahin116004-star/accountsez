import React, { useMemo } from 'react';
import { Building2, Phone, User, X } from 'lucide-react';
import type { Language, LedgerData } from '../types/ledger';
import { buildPartyProfileSummary, ComputedLedgerState } from '../utils/accounting';
import { toBanglaDigits } from '../utils/banglaInput';
import { localizeLedgerText } from '../utils/bilingualEngine';
import { formatDateDDMMYYYY } from '../utils/dateDhaka';
import { formatBDT, formatNumber, t } from '../utils/i18n';
import { getUnitDisplayLabel } from '../utils/units';
import { CardBrushAccents } from './BrandDecoration';

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  role: 'customer' | 'supplier';
  partyName: string;
  lang: Language;
  onClose: () => void;
}

export const PartyProfileModal: React.FC<Props> = ({
  ledger,
  ledgerState,
  role,
  partyName,
  lang,
  onClose,
}) => {
  const profile = useMemo(
    () => buildPartyProfileSummary(ledger, ledgerState, role, partyName),
    [ledger, ledgerState, role, partyName]
  );

  const kindLabel = (kind: 'purchase' | 'sale' | 'payable' | 'receivable') => {
    if (kind === 'purchase') return lang === 'bn' ? 'ক্রয়' : 'Purchase';
    if (kind === 'sale') return lang === 'bn' ? 'বিক্রয়' : 'Sale';
    if (kind === 'payable') return lang === 'bn' ? 'দেনা' : 'Payable';
    return lang === 'bn' ? 'পাওনা' : 'Receivable';
  };

  const kindColor = (kind: 'purchase' | 'sale' | 'payable' | 'receivable') => {
    if (kind === 'purchase') return 'text-sky-700';
    if (kind === 'sale') return 'text-emerald-700';
    if (kind === 'payable') return 'text-amber-700';
    return 'text-indigo-700';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'bn' ? `${profile.name} প্রোফাইল` : `${profile.name} profile`}
    >
      <div className="w-full max-w-2xl rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="relative overflow-hidden px-5 py-4 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60 flex items-start justify-between gap-3">
          <CardBrushAccents corners="tr" tone="subtle" />
          <div className="relative z-10 flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--accent-ink)]">
                {role === 'supplier'
                  ? lang === 'bn' ? 'সরবরাহকারী প্রোফাইল' : 'Supplier Profile'
                  : lang === 'bn' ? 'ক্রেতা প্রোফাইল' : 'Customer Profile'}
              </p>
              <h3 className="text-lg font-bold text-[var(--text-primary)] truncate">
                {localizeLedgerText(profile.name, lang, 'person')}
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
                {profile.entityName && (
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    <span>{localizeLedgerText(profile.entityName, lang, 'business')}</span>
                  </span>
                )}
                {profile.phone ? (
                  <a
                    href={`tel:${profile.phone.replace(/\s+/g, '')}`}
                    className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-ink)] hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? toBanglaDigits(profile.phone) : profile.phone}</span>
                  </a>
                ) : (
                  <span className="text-[var(--text-muted)]">
                    {lang === 'bn' ? 'ফোন নম্বর সংরক্ষিত নেই' : 'No phone number recorded'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'bn' ? 'প্রোফাইল বন্ধ করুন' : 'Close profile'}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs">
          <div className="rounded-xl border border-[var(--border-hairline)] p-3">
            <div className="text-[var(--text-muted)]">
              {lang === 'bn' ? 'মোট বিক্রয়' : 'Total Sales'}
            </div>
            <div className="mt-1 text-sm font-bold font-mono-num text-[var(--text-primary)]">
              {formatBDT(profile.totalSales, lang)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-hairline)] p-3">
            <div className="text-[var(--text-muted)]">
              {lang === 'bn' ? 'মোট ক্রয়' : 'Total Purchases'}
            </div>
            <div className="mt-1 text-sm font-bold font-mono-num text-[var(--text-primary)]">
              {formatBDT(profile.totalPurchases, lang)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-hairline)] p-3">
            <div className="text-[var(--text-muted)]">
              {lang === 'bn' ? 'বকেয়া দেনা' : 'Outstanding Payable'}
            </div>
            <div className="mt-1 text-sm font-bold font-mono-num text-amber-700">
              {formatBDT(profile.outstandingPayable, lang)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-hairline)] p-3">
            <div className="text-[var(--text-muted)]">
              {lang === 'bn' ? 'বকেয়া পাওনা' : 'Outstanding Receivable'}
            </div>
            <div className="mt-1 text-sm font-bold font-mono-num text-emerald-700">
              {formatBDT(profile.outstandingReceivable, lang)}
            </div>
          </div>
        </div>

        {/* Chronological Records */}
        <div className="flex-1 overflow-y-auto p-4">
          <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)] mb-3">
            {lang === 'bn' ? 'তারিখ অনুযায়ী লেনদেন ও বকেয়া রেকর্ড' : 'Date-wise Purchase, Sales, Payables & Receivables Records'} ({formatNumber(profile.records.length, lang)})
          </h4>
          {profile.records.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--text-muted)]">
              {lang === 'bn' ? 'কোনো রেকর্ড পাওয়া যায়নি।' : 'No transaction records found.'}
            </p>
          ) : (
            <div className="overflow-x-auto border border-[var(--border-hairline)] rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
                    <th className="py-2 px-3 font-semibold">{t('date', lang)}</th>
                    <th className="py-2 px-3 font-semibold">{lang === 'bn' ? 'ধরন' : 'Type'}</th>
                    <th className="py-2 px-3 font-semibold">{t('goodsName', lang)}</th>
                    <th className="py-2 px-3 font-semibold text-right">{lang === 'bn' ? 'মোট' : 'Total'}</th>
                    <th className="py-2 px-3 font-semibold text-right">{lang === 'bn' ? 'পরিশোধ/আদায়' : 'Settled'}</th>
                    <th className="py-2 px-3 font-semibold text-right">{t('outstanding', lang)}</th>
                    <th className="py-2 px-3 font-semibold">{lang === 'bn' ? 'নির্ধারিত তারিখ' : 'Due Date'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {profile.records.map((rec) => (
                    <tr key={rec.id} className="hover:bg-[var(--bg-subtle)]/40">
                      <td className="py-2 px-3 font-mono-num whitespace-nowrap">{formatDateDDMMYYYY(rec.date, lang)}</td>
                      <td className={`py-2 px-3 font-semibold whitespace-nowrap ${kindColor(rec.kind)}`}>
                        {kindLabel(rec.kind)}
                      </td>
                      <td className="py-2 px-3">
                        <span className="text-[var(--text-primary)]">
                          {localizeLedgerText(rec.productName, lang, 'product')}
                        </span>
                        {rec.quantity !== undefined && (
                          <span className="ml-1.5 text-[var(--text-muted)] font-mono-num">
                            ({formatNumber(rec.quantity, lang)}{' '}
                            {rec.unit ? getUnitDisplayLabel(rec.unit, lang) : ''})
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num">{formatBDT(rec.totalAmount, lang)}</td>
                      <td className="py-2 px-3 text-right font-mono-num text-emerald-700">
                        {formatBDT(rec.settledAmount, lang)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num font-semibold text-amber-700">
                        {rec.outstandingAmount > 0.005 ? formatBDT(rec.outstandingAmount, lang) : '—'}
                      </td>
                      <td className="py-2 px-3 font-mono-num whitespace-nowrap text-[var(--text-muted)]">
                        {rec.dueDate ? formatDateDDMMYYYY(rec.dueDate, lang) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
