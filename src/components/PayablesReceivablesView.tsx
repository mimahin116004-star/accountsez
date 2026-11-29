import React, { useState } from 'react';
import { AlertTriangle, Clock, Phone, X } from 'lucide-react';
import type { Language, MfsAccount, SettlementRecord } from '../types/ledger';
import type { PayableRecord, ReceivableRecord } from '../utils/accounting';
import { getDhakaToday } from '../utils/dateDhaka';
import { formatBDT, formatNumber, t } from '../utils/i18n';

interface Props {
  mode: 'ap' | 'ar';
  payables: PayableRecord[];
  receivables: ReceivableRecord[];
  mfsAccounts: MfsAccount[];
  lang: Language;
  onAddSettlement: (settlement: SettlementRecord) => void;
}

export const PayablesReceivablesView: React.FC<Props> = ({
  mode,
  payables,
  receivables,
  mfsAccounts,
  lang,
  onAddSettlement,
}) => {
  const isAP = mode === 'ap';
  const [filter, setFilter] = useState<'all' | 'open' | 'due3' | 'overdue' | 'settled'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payAccount, setPayAccount] = useState('cash');
  const [payDate, setPayDate] = useState(getDhakaToday());
  const [payNote, setPayNote] = useState('');

  const enabledOtherMfs = mfsAccounts.filter((m) => m.enabled && m.id !== 'bkash');
  const accountOptions = [
    { id: 'cash', label: t('cash', lang) },
    { id: 'bank', label: t('bank', lang) },
    { id: 'bkash', label: t('bkash', lang) },
    ...enabledOtherMfs.map((m) => ({
      id: m.id,
      label: lang === 'bn' && m.nameBn ? m.nameBn : m.name,
    })),
  ];

  const rows = isAP
    ? payables.map((p) => ({
        id: p.purchaseId,
        partyName: p.supplierName,
        entityName: p.supplierEntity,
        phone: p.phone,
        date: p.date,
        productName: p.productName,
        totalAmount: p.totalPurchaseAmount,
        settledSoFar: p.amountAlreadyPaid,
        outstanding: p.outstandingAmount,
        dueDate: p.expectedPaymentDate,
        status: p.status,
        isDueIn3Days: p.isDueIn3Days,
        isOverdue: p.isOverdue,
        settlements: p.settlements,
      }))
    : receivables.map((r) => ({
        id: r.saleId,
        partyName: r.customerName,
        entityName: r.customerEntity,
        phone: r.phone,
        date: r.date,
        productName: r.productName,
        totalAmount: r.totalSalesAmount,
        settledSoFar: r.amountAlreadyReceived,
        outstanding: r.outstandingAmount,
        dueDate: r.expectedCollectionDate,
        status: r.status,
        isDueIn3Days: r.isDueIn3Days,
        isOverdue: r.isOverdue,
        settlements: r.settlements,
      }));

  const filteredRows = rows.filter((r) => {
    if (filter === 'open') return r.outstanding > 0.005;
    if (filter === 'due3') return r.isDueIn3Days;
    if (filter === 'overdue') return r.isOverdue;
    if (filter === 'settled') return r.outstanding <= 0.005;
    return true;
  });

  const due3Rows = rows.filter((r) => r.isDueIn3Days);
  const overdueRows = rows.filter((r) => r.isOverdue);
  const activeRecord = rows.find((r) => r.id === selectedId) || null;

  const handleSettlementSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRecord) return;
    const amt = Number(payAmount) || 0;
    if (amt <= 0 || amt > activeRecord.outstanding + 0.01) return;

    onAddSettlement({
      id: `set_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: isAP ? 'ap' : 'ar',
      referenceId: activeRecord.id,
      date: payDate,
      amount: Math.min(amt, activeRecord.outstanding),
      accountId: payAccount,
      note: payNote.trim() || undefined,
      createdAt: new Date().toISOString(),
    });
    setSelectedId(null);
    setPayAmount('');
    setPayNote('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--text-primary)]">
          {isAP ? t('payablesCard', lang) : t('receivablesCard', lang)}
        </h2>
        <p className="text-xs text-[var(--text-muted)]">
          {isAP
            ? lang === 'bn'
              ? 'ক্রয় এন্ট্রির বাকি অংশ থেকে স্বয়ংক্রিয়ভাবে তৈরি দেনার হিসাব'
              : 'Automatically tracked from unpaid Purchase Entries'
            : lang === 'bn'
            ? 'বিক্রয় এন্ট্রির বাকি অংশ থেকে স্বয়ংক্রিয়ভাবে তৈরি পাওনার হিসাব'
            : 'Automatically tracked from unpaid Sales Entries'}
        </p>
      </div>

      {/* 3-Day & Overdue Reminders */}
      {(due3Rows.length > 0 || overdueRows.length > 0) && (
        <div className="space-y-2">
          {due3Rows.map((r) => (
            <div
              key={`due-${r.id}`}
              className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900"
            >
              <span className="inline-flex items-center gap-2 font-medium">
                <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  {isAP
                    ? lang === 'bn'
                      ? `৩ দিনের মধ্যে দেয়: ${r.partyName}-কে ${formatBDT(r.outstanding, lang)} পরিশোধ করুন।`
                      : `3 Days to Go: Pay Tk ${formatNumber(r.outstanding, 'en')} to ${r.partyName}.`
                    : lang === 'bn'
                    ? `৩ দিনের মধ্যে প্রাপ্য: ${r.partyName}-এর কাছ থেকে ${formatBDT(r.outstanding, lang)} আদায় করুন।`
                    : `3 Days to Go: Receive Tk ${formatNumber(r.outstanding, 'en')} from ${r.partyName}.`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(r.id);
                  setPayAmount(String(r.outstanding));
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-700 text-white font-semibold cursor-pointer"
              >
                {isAP ? t('makePayment', lang) : t('collectPayment', lang)}
              </button>
            </div>
          ))}

          {overdueRows.map((r) => (
            <div
              key={`over-${r.id}`}
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-red-900"
            >
              <span className="inline-flex items-center gap-2 font-medium">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                <span>
                  {lang === 'bn' ? 'মেয়াদোত্তীর্ণ' : 'Overdue'}: {r.partyName} ·{' '}
                  {formatBDT(r.outstanding, lang)} ({r.dueDate})
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(r.id);
                  setPayAmount(String(r.outstanding));
                }}
                className="px-3 py-1.5 rounded-lg bg-red-700 text-white font-semibold cursor-pointer"
              >
                {isAP ? t('makePayment', lang) : t('collectPayment', lang)}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] w-fit">
        {(
          [
            { id: 'all', label: lang === 'bn' ? 'সব' : 'All' },
            { id: 'open', label: t('outstanding', lang) },
            { id: 'due3', label: t('dueWithin3Days', lang) },
            { id: 'overdue', label: t('overdue', lang) },
            { id: 'settled', label: isAP ? t('fullyPaid', lang) : t('fullyReceived', lang) },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              filter === tab.id
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Records Table */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        {filteredRows.length === 0 ? (
          <p className="p-6 text-sm text-[var(--text-muted)] text-center">
            {lang === 'bn' ? 'কোনো রেকর্ড পাওয়া যায়নি।' : 'No matching records found.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
                  <th className="py-2.5 px-4 font-semibold">{isAP ? t('supplierName', lang) : t('customerName', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold">{t('phone', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold">{t('date', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{lang === 'bn' ? 'মোট বিল' : 'Total Amount'}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{lang === 'bn' ? 'পরিশোধিত/আদায়' : 'Settled'}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('outstanding', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold">{lang === 'bn' ? 'নির্ধারিত তারিখ' : 'Due Date'}</th>
                  <th className="py-2.5 px-4 font-semibold">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{lang === 'bn' ? 'কার্যক্রম' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {filteredRows.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--bg-subtle)]/40">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-[var(--text-primary)]">{r.partyName}</div>
                      {r.entityName && <div className="text-xs text-[var(--text-muted)]">{r.entityName}</div>}
                      <div className="text-[11px] text-[var(--text-muted)]">{r.productName}</div>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {r.phone ? (
                        <a
                          href={`tel:${r.phone.replace(/\s+/g, '')}`}
                          className="inline-flex items-center gap-1 text-[var(--accent-ink)] font-medium hover:underline"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>{r.phone}</span>
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num whitespace-nowrap">{r.date}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatBDT(r.totalAmount, lang)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700">
                      {formatBDT(r.settledSoFar, lang)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-bold">
                      {formatBDT(r.outstanding, lang)}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num whitespace-nowrap">{r.dueDate || '—'}</td>
                    <td className="py-2.5 px-4 text-xs font-medium">
                      <span
                        className={
                          r.status === 'Paid' || r.status === 'Received'
                            ? 'text-emerald-700'
                            : r.isOverdue
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(r.id);
                          setPayAmount(r.outstanding > 0 ? String(r.outstanding) : '');
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer"
                      >
                        {r.outstanding > 0
                          ? isAP ? t('makePayment', lang) : t('collectPayment', lang)
                          : lang === 'bn' ? 'ইতিহাস' : 'History'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Payment / Collection Modal */}
      {activeRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {isAP ? t('makePayment', lang) : t('collectPayment', lang)} · {activeRecord.partyName}
              </h3>
              <button type="button" onClick={() => setSelectedId(null)} aria-label="Close" className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[var(--bg-subtle)] p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span>{lang === 'bn' ? 'মোট পরিমাণ' : 'Total Amount'}</span>
                <strong className="font-mono-num">{formatBDT(activeRecord.totalAmount, lang)}</strong>
              </div>
              <div className="flex justify-between">
                <span>{t('outstanding', lang)}</span>
                <strong className="font-mono-num text-amber-700">{formatBDT(activeRecord.outstanding, lang)}</strong>
              </div>
            </div>

            {activeRecord.outstanding > 0.005 && (
              <form onSubmit={handleSettlementSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    {lang === 'bn' ? 'পরিমাণ' : 'Amount'} *
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    max={activeRecord.outstanding}
                    step="any"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    {lang === 'bn' ? 'অ্যাকাউন্ট' : 'Account'}
                  </label>
                  <select
                    value={payAccount}
                    onChange={(e) => setPayAccount(e.target.value)}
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
                  <label className="block text-xs font-medium mb-1">{t('date', lang)}</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm"
                  />
                </div>
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder={lang === 'bn' ? 'নোট (ঐচ্ছিক)' : 'Note (optional)'}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
                />
                <button
                  type="submit"
                  className="w-full min-h-[46px] rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer"
                >
                  {isAP ? t('makePayment', lang) : t('collectPayment', lang)}
                </button>
              </form>
            )}

            {activeRecord.settlements.length > 0 && (
              <div className="pt-3 border-t border-[var(--border-hairline)] space-y-1.5 text-xs">
                <div className="font-semibold text-[var(--text-secondary)]">
                  {lang === 'bn' ? 'পূর্বের লেনদেনের ইতিহাস' : 'Payment / Collection History'}
                </div>
                {activeRecord.settlements.map((st) => (
                  <div key={st.id} className="flex justify-between py-1">
                    <span>
                      {st.date} · {accountOptions.find((a) => a.id === st.accountId)?.label || st.accountId}
                    </span>
                    <strong className="font-mono-num">{formatBDT(st.amount, lang)}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
