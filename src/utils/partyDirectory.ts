import type {
  LedgerData,
  PartyAddressType,
  PartyStatus,
  PurchaseTransaction,
  SaleTransaction,
  SavedParty,
  SupplySourceType,
} from '../types/ledger.ts';
import { round2 } from './accounting.ts';
import { registerBilingualPair } from './bilingualEngine.ts';
import { getDhakaToday } from './dateDhaka.ts';
import { makeInvoiceGroupKey, normalizePartyKey } from './invoice.ts';

export type RankingPeriod = 'monthly' | 'annual';
export type StarRank = 0 | 1 | 2 | 3;

export interface PartyDirectoryRecord {
  id: string;
  role: 'customer' | 'supplier';
  sourceType?: SupplySourceType;
  name: string;
  nameBn?: string;
  entityName?: string;
  entityNameBn?: string;
  phone?: string;
  email?: string;
  address?: string;
  addressBn?: string;
  addressType?: PartyAddressType;
  category?: string;
  notes?: string;
  status: PartyStatus;
  updatedAt: string;
  transactionCount: number;
  periodTransactionCount: number;
  salesContribution: number;
  purchaseVolume: number;
  lifetimeSalesVolume: number;
  lifetimePurchaseVolume: number;
  rankMetricVolume: number;
  starRank: StarRank;
}

export interface GlobalPartyEditPayload {
  role: 'customer' | 'supplier';
  sourceType?: SupplySourceType;
  originalName?: string;
  name: string;
  nameBn?: string;
  entityName?: string;
  entityNameBn?: string;
  phone?: string;
  email?: string;
  address?: string;
  addressBn?: string;
  addressType?: PartyAddressType;
  category?: string;
  notes?: string;
  status?: PartyStatus;
}

function cleanOpt(v?: string): string | undefined {
  const s = (v || '').trim();
  return s ? s : undefined;
}

/**
 * Computes attributed sales revenue per supplier by distributing each product's
 * sales revenue in the target period proportionally across the suppliers who supplied
 * that product. When a supplier has purchases in the period without linked sales yet,
 * `purchaseVolume` is tracked alongside `salesContribution`.
 */
function computeSupplierAttributedSales(
  purchases: PurchaseTransaction[],
  sales: SaleTransaction[],
  periodPrefix: string
): Map<string, number> {
  // Build product -> total purchased qty per supplier (across all known purchases up to/including period)
  const productSupplyBySupplier = new Map<string, Map<string, number>>();
  const productTotalSupply = new Map<string, number>();

  for (const p of purchases) {
    if (!p.productId || !p.supplierName.trim()) continue;
    const supKey = normalizePartyKey(p.supplierName);
    const qty = Math.max(0, Number(p.quantity) || 0);
    if (qty <= 0) continue;

    let supMap = productSupplyBySupplier.get(p.productId);
    if (!supMap) {
      supMap = new Map<string, number>();
      productSupplyBySupplier.set(p.productId, supMap);
    }
    supMap.set(supKey, (supMap.get(supKey) || 0) + qty);
    productTotalSupply.set(p.productId, (productTotalSupply.get(p.productId) || 0) + qty);
  }

  const attributed = new Map<string, number>();
  for (const s of sales) {
    if (!s.date.startsWith(periodPrefix)) continue;
    const totalSupply = productTotalSupply.get(s.productId) || 0;
    const supMap = productSupplyBySupplier.get(s.productId);
    if (totalSupply <= 0 || !supMap) continue;
    for (const [supKey, supQty] of supMap.entries()) {
      const share = (s.totalPrice || 0) * (supQty / totalSupply);
      attributed.set(supKey, round2((attributed.get(supKey) || 0) + share));
    }
  }
  return attributed;
}

