import type { InvoiceRegistry, InvoiceRegistryEntry, LedgerData } from '../types/ledger.ts';
import {
  clampImageScale,
  clampSignaturePosition,
  sanitizeCustomBilingualPairs,
  sanitizeImageDataUrl,
} from './imageAssets.ts';
import { createEmptyInvoiceRegistry } from './invoice.ts';
import { normalizeFontSize, normalizeFontStyle } from './typography.ts';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively finds dotted paths to any `undefined` (or non-finite number) values
 * inside plain objects and arrays so validation can log exact field names.
 * Leaves Firestore FieldValue / Timestamp / Date class instances intact.
 */
export function findUndefinedPaths(value: unknown, prefix = ''): string[] {
  const paths: string[] = [];

  if (value === undefined) {
    paths.push(prefix || '(root)');
    return paths;
  }

  if (typeof value === 'number' && !Number.isFinite(value)) {
    paths.push(`${prefix || '(root)'} [non-finite number: ${String(value)}]`);
    return paths;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const childPath = prefix ? `${prefix}[${i}]` : `[${i}]`;
      paths.push(...findUndefinedPaths(value[i], childPath));
    }
    return paths;
  }

  if (isPlainObject(value)) {
    for (const [k, v] of Object.entries(value)) {
      const childPath = prefix ? `${prefix}.${k}` : k;
      if (v === undefined) {
        paths.push(childPath);
      } else {
        paths.push(...findUndefinedPaths(v, childPath));
      }
    }
  }

  return paths;
}

/**
 * Recursively removes undefined values from plain objects/arrays so Firestore
 * never throws "Unsupported field value: undefined".
 * Preserves valid null, 0, false, empty strings, and Firestore sentinel instances
 * (e.g. serverTimestamp(), Timestamp, Date).
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export function sanitizeInvoiceRegistry(reg?: LedgerData['invoiceRegistry']): InvoiceRegistry {
  if (!reg || typeof reg !== 'object') {
    return createEmptyInvoiceRegistry();
  }
  const cleanEntries: Record<string, InvoiceRegistryEntry> = {};
  if (reg.entries && typeof reg.entries === 'object') {
    for (const [key, entry] of Object.entries(reg.entries)) {
      if (
        entry &&
        typeof entry === 'object' &&
        typeof entry.invoiceNumber === 'string' &&
        entry.invoiceNumber.trim() !== ''
      ) {
        const cleanEntry: InvoiceRegistryEntry = {
          invoiceNumber: entry.invoiceNumber.trim(),
          createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : '',
        };
        if (typeof entry.contentHash === 'string' && entry.contentHash.trim()) {
          cleanEntry.contentHash = entry.contentHash.trim().slice(0, 128);
        }
        if (typeof entry.revisionCount === 'number' && Number.isFinite(entry.revisionCount)) {
          cleanEntry.revisionCount = Math.max(0, Math.floor(entry.revisionCount));
        }
        if (typeof entry.updatedAt === 'string' && entry.updatedAt.trim()) {
          cleanEntry.updatedAt = entry.updatedAt.trim().slice(0, 64);
        }
        cleanEntries[key] = cleanEntry;
      }
    }
  }
  return {
    salesSeq: Math.max(0, Math.floor(Number(reg.salesSeq) || 0)),
    purchasesSeq: Math.max(0, Math.floor(Number(reg.purchasesSeq) || 0)),
    entries: cleanEntries,
  };
}

/**
 * Non-destructively hydrates missing top-level or profile fields on an existing
 * loaded cloud ledger WITHOUT overwriting or resetting any existing user records,
 * balances, transactions, or invoice history. Safe to execute repeatedly.
 */
