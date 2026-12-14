import React, { useMemo, useState } from 'react';
import { AlertTriangle, Clock, Edit2, Factory, Phone, X } from 'lucide-react';
import type { Language, LedgerData, MfsAccount, SettlementRecord, SupplySourceType } from '../types/ledger';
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
  toAsciiDigits,
  toBanglaDigits,
} from '../utils/banglaInput';
import { formatDateDDMMYYYY, getDhakaToday } from '../utils/dateDhaka';
import { localizeLedgerText, resolveLocalizedRecordField } from '../utils/bilingualEngine';
import { normalizePartyKey } from '../utils/invoice';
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
import type { GlobalPartyEditPayload } from '../utils/partyDirectory';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { DismissibleOverlay } from './DismissibleOverlay';
import { FormErrorBanner } from './FormErrorBanner';
import { PartyProfileModal } from './PartyProfileModal';
import {
  FormFieldError,
  fieldHighlightClass,
  scrollAndFocusField,
} from '../utils/formErrorHelper';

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
  onUpdatePartyProfile?: (payload: GlobalPartyEditPayload) => void;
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
  onUpdatePartyProfile,
}) => {
  const isAP = mode === 'ap';
  const [filter, setFilter] = useState<'all' | 'open' | 'due3' | 'overdue' | 'settled'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDiscount, setPayDiscount] = useState('');
  const [payAccount, setPayAccount] = useState('cash');
  const [payDate, setPayDate] = useState(getDhakaToday());
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState<FormFieldError | null>(null);
  const [payWarnings, setPayWarnings] = useState({ amount: false, discount: false, note: false });

  // Edit modal state (for due date extension / bill or credit readjustment)
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editDueDate, setEditDueDate] = useState('');
  const [editTotalAmount, setEditTotalAmount] = useState('');
  const [editCreditAmount, setEditCreditAmount] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState<FormFieldError | null>(null);
  const [editWarnings, setEditWarnings] = useState({ total: false, credit: false, note: false });

  const hasPayBanglaWarning =
    lang === 'bn' && (payWarnings.amount || payWarnings.discount || payWarnings.note);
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
    const savedSupSource = new Map<string, SupplySourceType>();
    if (isAP) {
      for (const s of ledger.savedSuppliers || []) {
        const k = s.name.trim().toLowerCase();
        if (k && (s.sourceType === 'factory' || s.sourceType === 'vendor')) {
          savedSupSource.set(k, s.sourceType);
        }
      }
    }
    return groupedRecords.map((g) => {
      const notes: string[] = [];
      let rowSourceType: SupplySourceType | undefined;
      for (const itemId of g.itemIds) {
        const src = sourceMap.get(itemId);
        const noteVal = src?.note?.trim();
        if (noteVal && !notes.includes(noteVal)) notes.push(noteVal);
        if (isAP && src && 'supplySourceType' in src && (src.supplySourceType === 'factory' || src.supplySourceType === 'vendor')) {
          rowSourceType = src.supplySourceType;
        }
      }
      if (isAP && !rowSourceType) {
        rowSourceType = savedSupSource.get(g.partyName.trim().toLowerCase()) || 'vendor';
      }
      return {
        id: g.id,
        group: g,
        partyName: g.partyName,
        entityName: g.entityName,
        supplySourceType: rowSourceType,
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
  }, [groupedRecords, isAP, ledger.purchases, ledger.sales, ledger.savedSuppliers]);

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

  const partyBnLookup = useMemo(() => {
    const map = new Map<string, { nameBn?: string; entityNameBn?: string }>();
    if (isAP) {
      for (const s of ledger.savedSuppliers || []) {
        const k = normalizePartyKey(s.name);
        if (k) map.set(k, { nameBn: s.nameBn, entityNameBn: s.entityNameBn });
      }
      for (const p of ledger.purchases) {
        const k = normalizePartyKey(p.supplierName);
        if (!k) continue;
        const cur = map.get(k) || {};
        if (!cur.nameBn && p.supplierNameBn) cur.nameBn = p.supplierNameBn;
        if (!cur.entityNameBn && p.supplierEntityBn) cur.entityNameBn = p.supplierEntityBn;
        map.set(k, cur);
      }
    } else {
      for (const c of ledger.savedCustomers || []) {
        const k = normalizePartyKey(c.name);
        if (k) map.set(k, { nameBn: c.nameBn, entityNameBn: c.entityNameBn });
      }
      for (const s of ledger.sales) {
        const k = normalizePartyKey(s.customerName);
        if (!k) continue;
        const cur = map.get(k) || {};
        if (!cur.nameBn && s.customerNameBn) cur.nameBn = s.customerNameBn;
        if (!cur.entityNameBn && s.customerEntityBn) cur.entityNameBn = s.customerEntityBn;
        map.set(k, cur);
      }
    }
    return map;
  }, [isAP, ledger.savedSuppliers, ledger.purchases, ledger.savedCustomers, ledger.sales]);

  const productBnByKey = useMemo(() => {
    const map = new Map<string, { name: string; nameBn?: string }>();
    for (const p of ledger.products) {
      map.set(p.name.trim().toLowerCase(), { name: p.name, nameBn: p.nameBn });
    }
    return map;
  }, [ledger.products]);

  const resolvePartyDisplay = (rawName: string) =>
    resolveLocalizedRecordField(
      rawName,
      partyBnLookup.get(normalizePartyKey(rawName))?.nameBn,
      lang,
      'person'
    );

  const resolveEntityDisplay = (rawPartyName: string, rawEntity: string) =>
    resolveLocalizedRecordField(
      rawEntity,
      partyBnLookup.get(normalizePartyKey(rawPartyName))?.entityNameBn,
      lang,
      'business'
    );

  const formatProductSummaryLocalized = (summary: string) => {
    if (!summary) return '';
    return summary
      .split(',')
      .map((part) => {
        const trimmed = part.trim();
        const match = /^(.+?)\s*\(([^)]+)\)$/.exec(trimmed);
        if (match) {
          const prod = productBnByKey.get(match[1].trim().toLowerCase());
          const name = prod
            ? resolveLocalizedRecordField(prod.name, prod.nameBn, lang, 'product')
            : localizeLedgerText(match[1].trim(), lang, 'product');
          const suffix = localizeLedgerText(match[2], lang, 'product');
          return `${name} (${suffix})`;
        }
        const directProd = productBnByKey.get(trimmed.toLowerCase());
        return directProd
          ? resolveLocalizedRecordField(directProd.name, directProd.nameBn, lang, 'product')
          : localizeLedgerText(trimmed, lang, 'product');
      })
      .join(', ');
  };

  const openEditModal = (r: (typeof rows)[number]) => {
    setEditingRowId(r.id);
    setEditDueDate(r.dueDate || '');
    setEditTotalAmount(String(r.totalAmount));
    setEditCreditAmount(String(r.creditInitial));
    setEditNote(r.note ? localizeLedgerText(r.note, lang, 'note') : '');
    setEditError(null);
    setEditWarnings({ total: false, credit: false, note: false });
  };

  const reportEditError = (err: FormFieldError) => {
    setEditError(err);
    scrollAndFocusField(err.fieldId);
  };

  const reportPayError = (err: FormFieldError) => {
    setPayError(err);
    scrollAndFocusField(err.fieldId);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    setEditError(null);
    const cleanEditNote = normalizeBanglaNFC(editNote.trim());
    if (
      lang === 'bn' &&
      (editWarnings.note || (cleanEditNote && !isStrictBanglaTextValid(cleanEditNote)))
    ) {
      reportEditError({
        fieldId: 'edit-ap-note',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'নোটের ঘরে বাংলায় লিখুন অথবা ঘরটি খালি রাখুন।',
      });
      return;
    }
    if (lang === 'bn' && editWarnings.total) {
      reportEditError({
        fieldId: 'edit-ap-total',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'মোট বিল শুধুমাত্র বাংলা সংখ্যায় (০-৯) লিখুন।',
      });
      return;
    }
    if (lang === 'bn' && editWarnings.credit) {
      reportEditError({
        fieldId: 'edit-ap-credit',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'বকেয়া পরিমাণ শুধুমাত্র বাংলা সংখ্যায় (০-৯) লিখুন।',
      });
      return;
    }

    const newTotal = round2(Number(editTotalAmount) || 0);
    const newCredit = round2(Number(editCreditAmount) || 0);

    if (newTotal <= 0) {
      reportEditError({
        fieldId: 'edit-ap-total',
        message:
          lang === 'bn' ? 'মোট পরিমাণ ০-এর বেশি হতে হবে।' : 'Total amount must be greater than zero.',
        suggestion:
          lang === 'bn'
            ? '০-এর বেশি একটি বৈধ মোট বিলের পরিমাণ লিখুন।'
            : 'Enter a positive total bill amount greater than 0.',
      });
      return;
    }
    if (newCredit < 0 || newCredit > newTotal + 0.01) {
      reportEditError({
        fieldId: 'edit-ap-credit',
        message:
          lang === 'bn'
            ? 'বকেয়া পরিমাণ ০ থেকে মোট বিলের মধ্যে হতে হবে।'
            : 'Credit amount must be between 0 and Total Amount.',
        suggestion:
          lang === 'bn'
            ? 'বকেয়া পরিমাণ মোট বিলের সমান বা তার কম রাখুন।'
            : 'Adjust the credit amount so it does not exceed the Total Bill Amount.',
      });
      return;
    }
    if (newCredit < editingRecord.settledLater - 0.01) {
      reportEditError({
        fieldId: 'edit-ap-credit',
        message:
          lang === 'bn'
            ? `বকেয়া পরিমাণ ইতিমধ্যে পরিশোধিত (${formatBDT(editingRecord.settledLater, lang)})-এর কম হতে পারবে না।`
            : `Credit amount cannot be less than already-settled payments (${formatBDT(editingRecord.settledLater, lang)}).`,
        suggestion:
          lang === 'bn'
            ? `ন্যূনতম ${formatBDT(editingRecord.settledLater, lang)} বা তার বেশি লিখুন।`
            : `Enter at least ${formatBDT(editingRecord.settledLater, lang)}.`,
      });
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
          reportEditError({
            fieldId: 'edit-ap-credit',
            message: formatDeficitSummary([cashDeficit], mfsAccounts, lang),
            suggestion:
              lang === 'bn'
                ? 'ক্যাশে পর্যাপ্ত ব্যালেন্স না থাকায় বকেয়া পরিমাণ বাড়িয়ে বা মোট বিল সমন্বয় করে সংরক্ষণ করুন।'
                : 'Increase the credit amount or adjust Total Bill to match available Cash.',
          });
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
    setPayError(null);
    const cleanPayNote = normalizeBanglaNFC(payNote.trim());
    if (lang === 'bn' && payWarnings.amount) {
      reportPayError({
        fieldId: 'ap-ar-pay-amount',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'পরিমাণ শুধুমাত্র বাংলা সংখ্যায় (০-৯) লিখুন।',
      });
      return;
    }
    if (lang === 'bn' && payWarnings.discount) {
      reportPayError({
        fieldId: 'ar-pay-discount',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'ছাড়ের ঘরে শুধুমাত্র বাংলা সংখ্যায় (০-৯) লিখুন।',
      });
      return;
    }
    if (
      lang === 'bn' &&
      (payWarnings.note || (cleanPayNote && !isStrictBanglaTextValid(cleanPayNote)))
    ) {
      reportPayError({
        fieldId: 'ap-ar-pay-note',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'নোটের ঘরে বাংলায় লিখুন অথবা ঘরটি খালি রাখুন।',
      });
      return;
    }
    const amt = round2(Number(payAmount) || 0);
    const disc = !isAP ? round2(Math.max(0, Number(payDiscount) || 0)) : 0;
    const totalSettled = round2(amt + disc);

    if (amt < 0 || disc < 0) {
      reportPayError({
        fieldId: 'ap-ar-pay-amount',
        message: lang === 'bn' ? 'ঋণাত্মক সংখ্যা গ্রহণযোগ্য নয়।' : 'Negative amounts are not allowed.',
      });
      return;
    }

    if (isAP ? amt <= 0 : totalSettled <= 0.005) {
      reportPayError({
        fieldId: 'ap-ar-pay-amount',
        message:
          lang === 'bn'
            ? isAP
              ? 'অনুগ্রহ করে ০-এর বেশি পরিমাণ লিখুন।'
              : 'আদায়ের পরিমাণ বা ছাড় ০-এর বেশি হতে হবে।'
            : isAP
            ? 'Please enter a payment amount greater than zero.'
            : 'Collection amount plus discount must be greater than zero.',
        suggestion:
          lang === 'bn'
            ? `সর্বোচ্চ বকেয়া ${formatBDT(activeRecord.outstanding, lang)} পর্যন্ত লিখুন।`
            : `Enter up to ${formatBDT(activeRecord.outstanding, lang)}.`,
      });
      return;
    }
    if (totalSettled > activeRecord.outstanding + 0.01) {
      reportPayError({
        fieldId: !isAP && disc > 0 ? 'ar-pay-discount' : 'ap-ar-pay-amount',
        message:
          !isAP && disc > 0
            ? lang === 'bn'
              ? `আদায় (${formatBDT(amt, lang)}) ও ছাড় (${formatBDT(disc, lang)})-এর যোগফল বকেয়া (${formatBDT(activeRecord.outstanding, lang)})-এর বেশি হতে পারবে না।`
              : `Received amount (${formatBDT(amt, lang)}) + Discount (${formatBDT(disc, lang)}) cannot exceed outstanding balance (${formatBDT(activeRecord.outstanding, lang)}).`
            : lang === 'bn'
            ? `পরিমাণ বকেয়া (${formatBDT(activeRecord.outstanding, lang)})-এর বেশি হতে পারবে না।`
            : `Amount cannot exceed outstanding balance (${formatBDT(activeRecord.outstanding, lang)}).`,
        suggestion:
          lang === 'bn'
            ? `মোট ${formatBDT(activeRecord.outstanding, lang)} বা তার কম রাখুন।`
            : `Keep the total within ${formatBDT(activeRecord.outstanding, lang)}.`,
      });
      return;
    }
    if (!payDate) {
      reportPayError({
        fieldId: 'ap-ar-pay-date',
        message: lang === 'bn' ? 'তারিখ নির্বাচন করুন।' : 'Please select a date.',
        suggestion:
          lang === 'bn'
            ? 'তারিখের ঘরে ক্লিক করে একটি বৈধ তারিখ দিন।'
            : 'Click the date field to pick a valid date.',
      });
      return;
    }

    if (isAP && apAvailableBalances) {
      const deficit = findSingleAccountDeficit(payAccount, amt, apAvailableBalances);
      if (deficit) {
        reportPayError({
          fieldId: 'ap-ar-pay-account',
          message: formatDeficitSummary([deficit], mfsAccounts, lang),
          suggestion:
            lang === 'bn'
              ? 'পর্যাপ্ত ব্যালেন্স আছে এমন অ্যাকাউন্ট নির্বাচন করুন অথবা পরিমাণ কমান।'
              : 'Choose an account with sufficient balance or reduce the payment amount.',
        });
        return;
      }
    }

    const settlements = buildGroupSettlements({
      group: activeRecord.group,
      amount: amt,
      discount: !isAP ? disc : 0,
      accountId: payAccount,
      date: payDate,
      note: cleanPayNote,
    });
    if (settlements.length > 0) {
      onAddSettlements(settlements);
    }
    setSelectedId(null);
    setPayAmount('');
    setPayDiscount('');
    setPayNote('');
    setPayError(null);
    setPayWarnings({ amount: false, discount: false, note: false });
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
              data-testid={isAP ? 'ap-due-reminder' : 'ar-due-reminder'}
              className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                isAP
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-950'
              }`}
            >
              <span className="inline-flex items-center gap-2 font-medium">
                <Clock className={`w-4 h-4 shrink-0 ${isAP ? 'text-amber-700' : 'text-emerald-700'}`} />
                <span>
                  {isAP
                    ? lang === 'bn'
                      ? `৩ দিনের মধ্যে দেয়: ${resolveLocalizedRecordField(r.partyName, partyBnLookup.get(normalizePartyKey(r.partyName))?.nameBn, 'bn', 'person')}-কে ${formatBDT(r.outstanding, lang)} পরিশোধ করুন।`
                      : `3 Days to Go: Pay Tk ${formatNumber(r.outstanding, 'en')} to ${resolveLocalizedRecordField(r.partyName, partyBnLookup.get(normalizePartyKey(r.partyName))?.nameBn, 'en', 'person')}.`
                    : lang === 'bn'
                    ? `৩ দিনের মধ্যে প্রাপ্য: ${resolveLocalizedRecordField(r.partyName, partyBnLookup.get(normalizePartyKey(r.partyName))?.nameBn, 'bn', 'person')}-এর কাছ থেকে ${formatBDT(r.outstanding, lang)} আদায় করুন।`
                    : `3 Days to Go: Receive Tk ${formatNumber(r.outstanding, 'en')} from ${resolveLocalizedRecordField(r.partyName, partyBnLookup.get(normalizePartyKey(r.partyName))?.nameBn, 'en', 'person')}.`}
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(r.id);
                  setPayAmount(String(r.outstanding));
                  setPayDiscount('');
                  setPayError(null);
                  setPayWarnings({ amount: false, discount: false, note: false });
                }}
                className={`min-h-[44px] px-4 py-2 rounded-lg text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer shrink-0 transition-colors ${
                  isAP ? 'bg-amber-700 hover:bg-amber-800' : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {isAP ? t('makePayment', lang) : t('collectPayment', lang)}
              </button>
            </div>
          ))}

          {overdueRows.map((r) => (
            <div
              key={`over-${r.id}`}
              data-testid={isAP ? 'ap-overdue-reminder' : 'ar-overdue-reminder'}
              className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                isAP
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : 'border-emerald-400 bg-emerald-50 text-emerald-950'
              }`}
            >
              <span className="inline-flex items-center gap-2 font-medium">
                <AlertTriangle className={`w-4 h-4 shrink-0 ${isAP ? 'text-red-700' : 'text-emerald-700'}`} />
                <span>
                  {lang === 'bn' ? 'মেয়াদোত্তীর্ণ' : 'Overdue'}: {resolvePartyDisplay(r.partyName)} ·{' '}
                  {formatBDT(r.outstanding, lang)} ({formatDateDDMMYYYY(r.dueDate, lang)})
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(r.id);
                  setPayAmount(String(r.outstanding));
                  setPayDiscount('');
                  setPayError(null);
                  setPayWarnings({ amount: false, discount: false, note: false });
                }}
                className={`min-h-[44px] px-4 py-2 rounded-lg text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer shrink-0 transition-colors ${
                  isAP ? 'bg-red-700 hover:bg-red-800' : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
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
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setProfilePartyName(r.partyName)}
                          className="text-left font-semibold text-blue-600 hover:text-blue-800 underline underline-offset-2 cursor-pointer"
                        >
                          {resolvePartyDisplay(r.partyName)}
                        </button>
                        {isAP &&
                          (r.supplySourceType === 'factory' ? (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold">
                              <Factory className="w-2.5 h-2.5" />
                              <span>{lang === 'bn' ? 'কারখানা' : 'Factory'}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold">
                              {lang === 'bn' ? 'ভেন্ডর' : 'Vendor'}
                            </span>
                          ))}
                      </div>
                      {r.entityName && (
                        <div className="text-xs text-[var(--text-muted)]">
                          {resolveEntityDisplay(r.partyName, r.entityName)}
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
                          <span>
                            {lang === 'bn' ? toBanglaDigits(r.phone) : toAsciiDigits(r.phone)}
                          </span>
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
                          aria-label={`${lang === 'bn' ? 'সম্পাদনা করুন' : 'Edit'} ${resolvePartyDisplay(r.partyName)}`}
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
                            setPayDiscount('');
                            setPayError(null);
                            setPayWarnings({ amount: false, discount: false, note: false });
                          }}
                          className={`min-h-[42px] px-4 py-2 rounded-lg text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer transition-colors ${
                            !isAP && r.outstanding > 0
                              ? 'bg-emerald-700 hover:bg-emerald-800'
                              : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)]'
                          }`}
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
                · {resolvePartyDisplay(editingRecord.partyName)}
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

            <FormErrorBanner error={editError} lang={lang} />

            <form noValidate onSubmit={handleEditSubmit} className="space-y-3">
              <div>
                <label htmlFor="edit-ap-due" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {lang === 'bn' ? 'নির্ধারিত তারিখ (মেয়াদ বাড়ান বা পরিবর্তন করুন)' : 'Due Date (Extend or adjust)'}
                </label>
                <DateInput
                  id="edit-ap-due"
                  lang={lang}
                  openCalendarOnClick
                  value={editDueDate}
                  onChange={(val) => {
                    setEditDueDate(val);
                    if (editError) setEditError(null);
                  }}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm ${fieldHighlightClass('edit-ap-due', editError?.fieldId)}`}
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
                    if (editError) setEditError(null);
                  }}
                  lang={lang}
                  onWarningChange={(w) => setEditWarnings((p) => ({ ...p, total: w }))}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm ${fieldHighlightClass('edit-ap-total', editError?.fieldId)}`}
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
                  onChangeValue={(val) => {
                    setEditCreditAmount(val);
                    if (editError) setEditError(null);
                  }}
                  lang={lang}
                  onWarningChange={(w) => setEditWarnings((p) => ({ ...p, credit: w }))}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm ${fieldHighlightClass('edit-ap-credit', editError?.fieldId)}`}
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
                  onChangeValue={(val) => {
                    setEditNote(val);
                    if (editError) setEditError(null);
                  }}
                  lang={lang}
                  domainHint="note"
                  onWarningChange={(w) => setEditWarnings((p) => ({ ...p, note: w }))}
                  className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('edit-ap-note', editError?.fieldId)}`}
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
            setPayDiscount('');
            setPayError(null);
            setPayWarnings({ amount: false, discount: false, note: false });
          }}
          ariaLabel={`${isAP ? t('makePayment', lang) : t('collectPayment', lang)} · ${resolvePartyDisplay(activeRecord.partyName)}`}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {isAP ? t('makePayment', lang) : t('collectPayment', lang)} · {resolvePartyDisplay(activeRecord.partyName)}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setPayDiscount('');
                  setPayError(null);
                  setPayWarnings({ amount: false, discount: false, note: false });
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
              <form noValidate onSubmit={handleSettlementSubmit} className="space-y-3">
                <FormErrorBanner error={payError} lang={lang} />
                <div>
                  <label htmlFor="ap-ar-pay-amount" className="block text-xs font-medium mb-1">
                    {isAP
                      ? lang === 'bn' ? 'পরিমাণ' : 'Amount'
                      : lang === 'bn' ? 'নগদ / অ্যাকাউন্টে আদায়' : 'Amount Received'}{' '}
                    *
                  </label>
                  <LocalizedNumberInput
                    id="ap-ar-pay-amount"
                    min={isAP ? '0.01' : '0'}
                    max={activeRecord.outstanding}
                    step="any"
                    required={isAP}
                    value={payAmount}
                    onChangeValue={(val) => {
                      setPayAmount(val);
                      if (payError) setPayError(null);
                    }}
                    lang={lang}
                    onWarningChange={(w) => setPayWarnings((p) => ({ ...p, amount: w }))}
                    className={`w-full min-h-[44px] px-3 rounded-lg border font-mono-num text-sm ${
                      apDeficit ? 'border-red-400' : 'border-[var(--border-hairline)]'
                    } ${fieldHighlightClass('ap-ar-pay-amount', payError?.fieldId)}`}
                  />
                </div>
                {!isAP && (
                  <>
                    <div>
                      <label htmlFor="ar-pay-discount" className="block text-xs font-medium mb-1">
                        {lang === 'bn' ? 'প্রদত্ত ছাড় (ঐচ্ছিক)' : 'Discount Given (optional)'}
                      </label>
                      <LocalizedNumberInput
                        id="ar-pay-discount"
                        data-testid="ar-pay-discount"
                        min="0"
                        max={activeRecord.outstanding}
                        step="any"
                        placeholder="0"
                        value={payDiscount}
                        onChangeValue={(val) => {
                          setPayDiscount(val);
                          if (payError) setPayError(null);
                        }}
                        lang={lang}
                        onWarningChange={(w) => setPayWarnings((p) => ({ ...p, discount: w }))}
                        className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm ${fieldHighlightClass('ar-pay-discount', payError?.fieldId)}`}
                      />
                    </div>
                    {((Number(payAmount) || 0) > 0 || (Number(payDiscount) || 0) > 0) && (
                      <div
                        data-testid="ar-settlement-breakdown"
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 p-2.5 text-xs space-y-1"
                      >
                        <div className="flex justify-between">
                          <span className="text-[var(--text-secondary)]">
                            {lang === 'bn' ? 'অ্যাকাউন্টে জমা' : 'Cash / Account Received'}
                          </span>
                          <span className="font-mono-num font-semibold text-[var(--accent-ink)]">
                            {formatBDT(round2(Number(payAmount) || 0), lang)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[var(--text-secondary)]">
                            {lang === 'bn' ? 'প্রদত্ত ছাড়' : 'Discount Allowed'}
                          </span>
                          <span className="font-mono-num font-semibold text-amber-700">
                            {formatBDT(round2(Math.max(0, Number(payDiscount) || 0)), lang)}
                          </span>
                        </div>
                        <div className="flex justify-between pt-1 border-t border-[var(--border-hairline)] font-bold">
                          <span>{lang === 'bn' ? 'মোট নিষ্পত্তি' : 'Total Receivable Settled'}</span>
                          <span className="font-mono-num">
                            {formatBDT(
                              round2((Number(payAmount) || 0) + Math.max(0, Number(payDiscount) || 0)),
                              lang
                            )}
                          </span>
                        </div>
                        <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                          <span>{lang === 'bn' ? 'অবশিষ্ট বকেয়া থাকবে' : 'Remaining Due After'}</span>
                          <span className="font-mono-num font-semibold">
                            {formatBDT(
                              Math.max(
                                0,
                                round2(
                                  activeRecord.outstanding -
                                    ((Number(payAmount) || 0) + Math.max(0, Number(payDiscount) || 0))
                                )
                              ),
                              lang
                            )}
                          </span>
                        </div>
                      </div>
                    )}
                  </>
                )}
                <div>
                  <label htmlFor="ap-ar-pay-account" className="block text-xs font-medium mb-1">
                    {lang === 'bn' ? 'অ্যাকাউন্ট' : 'Account'}
                  </label>
                  <select
                    id="ap-ar-pay-account"
                    value={payAccount}
                    onChange={(e) => {
                      setPayAccount(e.target.value);
                      if (payError) setPayError(null);
                    }}
                    className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('ap-ar-pay-account', payError?.fieldId)}`}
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
                    openCalendarOnClick
                    lang={lang}
                    value={payDate}
                    onChange={(nextIso) => {
                      setPayDate(nextIso);
                      if (payError) setPayError(null);
                    }}
                    className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] font-mono-num text-sm ${fieldHighlightClass('ap-ar-pay-date', payError?.fieldId)}`}
                  />
                </div>
                <BanglaTextInput
                  id="ap-ar-pay-note"
                  value={payNote}
                  onChangeValue={(val) => {
                    setPayNote(val);
                    if (payError) setPayError(null);
                  }}
                  lang={lang}
                  domainHint="note"
                  onWarningChange={(w) => setPayWarnings((p) => ({ ...p, note: w }))}
                  placeholder={lang === 'bn' ? 'নোট (ঐচ্ছিক)' : 'Note (optional)'}
                  className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('ap-ar-pay-note', payError?.fieldId)}`}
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
                    Record<
                      string,
                      { key: string; date: string; accountId: string; amount: number; discount: number }
                    >
                  >((acc, st) => {
                    const batchKey = `${st.date}::${st.accountId}::${st.createdAt}`;
                    if (!acc[batchKey]) {
                      acc[batchKey] = {
                        key: batchKey,
                        date: st.date,
                        accountId: st.accountId,
                        amount: round2(st.amount),
                        discount: round2(st.discount || 0),
                      };
                    } else {
                      acc[batchKey].amount = round2(acc[batchKey].amount + st.amount);
                      acc[batchKey].discount = round2(acc[batchKey].discount + (st.discount || 0));
                    }
                    return acc;
                  }, {})
                ).map((st) => (
                  <div key={st.key} className="flex items-center justify-between gap-2 py-1">
                    <span>
                      {formatDateDDMMYYYY(st.date, lang)} ·{' '}
                      {accountOptions.find((a) => a.id === st.accountId)?.label || st.accountId}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono-num">
                      <strong>{formatBDT(st.amount, lang)}</strong>
                      {st.discount > 0.005 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                          {lang === 'bn' ? 'ছাড়' : 'Disc'} -{formatBDT(st.discount, lang)}
                        </span>
                      )}
                    </span>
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
          onUpdatePartyProfile={onUpdatePartyProfile}
          onRename={(nextName) => setProfilePartyName(nextName)}
          onClose={() => setProfilePartyName(null)}
        />
      )}
    </div>
  );
};