function assignStarRanksToRecords(
  records: PartyDirectoryRecord[]
): PartyDirectoryRecord[] {
  const positiveDistinct = Array.from(
    new Set(
      records
        .map((r) => round2(r.rankMetricVolume))
        .filter((v) => v > 0.005)
    )
  ).sort((a, b) => b - a);

  const top3Thresholds = positiveDistinct.slice(0, 3);

  return records
    .map((r) => {
      const vol = round2(r.rankMetricVolume);
      let starRank: StarRank = 0;
      if (vol > 0.005) {
        const tier = top3Thresholds.indexOf(vol);
        if (tier === 0) starRank = 3;
        else if (tier === 1) starRank = 2;
        else if (tier === 2) starRank = 1;
      }
      return { ...r, starRank };
    })
    .sort((a, b) => {
      if (b.starRank !== a.starRank) return b.starRank - a.starRank;
      if (Math.abs(b.rankMetricVolume - a.rankMetricVolume) > 0.01) {
        return b.rankMetricVolume - a.rankMetricVolume;
      }
      if (b.periodTransactionCount !== a.periodTransactionCount) {
        return b.periodTransactionCount - a.periodTransactionCount;
      }
      if (b.transactionCount !== a.transactionCount) {
        return b.transactionCount - a.transactionCount;
      }
      return a.name.localeCompare(b.name);
    });
}

/**
 * Builds the unified Potential Customer & Suppliers directory with Monthly or Annual
 * 3-star, 2-star, and 1-star top-performer rankings.
 */
