import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  Calendar,
  Factory,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  Star,
  Tag,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { Language, LedgerData, PartyStatus } from '../types/ledger';
import type { ComputedLedgerState } from '../utils/accounting';
import { toAsciiDigits, toBanglaDigits } from '../utils/banglaInput';
import { localizeLedgerText, resolveLocalizedRecordField } from '../utils/bilingualEngine';
import { formatMonthLabel, getDhakaMonthKey } from '../utils/dateDhaka';
import { formatBDT, formatNumber } from '../utils/i18n';
import { normalizePartyKey } from '../utils/invoice';
import {
  buildPartyDirectory,
  type GlobalPartyEditPayload,
  type PartyDirectoryRecord,
  type RankingPeriod,
  type StarRank,
} from '../utils/partyDirectory';
import { CardBrushAccents } from './BrandDecoration';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { EditPartyModal } from './EditPartyModal';
import { PartyProfileModal } from './PartyProfileModal';

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  selectedMonth: string;
  lang: Language;
  onUpdatePartyProfile: (payload: GlobalPartyEditPayload) => void;
  onDeleteParty?: (role: 'customer' | 'supplier', partyName: string) => void;
}

const StarTierBadge: React.FC<{ starRank: StarRank; lang: Language }> = ({ starRank, lang }) => {
  if (starRank === 0) return null;
  const starCount = starRank;
  const label =
    starRank === 3
      ? lang === 'bn'
        ? '৩-স্টার শীর্ষ'
        : '3-Star Top'
      : starRank === 2
      ? lang === 'bn'
        ? '২-স্টার'
        : '2-Star'
      : lang === 'bn'
      ? '১-স্টার'
      : '1-Star';

  return (
    <span
      data-testid={`star-badge-${starRank}`}
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border ${
        starRank === 3
          ? 'bg-amber-100 text-amber-900 border-amber-300'
          : starRank === 2
          ? 'bg-amber-50 text-amber-800 border-amber-200'
          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
      }`}
    >
      <span className="inline-flex items-center gap-0.5" aria-hidden="true">
        {Array.from({ length: starCount }).map((_, idx) => (
          <Star
            key={idx}
            className={`w-3 h-3 ${
              starRank === 3
                ? 'fill-amber-500 text-amber-600'
                : starRank === 2
                ? 'fill-amber-400 text-amber-600'
                : 'fill-slate-400 text-slate-600'
            }`}
          />
        ))}
      </span>
      <span>{label}</span>
    </span>
  );
};

export const PartiesDirectoryView: React.FC<Props> = ({
  ledger,
  ledgerState,
  selectedMonth,
  lang,
  onUpdatePartyProfile,
  onDeleteParty,
}) => {
  const [rankingPeriod, setRankingPeriod] = useState<RankingPeriod>('monthly');
  const [roleFilter, setRoleFilter] = useState<'all' | 'customer' | 'supplier' | 'factory'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | PartyStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [editingModal, setEditingModal] = useState<{
    mode: 'create' | 'edit';
    party?: PartyDirectoryRecord;
  } | null>(null);
  const [ledgerParty, setLedgerParty] = useState<{
    role: 'customer' | 'supplier';
    name: string;
  } | null>(null);
  const [pendingDeleteParty, setPendingDeleteParty] = useState<PartyDirectoryRecord | null>(null);

  const targetMonth = useMemo(
    () => selectedMonth || getDhakaMonthKey(),
    [selectedMonth]
  );

  const directory = useMemo(() => {
    const all = buildPartyDirectory(ledger, {
      period: rankingPeriod,
      monthKey: targetMonth,
      roleFilter: 'all',
    });
    const customers = all.filter((r) => r.role === 'customer');
    const suppliers = all.filter((r) => r.role === 'supplier');
    const factories = suppliers.filter((r) => r.sourceType === 'factory');
    const topCustomers = customers.filter((r) => r.starRank > 0);
    const topSuppliers = suppliers.filter((r) => r.starRank > 0);
    return { all, customers, suppliers, factories, topCustomers, topSuppliers };
  }, [ledger, rankingPeriod, targetMonth]);

  const outstandingMaps = useMemo(() => {
    const arMap = new Map<string, number>();
    const apMap = new Map<string, number>();
    for (const r of ledgerState.receivables) {
      if (r.outstandingAmount > 0) {
        const k = normalizePartyKey(r.customerName);
        arMap.set(k, (arMap.get(k) || 0) + r.outstandingAmount);
      }
    }
    for (const p of ledgerState.payables) {
      if (p.outstandingAmount > 0) {
        const k = normalizePartyKey(p.supplierName);
        apMap.set(k, (apMap.get(k) || 0) + p.outstandingAmount);
      }
    }
    return { arMap, apMap };
  }, [ledgerState.receivables, ledgerState.payables]);

  const spellingCorpus = useMemo(() => {
    const words = new Set<string>();
    for (const p of directory.all) {
      if (p.name) words.add(p.name);
      if (p.entityName) words.add(p.entityName);
      if (p.address) words.add(p.address);
    }
    return Array.from(words);
  }, [directory]);

  const filteredRecords = useMemo(() => {
    const base =
      roleFilter === 'customer'
        ? directory.customers
        : roleFilter === 'factory'
        ? directory.factories
        : roleFilter === 'supplier'
        ? directory.suppliers
        : [...directory.all].sort((a, b) => {
            if (b.starRank !== a.starRank) return b.starRank - a.starRank;
            if (Math.abs(b.rankMetricVolume - a.rankMetricVolume) > 0.005) {
              return b.rankMetricVolume - a.rankMetricVolume;
            }
            return a.name.localeCompare(b.name);
          });

    const q = searchQuery.trim().toLowerCase();
    return base.filter((rec) => {
      if (statusFilter !== 'all' && rec.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        rec.name,
        rec.nameBn || '',
        rec.entityName || '',
        rec.entityNameBn || '',
        rec.phone || '',
        rec.email || '',
        rec.address || '',
        rec.addressBn || '',
        rec.category || '',
        rec.notes || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [directory, roleFilter, statusFilter, searchQuery]);

  const statusLabel = (s: PartyStatus) => {
    if (s === 'prospect') return lang === 'bn' ? 'সম্ভাব্য' : 'Prospect';
    if (s === 'inactive') return lang === 'bn' ? 'নিষ্ক্রিয়' : 'Inactive';
    return lang === 'bn' ? 'সক্রিয়' : 'Active';
  };

  const renderTopRankList = (
    title: string,
    items: PartyDirectoryRecord[],
    roleKind: 'customer' | 'supplier'
  ) => (
    <div className="aez-card-decorated rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
      <CardBrushAccents corners="tr" tone="subtle" />
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-[var(--accent-ink)]" />
          <h3 className="text-sm font-bold text-[var(--text-primary)]">{title}</h3>
        </div>
        <span className="text-[11px] font-medium text-[var(--text-muted)]">
          {rankingPeriod === 'monthly'
            ? lang === 'bn'
              ? 'মাসিক বিক্রয় অবদান'
              : 'Monthly Sales Volume'
            : lang === 'bn'
            ? 'বাৎসরিক বিক্রয় অবদান'
            : 'Annual Sales Volume'}
        </span>
      </div>

      {items.length === 0 ? (
        <p className="relative z-10 py-4 text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-hairline)] rounded-xl text-center">
          {lang === 'bn'
            ? 'এই সময়কালে র‍্যাংকিংয়ের জন্য পর্যাপ্ত বিক্রয় বা সরবরাহ তথ্য নেই।'
            : 'No ranked transactions recorded yet for this period.'}
        </p>
      ) : (
        <div className="relative z-10 space-y-2">
          {items.map((rec) => (
            <div
              key={`${roleKind}-rank-${rec.id}`}
              data-testid={`top-performer-${roleKind}-${rec.starRank}`}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 px-3.5 py-2.5 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <StarTierBadge starRank={rec.starRank} lang={lang} />
                  {rec.role === 'supplier' && rec.sourceType === 'factory' && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold">
                      <Factory className="w-2.5 h-2.5" />
                      <span>{lang === 'bn' ? 'কারখানা' : 'Factory'}</span>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setLedgerParty({ role: rec.role, name: rec.name })}
                    className="text-sm font-bold text-[var(--text-primary)] hover:text-[var(--accent-ink)] hover:underline truncate cursor-pointer text-left"
                  >
                    {resolveLocalizedRecordField(
                      rec.name,
                      rec.nameBn,
                      lang,
                      rec.role === 'supplier' && rec.sourceType === 'factory' ? 'business' : 'person'
                    )}
                  </button>
                </div>
                {rec.entityName && (
                  <p className="text-[11px] text-[var(--text-muted)] truncate">
                    {resolveLocalizedRecordField(rec.entityName, rec.entityNameBn, lang, 'business')}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right">
                  <div className="text-xs sm:text-sm font-bold font-mono-num text-[var(--text-primary)]">
                    {formatBDT(rec.rankMetricVolume, lang)}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    {roleKind === 'customer'
                      ? lang === 'bn'
                        ? 'মোট ক্রয় (ক্রেতা)'
                        : 'Sales Contribution'
                      : rec.salesContribution > 0
                      ? lang === 'bn'
                        ? 'পণ্যের বিক্রয় আয়'
                        : 'Product Sales'
                      : lang === 'bn'
                      ? 'সরবরাহ ক্রয়'
                      : 'Purchase Vol.'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingModal({ mode: 'edit', party: rec })}
                  aria-label={
                    lang === 'bn'
                      ? `${resolveLocalizedRecordField(rec.name, rec.nameBn, lang, 'person')} এডিট করুন`
                      : `Edit ${resolveLocalizedRecordField(rec.name, rec.nameBn, lang, 'person')}`
                  }
                  className="min-w-[32px] min-h-[32px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] text-[var(--text-secondary)] hover:text-[var(--accent-ink)] flex items-center justify-center cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const periodHeading =
    rankingPeriod === 'monthly'
      ? formatMonthLabel(targetMonth, lang)
      : lang === 'bn'
      ? toBanglaDigits(targetMonth.slice(0, 4))
      : targetMonth.slice(0, 4);

  return (
    <div className="space-y-5">
      {/* Page Top Header + Controls */}
      <div className="aez-card-decorated rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <CardBrushAccents corners="tr" tone="subtle" />
        <div className="relative z-10 min-w-0">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[var(--accent-ink)]" />
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              {lang === 'bn'
                ? 'সম্ভাব্য ক্রেতা ও সরবরাহকারী ডিরেক্টরি'
                : 'Potential Customer & Suppliers'}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
            {lang === 'bn'
              ? '৩/২/১-স্টার শীর্ষ পারফর্মার র‍্যাংকিং ও ক্রেতা, সরবরাহকারী ও কারখানার গ্লোবাল প্রোফাইল ম্যানেজমেন্ট'
              : '3/2/1-star performance rankings, prospects, suppliers, factories, and synced profile directory.'}
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Monthly / Annual Ranking Toggle */}
          <div className="inline-flex items-center p-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70">
            <button
              type="button"
              data-testid="parties-period-monthly"
              onClick={() => setRankingPeriod('monthly')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                rankingPeriod === 'monthly'
                  ? 'bg-[var(--accent)] text-white aez-gradient-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'মাসিক' : 'Monthly'}</span>
            </button>
            <button
              type="button"
              data-testid="parties-period-annual"
              onClick={() => setRankingPeriod('annual')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                rankingPeriod === 'annual'
                  ? 'bg-[var(--accent)] text-white aez-gradient-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>{lang === 'bn' ? 'বাৎসরিক' : 'Annual'}</span>
            </button>
          </div>

          <button
            type="button"
            data-testid="parties-add-btn"
            onClick={() => setEditingModal({ mode: 'create' })}
            className="aez-btn-brush min-h-[40px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>
              {lang === 'bn' ? 'নতুন ক্রেতা / সরবরাহকারী' : 'Add Prospect / Supplier'}
            </span>
          </button>
        </div>
      </div>

      {/* 3 / 2 / 1 Star Performance Ranking Strips */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {renderTopRankList(
          lang === 'bn'
            ? `শীর্ষ ক্রেতা র‍্যাংকিং (${periodHeading})`
            : `Top Ranked Customers (${periodHeading})`,
          directory.topCustomers,
          'customer'
        )}
        {renderTopRankList(
          lang === 'bn'
            ? `শীর্ষ সরবরাহকারী ও কারখানা র‍্যাংকিং (${periodHeading})`
            : `Top Ranked Suppliers & Factories (${periodHeading})`,
          directory.topSuppliers,
          'supplier'
        )}
      </div>

      {/* Directory Filter Bar & Unified Directory Table */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="p-4 border-b border-[var(--border-hairline)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                {
                  id: 'all',
                  label:
                    lang === 'bn'
                      ? `সকল (${formatNumber(directory.all.length, lang)})`
                      : `All (${directory.all.length})`,
                },
                {
                  id: 'customer',
                  label:
                    lang === 'bn'
                      ? `ক্রেতা ও সম্ভাব্য (${formatNumber(directory.customers.length, lang)})`
                      : `Customers & Prospects (${directory.customers.length})`,
                },
                {
                  id: 'supplier',
                  label:
                    lang === 'bn'
                      ? `সরবরাহকারী (${formatNumber(directory.suppliers.length, lang)})`
                      : `Suppliers & Sources (${directory.suppliers.length})`,
                },
                {
                  id: 'factory',
                  label:
                    lang === 'bn'
                      ? `কারখানা (${formatNumber(directory.factories.length, lang)})`
                      : `Factories (${directory.factories.length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`parties-filter-${tab.id}`}
                onClick={() => setRoleFilter(tab.id)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  roleFilter === tab.id
                    ? 'bg-[var(--accent)] text-white border-[var(--accent)] aez-gradient-active'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {tab.label}
              </button>
            ))}

            <select
              aria-label={lang === 'bn' ? 'অবস্থা অনুযায়ী ফিল্টার' : 'Filter by status'}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | PartyStatus)}
              className="min-h-[34px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
            >
              <option value="all">{lang === 'bn' ? 'সব স্ট্যাটাস' : 'All Statuses'}</option>
              <option value="active">{lang === 'bn' ? 'সক্রিয়' : 'Active'}</option>
              <option value="prospect">{lang === 'bn' ? 'সম্ভাব্য' : 'Prospect'}</option>
              <option value="inactive">{lang === 'bn' ? 'নিষ্ক্রিয়' : 'Inactive'}</option>
            </select>
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              data-testid="parties-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                lang === 'bn'
                  ? 'নাম, প্রতিষ্ঠান, ফোন বা নোট খুঁজুন...'
                  : 'Search name, entity, phone, notes...'
              }
              className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 text-xs sm:text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </div>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-medium text-[var(--text-secondary)]">
              {lang === 'bn'
                ? 'কোনো ক্রেতা বা সরবরাহকারী পাওয়া যায়নি।'
                : 'No matching customers, prospects, or suppliers found.'}
            </p>
            <button
              type="button"
              onClick={() => setEditingModal({ mode: 'create' })}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {lang === 'bn' ? 'প্রথম প্রোফাইল যোগ করুন' : 'Add your first profile'}
              </span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              data-testid="parties-directory-table"
              className="w-full text-left border-collapse text-xs sm:text-sm"
            >
              <thead>
                <tr className="bg-[var(--bg-subtle)]/70 border-b border-[var(--border-hairline)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3 px-4 font-semibold">
                    {lang === 'bn' ? 'নাম ও প্রতিষ্ঠান' : 'Party & Company'}
                  </th>
                  <th className="py-3 px-3 font-semibold">
                    {lang === 'bn' ? 'র‍্যাংক ও ধরন' : 'Rank & Role'}
                  </th>
                  <th className="py-3 px-3 font-semibold">
                    {lang === 'bn' ? 'যোগাযোগ ও ঠিকানা' : 'Contact & Address'}
                  </th>
                  <th className="py-3 px-3 font-semibold text-right">
                    {rankingPeriod === 'monthly'
                      ? lang === 'bn'
                        ? 'মাসিক লেনদেন'
                        : 'Period Volume'
                      : lang === 'bn'
                      ? 'বাৎসরিক লেনদেন'
                      : 'Annual Volume'}
                  </th>
                  <th className="py-3 px-3 font-semibold text-right">
                    {lang === 'bn' ? 'বকেয়া জের' : 'Due Balance'}
                  </th>
                  <th className="py-3 px-4 font-semibold text-right">
                    {lang === 'bn' ? 'অ্যাকশন' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {filteredRecords.map((rec) => {
                  const key = normalizePartyKey(rec.name);
                  const dueAmount =
                    rec.role === 'customer'
                      ? outstandingMaps.arMap.get(key) || 0
                      : outstandingMaps.apMap.get(key) || 0;

                  return (
                    <tr
                      key={`${rec.role}-${rec.id}`}
                      data-testid={`party-row-${rec.name}`}
                      className="hover:bg-[var(--bg-subtle)]/35 transition-colors"
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="flex flex-col gap-0.5 min-w-[160px]">
                          <button
                            type="button"
                            onClick={() =>
                              setLedgerParty({ role: rec.role, name: rec.name })
                            }
                            className="text-left font-bold text-[var(--text-primary)] hover:text-[var(--accent-ink)] hover:underline cursor-pointer"
                          >
                            {resolveLocalizedRecordField(
                              rec.name,
                              rec.nameBn,
                              lang,
                              rec.role === 'supplier' && rec.sourceType === 'factory' ? 'business' : 'person'
                            )}
                          </button>
                          {rec.entityName && (
                            <span className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)]">
                              <Building2 className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                              <span>
                                {resolveLocalizedRecordField(
                                  rec.entityName,
                                  rec.entityNameBn,
                                  lang,
                                  'business'
                                )}
                              </span>
                            </span>
                          )}
                          {(rec.category || rec.notes) && (
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-muted)] mt-0.5">
                              {rec.category && (
                                <span className="inline-flex items-center gap-1 font-medium text-[var(--accent-ink)]">
                                  <Tag className="w-3 h-3" />
                                  {localizeLedgerText(rec.category, lang, 'business')}
                                </span>
                              )}
                              {rec.notes && (
                                <span className="truncate max-w-[220px]">
                                  · {localizeLedgerText(rec.notes, lang, 'note')}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top whitespace-nowrap space-y-1">
                        <div>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border ${
                              rec.role === 'customer'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : rec.sourceType === 'factory'
                                ? 'bg-purple-50 text-purple-800 border-purple-200'
                                : 'bg-blue-50 text-blue-800 border-blue-200'
                            }`}
                          >
                            {rec.role === 'supplier' && rec.sourceType === 'factory' && (
                              <Factory className="w-3 h-3 shrink-0" />
                            )}
                            <span>
                              {rec.role === 'customer'
                                ? lang === 'bn'
                                  ? 'ক্রেতা'
                                  : 'Customer'
                                : rec.sourceType === 'factory'
                                ? lang === 'bn'
                                  ? 'কারখানা'
                                  : 'Factory'
                                : lang === 'bn'
                                ? 'সরবরাহকারী'
                                : 'Supplier'}
                            </span>
                          </span>
                          <span className="ml-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                            {statusLabel(rec.status)}
                          </span>
                        </div>
                        {rec.starRank > 0 && (
                          <div>
                            <StarTierBadge starRank={rec.starRank} lang={lang} />
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top text-xs text-[var(--text-secondary)] space-y-0.5 min-w-[160px]">
                        {rec.phone && (
                          <div className="inline-flex items-center gap-1.5 font-mono-num mr-3">
                            <Phone className="w-3 h-3 text-[var(--text-muted)]" />
                            <span>
                              {lang === 'bn' ? toBanglaDigits(rec.phone) : toAsciiDigits(rec.phone)}
                            </span>
                          </div>
                        )}
                        {rec.email && (
                          <div className="inline-flex items-center gap-1.5 break-all">
                            <Mail className="w-3 h-3 text-[var(--text-muted)]" />
                            <span>{rec.email}</span>
                          </div>
                        )}
                        {rec.address && (
                          <div className="flex items-start gap-1.5 text-[11px] text-[var(--text-muted)]">
                            <MapPin className="w-3 h-3 shrink-0 mt-0.5" />
                            <span>
                              {resolveLocalizedRecordField(
                                rec.address,
                                rec.addressBn,
                                lang,
                                'address'
                              )}
                            </span>
                          </div>
                        )}
                        {!rec.phone && !rec.email && !rec.address && (
                          <span className="text-[var(--text-muted)]">—</span>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top text-right font-mono-num whitespace-nowrap">
                        <div className="font-bold text-[var(--text-primary)]">
                          {formatBDT(rec.rankMetricVolume, lang)}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {formatNumber(rec.periodTransactionCount, lang)}{' '}
                          {lang === 'bn' ? 'টি অর্ডার' : 'txns'}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-right font-mono-num whitespace-nowrap">
                        {dueAmount > 0 ? (
                          <span className="font-bold text-amber-800">
                            {formatBDT(dueAmount, lang)}
                          </span>
                        ) : (
                          <span className="text-emerald-700 text-xs font-medium">
                            {lang === 'bn' ? 'শূন্য' : 'Settled'}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            data-testid={`party-edit-btn-${rec.name}`}
                            onClick={() => setEditingModal({ mode: 'edit', party: rec })}
                            className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent-ink)] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>{lang === 'bn' ? 'এডিট' : 'Edit'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLedgerParty({ role: rec.role, name: rec.name })
                            }
                            className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>{lang === 'bn' ? 'খতিয়ান' : 'Ledger'}</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                          {onDeleteParty && (
                            <button
                              type="button"
                              data-testid={`party-delete-btn-${rec.name}`}
                              onClick={() => setPendingDeleteParty(rec)}
                              aria-label={
                                lang === 'bn'
                                  ? `${resolveLocalizedRecordField(rec.name, rec.nameBn, lang, 'person')} মুছে ফেলুন`
                                  : `Delete ${rec.name}`
                              }
                              title={lang === 'bn' ? 'মুছে ফেলুন' : 'Delete'}
                              className="min-w-[32px] min-h-[32px] px-2 rounded-lg border border-red-200 bg-red-50/70 hover:bg-red-100 text-red-700 inline-flex items-center justify-center cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editingModal && (
        <EditPartyModal
          lang={lang}
          initialMode={editingModal.mode}
          initialParty={editingModal.party}
          spellingCorpus={spellingCorpus}
          onSave={onUpdatePartyProfile}
          onClose={() => setEditingModal(null)}
        />
      )}

      {ledgerParty && (
        <PartyProfileModal
          ledger={ledger}
          ledgerState={ledgerState}
          role={ledgerParty.role}
          partyName={ledgerParty.name}
          lang={lang}
          onUpdatePartyProfile={onUpdatePartyProfile}
          onDeleteParty={
            onDeleteParty
              ? (r, name) => {
                  onDeleteParty(r, name);
                  setLedgerParty(null);
                }
              : undefined
          }
          onRename={(nextName) =>
            setLedgerParty((prev) => (prev ? { ...prev, name: nextName } : null))
          }
          onClose={() => setLedgerParty(null)}
        />
      )}

      <ConfirmDeleteModal
        open={pendingDeleteParty !== null}
        lang={lang}
        message={
          pendingDeleteParty
            ? (() => {
                const displayName = resolveLocalizedRecordField(
                  pendingDeleteParty.name,
                  pendingDeleteParty.nameBn,
                  lang,
                  pendingDeleteParty.role === 'supplier' &&
                    pendingDeleteParty.sourceType === 'factory'
                    ? 'business'
                    : 'person'
                );
                const roleText =
                  pendingDeleteParty.role === 'customer'
                    ? lang === 'bn'
                      ? 'ক্রেতা'
                      : 'customer'
                    : pendingDeleteParty.sourceType === 'factory'
                    ? lang === 'bn'
                      ? 'কারখানা'
                      : 'factory'
                    : lang === 'bn'
                    ? 'সরবরাহকারী'
                    : 'supplier';
                if (pendingDeleteParty.transactionCount > 0) {
                  return lang === 'bn'
                    ? `"${displayName}" (${roleText}) এবং এর সাথে যুক্ত ${formatNumber(pendingDeleteParty.transactionCount, lang)}টি লেনদেন স্থায়ীভাবে মুছে ফেলতে চান?`
                    : `Delete ${roleText} "${displayName}" and its ${pendingDeleteParty.transactionCount} linked transaction${pendingDeleteParty.transactionCount === 1 ? '' : 's'}?`;
                }
                return lang === 'bn'
                  ? `"${displayName}" (${roleText}) স্থায়ীভাবে মুছে ফেলতে চান?`
                  : `Delete ${roleText} "${displayName}"?`;
              })()
            : ''
        }
        onCancel={() => setPendingDeleteParty(null)}
        onConfirm={() => {
          if (!pendingDeleteParty || !onDeleteParty) return;
          onDeleteParty(pendingDeleteParty.role, pendingDeleteParty.name);
          setPendingDeleteParty(null);
        }}
      />
    </div>
  );
};
