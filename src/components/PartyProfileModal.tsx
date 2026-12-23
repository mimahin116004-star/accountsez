import React, { useMemo, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  Factory,
  Mail,
  MapPin,
  Maximize2,
  Minimize2,
  Pencil,
  Phone,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { Language, LedgerData, Product, SupplySourceType } from '../types/ledger';
import {
  buildPartyLedgerStatement,
  buildPartyProfileSummary,
  ComputedLedgerState,
} from '../utils/accounting';
import { toAsciiDigits, toBanglaDigits } from '../utils/banglaInput';
import { localizeLedgerText, resolveLocalizedRecordField } from '../utils/bilingualEngine';
import { formatDateDDMMYYYY } from '../utils/dateDhaka';
import { formatBDT, formatNumber, getAccountDisplayName, t } from '../utils/i18n';
import { normalizePartyKey } from '../utils/invoice';
import type { GlobalPartyEditPayload } from '../utils/partyDirectory';
import { getUnitDisplayLabel } from '../utils/units';
import { CardBrushAccents } from './BrandDecoration';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { DismissibleOverlay } from './DismissibleOverlay';
import { EditPartyModal } from './EditPartyModal';

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  role: 'customer' | 'supplier';
  partyName: string;
  lang: Language;
  onUpdatePartyProfile?: (payload: GlobalPartyEditPayload) => void;
  onDeleteParty?: (role: 'customer' | 'supplier', partyName: string) => void;
  onRename?: (nextPartyName: string) => void;
  onClose: () => void;
}