export function buildPartyDirectory(
  ledger: LedgerData,
  options: {
    period: RankingPeriod;
    monthKey?: string;
    roleFilter?: 'all' | 'customer' | 'supplier' | 'factory';
  }
): PartyDirectoryRecord[] {
  const todayMonth = getDhakaToday().slice(0, 7);
  const targetMonth = options.monthKey || todayMonth;
  const periodPrefix = options.period === 'annual' ? targetMonth.slice(0, 4) : targetMonth;
  const roleFilter = options.roleFilter || 'all';

  const entries = new Map<string, PartyDirectoryRecord>();

  const ensureRecord = (
    role: 'customer' | 'supplier',
    rawName: string,
    seed?: Partial<SavedParty>
  ): PartyDirectoryRecord | null => {
    const trimmed = rawName.trim();
    if (!trimmed) return null;
    const key = `${role}::${normalizePartyKey(trimmed)}`;
    const existing = entries.get(key);
    if (existing) {
      if (seed) {
        if (role === 'supplier' && !existing.sourceType && (seed.sourceType === 'factory' || seed.sourceType === 'vendor')) {
          existing.sourceType = seed.sourceType;
        }
        existing.nameBn = existing.nameBn || cleanOpt(seed.nameBn);
        existing.entityName = existing.entityName || cleanOpt(seed.entityName);
        existing.entityNameBn = existing.entityNameBn || cleanOpt(seed.entityNameBn);
        existing.phone = existing.phone || cleanOpt(seed.phone);
        existing.email = existing.email || cleanOpt(seed.email);
        existing.address = existing.address || cleanOpt(seed.address);
        existing.addressBn = existing.addressBn || cleanOpt(seed.addressBn);
        existing.addressType = existing.addressType || seed.addressType;
        existing.category = existing.category || cleanOpt(seed.category);
        existing.notes = existing.notes || cleanOpt(seed.notes);
        if (seed.status) existing.status = seed.status;
        if (seed.updatedAt && seed.updatedAt > existing.updatedAt) {
          existing.updatedAt = seed.updatedAt;
        }
      }
      return existing;
    }

    const created: PartyDirectoryRecord = {
      id: seed?.id || `dir_${role}_${normalizePartyKey(trimmed).replace(/\s+/g, '_')}`,
      role,
      ...(role === 'supplier'
        ? {
            sourceType:
              seed?.sourceType === 'factory' || seed?.sourceType === 'vendor'
                ? seed.sourceType
                : undefined,
          }
        : {}),
      name: trimmed,
      ...(cleanOpt(seed?.nameBn) ? { nameBn: cleanOpt(seed?.nameBn) } : {}),
      entityName: cleanOpt(seed?.entityName),
      ...(cleanOpt(seed?.entityNameBn) ? { entityNameBn: cleanOpt(seed?.entityNameBn) } : {}),
      phone: cleanOpt(seed?.phone),
      email: cleanOpt(seed?.email),
      address: cleanOpt(seed?.address),
      ...(cleanOpt(seed?.addressBn) ? { addressBn: cleanOpt(seed?.addressBn) } : {}),
      addressType: seed?.address ? seed?.addressType : undefined,
      category: cleanOpt(seed?.category),
      notes: cleanOpt(seed?.notes),
      status: seed?.status || 'prospect',
      updatedAt: seed?.updatedAt || ledger.lastModifiedAt || new Date().toISOString(),
      transactionCount: 0,
      periodTransactionCount: 0,
      salesContribution: 0,
      purchaseVolume: 0,
      lifetimeSalesVolume: 0,
      lifetimePurchaseVolume: 0,
      rankMetricVolume: 0,
      starRank: 0,
    };
    entries.set(key, created);
    return created;
  };

  for (const cust of ledger.savedCustomers || []) {
    ensureRecord('customer', cust.name, cust);
  }
  for (const sup of ledger.savedSuppliers || []) {
    ensureRecord('supplier', sup.name, sup);
  }

  for (const s of ledger.sales || []) {
    const rec = ensureRecord('customer', s.customerName, {
      nameBn: s.customerNameBn,
      entityName: s.customerEntity,
      entityNameBn: s.customerEntityBn,
      phone: s.phone,
      email: s.customerEmail,
      address: s.customerAddress,
      addressBn: s.customerAddressBn,
      addressType: s.customerAddressType,
      updatedAt: s.updatedAt || s.createdAt,
    });
    if (!rec) continue;
    rec.transactionCount += 1;
    rec.lifetimeSalesVolume = round2(rec.lifetimeSalesVolume + (s.totalPrice || 0));
    if (rec.status === 'prospect') rec.status = 'active';
    if (s.date.startsWith(periodPrefix)) {
      rec.periodTransactionCount += 1;
      rec.salesContribution = round2(rec.salesContribution + (s.totalPrice || 0));
    }
  }

  const supplierAttributedPeriodSales = computeSupplierAttributedSales(
    ledger.purchases || [],
    ledger.sales || [],
    periodPrefix
  );
  const supplierAttributedLifetimeSales = computeSupplierAttributedSales(
    ledger.purchases || [],
    ledger.sales || [],
    ''
  );

  for (const p of ledger.purchases || []) {
    const rec = ensureRecord('supplier', p.supplierName, {
      sourceType: p.supplySourceType,
      nameBn: p.supplierNameBn,
      entityName: p.supplierEntity,
      entityNameBn: p.supplierEntityBn,
      phone: p.phone,
      email: p.supplierEmail,
      address: p.supplierAddress,
      addressBn: p.supplierAddressBn,
      addressType: p.supplierAddressType,
      updatedAt: p.updatedAt || p.createdAt,
    });
    if (!rec) continue;
    rec.transactionCount += 1;
    rec.lifetimePurchaseVolume = round2(rec.lifetimePurchaseVolume + (p.totalPrice || 0));
    if (rec.status === 'prospect') rec.status = 'active';
    if (p.date.startsWith(periodPrefix)) {
      rec.periodTransactionCount += 1;
      rec.purchaseVolume = round2(rec.purchaseVolume + (p.totalPrice || 0));
    }
  }

  // Finalize supplier attributed sales & ranking volumes
  for (const rec of entries.values()) {
    if (rec.role === 'customer') {
      rec.rankMetricVolume = rec.salesContribution;
    } else {
      if (!rec.sourceType) rec.sourceType = 'vendor';
      const supKey = normalizePartyKey(rec.name);
      const periodLinkedSales = supplierAttributedPeriodSales.get(supKey) || 0;
      const lifetimeLinkedSales = supplierAttributedLifetimeSales.get(supKey) || 0;
      rec.salesContribution = periodLinkedSales;
      rec.lifetimeSalesVolume = lifetimeLinkedSales;
      // Rank suppliers & factories by sales attributed to their supplied products when available,
      // falling back to purchase/supply volume in the period when no linked sales occurred yet.
      rec.rankMetricVolume =
        periodLinkedSales > 0 ? periodLinkedSales : rec.purchaseVolume;
    }
  }

  const allPool = Array.from(entries.values());
  const rankedCustomers = assignStarRanksToRecords(
    allPool.filter((r) => r.role === 'customer')
  );
  const rankedSuppliers = assignStarRanksToRecords(
    allPool.filter((r) => r.role === 'supplier')
  );

  if (roleFilter === 'customer') return rankedCustomers;
  if (roleFilter === 'supplier') return rankedSuppliers;
  if (roleFilter === 'factory') {
    return rankedSuppliers.filter((r) => r.sourceType === 'factory');
  }

  return [...rankedCustomers, ...rankedSuppliers].sort((a, b) => {
    if (b.starRank !== a.starRank) return b.starRank - a.starRank;
    if (Math.abs(b.rankMetricVolume - a.rankMetricVolume) > 0.01) {
      return b.rankMetricVolume - a.rankMetricVolume;
    }
    return a.name.localeCompare(b.name);
  });
}

