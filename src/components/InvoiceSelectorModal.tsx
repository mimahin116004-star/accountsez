import React, { useMemo, useState } from 'react';
import { FileDown, Search, X } from 'lucide-react';
import type { Language } from '../types/ledger';
import { normalizeBanglaNFC, toBanglaDigits } from '../utils/banglaInput';
import { localizeLedgerText } from '../utils/bilingualEngine';
import { formatDateDDMMYYYY } from '../utils/dateDhaka';
import { formatBDT, formatNumber } from '../utils/i18n';
import type { ConsolidatedInvoice } from '../utils/invoice';
import { BanglaTextInput } from './BanglaInputs';
import { DismissibleOverlay } from './DismissibleOverlay';

interface Props {
  invoices: ConsolidatedInvoice[];
  kind: 'sale' | 'purchase';
  lang: Language;
  generatingKey?: string | null;
  onSelect: (invoice: ConsolidatedInvoice) => void;
  onClose: () => void;
}

export const InvoiceSelectorModal: React.FC<Props> = ({
  invoices,
  kind,
  lang,
  generatingKey,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = normalizeBanglaNFC(query).trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter((inv) => {
      const dateStrEn = formatDateDDMMYYYY(inv.date, 'en').toLowerCase();
      const dateStrBn = formatDateDDMMYYYY(inv.date, 'bn').toLowerCase();
      const invNum = (inv.invoiceNumber || '').toLowerCase();
      const invNumBn = toBanglaDigits(invNum);
      const nameCandidates = [
        inv.partyName,
        localizeLedgerText(inv.partyName, 'en', 'person'),
        localizeLedgerText(inv.partyName, 'bn', 'person'),
      ];
      const entityCandidates = inv.partyEntity
        ? [
            inv.partyEntity,
            localizeLedgerText(inv.partyEntity, 'en', 'business'),
            localizeLedgerText(inv.partyEntity, 'bn', 'business'),
          ]
        : [];
      return (
        nameCandidates.some((n) => normalizeBanglaNFC(n).toLowerCase().includes(q)) ||
        entityCandidates.some((e) => normalizeBanglaNFC(e).toLowerCase().includes(q)) ||
        dateStrEn.includes(q) ||
        dateStrBn.includes(q) ||
        inv.date.includes(q) ||
        invNum.includes(q) ||
        invNumBn.includes(q)
      );
    });
  }, [invoices, query]);

  const title =
    kind === 'sale'
      ? lang === 'bn'
        ? 'প্রিভিউ করার জন্য বিক্রয় ইনভয়েস বেছে নিন'
        : 'Select Sales Invoice to Preview'
      : lang === 'bn'
      ? 'প্রিভিউ করার জন্য ক্রয় ইনভয়েস বেছে নিন'
      : 'Select Purchase Invoice to Preview';

  return (
    <DismissibleOverlay onClose={onClose} ariaLabelledBy="invoice-selector-title">
      <div className="w-full max-w-2xl rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3">
          <div>
            <h3 id="invoice-selector-title" className="text-base font-bold text-[var(--text-primary)]">
              {title}
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {lang === 'bn'
                ? 'একই তারিখ ও একই ক্রেতা/সরবরাহকারীর সব সংরক্ষিত পণ্য একটি ইনভয়েসে যুক্ত হবে।'
                : 'All saved rows for the same party on a given date are consolidated into one invoice.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'bn' ? 'ইনভয়েস তালিকা বন্ধ করুন' : 'Close invoice selector'}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-3 pointer-events-none z-10" />
            <BanglaTextInput
              type="text"
              lang={lang}
              domainHint="person"
              value={query}
              onChangeValue={setQuery}
              placeholder={
                kind === 'sale'
                  ? lang === 'bn'
                    ? 'ক্রেতার নাম বা তারিখ (দিন/মাস/বছর) দিয়ে খুঁজুন...'
                    : 'Search by customer name or date (dd/mm/yyyy)...'
                  : lang === 'bn'
                  ? 'সরবরাহকারীর নাম বা তারিখ (দিন/মাস/বছর) দিয়ে খুঁজুন...'
                  : 'Search by supplier name or date (dd/mm/yyyy)...'
              }
              className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)]">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-sm text-[var(--text-muted)]">
              {lang === 'bn' ? 'কোনো মিল থাকা ইনভয়েস পাওয়া যায়নি।' : 'No matching consolidated invoices found.'}
            </p>
          ) : (
            filtered.map((inv) => {
              const isBusy = generatingKey === inv.groupKey;
              return (
                <div
                  key={inv.groupKey}
                  className="px-5 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-[var(--bg-subtle)]/40"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-[var(--text-primary)] truncate">
                        {localizeLedgerText(inv.partyName, lang, 'person')}
                      </span>
                      {inv.invoiceNumber && (
                        <span className="text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-ink)]">
                          {lang === 'bn' ? toBanglaDigits(inv.invoiceNumber) : inv.invoiceNumber}
                        </span>
                      )}
                      {inv.isRevised && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900">
                          {lang === 'bn' ? 'সংশোধিত' : 'Revised'}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <span className="font-mono-num text-[var(--text-secondary)]">
                        {formatDateDDMMYYYY(inv.date, lang)}
                      </span>
                      {inv.partyEntity && (
                        <span>· {localizeLedgerText(inv.partyEntity, lang, 'business')}</span>
                      )}
                      <span>
                        · {formatNumber(inv.items.length, lang)}{' '}
                        {lang === 'bn'
                          ? 'টি পণ্য'
                          : inv.items.length === 1
                          ? 'item'
                          : 'items'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className="text-sm font-bold font-mono-num text-[var(--text-primary)]">
                        {formatBDT(inv.grandTotal, lang)}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onSelect(inv)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>{lang === 'bn' ? 'প্রিভিউ' : 'Preview'}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </DismissibleOverlay>
  );
};
