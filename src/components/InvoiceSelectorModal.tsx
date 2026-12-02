import React, { useMemo, useState } from 'react';
import { FileDown, Search, X } from 'lucide-react';
import type { Language } from '../types/ledger';
import { formatDateDDMMYYYY } from '../utils/dateDhaka';
import { formatBDT } from '../utils/i18n';
import type { ConsolidatedInvoice } from '../utils/invoice';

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
    const q = query.trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter((inv) => {
      const dateStr = formatDateDDMMYYYY(inv.date).toLowerCase();
      return (
        inv.partyName.toLowerCase().includes(q) ||
        (inv.partyEntity || '').toLowerCase().includes(q) ||
        dateStr.includes(q) ||
        inv.date.includes(q) ||
        (inv.invoiceNumber || '').toLowerCase().includes(q)
      );
    });
  }, [invoices, query]);

  const title =
    kind === 'sale'
      ? lang === 'bn'
        ? 'বিক্রয় ইনভয়েস নির্বাচন করুন'
        : 'Select Sales Invoice to Download'
      : lang === 'bn'
      ? 'ক্রয় ইনভয়েস নির্বাচন করুন'
      : 'Select Purchase Invoice to Download';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-selector-title"
    >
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
            aria-label="Close invoice selector"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                kind === 'sale'
                  ? lang === 'bn'
                    ? 'ক্রেতার নাম বা তারিখ (dd/mm/yyyy) দিয়ে খুঁজুন...'
                    : 'Search by customer name or date (dd/mm/yyyy)...'
                  : lang === 'bn'
                  ? 'সরবরাহকারীর নাম বা তারিখ (dd/mm/yyyy) দিয়ে খুঁজুন...'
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
                        {inv.partyName}
                      </span>
                      {inv.invoiceNumber && (
                        <span className="text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-ink)]">
                          {inv.invoiceNumber}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <span className="font-mono-num text-[var(--text-secondary)]">
                        {formatDateDDMMYYYY(inv.date)}
                      </span>
                      {inv.partyEntity && <span>· {inv.partyEntity}</span>}
                      <span>
                        · {inv.items.length}{' '}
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
                      <span>{lang === 'bn' ? 'PDF' : 'Download'}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