/**
 * Global two-way profile sync across the entire ledger:
 * Updates `savedCustomers` / `savedSuppliers`, cascades edits & renames across
 * `sales` / `purchases`, and migrates `invoiceRegistry.entries` keys so invoice
 * numbering and revision counts remain intact.
 */
export function applyGlobalPartyUpdate(
  ledger: LedgerData,
  payload: GlobalPartyEditPayload,
  activeBusinessId = 'biz_default'
): LedgerData {
  const nextName = payload.name.trim();
  if (!nextName) return ledger;

  const targetOriginalKey = normalizePartyKey(payload.originalName || nextName);
  const nextKey = normalizePartyKey(nextName);
  const nowIso = new Date().toISOString();

  const cleanNameBn = cleanOpt(payload.nameBn);
  const cleanEntity = cleanOpt(payload.entityName);
  const cleanEntityBn = cleanOpt(payload.entityNameBn);
  const cleanPhone = cleanOpt(payload.phone);
  const cleanEmail = cleanOpt(payload.email);
  const cleanAddress = cleanOpt(payload.address);
  const cleanAddressBn = cleanAddress || payload.addressBn ? cleanOpt(payload.addressBn) : undefined;
  const cleanAddressType = cleanAddress ? payload.addressType : undefined;
  const cleanCategory = cleanOpt(payload.category);
  const cleanNotes = cleanOpt(payload.notes);

  if (cleanNameBn && nextName && nextName !== cleanNameBn) {
    registerBilingualPair(nextName, cleanNameBn);
  }
  if (cleanEntity && cleanEntityBn && cleanEntity !== cleanEntityBn) {
    registerBilingualPair(cleanEntity, cleanEntityBn);
  }
  if (cleanAddress && cleanAddressBn && cleanAddress !== cleanAddressBn) {
    registerBilingualPair(cleanAddress, cleanAddressBn);
  }

  const updateSavedList = (list: SavedParty[] | undefined, role: 'customer' | 'supplier'): SavedParty[] => {
    const arr = [...(list || [])];
    const matchIdx = arr.findIndex(
      (item) => normalizePartyKey(item.name) === targetOriginalKey
    );
    const duplicateNewIdx =
      nextKey !== targetOriginalKey
        ? arr.findIndex(
            (item, idx) => idx !== matchIdx && normalizePartyKey(item.name) === nextKey
          )
        : -1;

    const existing = matchIdx >= 0 ? arr[matchIdx] : duplicateNewIdx >= 0 ? arr[duplicateNewIdx] : undefined;
    const resolvedSourceType: SupplySourceType | undefined =
      role === 'supplier'
        ? payload.sourceType || existing?.sourceType || 'vendor'
        : undefined;
    const effectiveNameBn = 'nameBn' in payload ? cleanNameBn : existing?.nameBn;
    const effectiveEntityBn = 'entityNameBn' in payload ? cleanEntityBn : (cleanEntity ? existing?.entityNameBn : undefined);
    const effectiveAddressBn = 'addressBn' in payload ? cleanAddressBn : (cleanAddress ? existing?.addressBn : undefined);
    const updatedParty: SavedParty = {
      id:
        existing?.id ||
        `${role === 'customer' ? 'cust' : 'sup'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role,
      ...(resolvedSourceType ? { sourceType: resolvedSourceType } : {}),
      name: nextName,
      ...(effectiveNameBn ? { nameBn: effectiveNameBn } : {}),
      ...(cleanEntity ? { entityName: cleanEntity } : {}),
      ...(effectiveEntityBn ? { entityNameBn: effectiveEntityBn } : {}),
      ...(cleanPhone ? { phone: cleanPhone } : {}),
      ...(cleanEmail ? { email: cleanEmail } : {}),
      ...(cleanAddress ? { address: cleanAddress } : {}),
      ...(effectiveAddressBn ? { addressBn: effectiveAddressBn } : {}),
      ...(cleanAddressType ? { addressType: cleanAddressType } : {}),
      ...(cleanCategory ? { category: cleanCategory } : {}),
      ...(cleanNotes ? { notes: cleanNotes } : {}),
      ...(payload.status ? { status: payload.status } : existing?.status ? { status: existing.status } : {}),
      updatedAt: nowIso,
    };

    const filtered = arr.filter((_, idx) => idx !== matchIdx && idx !== duplicateNewIdx);
    if (matchIdx >= 0) {
      const insertIdx = Math.min(matchIdx, filtered.length);
      filtered.splice(insertIdx, 0, updatedParty);
      return filtered;
    }
    return [...filtered, updatedParty];
  };

  let nextSales = ledger.sales;
  let nextPurchases = ledger.purchases;
  let nextSavedCustomers = ledger.savedCustomers;
  let nextSavedSuppliers = ledger.savedSuppliers;

  if (payload.role === 'customer') {
    nextSavedCustomers = updateSavedList(ledger.savedCustomers, 'customer');
    nextSales = ledger.sales.map((s) => {
      if (normalizePartyKey(s.customerName) !== targetOriginalKey) return s;
      const next: SaleTransaction = {
        ...s,
        customerName: nextName,
        updatedAt: nowIso,
      };
      if ('nameBn' in payload) {
        if (cleanNameBn) next.customerNameBn = cleanNameBn;
        else delete next.customerNameBn;
      }
      if (cleanEntity) next.customerEntity = cleanEntity;
      else delete next.customerEntity;
      if ('entityNameBn' in payload) {
        if (cleanEntityBn) next.customerEntityBn = cleanEntityBn;
        else delete next.customerEntityBn;
      } else if (!cleanEntity) {
        delete next.customerEntityBn;
      }
      if (cleanPhone) next.phone = cleanPhone;
      else delete next.phone;
      if (cleanEmail) next.customerEmail = cleanEmail;
      else delete next.customerEmail;
      if (cleanAddress) next.customerAddress = cleanAddress;
      else delete next.customerAddress;
      if ('addressBn' in payload) {
        if (cleanAddressBn) next.customerAddressBn = cleanAddressBn;
        else delete next.customerAddressBn;
      } else if (!cleanAddress) {
        delete next.customerAddressBn;
      }
      if (cleanAddressType) next.customerAddressType = cleanAddressType;
      else delete next.customerAddressType;
      return next;
    });
  } else {
    nextSavedSuppliers = updateSavedList(ledger.savedSuppliers, 'supplier');
    const savedUpdated = nextSavedSuppliers.find(
      (s) => normalizePartyKey(s.name) === nextKey
    );
    const effectiveSourceType = payload.sourceType || savedUpdated?.sourceType;
    nextPurchases = ledger.purchases.map((p) => {
      if (normalizePartyKey(p.supplierName) !== targetOriginalKey) return p;
      const next: PurchaseTransaction = {
        ...p,
        supplierName: nextName,
        updatedAt: nowIso,
      };
      if (effectiveSourceType) next.supplySourceType = effectiveSourceType;
      if ('nameBn' in payload) {
        if (cleanNameBn) next.supplierNameBn = cleanNameBn;
        else delete next.supplierNameBn;
      }
      if (cleanEntity) next.supplierEntity = cleanEntity;
      else delete next.supplierEntity;
      if ('entityNameBn' in payload) {
        if (cleanEntityBn) next.supplierEntityBn = cleanEntityBn;
        else delete next.supplierEntityBn;
      } else if (!cleanEntity) {
        delete next.supplierEntityBn;
      }
      if (cleanPhone) next.phone = cleanPhone;
      else delete next.phone;
      if (cleanEmail) next.supplierEmail = cleanEmail;
      else delete next.supplierEmail;
      if (cleanAddress) next.supplierAddress = cleanAddress;
      else delete next.supplierAddress;
      if ('addressBn' in payload) {
        if (cleanAddressBn) next.supplierAddressBn = cleanAddressBn;
        else delete next.supplierAddressBn;
      } else if (!cleanAddress) {
        delete next.supplierAddressBn;
      }
      if (cleanAddressType) next.supplierAddressType = cleanAddressType;
      else delete next.supplierAddressType;
      return next;
    });
  }

  // Migrate invoiceRegistry keys if party name changed so invoice numbers & revisions stay intact
  let nextRegistry = ledger.invoiceRegistry;
  if (nextRegistry && nextKey !== targetOriginalKey) {
    const kind = payload.role === 'customer' ? 'sale' : 'purchase';
    const nextEntries = { ...nextRegistry.entries };
    let migrated = false;
    const affectedDates = new Set<string>();
    if (kind === 'sale') {
      for (const s of nextSales) {
        if (normalizePartyKey(s.customerName) === nextKey) affectedDates.add(s.date);
      }
    } else {
      for (const p of nextPurchases) {
        if (normalizePartyKey(p.supplierName) === nextKey) affectedDates.add(p.date);
      }
    }
    for (const date of affectedDates) {
      const oldGroupKey = makeInvoiceGroupKey(kind, activeBusinessId, payload.originalName || nextName, date);
      const newGroupKey = makeInvoiceGroupKey(kind, activeBusinessId, nextName, date);
      if (oldGroupKey !== newGroupKey && nextEntries[oldGroupKey] && !nextEntries[newGroupKey]) {
        nextEntries[newGroupKey] = nextEntries[oldGroupKey];
        delete nextEntries[oldGroupKey];
        migrated = true;
      }
    }
    if (migrated) {
      nextRegistry = { ...nextRegistry, entries: nextEntries };
    }
  }

  return {
    ...ledger,
    savedCustomers: nextSavedCustomers,
    savedSuppliers: nextSavedSuppliers,
    sales: nextSales,
    purchases: nextPurchases,
    ...(nextRegistry ? { invoiceRegistry: nextRegistry } : {}),
    auditLog: [
      ...ledger.auditLog,
      {
        id: `aud_${Date.now()}`,
        timestamp: nowIso,
        action: 'edit',
        entityType: payload.role === 'customer' ? 'CustomerProfile' : 'SupplierProfile',
        summary: `Updated ${payload.role} profile ${nextName}${
          payload.originalName && nextKey !== targetOriginalKey ? ` (was ${payload.originalName})` : ''
        }`,
      },
    ],
  };
}

export interface DeletePartyResult {
  nextLedger: LedgerData;
  removedIds: string[];
  removedTransactionCount: number;
  removedSettlementCount: number;
}

/**
 * Deletes a customer or supplier from savedCustomers/savedSuppliers and, when
 * `deleteTransactions` is true (default), also removes their matching sales or
 * purchases and linked AR/AP settlements so the party does not reappear in the
 * synthesized directory and cloud sync propagates deletion tombstones.
 */
export function deletePartyFromLedger(
  ledger: LedgerData,
  role: 'customer' | 'supplier',
  partyName: string,
  options?: { deleteTransactions?: boolean }
): DeletePartyResult {
  const targetKey = normalizePartyKey(partyName);
  if (!targetKey) {
    return {
      nextLedger: ledger,
      removedIds: [],
      removedTransactionCount: 0,
      removedSettlementCount: 0,
    };
  }

  const deleteTransactions = options?.deleteTransactions !== false;
  const nowIso = new Date().toISOString();
  const removedIds: string[] = [];

  let nextSavedCustomers = ledger.savedCustomers;
  let nextSavedSuppliers = ledger.savedSuppliers;
  let nextSales = ledger.sales;
  let nextPurchases = ledger.purchases;
  let nextSettlements = ledger.settlements;
  const removedTxnIdSet = new Set<string>();
  let removedSettlementCount = 0;

  if (role === 'customer') {
    nextSavedCustomers = (ledger.savedCustomers || []).filter((c) => {
      if (normalizePartyKey(c.name) === targetKey) {
        removedIds.push(c.id);
        return false;
      }
      return true;
    });

    if (deleteTransactions) {
      nextSales = ledger.sales.filter((s) => {
        if (normalizePartyKey(s.customerName) === targetKey) {
          removedTxnIdSet.add(s.id);
          removedIds.push(s.id);
          return false;
        }
        return true;
      });
      if (removedTxnIdSet.size > 0) {
        nextSettlements = ledger.settlements.filter((st) => {
          if (st.kind === 'ar' && removedTxnIdSet.has(st.referenceId)) {
            removedIds.push(st.id);
            removedSettlementCount += 1;
            return false;
          }
          return true;
        });
      }
    }
  } else {
    nextSavedSuppliers = (ledger.savedSuppliers || []).filter((s) => {
      if (normalizePartyKey(s.name) === targetKey) {
        removedIds.push(s.id);
        return false;
      }
      return true;
    });

    if (deleteTransactions) {
      nextPurchases = ledger.purchases.filter((p) => {
        if (normalizePartyKey(p.supplierName) === targetKey) {
          removedTxnIdSet.add(p.id);
          removedIds.push(p.id);
          return false;
        }
        return true;
      });
      if (removedTxnIdSet.size > 0) {
        nextSettlements = ledger.settlements.filter((st) => {
          if (st.kind === 'ap' && removedTxnIdSet.has(st.referenceId)) {
            removedIds.push(st.id);
            removedSettlementCount += 1;
            return false;
          }
          return true;
        });
      }
    }
  }

  let nextRegistry = ledger.invoiceRegistry;
  if (deleteTransactions && nextRegistry && removedTxnIdSet.size > 0) {
    const kindPrefix = `${role === 'customer' ? 'sale' : 'purchase'}::`;
    const partySegment = `::${targetKey}::`;
    const nextEntries = { ...nextRegistry.entries };
    let changed = false;
    for (const k of Object.keys(nextEntries)) {
      if (k.startsWith(kindPrefix) && k.includes(partySegment)) {
        delete nextEntries[k];
        changed = true;
      }
    }
    if (changed) {
      nextRegistry = { ...nextRegistry, entries: nextEntries };
    }
  }

  const nextLedger: LedgerData = {
    ...ledger,
    savedCustomers: nextSavedCustomers,
    savedSuppliers: nextSavedSuppliers,
    sales: nextSales,
    purchases: nextPurchases,
    settlements: nextSettlements,
    ...(nextRegistry ? { invoiceRegistry: nextRegistry } : {}),
    auditLog: [
      ...ledger.auditLog,
      {
        id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowIso,
        action: 'delete',
        entityType: role === 'customer' ? 'CustomerProfile' : 'SupplierProfile',
        summary: `Deleted ${role} ${partyName.trim()}${
          removedTxnIdSet.size > 0 ? ` (${removedTxnIdSet.size} transactions)` : ''
        }`,
      },
    ],
  };

  return {
    nextLedger,
    removedIds,
    removedTransactionCount: removedTxnIdSet.size,
    removedSettlementCount,
  };
}