export const PartyProfileModal: React.FC<Props> = ({
  ledger,
  ledgerState,
  role,
  partyName,
  lang,
  onUpdatePartyProfile,
  onDeleteParty,
  onRename,
  onClose,
}) => {
  const [historyFilter, setHistoryFilter] = useState<'all' | 'purchase' | 'sale'>('all');
  const [summaryCollapsed, setSummaryCollapsed] = useState(false);
  const [fullHistoryMode, setFullHistoryMode] = useState(false);
  const [ledgerCollapsed, setLedgerCollapsed] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const statement = useMemo(
    () => buildPartyLedgerStatement(ledger, role, partyName),
    [ledger, role, partyName]
  );

  const savedPartyRecord = useMemo(() => {
    const key = normalizePartyKey(partyName);
    const list =
      role === 'customer' ? ledger.savedCustomers || [] : ledger.savedSuppliers || [];
    return list.find((p) => normalizePartyKey(p.name) === key);
  }, [ledger.savedCustomers, ledger.savedSuppliers, role, partyName]);

  const effectiveSourceType: SupplySourceType | undefined = useMemo(() => {
    if (role !== 'supplier') return undefined;
    if (savedPartyRecord?.sourceType === 'factory' || savedPartyRecord?.sourceType === 'vendor') {
      return savedPartyRecord.sourceType;
    }
    const key = normalizePartyKey(partyName);
    const matchingPur = ledger.purchases.find(
      (p) => normalizePartyKey(p.supplierName) === key && p.supplySourceType
    );
    return matchingPur?.supplySourceType || 'vendor';
  }, [role, savedPartyRecord, ledger.purchases, partyName]);

  const profileSummary = useMemo(
    () => buildPartyProfileSummary(ledger, ledgerState, role, partyName),
    [ledger, ledgerState, role, partyName]
  );

  const buySellRecords = useMemo(
    () =>
      profileSummary.records.filter(
        (r) => r.kind === 'purchase' || r.kind === 'sale'
      ),
    [profileSummary.records]
  );

  const buyCount = useMemo(
    () => buySellRecords.filter((r) => r.kind === 'purchase').length,
    [buySellRecords]
  );
  const sellCount = useMemo(
    () => buySellRecords.filter((r) => r.kind === 'sale').length,
    [buySellRecords]
  );

  const filteredBuySellRecords = useMemo(() => {
    if (historyFilter === 'all') return buySellRecords;
    return buySellRecords.filter((r) => r.kind === historyFilter);
  }, [buySellRecords, historyFilter]);

  const partyRecordBn = useMemo(() => {
    const key = normalizePartyKey(partyName);
    let nameBn = savedPartyRecord?.nameBn;
    let entityNameBn = savedPartyRecord?.entityNameBn;
    let addressBn = savedPartyRecord?.addressBn;
    if (role === 'customer') {
      for (const s of ledger.sales) {
        if (normalizePartyKey(s.customerName) === key) {
          if (!nameBn && s.customerNameBn) nameBn = s.customerNameBn;
          if (!entityNameBn && s.customerEntityBn) entityNameBn = s.customerEntityBn;
          if (!addressBn && s.customerAddressBn) addressBn = s.customerAddressBn;
        }
      }
    } else {
      for (const p of ledger.purchases) {
        if (normalizePartyKey(p.supplierName) === key) {
          if (!nameBn && p.supplierNameBn) nameBn = p.supplierNameBn;
          if (!entityNameBn && p.supplierEntityBn) entityNameBn = p.supplierEntityBn;
          if (!addressBn && p.supplierAddressBn) addressBn = p.supplierAddressBn;
        }
      }
    }
    return { nameBn, entityNameBn, addressBn };
  }, [savedPartyRecord, role, ledger.sales, ledger.purchases, partyName]);

  const productByNameMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of ledger.products) {
      map.set(p.name.trim().toLowerCase(), p);
    }
    return map;
  }, [ledger.products]);

  const isSupplier = role === 'supplier';
  const mfsAccounts = ledger.profile.mfsAccounts || [];

  const localizeProductList = (rawSummary?: string) => {
    if (!rawSummary) return '';
    return rawSummary
      .split(',')
      .map((part) => {
        const trimmed = part.trim();
        const match = /^(.+?)\s*\(([^)]+)\)$/.exec(trimmed);
        if (match) {
          const prod = productByNameMap.get(match[1].trim().toLowerCase());
          const localizedName = prod
            ? resolveLocalizedRecordField(prod.name, prod.nameBn, lang, 'product')
            : localizeLedgerText(match[1].trim(), lang, 'product');
          const localizedSuffix = localizeLedgerText(match[2], lang, 'product');
          return `${localizedName} (${localizedSuffix})`;
        }
        const directProd = productByNameMap.get(trimmed.toLowerCase());
        return directProd
          ? resolveLocalizedRecordField(directProd.name, directProd.nameBn, lang, 'product')
          : localizeLedgerText(trimmed, lang, 'product');
      })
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

  const effectiveName = savedPartyRecord?.name || statement.name;
  const effectiveEntity = savedPartyRecord?.entityName || statement.entityName;
  const effectivePhone = savedPartyRecord?.phone || statement.phone;
  const effectiveEmail = savedPartyRecord?.email;
  const effectiveAddress = savedPartyRecord?.address;

  const displayPartyName = resolveLocalizedRecordField(
    effectiveName,
    partyRecordBn.nameBn,
    lang,
    'person'
  );

  return (
    <DismissibleOverlay
      onClose={onClose}
      ariaLabel={
        lang === 'bn' ? `${displayPartyName} খতিয়ান` : `${displayPartyName} ledger`
      }
    >
      <div
        className={`w-full ${
          fullHistoryMode ? 'max-w-4xl' : 'max-w-3xl'
        } rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-xl overflow-hidden flex flex-col max-h-[92vh]`}
      >
        {/* Full Header (Never truncated or clipped) */}
        <div
          data-testid="party-profile-header"
          className="shrink-0 relative px-4 sm:px-5 py-4 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60"
        >
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <CardBrushAccents corners="tr" tone="subtle" />
          </div>
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div
                className={`w-11 h-11 rounded-xl text-white flex items-center justify-center shrink-0 ${
                  isSupplier && effectiveSourceType === 'factory' ? 'bg-purple-700' : 'bg-[var(--accent)]'
                }`}
              >
                {isSupplier && effectiveSourceType === 'factory' ? (
                  <Factory className="w-5 h-5" />
                ) : (
                  <User className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[11px] font-semibold text-[var(--accent-ink)]">
                      {isSupplier
                        ? effectiveSourceType === 'factory'
                          ? lang === 'bn'
                            ? 'কারখানা খতিয়ান'
                            : 'Factory Ledger'
                          : lang === 'bn'
                          ? 'সরবরাহকারী খতিয়ান'
                          : 'Supplier Ledger'
                        : lang === 'bn'
                        ? 'ক্রেতা খতিয়ান'
                        : 'Customer Ledger'}
                    </p>
                    {isSupplier && effectiveSourceType === 'factory' && (
                      <span
                        data-testid="party-profile-factory-badge"
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold"
                      >
                        <Factory className="w-2.5 h-2.5" />
                        <span>{lang === 'bn' ? 'কারখানা সরবরাহ' : 'Supplied from Factory'}</span>
                      </span>
                    )}
                  </div>

                  {/* Mobile action buttons right-aligned beside role label so full name spans 100% width below */}
                  <div className="flex sm:hidden items-center gap-1.5 shrink-0">
                    {onUpdatePartyProfile && (
                      <button
                        type="button"
                        onClick={() => setShowEditModal(true)}
                        className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent-ink)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'এডিট' : 'Edit'}</span>
                      </button>
                    )}
                    {onDeleteParty && (
                      <button
                        type="button"
                        data-testid="party-profile-delete-btn-mobile"
                        onClick={() => setConfirmDeleteOpen(true)}
                        aria-label={lang === 'bn' ? 'প্রোফাইল মুছে ফেলুন' : 'Delete party'}
                        className="min-w-[32px] min-h-[32px] rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label={lang === 'bn' ? 'প্রোফাইল বন্ধ করুন' : 'Close profile'}
                      className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <h3
                  data-testid="party-profile-full-name"
                  className="mt-0.5 text-lg sm:text-xl font-bold text-[var(--text-primary)] leading-snug whitespace-normal break-words"
                >
                  {displayPartyName}
                </h3>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-secondary)]">
                  {effectiveEntity && (
                    <span className="inline-flex items-start gap-1.5 break-words">
                      <Building2 className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 mt-0.5" />
                      <span>
                        {resolveLocalizedRecordField(
                          effectiveEntity,
                          partyRecordBn.entityNameBn,
                          lang,
                          'business'
                        )}
                      </span>
                    </span>
                  )}
                  {effectivePhone && (
                    <a
                      href={`tel:${effectivePhone.replace(/\s+/g, '')}`}
                      className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-ink)] hover:underline whitespace-nowrap"
                    >
                      <Phone className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {lang === 'bn'
                          ? toBanglaDigits(effectivePhone)
                          : toAsciiDigits(effectivePhone)}
                      </span>
                    </a>
                  )}
                  {effectiveEmail && (
                    <span className="inline-flex items-center gap-1.5 break-all">
                      <Mail className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                      <span>{effectiveEmail}</span>
                    </span>
                  )}
                  {effectiveAddress && (
                    <span className="inline-flex items-start gap-1.5 break-words">
                      <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 mt-0.5" />
                      <span>
                        {resolveLocalizedRecordField(
                          effectiveAddress,
                          partyRecordBn.addressBn,
                          lang,
                          'address'
                        )}
                      </span>
                    </span>
                  )}
                </div>
                {savedPartyRecord?.notes && (
                  <p className="mt-1.5 text-xs text-[var(--text-muted)] whitespace-normal break-words">
                    {localizeLedgerText(savedPartyRecord.notes, lang, 'note')}
                  </p>
                )}
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-1.5 shrink-0">
              {onUpdatePartyProfile && (
                <button
                  type="button"
                  data-testid="party-profile-edit-btn"
                  onClick={() => setShowEditModal(true)}
                  className="min-h-[34px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent-ink)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'প্রোফাইল এডিট' : 'Edit Profile'}</span>
                </button>
              )}
              {onDeleteParty && (
                <button
                  type="button"
                  data-testid="party-profile-delete-btn"
                  onClick={() => setConfirmDeleteOpen(true)}
                  aria-label={lang === 'bn' ? 'মুছে ফেলুন' : 'Delete party'}
                  className="min-h-[34px] px-3 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'মুছে ফেলুন' : 'Delete'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label={lang === 'bn' ? 'প্রোফাইল বন্ধ করুন' : 'Close profile'}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Body: Collapsible Totals Summary + Buy & Sell History + Ledger Statement */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Collapsible Summary Card */}
          <div
            data-testid="party-summary-card"
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden"
          >
            <button
              type="button"
              data-testid="party-summary-collapse-toggle"
              aria-expanded={!summaryCollapsed}
              onClick={() => setSummaryCollapsed((prev) => !prev)}
              className="w-full px-4 py-2.5 bg-[var(--bg-subtle)]/45 hover:bg-[var(--bg-subtle)]/75 flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer transition-colors"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  {lang === 'bn' ? 'বিল, পরিশোধ ও বকেয়া সারাংশ' : 'Totals Summary'}
                </span>
                {summaryCollapsed && (
                  <span className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                    {billedLabel}: {formatBDT(statement.totalBilled, lang)} · {settledLabel}:{' '}
                    <span className="text-emerald-700 font-semibold">
                      {formatBDT(statement.totalSettled, lang)}
                    </span>{' '}
                    · {lang === 'bn' ? 'নিট বাকি' : 'Due'}:{' '}
                    <span className="text-amber-900 font-bold">
                      {formatBDT(statement.netDue, lang)}
                    </span>
                  </span>
                )}
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-ink)] shrink-0">
                <span>
                  {summaryCollapsed
                    ? lang === 'bn'
                      ? 'সারাংশ দেখুন'
                      : 'Show Totals'
                    : lang === 'bn'
                    ? 'সারাংশ লুকান'
                    : 'Collapse'}
                </span>
                {summaryCollapsed ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronUp className="w-4 h-4" />
                )}
              </span>
            </button>

            {!summaryCollapsed && (
              <div data-testid="party-summary-body" className="p-3.5 space-y-2.5 border-t border-[var(--border-hairline)]">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/30 px-3.5 py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-[var(--text-secondary)]">
                      {lang === 'bn' ? 'মোট ক্রয় (Buy)' : 'Total Bought (Purchases)'}
                    </span>
                    <span className="font-mono-num font-bold text-blue-700">
                      {formatBDT(profileSummary.totalPurchases, lang)}
                    </span>
                  </div>
                  <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/30 px-3.5 py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-[var(--text-secondary)]">
                      {lang === 'bn' ? 'মোট বিক্রয় (Sell)' : 'Total Sold (Sales)'}
                    </span>
                    <span className="font-mono-num font-bold text-emerald-700">
                      {formatBDT(profileSummary.totalSales, lang)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Buy & Sell History */}
          <div data-testid="party-buy-sell-history" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-[var(--text-secondary)]">
                {lang === 'bn' ? 'ক্রয় ও বিক্রয় ইতিহাস (Buy & Sell)' : 'Buy & Sell History'} (
                {formatNumber(buySellRecords.length, lang)})
              </h4>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px]">
                  {(
                    [
                      {
                        id: 'all',
                        label: lang === 'bn' ? `সব (${formatNumber(buySellRecords.length, lang)})` : `All (${buySellRecords.length})`,
                      },
                      {
                        id: 'purchase',
                        label: lang === 'bn' ? `ক্রয় (${formatNumber(buyCount, lang)})` : `Buy (${buyCount})`,
                      },
                      {
                        id: 'sale',
                        label: lang === 'bn' ? `বিক্রয় (${formatNumber(sellCount, lang)})` : `Sell (${sellCount})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setHistoryFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                        historyFilter === tab.id
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  data-testid="party-full-history-toggle"
                  aria-pressed={fullHistoryMode}
                  onClick={() => {
                    setFullHistoryMode((prev) => {
                      const next = !prev;
                      if (next) setSummaryCollapsed(true);
                      return next;
                    });
                  }}
                  className={`min-h-[30px] px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    fullHistoryMode
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--accent-ink)] hover:bg-[var(--accent-soft)]'
                  }`}
                >
                  {fullHistoryMode ? (
                    <>
                      <Minimize2 className="w-3 h-3" />
                      <span>{lang === 'bn' ? 'স্বাভাবিক ভিউ' : 'Standard View'}</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3 h-3" />
                      <span>{lang === 'bn' ? 'সম্পূর্ণ ইতিহাস দেখুন' : 'Full History'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {filteredBuySellRecords.length === 0 ? (
              <p className="py-4 text-center text-xs text-[var(--text-muted)] border border-[var(--border-hairline)] rounded-xl">
                {lang === 'bn' ? 'এই বিভাগে কোনো ক্রয় বা বিক্রয় রেকর্ড নেই।' : 'No buy or sell records match this filter.'}
              </p>
            ) : (
              <div className="overflow-x-auto border border-[var(--border-hairline)] rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
                      <th className="py-2 px-3 font-semibold">{t('date', lang)}</th>
                      <th className="py-2 px-3 font-semibold">{lang === 'bn' ? 'ধরন' : 'Type'}</th>
                      <th className="py-2 px-3 font-semibold">{t('goodsName', lang)}</th>
                      <th className="py-2 px-3 font-semibold text-right">{t('quantity', lang)}</th>
                      {fullHistoryMode && (
                        <th className="py-2 px-3 font-semibold text-right">
                          {lang === 'bn' ? 'একক দর' : 'Unit Rate'}
                        </th>
                      )}
                      <th className="py-2 px-3 font-semibold text-right">{lang === 'bn' ? 'মোট মূল্য' : 'Total'}</th>
                      {fullHistoryMode && (
                        <th className="py-2 px-3 font-semibold text-right">
                          {lang === 'bn' ? 'পরিশোধিত/আদায়' : 'Settled'}
                        </th>
                      )}
                      <th className="py-2 px-3 font-semibold text-right">{lang === 'bn' ? 'বকেয়া' : 'Due'}</th>
                      {fullHistoryMode && (
                        <th className="py-2 px-3 font-semibold whitespace-nowrap">
                          {lang === 'bn' ? 'নির্ধারিত তারিখ' : 'Due Date'}
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {filteredBuySellRecords.map((rec) => {
                      const isBuy = rec.kind === 'purchase';
                      const unitRate =
                        rec.quantity && rec.quantity > 0 ? rec.totalAmount / rec.quantity : undefined;
                      return (
                        <tr key={rec.id} className="hover:bg-[var(--bg-subtle)]/40">
                          <td className="py-2 px-3 font-mono-num whitespace-nowrap text-[var(--text-secondary)]">
                            {formatDateDDMMYYYY(rec.date, lang)}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                                isBuy
                                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {isBuy
                                ? effectiveSourceType === 'factory'
                                  ? lang === 'bn'
                                    ? 'কারখানা সরবরাহ'
                                    : 'Factory Supply'
                                  : lang === 'bn'
                                  ? 'ক্রয় (Buy)'
                                  : 'Buy'
                                : lang === 'bn'
                                ? 'বিক্রয় (Sell)'
                                : 'Sell'}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-medium text-[var(--text-primary)]">
                            {(() => {
                              const prod = productByNameMap.get(rec.productName.trim().toLowerCase());
                              return prod
                                ? resolveLocalizedRecordField(prod.name, prod.nameBn, lang, 'product')
                                : localizeLedgerText(rec.productName, lang, 'product');
                            })()}
                          </td>
                          <td className="py-2 px-3 text-right font-mono-num whitespace-nowrap">
                            {rec.quantity !== undefined
                              ? `${formatNumber(rec.quantity, lang)} ${
                                  rec.unit ? getUnitDisplayLabel(rec.unit, lang) : ''
                                }`
                              : '—'}
                          </td>
                          {fullHistoryMode && (
                            <td className="py-2 px-3 text-right font-mono-num whitespace-nowrap text-[var(--text-secondary)]">
                              {unitRate !== undefined ? formatBDT(unitRate, lang) : '—'}
                            </td>
                          )}
                          <td className="py-2 px-3 text-right font-mono-num font-semibold whitespace-nowrap">
                            {formatBDT(rec.totalAmount, lang)}
                          </td>
                          {fullHistoryMode && (
                            <td className="py-2 px-3 text-right font-mono-num whitespace-nowrap text-emerald-700 font-medium">
                              {formatBDT(rec.settledAmount, lang)}
                            </td>
                          )}
                          <td className="py-2 px-3 text-right font-mono-num whitespace-nowrap">
                            {rec.outstandingAmount > 0 ? (
                              <span className="font-semibold text-amber-800">
                                {formatBDT(rec.outstandingAmount, lang)}
                              </span>
                            ) : rec.isNoPayable ? (
                              <span className="text-purple-700 font-medium">
                                {lang === 'bn' ? 'দেনা নেই (ঐচ্ছিক)' : 'No Payable'}
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-medium">
                                {lang === 'bn' ? 'পরিশোধিত' : 'Settled'}
                              </span>
                            )}
                          </td>
                          {fullHistoryMode && (
                            <td className="py-2 px-3 font-mono-num whitespace-nowrap text-[var(--text-secondary)]">
                              {rec.dueDate ? formatDateDDMMYYYY(rec.dueDate, lang) : '—'}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {!fullHistoryMode && (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
              <button
                type="button"
                data-testid="party-ledger-collapse-toggle"
                aria-expanded={!ledgerCollapsed}
                onClick={() => setLedgerCollapsed((prev) => !prev)}
                className="w-full px-4 py-2.5 bg-[var(--bg-subtle)]/45 hover:bg-[var(--bg-subtle)]/75 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
              >
                <span className="text-xs font-bold text-[var(--text-secondary)]">
                  {lang === 'bn' ? 'খতিয়ান বিবরণী (চলতি জের)' : 'Ledger Statement'} (
                  {formatNumber(statement.entries.length, lang)})
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-ink)] shrink-0">
                  <span>
                    {ledgerCollapsed
                      ? lang === 'bn'
                        ? 'বিবরণী দেখুন'
                        : 'Show'
                      : lang === 'bn'
                      ? 'লুকান'
                      : 'Collapse'}
                  </span>
                  {ledgerCollapsed ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronUp className="w-4 h-4" />
                  )}
                </span>
              </button>

              {!ledgerCollapsed && (
                <div className="border-t border-[var(--border-hairline)]">
                  {statement.entries.length === 0 ? (
                    <p className="py-6 text-center text-sm text-[var(--text-muted)]">
                      {lang === 'bn' ? 'কোনো লেনদেন পাওয়া যায়নি।' : 'No transactions recorded yet.'}
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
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
                                : toAsciiDigits(entry.invoiceNumber)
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
                                      <span
                                        className={`font-semibold ${
                                          entry.amount === 0 && isSupplier && effectiveSourceType === 'factory'
                                            ? 'text-purple-700'
                                            : 'text-amber-800'
                                        }`}
                                      >
                                        +{formatBDT(entry.amount, lang)}
                                      </span>
                                      <span className="text-[10px] font-medium text-[var(--text-muted)]">
                                        {entry.amount === 0 && isSupplier && effectiveSourceType === 'factory'
                                          ? lang === 'bn'
                                            ? 'দেনা নেই (ঐচ্ছিক)'
                                            : 'No payable'
                                          : lang === 'bn'
                                          ? 'নতুন বকেয়া'
                                          : 'Due added'}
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
              )}
            </div>
          )}
        </div>
      </div>

      {showEditModal && onUpdatePartyProfile && (
        <EditPartyModal
          lang={lang}
          initialMode="edit"
          initialParty={{
            role,
            ...(isSupplier ? { sourceType: effectiveSourceType } : {}),
            originalName: effectiveName,
            name: effectiveName,
            nameBn: partyRecordBn.nameBn,
            entityName: effectiveEntity,
            entityNameBn: partyRecordBn.entityNameBn,
            phone: effectivePhone,
            email: effectiveEmail,
            address: effectiveAddress,
            addressBn: partyRecordBn.addressBn,
            addressType: savedPartyRecord?.addressType,
            category: savedPartyRecord?.category,
            notes: savedPartyRecord?.notes,
            status: savedPartyRecord?.status || 'active',
          }}
          onSave={(payload) => {
            onUpdatePartyProfile(payload);
            if (payload.name && payload.name !== partyName) {
              onRename?.(payload.name);
            }
          }}
          onClose={() => setShowEditModal(false)}
        />
      )}

      <ConfirmDeleteModal
        open={confirmDeleteOpen}
        lang={lang}
        message={
          buySellRecords.length > 0
            ? lang === 'bn'
              ? `"${displayPartyName}" এবং এর সাথে যুক্ত ${formatNumber(buySellRecords.length, lang)}টি লেনদেন স্থায়ীভাবে মুছে ফেলতে চান?`
              : `Delete "${displayPartyName}" and its ${buySellRecords.length} linked transaction${buySellRecords.length === 1 ? '' : 's'}?`
            : lang === 'bn'
            ? `"${displayPartyName}" স্থায়ীভাবে মুছে ফেলতে চান?`
            : `Delete "${displayPartyName}"?`
        }
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          onDeleteParty?.(role, effectiveName);
          onClose();
        }}
      />
    </DismissibleOverlay>
  );
};
