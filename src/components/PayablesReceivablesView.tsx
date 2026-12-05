import React, { useMemo, useState } from 'react';
import { AlertTriangle, Clock, Edit2, Phone, X } from 'lucide-react';
import type { Language, LedgerData, MfsAccount, SettlementRecord } from '../types/ledger';
import {
  buildGroupSettlements,
  ComputedLedgerState,
  findSingleAccountDeficit,
  getAccountBalance,
  getClosingBalancesAsOfDate,
  GroupedCreditRecord,
  groupPayablesByPartyDate,
  groupReceivablesByPartyDate,
  PayableRecord,
  ReceivableRecord,
  round2,
} from '../utils/accounting';
import {
  BANGLA_ONLY_WARNING,
  isStrictBanglaTextValid,
  normalizeBanglaNFC,
  toBanglaDigits,
} from '../utils/banglaInput';
import { formatDateDDMMYYYY, getDhakaToday } from '../utils/dateDhaka';
import { localizeLedgerText } from '../utils/bilingualEngine';
import {
  formatBDT,
  formatDeficitSummary,
  formatNumber,
  getAccountDisplayName,
  getSettlementStatusLabel,
  t,
} from '../utils/i18n';
import { BanglaTextInput, LocalizedNumberInput } from './BanglaInputs';
import { DateInput } from './DateInput';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { DismissibleOverlay } from './DismissibleOverlay';
import { PartyProfileModal } from './PartyProfileModal';

export interface CreditRecordPatch {
  dueDate?: string;
  totalAmount: number;
  creditAmount: number;
  note?: string;
}

interface Props {
  mode: 'ap' | 'ar';
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  payables: PayableRecord[];
  receivables: ReceivableRecord[];
  mfsAccounts: MfsAccount[];
  lang: Language;
  onAddSettlements: (settlements: SettlementRecord[]) => void;
  onUpdateGroupRecord: (group: GroupedCreditRecord, patch: CreditRecordPatch) => void;
}

