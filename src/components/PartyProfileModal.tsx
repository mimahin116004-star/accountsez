import React, { useMemo } from 'react';
import { Building2, Phone, User, X } from 'lucide-react';
import type { Language, LedgerData } from '../types/ledger';
import { buildPartyLedgerStatement, ComputedLedgerState } from '../utils/accounting';
import { toBanglaDigits } from '../utils/banglaInput';
import { localizeLedgerText } from '../utils/bilingualEngine';
import { formatDateDDMMYYYY } from '../utils/dateDhaka';
import { formatBDT, formatNumber, getAccountDisplayName, t } from '../utils/i18n';
import { CardBrushAccents } from './BrandDecoration';
import { DismissibleOverlay } from './DismissibleOverlay';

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
  void ledgerState;

  const statement = useMemo(
    () => buildPartyLedgerStatement(ledger, role, partyName),
    [ledger, role, partyName]
  );

  const isSupplier = role === 'supplier';
  const mfsAccounts = ledger.profile.mfsAccounts || [];

  const localizeProductList = (rawSummary?: string) => {
    if (!rawSummary) return '';
    return rawSummary
      .split(',')
      .map((part) => localizeLedgerText(part.trim(), lang, 'product'))
      .join(', ');
  };

  const formatAccountsLabel = (accountIds?: string[]) => {
    if (!accountIds || accountIds.length === 0) return '';
    return accountIds
      .map((id) => getAccountDisplayName(id, mfsAccounts, lang))
      .join(' · ');
  };

  const billedLabel = isSupplier
    ? lang === 'bn'
      ? 'মোট ক্রয়'
      : 'Total Purchased'
    : lang === 'bn'
    ? 'মোট বিল'
    : 'Total Billed';

  const settledLabel = isSupplier
    ? lang === 'bn'
      ? 'মোট পরিশোধিত'
      : 'Total Paid'
    : lang === 'bn'
    ? 'মোট আদায়কৃত'
    : 'Total Received';

  const netDueLabel =
    lang === 'bn' ? 'অবশিষ্ট বকেয়া (নিট বাকি)' : 'Net Due / Balance Remaining';

  const displayPartyName = localizeLedgerText(statement.name, lang, 'person');

  return (
    <DismissibleOverlay
      onClose={onClose}
      ariaLabel={
        lang === 'bn' ? `${displayPartyName} খতিয়ান` : `${displayPartyName} ledger`
      }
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
              <p className="text-[11px] font-semibold text-[var(--accent-ink)]">
                {isSupplier
                  ? lang === 'bn'
                    ? 'সরবরাহকারী খতিয়ান'
                    : 'Supplier Ledger'
                  : lang === 'bn'
                  ? 'ক্রেতা খতিয়ান'
                  : 'Customer Ledger'}
              </p>
              <h3 className="text-lg font-bold text-[var(--text-primary)] truncate">
                {displayPartyName}
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
                {statement.entityName && (
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    <span>{localizeLedgerText(statement.entityName, lang, 'business')}</span>
                  </span>
                )}
                {statement.phone && (
                  <a
                    href={`tel:${statement.phone.replace(/\s+/g, '')}`}
                    className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-ink)] hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? toBanglaDigits(statement.phone) : statement.phone}</span>
                  </a>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'bn' ? 'প্রোফাইল বন্ধ করুন' : 'Close profile'}
            className="relative z-10 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean Top Summary Card (3 Essential Figures Only) */}
        <div
          data-testid="party-summary-card"
          className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]"
        >
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 px-4 py-3">
            <div className="text-xs font-medium text-[var(--text-secondary)]">{billedLabel}</div>
            <div className="mt-1 text-base font-semibold font-mono-num text-[var(--text-primary)]">
              {formatBDT(statement.totalBilled, lang)}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 px-4 py-3">
            <div className="text-xs font-medium text-[var(--text-secondary)]">{settledLabel}</div>
            <div className="mt-1 text-base font-semibold font-mono-num text-emerald-700">
              {formatBDT(statement.totalSettled, lang)}
            </div>
          </div>

          <div className="rounded-xl border-2 border-amber-400/80 bg-amber-50/70 px-4 py-3">
            <div className="text-xs font-bold text-amber-900">{netDueLabel}</div>
            <div className="mt-1 text-lg font-extrabold font-mono-num text-amber-950">
              {formatBDT(statement.netDue, lang)}
            </div>
          </div>
        </div>

        {/* Minimalist 4-Column Transaction History Table */}
        <div className="flex-1 overflow-y-auto p-4">
          <h4 className="text-xs font-bold text-[var(--text-secondary)] mb-2.5">
            {lang === 'bn' ? 'লেনদেনের ইতিহাস' : 'Transaction History'} (
            {formatNumber(statement.entries.length, lang)})
          </h4>

          {statement.entries.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--text-muted)]">
              {lang === 'bn' ? 'কোনো লেনদেন পাওয়া যায়নি।' : 'No transactions recorded yet.'}
            </p>
          ) : (
            <div className="overflow-x-auto border border-[var(--border-hairline)] rounded-xl">
              <table
                data-testid="party-ledger-table"
                className="w-full text-left border-collapse text-xs sm:text-sm"
              >
                <thead>
                  <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
                    <th className="py-2.5 px-3 font-semibold">{t('date', lang)}</th>
                    <th className="py-2.5 px-3 font-semibold">
                      {lang === 'bn' ? 'বিবরণ / নোট' : 'Reference / Note'}
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      {lang === 'bn' ? 'পরিমাণ' : 'Amount'}
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      {lang === 'bn' ? 'চলতি জের' : 'Running Balance'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {statement.entries.map((entry) => {
                    const isCharge = entry.entryType === 'charge';
                    const invText = entry.invoiceNumber
                      ? lang === 'bn'
                        ? toBanglaDigits(entry.invoiceNumber)
                        : entry.invoiceNumber
                      : '';
                    const prodText = localizeProductList(entry.productSummary);
                    const accText = formatAccountsLabel(entry.accountIds);
                    const noteText = entry.note
                      ? localizeLedgerText(entry.note, lang, 'note')
                      : '';

                    let referencePrimary = '';
                    if (isCharge) {
                      const billPrefix = isSupplier
                        ? lang === 'bn'
                          ? 'ক্রয় বিল'
                          : 'Purchase'
                        : lang === 'bn'
                        ? 'বিক্রয় বিল'
                        : 'Invoice';
                      const labelHead = invText ? invText : billPrefix;
                      referencePrimary = prodText ? `${labelHead} · ${prodText}` : labelHead;
                    } else {
                      const payTitle = isSupplier
                        ? entry.isInitialPayment
                          ? lang === 'bn'
                            ? 'ক্রয়ের সময় পরিশোধ'
                            : 'Paid at purchase'
                          : lang === 'bn'
                          ? 'পরিশোধ'
                          : 'Payment made'
                        : entry.isInitialPayment
                        ? lang === 'bn'
                          ? 'বিক্রয়ের সময় আদায়'
                          : 'Received at sale'
                        : lang === 'bn'
                        ? 'আদায়'
                        : 'Payment received';
                      referencePrimary = accText ? `${payTitle} · ${accText}` : payTitle;
                    }

                    return (
                      <tr key={entry.id} className="hover:bg-[var(--bg-subtle)]/40">
                        <td className="py-2.5 px-3 font-mono-num whitespace-nowrap text-[var(--text-secondary)]">
                          {formatDateDDMMYYYY(entry.date, lang)}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-[var(--text-primary)]">
                            {referencePrimary}
                          </div>
                          {noteText && (
                            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                              {noteText}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num whitespace-nowrap">
                          {isCharge ? (
                            <div className="inline-flex flex-col items-end">
                              <span className="font-semibold text-amber-800">
                                +{formatBDT(entry.amount, lang)}
                              </span>
                              <span className="text-[10px] font-medium text-[var(--text-muted)]">
                                {lang === 'bn' ? 'নতুন বকেয়া' : 'Due added'}
                              </span>
                            </div>
                          ) : (
                            <div className="inline-flex flex-col items-end">
                              <span className="font-semibold text-emerald-700">
                                -{formatBDT(entry.amount, lang)}
                              </span>
                              <span className="text-[10px] font-medium text-emerald-700/80">
                                {isSupplier
                                  ? lang === 'bn'
                                    ? 'পরিশোধ'
                                    : 'Paid'
                                  : lang === 'bn'
                                  ? 'আদায়'
                                  : 'Received'}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-bold whitespace-nowrap text-[var(--text-primary)]">
                          {formatBDT(entry.runningBalance, lang)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </DismissibleOverlay>
  );
};