export function hydrateCloudLedger(rawLedger: LedgerData): LedgerData {
  const rawProfile = rawLedger.profile || ({} as LedgerData['profile']);
  const safeLogo = sanitizeImageDataUrl(rawProfile.logoPngDataUrl);
  const safeSignature = sanitizeImageDataUrl(rawProfile.signaturePngDataUrl);
  const safeSigPos = rawProfile.signaturePosition
    ? clampSignaturePosition(rawProfile.signaturePosition)
    : undefined;
  const rawLogoScale = rawProfile.logoScale;
  const rawSigScale = rawProfile.signatureScale;
  const safeLogoScale =
    typeof rawLogoScale === 'number' && Number.isFinite(rawLogoScale)
      ? clampImageScale(rawLogoScale)
      : undefined;
  const safeSignatureScale =
    typeof rawSigScale === 'number' && Number.isFinite(rawSigScale)
      ? clampImageScale(rawSigScale)
      : undefined;
  const safeCustomPairs = sanitizeCustomBilingualPairs(rawProfile.customBilingualPairs);
  return {
    ...rawLedger,
    profile: {
      ...rawProfile,
      businessName: typeof rawProfile.businessName === 'string' ? rawProfile.businessName : '',
      phone: typeof rawProfile.phone === 'string' ? rawProfile.phone : '',
      ...(safeLogo ? { logoPngDataUrl: safeLogo } : {}),
      ...(safeLogoScale !== undefined ? { logoScale: safeLogoScale } : {}),
      ...(safeSignature ? { signaturePngDataUrl: safeSignature } : {}),
      ...(safeSigPos ? { signaturePosition: safeSigPos } : {}),
      ...(safeSignatureScale !== undefined ? { signatureScale: safeSignatureScale } : {}),
      ...(safeCustomPairs.length > 0 ? { customBilingualPairs: safeCustomPairs } : {}),
      mfsAccounts: Array.isArray(rawProfile.mfsAccounts) ? rawProfile.mfsAccounts : [],
      language: rawProfile.language === 'bn' ? 'bn' : 'en',
      theme: ['emerald', 'indigo', 'amber', 'slate'].includes(rawProfile.theme)
        ? rawProfile.theme
        : 'emerald',
      fontSize: normalizeFontSize(rawProfile.fontSize),
      fontStyle: normalizeFontStyle(rawProfile.fontStyle),
      setupCompleted: !!rawProfile.setupCompleted,
      initialMonthKey:
        typeof rawProfile.initialMonthKey === 'string' ? rawProfile.initialMonthKey : '',
      customHolidays: isPlainObject(rawProfile.customHolidays)
        ? (rawProfile.customHolidays as Record<string, string[]>)
        : {},
      removedDefaultHolidays: isPlainObject(rawProfile.removedDefaultHolidays)
        ? (rawProfile.removedDefaultHolidays as Record<string, string[]>)
        : {},
      expenseCategories: Array.isArray(rawProfile.expenseCategories)
        ? rawProfile.expenseCategories
        : [],
      dismissedOutOfStockIds: Array.isArray(rawProfile.dismissedOutOfStockIds)
        ? rawProfile.dismissedOutOfStockIds
        : [],
    },
    products: Array.isArray(rawLedger.products)
      ? rawLedger.products.map((p) => {
          const cleanGroupKey =
            typeof p?.groupKey === 'string' && p.groupKey.trim()
              ? p.groupKey.trim().slice(0, 80)
              : undefined;
          if (!cleanGroupKey) {
            const copy = { ...p };
            delete copy.groupKey;
            return copy;
          }
          return { ...p, groupKey: cleanGroupKey };
        })
      : [],
    openingBalances: isPlainObject(rawLedger.openingBalances)
      ? rawLedger.openingBalances
      : {
          monthKey: rawProfile.initialMonthKey || '',
          cash: 0,
          bank: 0,
          bkash: 0,
          otherMfs: {},
        },
    openingInventory: Array.isArray(rawLedger.openingInventory) ? rawLedger.openingInventory : [],
    sales: Array.isArray(rawLedger.sales) ? rawLedger.sales : [],
    purchases: Array.isArray(rawLedger.purchases) ? rawLedger.purchases : [],
    settlements: Array.isArray(rawLedger.settlements) ? rawLedger.settlements : [],
    expenses: Array.isArray(rawLedger.expenses) ? rawLedger.expenses : [],
    transfers: Array.isArray(rawLedger.transfers) ? rawLedger.transfers : [],
    balanceAdjustments: Array.isArray(rawLedger.balanceAdjustments)
      ? rawLedger.balanceAdjustments
      : [],
    dailyTargetAdjustments: Array.isArray(rawLedger.dailyTargetAdjustments)
      ? rawLedger.dailyTargetAdjustments
      : [],
    savedCustomers: Array.isArray(rawLedger.savedCustomers) ? rawLedger.savedCustomers : [],
    savedSuppliers: Array.isArray(rawLedger.savedSuppliers) ? rawLedger.savedSuppliers : [],
    invoiceRegistry: sanitizeInvoiceRegistry(rawLedger.invoiceRegistry),
    auditLog: Array.isArray(rawLedger.auditLog) ? rawLedger.auditLog : [],
    lastModifiedAt:
      typeof rawLedger.lastModifiedAt === 'string' && rawLedger.lastModifiedAt
        ? rawLedger.lastModifiedAt
        : new Date().toISOString(),
  };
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
  const safeServer = hydrateCloudLedger(server);
  const safeClient = hydrateCloudLedger(client);
  const clientNewer = (safeClient.lastModifiedAt || '') >= (safeServer.lastModifiedAt || '');

  const merged: LedgerData = {
    profile: clientNewer ? safeClient.profile : safeServer.profile,
    openingBalances: clientNewer ? safeClient.openingBalances : safeServer.openingBalances,
    products: mergeCollectionsById(safeServer.products, safeClient.products, deletedMap),
    openingInventory: mergeCollectionsById(
      safeServer.openingInventory,
      safeClient.openingInventory,
      deletedMap
    ),
    sales: mergeCollectionsById(safeServer.sales, safeClient.sales, deletedMap),
    purchases: mergeCollectionsById(safeServer.purchases, safeClient.purchases, deletedMap),
    settlements: mergeCollectionsById(safeServer.settlements, safeClient.settlements, deletedMap),
    expenses: mergeCollectionsById(safeServer.expenses, safeClient.expenses, deletedMap),
    transfers: mergeCollectionsById(safeServer.transfers, safeClient.transfers, deletedMap),
    balanceAdjustments: mergeCollectionsById(
      safeServer.balanceAdjustments,
      safeClient.balanceAdjustments,
      deletedMap
    ),
    dailyTargetAdjustments: clientNewer
      ? safeClient.dailyTargetAdjustments
      : safeServer.dailyTargetAdjustments,
    savedCustomers: mergeCollectionsById(
      (safeServer.savedCustomers || []).map((c) => ({ ...c, createdAt: c.updatedAt })),
      (safeClient.savedCustomers || []).map((c) => ({ ...c, createdAt: c.updatedAt })),
      deletedMap
    ),
    savedSuppliers: mergeCollectionsById(
      (safeServer.savedSuppliers || []).map((s) => ({ ...s, createdAt: s.updatedAt })),
      (safeClient.savedSuppliers || []).map((s) => ({ ...s, createdAt: s.updatedAt })),
      deletedMap
    ),
    invoiceRegistry: mergeInvoiceRegistries(safeServer.invoiceRegistry, safeClient.invoiceRegistry),
    auditLog: [...safeServer.auditLog, ...safeClient.auditLog]
      .filter((entry, index, arr) => arr.findIndex((x) => x.id === entry.id) === index)
      .slice(-250),
    lastModifiedAt:
      (safeClient.lastModifiedAt || '') >= (safeServer.lastModifiedAt || '')
        ? safeClient.lastModifiedAt || new Date().toISOString()
        : safeServer.lastModifiedAt || new Date().toISOString(),
  };

  return sanitizeLedgerForCloud(merged);
}