export const PayablesReceivablesView: React.FC<Props> = ({
  mode,
  ledger,
  ledgerState,
  payables,
  receivables,
  mfsAccounts,
  lang,
  onAddSettlements,
  onUpdateGroupRecord,
}) => {
  const isAP = mode === 'ap';
  const [filter, setFilter] = useState<'all' | 'open' | 'due3' | 'overdue' | 'settled'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payAccount, setPayAccount] = useState('cash');
  const [payDate, setPayDate] = useState(getDhakaToday());
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState('');
  const [payWarnings, setPayWarnings] = useState({ amount: false, note: false });

  // Edit modal state (for due date extension / bill or credit readjustment)
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editDueDate, setEditDueDate] = useState('');
  const [editTotalAmount, setEditTotalAmount] = useState('');
  const [editCreditAmount, setEditCreditAmount] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState('');
  const [editWarnings, setEditWarnings] = useState({ total: false, credit: false, note: false });

  const hasPayBanglaWarning = lang === 'bn' && (payWarnings.amount || payWarnings.note);
  const hasEditBanglaWarning =
    lang === 'bn' && (editWarnings.total || editWarnings.credit || editWarnings.note);

  // Clickable party profile state
  const [profilePartyName, setProfilePartyName] = useState<string | null>(null);

  const enabledOtherMfs = mfsAccounts.filter((m) => m.enabled && m.id !== 'bkash');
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

  const groupedRecords = useMemo(
    () => (isAP ? groupPayablesByPartyDate(payables) : groupReceivablesByPartyDate(receivables)),
    [isAP, payables, receivables]
  );

  const rows = useMemo(() => {
    const sourceList = isAP ? ledger.purchases : ledger.sales;
    const sourceMap = new Map(sourceList.map((item) => [item.id, item]));
    return groupedRecords.map((g) => {
      const notes: string[] = [];
      for (const itemId of g.itemIds) {
        const noteVal = sourceMap.get(itemId)?.note?.trim();
        if (noteVal && !notes.includes(noteVal)) notes.push(noteVal);
      }
      return {
        id: g.id,
        group: g,
        partyName: g.partyName,
        entityName: g.entityName,
        phone: g.phone,
        date: g.date,
        productSummary: g.productSummary,
        itemCount: g.itemIds.length,
        totalAmount: g.totalAmount,
        creditInitial: g.creditInitial,
        settledLater: g.settledLater,
        settledSoFar: g.amountAlreadySettled,
        outstanding: g.outstandingAmount,
        dueDate: g.dueDate,
        note: notes.join('; '),
        status: g.status,
        isDueIn3Days: g.isDueIn3Days,
        isOverdue: g.isOverdue,
        settlements: g.settlements,
      };
    });
  }, [groupedRecords, isAP, ledger.purchases, ledger.sales]);

  const filteredRows = rows.filter((r) => {
    if (filter === 'open') return r.outstanding > 0.005;
    if (filter === 'due3') return r.isDueIn3Days;
    if (filter === 'overdue') return r.isOverdue;
    if (filter === 'settled') return r.outstanding <= 0.005;
    return true;
  });

  const tableTotals = useMemo(
    () =>
      filteredRows.reduce(
        (acc, r) => ({
          totalAmount: round2(acc.totalAmount + r.totalAmount),
          settled: round2(acc.settled + r.settledSoFar),
          outstanding: round2(acc.outstanding + r.outstanding),
        }),
        { totalAmount: 0, settled: 0, outstanding: 0 }
      ),
    [filteredRows]
  );

  const due3Rows = rows.filter((r) => r.isDueIn3Days);
  const overdueRows = rows.filter((r) => r.isOverdue);
  const activeRecord = rows.find((r) => r.id === selectedId) || null;
  const editingRecord = rows.find((r) => r.id === editingRowId) || null;

  const apAvailableBalances = useMemo(
    () => (isAP ? getClosingBalancesAsOfDate(ledgerState, payDate) : null),
    [isAP, ledgerState, payDate]
  );

  const apDeficit = useMemo(
    () =>
      isAP && apAvailableBalances
        ? findSingleAccountDeficit(payAccount, Number(payAmount) || 0, apAvailableBalances)
        : null,
    [isAP, apAvailableBalances, payAccount, payAmount]
  );

  const formatProductSummaryLocalized = (summary: string) => {
    if (!summary) return '';
    return summary
      .split(',')
      .map((part) => localizeLedgerText(part.trim(), lang, 'product'))
      .join(', ');
  };

  const openEditModal = (r: (typeof rows)[number]) => {
    setEditingRowId(r.id);
    setEditDueDate(r.dueDate || '');
    setEditTotalAmount(String(r.totalAmount));
    setEditCreditAmount(String(r.creditInitial));
    setEditNote(r.note ? localizeLedgerText(r.note, lang, 'note') : '');
    setEditError('');
    setEditWarnings({ total: false, credit: false, note: false });
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    setEditError('');
    const cleanEditNote = normalizeBanglaNFC(editNote.trim());
    if (
      lang === 'bn' &&
      (hasEditBanglaWarning || (cleanEditNote && !isStrictBanglaTextValid(cleanEditNote)))
    ) {
      setEditError(BANGLA_ONLY_WARNING);
      return;
    }
    const newTotal = round2(Number(editTotalAmount) || 0);
    const newCredit = round2(Number(editCreditAmount) || 0);

    if (newTotal <= 0) {
      setEditError(lang === 'bn' ? 'মোট পরিমাণ ০-এর বেশি হতে হবে।' : 'Total amount must be greater than zero.');
      return;
    }
    if (newCredit < 0 || newCredit > newTotal + 0.01) {
      setEditError(
        lang === 'bn'
          ? 'বকেয়া পরিমাণ ০ থেকে মোট বিলের মধ্যে হতে হবে।'
          : 'Credit amount must be between 0 and Total Amount.'
      );
      return;
    }
    if (newCredit < editingRecord.settledLater - 0.01) {
      setEditError(
        lang === 'bn'
          ? `বকেয়া পরিমাণ ইতিমধ্যে পরিশোধিত (${formatBDT(editingRecord.settledLater, lang)})-এর কম হতে পারবে না।`
          : `Credit amount cannot be less than already-settled payments (${formatBDT(editingRecord.settledLater, lang)}).`
      );
      return;
    }

    if (isAP) {
      const oldPaidAtPurchase = round2(editingRecord.totalAmount - editingRecord.creditInitial);
      const newPaidAtPurchase = round2(newTotal - newCredit);
      const extraCash = round2(newPaidAtPurchase - oldPaidAtPurchase);
      if (extraCash > 0.005) {
        const cashDeficit = findSingleAccountDeficit(
          'cash',
          extraCash,
          getClosingBalancesAsOfDate(ledgerState, editingRecord.date)
        );
        if (cashDeficit) {
          setEditError(formatDeficitSummary([cashDeficit], mfsAccounts, lang));
          return;
        }
      }
    }

    onUpdateGroupRecord(editingRecord.group, {
      dueDate: editDueDate || undefined,
      totalAmount: newTotal,
      creditAmount: Math.min(newCredit, newTotal),
      note: cleanEditNote || undefined,
    });
    setEditingRowId(null);
  };

  const handleSettlementSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRecord) return;
    setPayError('');
    const cleanPayNote = normalizeBanglaNFC(payNote.trim());
    if (
      lang === 'bn' &&
      (hasPayBanglaWarning || (cleanPayNote && !isStrictBanglaTextValid(cleanPayNote)))
    ) {
      setPayError(BANGLA_ONLY_WARNING);
      return;
    }
    const amt = Number(payAmount) || 0;
    if (amt <= 0 || amt > activeRecord.outstanding + 0.01) return;

    if (isAP && apAvailableBalances) {
      const deficit = findSingleAccountDeficit(payAccount, amt, apAvailableBalances);
      if (deficit) {
        setPayError(formatDeficitSummary([deficit], mfsAccounts, lang));
        return;
      }
    }

    const settlements = buildGroupSettlements({
      group: activeRecord.group,
      amount: amt,
      accountId: payAccount,
      date: payDate,
      note: cleanPayNote,
    });
    if (settlements.length > 0) {
      onAddSettlements(settlements);
    }
    setSelectedId(null);
    setPayAmount('');
    setPayNote('');
    setPayError('');
    setPayWarnings({ amount: false, note: false });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[var(--text-primary)]">
          {isAP ? t('payablesCard', lang) : t('receivablesCard', lang)}
        </h2>
        <PageHeaderBrush />
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          {isAP
            ? lang === 'bn'
              ? 'ক্রয় এন্ট্রির বাকি অংশ থেকে স্বয়ংক্রিয়ভাবে তৈরি দেনার হিসাব'
              : 'Automatically tracked from unpaid Purchase Entries · Click any supplier name for full profile'
            : lang === 'bn'
            ? 'বিক্রয় এন্ট্রির বাকি অংশ থেকে স্বয়ংক্রিয়ভাবে তৈরি পাওনার হিসাব'
            : 'Automatically tracked from unpaid Sales Entries · Click any customer name for full profile'}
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
                      ? `৩ দিনের মধ্যে দেয়: ${localizeLedgerText(r.partyName, 'bn', 'person')}-কে ${formatBDT(r.outstanding, lang)} পরিশোধ করুন।`
                      : `3 Days to Go: Pay Tk ${formatNumber(r.outstanding, 'en')} to ${localizeLedgerText(r.partyName, 'en', 'person')}.`
                    : lang === 'bn'
                    ? `৩ দিনের মধ্যে প্রাপ্য: ${localizeLedgerText(r.partyName, 'bn', 'person')}-এর কাছ থেকে ${formatBDT(r.outstanding, lang)} আদায় করুন।`
                    : `3 Days to Go: Receive Tk ${formatNumber(r.outstanding, 'en')} from ${localizeLedgerText(r.partyName, 'en', 'person')}.`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(r.id);
                  setPayAmount(String(r.outstanding));
                  setPayError('');
                }}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer shrink-0 transition-colors"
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
                  {lang === 'bn' ? 'মেয়াদোত্তীর্ণ' : 'Overdue'}: {localizeLedgerText(r.partyName, lang, 'person')} ·{' '}
                  {formatBDT(r.outstanding, lang)} ({formatDateDDMMYYYY(r.dueDate, lang)})
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(r.id);
                  setPayAmount(String(r.outstanding));
                  setPayError('');
                  setPayWarnings({ amount: false, note: false });
                }}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer shrink-0 transition-colors"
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
            className={`min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
              filter === tab.id
                ? 'bg-[var(--accent)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/60'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Records Table */}
      <div className="aez-card-decorated rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <CardBrushAccents corners="tr" tone="subtle" />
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
                      <button
                        type="button"
                        onClick={() => setProfilePartyName(r.partyName)}
                        className="text-left font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
                      >
                        {localizeLedgerText(r.partyName, lang, 'person')}
                      </button>
                      {r.entityName && (
                        <div className="text-xs text-[var(--text-muted)]">
                          {localizeLedgerText(r.entityName, lang, 'business')}
                        </div>
                      )}
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {r.itemCount > 1
                          ? lang === 'bn'
                            ? `${formatNumber(r.itemCount, lang)}টি পণ্য · ${formatProductSummaryLocalized(r.productSummary)}`
                            : `${r.itemCount} items · ${formatProductSummaryLocalized(r.productSummary)}`
                          : formatProductSummaryLocalized(r.productSummary)}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {r.phone ? (
                        <a
                          href={`tel:${r.phone.replace(/\s+/g, '')}`}
                          className="inline-flex items-center gap-1 text-[var(--accent-ink)] font-medium hover:underline"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>{lang === 'bn' ? toBanglaDigits(r.phone) : r.phone}</span>
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num whitespace-nowrap">{formatDateDDMMYYYY(r.date, lang)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{formatBDT(r.totalAmount, lang)}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700">
                      {formatBDT(r.settledSoFar, lang)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-bold">
                      {formatBDT(r.outstanding, lang)}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num whitespace-nowrap">{r.dueDate ? formatDateDDMMYYYY(r.dueDate, lang) : '—'}</td>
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
                        {getSettlementStatusLabel(r.status, lang)}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(r)}
                          aria-label={`${lang === 'bn' ? 'সম্পাদনা করুন' : 'Edit'} ${localizeLedgerText(r.partyName, lang, 'person')}`}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-lg border-2 border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent-ink)] text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>{t('edit', lang)}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(r.id);
                            setPayAmount(r.outstanding > 0 ? String(r.outstanding) : '');
                            setPayError('');
                            setPayWarnings({ amount: false, note: false });
                          }}
                          className="min-h-[42px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer transition-colors"
                        >
                          {r.outstanding > 0
                            ? isAP ? t('makePayment', lang) : t('collectPayment', lang)
                            : lang === 'bn' ? 'ইতিহাস' : 'History'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-[var(--accent-soft)]/50 border-t-2 border-[var(--border-hairline)] font-bold text-[var(--text-primary)]">
                  <td colSpan={3} className="py-3 px-4">
                    {t('totalRow', lang)} ({formatNumber(filteredRows.length, lang)})
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {formatBDT(tableTotals.totalAmount, lang)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-emerald-700">
                    {formatBDT(tableTotals.settled, lang)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-amber-700">
                    {formatBDT(tableTotals.outstanding, lang)}
                  </td>
                  <td colSpan={3} className="py-3 px-4" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Edit Due Date & Amount Modal */}
      {editingRecord && (
        <DismissibleOverlay
          onClose={() => setEditingRowId(null)}
          ariaLabel={
            isAP
              ? lang === 'bn' ? 'দেনা সমন্বয় ও তারিখ পরিবর্তন' : 'Edit Payable Terms'
              : lang === 'bn' ? 'পাওনা সমন্বয় ও তারিখ পরিবর্তন' : 'Edit Receivable Terms'
          }
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {isAP
                  ? lang === 'bn' ? 'দেনা সমন্বয় ও তারিখ পরিবর্তন' : 'Edit Payable Terms'
                  : lang === 'bn' ? 'পাওনা সমন্বয় ও তারিখ পরিবর্তন' : 'Edit Receivable Terms'}{' '}
                · {localizeLedgerText(editingRecord.partyName, lang, 'person')}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRowId(null)}
                aria-label={lang === 'bn' ? 'সম্পাদনা ডায়ালগ বন্ধ করুন' : 'Close edit dialog'}
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {editError}
              </div>
            )}

            <form onSubmit={handleEditSubmit} className="space-y-3">
              <div>
                <label htmlFor="edit-ap-due" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {lang === 'bn' ? 'নির্ধারিত তারিখ (মেয়াদ বাড়ান বা পরিবর্তন করুন)' : 'Due Date (Extend or adjust)'}
                </label>
                <DateInput
                  id="edit-ap-due"
                  lang={lang}
                  value={editDueDate}
                  onChange={setEditDueDate}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm"
                />
              </div>

              <div>
                <label htmlFor="edit-ap-total" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {lang === 'bn' ? 'মোট বিল পরিমাণ *' : 'Total Bill Amount *'}
                </label>
                <LocalizedNumberInput
                  id="edit-ap-total"
                  min="0.01"
                  step="any"
                  required
                  value={editTotalAmount}
                  onChangeValue={(val) => {
                    const nextTot = Number(val) || 0;
                    const delta = round2(nextTot - (Number(editTotalAmount) || 0));
                    setEditTotalAmount(val);
                    setEditCreditAmount((prev) =>
                      String(Math.max(editingRecord.settledLater, round2((Number(prev) || 0) + delta)))
                    );
                  }}
                  lang={lang}
                  onWarningChange={(w) => setEditWarnings((p) => ({ ...p, total: w }))}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm"
                />
              </div>

              <div>
                <label htmlFor="edit-ap-credit" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {isAP
                    ? lang === 'bn' ? 'দেনা / বাকি পরিমাণ *' : 'Payable (Credit) Amount *'
                    : lang === 'bn' ? 'পাওনা / বাকি পরিমাণ *' : 'Receivable (Credit) Amount *'}
                </label>
                <LocalizedNumberInput
                  id="edit-ap-credit"
                  min={editingRecord.settledLater}
                  step="any"
                  required
                  value={editCreditAmount}
                  onChangeValue={setEditCreditAmount}
                  lang={lang}
                  onWarningChange={(w) => setEditWarnings((p) => ({ ...p, credit: w }))}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm"
                />
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  {lang === 'bn' ? 'পরবর্তী বকেয়া থাকবে' : 'Resulting Outstanding'}:{' '}
                  <strong className="font-mono-num text-[var(--text-primary)]">
                    {formatBDT(
                      Math.max(0, round2((Number(editCreditAmount) || 0) - editingRecord.settledLater)),
                      lang
                    )}
                  </strong>
                  {editingRecord.settledLater > 0 && (
                    <span>
                      {' '}
                      ({lang === 'bn' ? 'ইতিমধ্যে পরিশোধিত' : 'Settled later'}:{' '}
                      {formatBDT(editingRecord.settledLater, lang)})
                    </span>
                  )}
                </p>
              </div>

              <div>
                <label htmlFor="edit-ap-note" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {lang === 'bn' ? 'নোট (ঐচ্ছিক)' : 'Note (optional)'}
                </label>
                <BanglaTextInput
                  id="edit-ap-note"
                  value={editNote}
                  onChangeValue={setEditNote}
                  lang={lang}
                  domainHint="note"
                  onWarningChange={(w) => setEditWarnings((p) => ({ ...p, note: w }))}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRowId(null)}
                  className="min-h-[42px] px-4 rounded-lg border border-[var(--border-hairline)] text-sm font-medium cursor-pointer"
                >
                  {t('cancel', lang)}
                </button>
                <button
                  type="submit"
                  disabled={hasEditBanglaWarning}
                  className="min-h-[42px] px-5 rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {t('save', lang)}
                </button>
              </div>
            </form>
          </div>
        </DismissibleOverlay>
      )}

      {/* Payment / Collection Modal */}
      {activeRecord && (
        <DismissibleOverlay
          onClose={() => {
            setSelectedId(null);
            setPayError('');
            setPayWarnings({ amount: false, note: false });
          }}
          ariaLabel={`${isAP ? t('makePayment', lang) : t('collectPayment', lang)} · ${localizeLedgerText(activeRecord.partyName, lang, 'person')}`}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {isAP ? t('makePayment', lang) : t('collectPayment', lang)} · {localizeLedgerText(activeRecord.partyName, lang, 'person')}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setPayError('');
                  setPayWarnings({ amount: false, note: false });
                }}
                aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                className="p-1 cursor-pointer"
              >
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
                {payError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                  >
                    {payError}
                  </div>
                )}
                <div>
                  <label htmlFor="ap-ar-pay-amount" className="block text-xs font-medium mb-1">
                    {lang === 'bn' ? 'পরিমাণ' : 'Amount'} *
                  </label>
                  <LocalizedNumberInput
                    id="ap-ar-pay-amount"
                    min="0.01"
                    max={activeRecord.outstanding}
                    step="any"
                    required
                    value={payAmount}
                    onChangeValue={(val) => {
                      setPayAmount(val);
                      if (payError) setPayError('');
                    }}
                    lang={lang}
                    onWarningChange={(w) => setPayWarnings((p) => ({ ...p, amount: w }))}
                    className={`w-full min-h-[44px] px-3 rounded-lg border font-mono-num text-sm ${
                      apDeficit ? 'border-red-400' : 'border-[var(--border-hairline)]'
                    }`}
                  />
                </div>
                <div>
                  <label htmlFor="ap-ar-pay-account" className="block text-xs font-medium mb-1">
                    {lang === 'bn' ? 'অ্যাকাউন্ট' : 'Account'}
                  </label>
                  <select
                    id="ap-ar-pay-account"
                    value={payAccount}
                    onChange={(e) => {
                      setPayAccount(e.target.value);
                      if (payError) setPayError('');
                    }}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
                  >
                    {accountOptions.map((a) => (
                      <option key={a.id} value={a.id}>
                        {isAP && apAvailableBalances
                          ? `${a.label} (${lang === 'bn' ? 'আছে' : 'Available'}: ${formatBDT(
                              getAccountBalance(apAvailableBalances, a.id),
                              lang
                            )})`
                          : a.label}
                      </option>
                    ))}
                  </select>
                  {isAP && apAvailableBalances && (
                    <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {lang === 'bn' ? 'বর্তমান ব্যালেন্স' : 'Available Balance'}:{' '}
                      <strong className="font-mono-num text-[var(--text-primary)]">
                        {formatBDT(getAccountBalance(apAvailableBalances, payAccount), lang)}
                      </strong>
                    </div>
                  )}
                </div>
                <div>
                  <label htmlFor="ap-ar-pay-date" className="block text-xs font-medium mb-1">{t('date', lang)}</label>
                  <DateInput
                    id="ap-ar-pay-date"
                    required
                    lang={lang}
                    value={payDate}
                    onChange={(nextIso) => {
                      setPayDate(nextIso);
                      if (payError) setPayError('');
                    }}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm"
                  />
                </div>
                <BanglaTextInput
                  value={payNote}
                  onChangeValue={setPayNote}
                  lang={lang}
                  domainHint="note"
                  onWarningChange={(w) => setPayWarnings((p) => ({ ...p, note: w }))}
                  placeholder={lang === 'bn' ? 'নোট (ঐচ্ছিক)' : 'Note (optional)'}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
                />
                {apDeficit && (
                  <div
                    role="alert"
                    data-testid="ap-payment-deficit-alert"
                    className="rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-xs text-red-900 space-y-1"
                  >
                    <div className="flex items-center gap-1.5 font-bold text-red-800">
                      <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                      <span>
                        {lang === 'bn'
                          ? 'অ্যাকাউন্টে পর্যাপ্ত ব্যালেন্স নেই — পেমেন্ট করা যাবে না'
                          : 'Insufficient balance — payment cannot be completed'}
                      </span>
                    </div>
                    <div>
                      {getAccountDisplayName(apDeficit.accountId, mfsAccounts, lang)}:{' '}
                      <strong className="font-mono-num text-red-800">
                        {lang === 'bn' ? 'ঘাটতি পরিমাণ' : 'Deficit Amount'}:{' '}
                        {formatBDT(apDeficit.deficit, lang)}
                      </strong>{' '}
                      <span className="font-mono-num text-red-800/80">
                        ({lang === 'bn' ? 'আছে' : 'Available'}:{' '}
                        {formatBDT(apDeficit.available, lang)},{' '}
                        {lang === 'bn' ? 'প্রদান' : 'Paying'}:{' '}
                        {formatBDT(apDeficit.paying, lang)})
                      </span>
                    </div>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={hasPayBanglaWarning}
                  className="aez-btn-brush w-full min-h-[46px] rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
                {Object.values(
                  activeRecord.settlements.reduce<
                    Record<string, { key: string; date: string; accountId: string; amount: number }>
                  >((acc, st) => {
                    const batchKey = `${st.date}::${st.accountId}::${st.createdAt}`;
                    if (!acc[batchKey]) {
                      acc[batchKey] = {
                        key: batchKey,
                        date: st.date,
                        accountId: st.accountId,
                        amount: round2(st.amount),
                      };
                    } else {
                      acc[batchKey].amount = round2(acc[batchKey].amount + st.amount);
                    }
                    return acc;
                  }, {})
                ).map((st) => (
                  <div key={st.key} className="flex justify-between py-1">
                    <span>
                      {formatDateDDMMYYYY(st.date, lang)} · {accountOptions.find((a) => a.id === st.accountId)?.label || st.accountId}
                    </span>
                    <strong className="font-mono-num">{formatBDT(st.amount, lang)}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </DismissibleOverlay>
      )}

      {profilePartyName && (
        <PartyProfileModal
          ledger={ledger}
          ledgerState={ledgerState}
          role={isAP ? 'supplier' : 'customer'}
          partyName={profilePartyName}
          lang={lang}
          onClose={() => setProfilePartyName(null)}
        />
      )}
    </div>
  );
};
