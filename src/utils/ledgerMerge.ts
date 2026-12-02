import type { LedgerData } from '../types/ledger';
import { normalizeFontSize, normalizeFontStyle } from './typography';

/**
 * Recursively removes undefined values from plain objects/arrays so Firestore
 * never throws "Unsupported field value: undefined".
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export function mergeCollectionsById<T extends { id: string; updatedAt?: string; createdAt?: string }>(
  serverArr: T[],
  clientArr: T[],
  deletedMap: Record<string, string>
): T[] {
  const map = new Map<string, T>();
  for (const item of serverArr) {
    if (!item?.id) continue;
    const delAt = deletedMap[item.id];
    const itemTime = item.updatedAt || item.createdAt || '';
    if (delAt && delAt >= itemTime) continue;
    map.set(item.id, item);
  }
  for (const item of clientArr) {
    if (!item?.id) continue;
    const delAt = deletedMap[item.id];
    const itemTime = item.updatedAt || item.createdAt || '';
    if (delAt && delAt >= itemTime) {
      map.delete(item.id);
      continue;
    }
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else {
      const exTime = existing.updatedAt || existing.createdAt || '';
      if (itemTime >= exTime) {
        map.set(item.id, item);
      }
    }
  }
  return Array.from(map.values());
}

/**
 * Deterministic ID + timestamp merge so offline changes synchronize cleanly
 * without duplicating entries or overwriting newer cloud data from another device.
 */
export function mergeLedgers(
  server: LedgerData | undefined,
  client: LedgerData,
  deletedMap: Record<string, string>
): LedgerData {
  if (!server) return sanitizeLedgerForCloud(client);
  const clientNewer = (client.lastModifiedAt || '') >= (server.lastModifiedAt || '');

  const merged: LedgerData = {
    profile: clientNewer ? client.profile : server.profile,
    openingBalances: clientNewer ? client.openingBalances : server.openingBalances,
    products: mergeCollectionsById(server.products || [], client.products || [], deletedMap),
    openingInventory: mergeCollectionsById(
      server.openingInventory || [],
      client.openingInventory || [],
      deletedMap
    ),
    sales: mergeCollectionsById(server.sales || [], client.sales || [], deletedMap),
    purchases: mergeCollectionsById(server.purchases || [], client.purchases || [], deletedMap),
    settlements: mergeCollectionsById(server.settlements || [], client.settlements || [], deletedMap),
    expenses: mergeCollectionsById(server.expenses || [], client.expenses || [], deletedMap),
    transfers: mergeCollectionsById(server.transfers || [], client.transfers || [], deletedMap),
    balanceAdjustments: mergeCollectionsById(
      server.balanceAdjustments || [],
      client.balanceAdjustments || [],
      deletedMap
    ),
    dailyTargetAdjustments:
      clientNewer ? client.dailyTargetAdjustments || [] : server.dailyTargetAdjustments || [],
    savedCustomers: mergeCollectionsById(
      (server.savedCustomers || []).map((c) => ({ ...c, createdAt: c.updatedAt })),
      (client.savedCustomers || []).map((c) => ({ ...c, createdAt: c.updatedAt })),
      deletedMap
    ),
    savedSuppliers: mergeCollectionsById(
      (server.savedSuppliers || []).map((s) => ({ ...s, createdAt: s.updatedAt })),
      (client.savedSuppliers || []).map((s) => ({ ...s, createdAt: s.updatedAt })),
      deletedMap
    ),
    invoiceRegistry: mergeInvoiceRegistries(server.invoiceRegistry, client.invoiceRegistry),
    auditLog: [...(server.auditLog || []), ...(client.auditLog || [])]
      .filter((entry, index, arr) => arr.findIndex((x) => x.id === entry.id) === index)
      .slice(-250),
    lastModifiedAt:
      (client.lastModifiedAt || '') >= (server.lastModifiedAt || '')
        ? client.lastModifiedAt || new Date().toISOString()
        : server.lastModifiedAt || new Date().toISOString(),
  };

  return sanitizeLedgerForCloud(merged);
}

function mergeInvoiceRegistries(
  serverReg?: LedgerData['invoiceRegistry'],
  clientReg?: LedgerData['invoiceRegistry']
): LedgerData['invoiceRegistry'] {
  if (!serverReg && !clientReg) return undefined;
  const entries = {
    ...(serverReg?.entries || {}),
    ...(clientReg?.entries || {}),
  };
  const salesSeq = Math.max(Number(serverReg?.salesSeq) || 0, Number(clientReg?.salesSeq) || 0);
  const purchasesSeq = Math.max(
    Number(serverReg?.purchasesSeq) || 0,
    Number(clientReg?.purchasesSeq) || 0
  );
  return {
    salesSeq,
    purchasesSeq,
    entries,
  };
}

/**
 * Ensures the ledger matches Firestore security rule invariants & size limits.
 */
export function sanitizeLedgerForCloud(ledger: LedgerData): LedgerData {
  const clean = stripUndefinedDeep(ledger);
  const cleanEmail = clean.profile?.email ? String(clean.profile.email).trim().slice(0, 160) : '';
  const cleanAddress = clean.profile?.address ? String(clean.profile.address).trim().slice(0, 300) : '';
  const cleanProfileBase = { ...clean.profile };
  delete cleanProfileBase.email;
  delete cleanProfileBase.address;

  return {
    ...clean,
    profile: {
      ...cleanProfileBase,
      businessName: String(clean.profile?.businessName || '').slice(0, 160),
      phone: String(clean.profile?.phone || '').slice(0, 40),
      ...(cleanEmail ? { email: cleanEmail } : {}),
      ...(cleanAddress ? { address: cleanAddress } : {}),
      language: clean.profile?.language === 'bn' ? 'bn' : 'en',
      theme: ['emerald', 'indigo', 'amber', 'slate'].includes(clean.profile?.theme)
        ? clean.profile.theme
        : 'emerald',
      fontSize: normalizeFontSize(clean.profile?.fontSize),
      fontStyle: normalizeFontStyle(clean.profile?.fontStyle),
      setupCompleted: !!clean.profile?.setupCompleted,
      dismissedOutOfStockIds: Array.isArray(clean.profile?.dismissedOutOfStockIds)
        ? clean.profile.dismissedOutOfStockIds.filter((id): id is string => typeof id === 'string').slice(-500)
        : [],
    },
    products: (clean.products || []).slice(0, 2000),
    openingInventory: (clean.openingInventory || []).slice(0, 2000),
    sales: (clean.sales || []).slice(-5000),
    purchases: (clean.purchases || []).slice(-5000),
    settlements: (clean.settlements || []).slice(-5000),
    expenses: (clean.expenses || []).slice(-3000),
    transfers: (clean.transfers || []).slice(-3000),
    balanceAdjustments: (clean.balanceAdjustments || []).slice(-2000),
    dailyTargetAdjustments: (clean.dailyTargetAdjustments || []).slice(-1000),
    savedCustomers: (clean.savedCustomers || []).slice(-2000),
    savedSuppliers: (clean.savedSuppliers || []).slice(-2000),
    invoiceRegistry: clean.invoiceRegistry
      ? {
          salesSeq: Math.max(0, Number(clean.invoiceRegistry.salesSeq) || 0),
          purchasesSeq: Math.max(0, Number(clean.invoiceRegistry.purchasesSeq) || 0),
          entries: clean.invoiceRegistry.entries || {},
        }
      : undefined,
    auditLog: (clean.auditLog || []).slice(-250),
    lastModifiedAt: String(clean.lastModifiedAt || new Date().toISOString()).slice(0, 64),
  };
}