function mergeInvoiceRegistries(
  serverReg?: LedgerData['invoiceRegistry'],
  clientReg?: LedgerData['invoiceRegistry']
): InvoiceRegistry {
  const safeServer = sanitizeInvoiceRegistry(serverReg);
  const safeClient = sanitizeInvoiceRegistry(clientReg);
  const mergedEntries: Record<string, InvoiceRegistryEntry> = { ...safeServer.entries };
  for (const [key, clientEntry] of Object.entries(safeClient.entries)) {
    const serverEntry = mergedEntries[key];
    if (!serverEntry) {
      mergedEntries[key] = clientEntry;
      continue;
    }
    const serverRev = serverEntry.revisionCount || 0;
    const clientRev = clientEntry.revisionCount || 0;
    const serverUpd = serverEntry.updatedAt || serverEntry.createdAt || '';
    const clientUpd = clientEntry.updatedAt || clientEntry.createdAt || '';
    mergedEntries[key] =
      clientRev > serverRev || (clientRev === serverRev && clientUpd >= serverUpd)
        ? clientEntry
        : serverEntry;
  }
  return {
    salesSeq: Math.max(safeServer.salesSeq, safeClient.salesSeq),
    purchasesSeq: Math.max(safeServer.purchasesSeq, safeClient.purchasesSeq),
    entries: mergedEntries,
  };
}

/**
 * Ensures the ledger matches Firestore security rule invariants & size limits,
 * guarantees `invoiceRegistry` is always a valid object (never undefined), and
 * strips any undefined values recursively.
 */
export function sanitizeLedgerForCloud(ledger: LedgerData): LedgerData {
  const hydrated = hydrateCloudLedger(ledger);
  const clean = stripUndefinedDeep(hydrated);
  const hasProfileEmail = typeof clean.profile?.email === 'string';
  const hasProfileAddress = typeof clean.profile?.address === 'string';
  const cleanEmail = hasProfileEmail ? String(clean.profile.email).trim().slice(0, 160) : '';
  const cleanAddress = hasProfileAddress ? String(clean.profile.address).trim().slice(0, 300) : '';
  const cleanLogo = sanitizeImageDataUrl(clean.profile?.logoPngDataUrl);
  const cleanSignature = sanitizeImageDataUrl(clean.profile?.signaturePngDataUrl);
  const cleanSigPos = clean.profile?.signaturePosition
    ? clampSignaturePosition(clean.profile.signaturePosition)
    : undefined;
  const cleanLogoScale =
    typeof clean.profile?.logoScale === 'number' && Number.isFinite(clean.profile.logoScale)
      ? clampImageScale(clean.profile.logoScale)
      : undefined;
  const cleanSignatureScale =
    typeof clean.profile?.signatureScale === 'number' &&
    Number.isFinite(clean.profile.signatureScale)
      ? clampImageScale(clean.profile.signatureScale)
      : undefined;
  const cleanCustomPairs = sanitizeCustomBilingualPairs(clean.profile?.customBilingualPairs);

  const cleanProfileBase = { ...clean.profile };
  delete cleanProfileBase.email;
  delete cleanProfileBase.address;
  delete cleanProfileBase.logoPngDataUrl;
  delete cleanProfileBase.logoScale;
  delete cleanProfileBase.signaturePngDataUrl;
  delete cleanProfileBase.signaturePosition;
  delete cleanProfileBase.signatureScale;
  delete cleanProfileBase.customBilingualPairs;

  const constructed: LedgerData = {
    ...clean,
    profile: {
      ...cleanProfileBase,
      businessName: String(clean.profile?.businessName ?? '').slice(0, 160),
      phone: String(clean.profile?.phone ?? '').slice(0, 40),
      ...(hasProfileEmail ? { email: cleanEmail } : {}),
      ...(hasProfileAddress ? { address: cleanAddress } : {}),
      ...(cleanLogo ? { logoPngDataUrl: cleanLogo } : {}),
      ...(cleanLogoScale !== undefined ? { logoScale: cleanLogoScale } : {}),
      ...(cleanSignature ? { signaturePngDataUrl: cleanSignature } : {}),
      ...(cleanSigPos ? { signaturePosition: cleanSigPos } : {}),
      ...(cleanSignatureScale !== undefined ? { signatureScale: cleanSignatureScale } : {}),
      ...(cleanCustomPairs.length > 0 ? { customBilingualPairs: cleanCustomPairs } : {}),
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
    products: (clean.products || []).slice(0, 2000).map((p) => {
      const cleanGroupKey =
        typeof p?.groupKey === 'string' && p.groupKey.trim()
          ? p.groupKey.trim().slice(0, 80)
          : undefined;
      if (!cleanGroupKey) {
        const copy = { ...p };
        delete copy.groupKey;
        return copy;
      }
      return { ...p, groupKey: cleanGroupKey };
    }),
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
    invoiceRegistry: sanitizeInvoiceRegistry(clean.invoiceRegistry),
    auditLog: (clean.auditLog || []).slice(-250),
    lastModifiedAt: String(clean.lastModifiedAt || new Date().toISOString()).slice(0, 64),
  };

  return stripUndefinedDeep(constructed);
}

export type FirestorePayloadKind =
  | 'user_create'
  | 'user_update'
  | 'workspace_create'
  | 'workspace_update';

function requireString(obj: Record<string, unknown>, key: string, minLen = 0, path = key): void {
  const val = obj[key];
  if (typeof val !== 'string' || val.length < minLen) {
    throw new Error(`Invalid required string field "${path}"`);
  }
}

function requireArray(obj: Record<string, unknown>, key: string, prefix: string): void {
  if (!Array.isArray(obj[key])) {
    throw new Error(`Required array field "${prefix}.${key}" is missing or invalid`);
  }
}

/**
 * Validates and deeply cleans any Firestore setDoc / updateDoc payload before sending.
 * - Detects & logs meaningful dev diagnostics identifying exact `undefined` field paths.
 * - Strips undefined properties recursively while preserving null, 0, false, and "".
 * - Verifies required user & accounting fields remain intact.
 */
export function validateFirestorePayload<T extends Record<string, unknown>>(
  rawPayload: T,
  operation: 'setDoc' | 'updateDoc',
  docPath: string,
  expectedKind: FirestorePayloadKind
): T {
  const rawUndefinedPaths = findUndefinedPaths(rawPayload);
  if (rawUndefinedPaths.length > 0) {
    console.error(
      `[Firestore Validation] ${operation} on "${docPath}" (${expectedKind}) detected unsupported undefined value(s) at: ${rawUndefinedPaths.join(', ')}`
    );
  }

  const cleaned = stripUndefinedDeep(rawPayload);
  const remainingUndefined = findUndefinedPaths(cleaned);
  if (remainingUndefined.length > 0) {
    const errMsg = `[Firestore Validation] ${operation} blocked on "${docPath}": unsupported undefined field(s): ${remainingUndefined.join(', ')}`;
    console.error(errMsg);
    throw new Error(errMsg);
  }

  if (!isPlainObject(cleaned) || Object.keys(cleaned).length === 0) {
    const errMsg = `[Firestore Validation] ${operation} blocked on "${docPath}": empty payload`;
    console.error(errMsg);
    throw new Error(errMsg);
  }

  try {
    if (expectedKind === 'user_create') {
      requireString(cleaned, 'uid', 1, 'uid');
      requireString(cleaned, 'fullName', 1, 'fullName');
      requireString(cleaned, 'email', 3, 'email');
      requireString(cleaned, 'activeBusinessId', 1, 'activeBusinessId');
    } else if (expectedKind === 'user_update') {
      if ('activeBusinessId' in cleaned) requireString(cleaned, 'activeBusinessId', 1, 'activeBusinessId');
      if ('fullName' in cleaned) requireString(cleaned, 'fullName', 1, 'fullName');
      if ('email' in cleaned) requireString(cleaned, 'email', 3, 'email');
    } else {
      if (expectedKind === 'workspace_create') {
        requireString(cleaned, 'uid', 1, 'uid');
        requireString(cleaned, 'businessId', 1, 'businessId');
      }
      requireString(cleaned, 'businessName', 0, 'businessName');
      requireString(cleaned, 'theme', 1, 'theme');
      requireString(cleaned, 'language', 2, 'language');
      if (typeof cleaned.setupCompleted !== 'boolean') {
        throw new Error('Required boolean field "setupCompleted" is missing or invalid');
      }
      if (!isPlainObject(cleaned.deletedIds)) {
        throw new Error('Required object field "deletedIds" is missing or invalid');
      }

      const ledger = cleaned.ledger;
      if (!isPlainObject(ledger)) {
        throw new Error('Required object field "ledger" is missing or invalid');
      }
      if (!isPlainObject(ledger.profile)) {
        throw new Error('Required object field "ledger.profile" is missing or invalid');
      }
      if (!isPlainObject(ledger.openingBalances)) {
        throw new Error('Required object field "ledger.openingBalances" is missing or invalid');
      }
      if (!isPlainObject(ledger.invoiceRegistry)) {
        throw new Error('Required object field "ledger.invoiceRegistry" is missing or invalid');
      }
      if (
        typeof ledger.invoiceRegistry.salesSeq !== 'number' ||
        typeof ledger.invoiceRegistry.purchasesSeq !== 'number' ||
        !isPlainObject(ledger.invoiceRegistry.entries)
      ) {
        throw new Error('Invalid "ledger.invoiceRegistry" structure');
      }
      requireString(ledger, 'lastModifiedAt', 1, 'ledger.lastModifiedAt');
      for (const arrKey of [
        'products',
        'openingInventory',
        'sales',
        'purchases',
        'settlements',
        'expenses',
        'transfers',
        'balanceAdjustments',
        'dailyTargetAdjustments',
        'auditLog',
      ]) {
        requireArray(ledger, arrKey, 'ledger');
      }
    }
  } catch (validationErr) {
    const detail = validationErr instanceof Error ? validationErr.message : String(validationErr);
    const errMsg = `[Firestore Validation] ${operation} blocked on "${docPath}" (${expectedKind}): ${detail}`;
    console.error(errMsg);
    throw new Error(errMsg);
  }

  return cleaned;
}
