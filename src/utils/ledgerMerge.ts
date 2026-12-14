import type {
  CustomProductCluster,
  CustomThemePalette,
  ExtraSignatureBlank,
  InvoiceRegistry,
  InvoiceRegistryEntry,
  LedgerData,
} from '../types/ledger.ts';
import {
  clampAttachmentScale,
  clampImageScale,
  clampSignaturePosition,
  sanitizeCustomBilingualPairs,
  sanitizeImageDataUrl,
} from './imageAssets.ts';
import { createEmptyInvoiceRegistry } from './invoice.ts';
import { sanitizePdfPlacedImages } from './pdfPageLayout.ts';
import { isValidThemeGradientId, isValidThemeId } from './themeStudio.ts';
import { normalizeFontSize, normalizeFontStyle } from './typography.ts';

function sanitizeHexColor(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim().toUpperCase();
  return /^#[0-9A-F]{6}$/.test(trimmed) ? trimmed : null;
}

function sanitizeCustomThemePalette(raw: unknown): CustomThemePalette | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const dominantHex = sanitizeHexColor(obj.dominantHex);
  const vibrantHex = sanitizeHexColor(obj.vibrantHex);
  const mutedHex = sanitizeHexColor(obj.mutedHex);
  const accentHex = sanitizeHexColor(obj.accentHex);
  const accentHoverHex = sanitizeHexColor(obj.accentHoverHex);
  const accentSoftHex = sanitizeHexColor(obj.accentSoftHex);
  const accentInkHex = sanitizeHexColor(obj.accentInkHex);
  const accentBorderHex = sanitizeHexColor(obj.accentBorderHex);
  const canvasHex = sanitizeHexColor(obj.canvasHex);
  const subtleHex = sanitizeHexColor(obj.subtleHex);
  const borderHex = sanitizeHexColor(obj.borderHex);
  const textPrimaryHex = sanitizeHexColor(obj.textPrimaryHex);
  const textSecondaryHex = sanitizeHexColor(obj.textSecondaryHex);
  const textMutedHex = sanitizeHexColor(obj.textMutedHex);

  if (
    !dominantHex ||
    !vibrantHex ||
    !mutedHex ||
    !accentHex ||
    !accentHoverHex ||
    !accentSoftHex ||
    !accentInkHex ||
    !accentBorderHex ||
    !canvasHex ||
    !subtleHex ||
    !borderHex ||
    !textPrimaryHex ||
    !textSecondaryHex ||
    !textMutedHex
  ) {
    return undefined;
  }

  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 80) : undefined;
  return {
    ...(name ? { name } : {}),
    dominantHex,
    vibrantHex,
    mutedHex,
    accentHex,
    accentHoverHex,
    accentSoftHex,
    accentInkHex,
    accentBorderHex,
    canvasHex,
    subtleHex,
    borderHex,
    textPrimaryHex,
    textSecondaryHex,
    textMutedHex,
  };
}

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
        if (typeof entry.customNote === 'string' && entry.customNote.trim()) {
          cleanEntry.customNote = entry.customNote.trim().slice(0, 1000);
        }
        const safeImg = sanitizeImageDataUrl(entry.customImageDataUrl);
        if (safeImg) {
          cleanEntry.customImageDataUrl = safeImg;
          if (typeof entry.customImageScale === 'number' && Number.isFinite(entry.customImageScale)) {
            cleanEntry.customImageScale = clampAttachmentScale(entry.customImageScale);
          }
        }
        const safeCustomImages = sanitizePdfPlacedImages(entry.customImages);
        if (safeCustomImages.length > 0) {
          cleanEntry.customImages = safeCustomImages;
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

function sanitizeExtraSignatureBlanks(raw: unknown): ExtraSignatureBlank[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ExtraSignatureBlank[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : '';
    const label = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim().slice(0, 80) : '';
    const labelBn =
      typeof obj.labelBn === 'string' && obj.labelBn.trim() ? obj.labelBn.trim().slice(0, 80) : undefined;
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label, ...(labelBn ? { labelBn } : {}) });
    if (out.length >= 6) break;
  }
  return out.length > 0 ? out : undefined;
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
  const safeCustomTheme = sanitizeCustomThemePalette(rawProfile.customTheme);
  const safeTheme = isValidThemeId(rawProfile.theme)
    ? rawProfile.theme === 'custom' && !safeCustomTheme
      ? 'emerald'
      : rawProfile.theme
    : 'emerald';
  const safeGradient = isValidThemeGradientId(rawProfile.themeGradient)
    ? rawProfile.themeGradient
    : undefined;
  const safeThemeMode =
    rawProfile.themeMode === 'solid' ||
    rawProfile.themeMode === 'gradient' ||
    rawProfile.themeMode === 'none'
      ? rawProfile.themeMode
      : undefined;
  const safeBizNameBn =
    typeof rawProfile.businessNameBn === 'string' && rawProfile.businessNameBn.trim()
      ? rawProfile.businessNameBn.trim().slice(0, 160)
      : undefined;
  const safeAddressBn =
    typeof rawProfile.addressBn === 'string' && rawProfile.addressBn.trim()
      ? rawProfile.addressBn.trim().slice(0, 300)
      : undefined;
  const safeReportCustomNote =
    typeof rawProfile.reportCustomNote === 'string' && rawProfile.reportCustomNote.trim()
      ? rawProfile.reportCustomNote.trim().slice(0, 1000)
      : undefined;
  const safeReportCustomNoteBn =
    typeof rawProfile.reportCustomNoteBn === 'string' && rawProfile.reportCustomNoteBn.trim()
      ? rawProfile.reportCustomNoteBn.trim().slice(0, 1000)
      : undefined;
  const safeReportCustomImage = sanitizeImageDataUrl(rawProfile.reportCustomImageDataUrl);
  const rawReportCustomScale = rawProfile.reportCustomImageScale;
  const safeReportCustomImageScale =
    safeReportCustomImage &&
    typeof rawReportCustomScale === 'number' &&
    Number.isFinite(rawReportCustomScale)
      ? clampAttachmentScale(rawReportCustomScale)
      : undefined;
  const safeReportCustomImages = sanitizePdfPlacedImages(rawProfile.reportCustomImages);
  const safeExtraSigBlanks = sanitizeExtraSignatureBlanks(rawProfile.extraSignatureBlanks);
  const safeMonthlyTargetProfit =
    typeof rawProfile.monthlyTargetProfit === 'number' &&
    Number.isFinite(rawProfile.monthlyTargetProfit) &&
    rawProfile.monthlyTargetProfit > 0
      ? Math.round(rawProfile.monthlyTargetProfit * 100) / 100
      : undefined;
  const timeRe = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const safeOpenTime =
    typeof rawProfile.businessOpenTime === 'string' && timeRe.test(rawProfile.businessOpenTime.trim())
      ? rawProfile.businessOpenTime.trim()
      : undefined;
  const safeCloseTime =
    typeof rawProfile.businessCloseTime === 'string' && timeRe.test(rawProfile.businessCloseTime.trim())
      ? rawProfile.businessCloseTime.trim()
      : undefined;

  const cleanRawProfile = { ...rawProfile };
  delete cleanRawProfile.businessNameBn;
  delete cleanRawProfile.addressBn;
  delete cleanRawProfile.reportCustomNote;
  delete cleanRawProfile.reportCustomNoteBn;
  delete cleanRawProfile.reportCustomImageDataUrl;
  delete cleanRawProfile.reportCustomImageScale;
  delete cleanRawProfile.reportCustomImages;
  delete cleanRawProfile.extraSignatureBlanks;
  delete cleanRawProfile.monthlyTargetProfit;
  delete cleanRawProfile.businessOpenTime;
  delete cleanRawProfile.businessCloseTime;
  return {
    ...rawLedger,
    profile: {
      ...cleanRawProfile,
      businessName: typeof rawProfile.businessName === 'string' ? rawProfile.businessName : '',
      ...(safeBizNameBn ? { businessNameBn: safeBizNameBn } : {}),
      phone: typeof rawProfile.phone === 'string' ? rawProfile.phone : '',
      ...(safeAddressBn ? { addressBn: safeAddressBn } : {}),
      ...(safeMonthlyTargetProfit !== undefined ? { monthlyTargetProfit: safeMonthlyTargetProfit } : {}),
      ...(safeOpenTime ? { businessOpenTime: safeOpenTime } : {}),
      ...(safeCloseTime ? { businessCloseTime: safeCloseTime } : {}),
      ...(safeReportCustomNote ? { reportCustomNote: safeReportCustomNote } : {}),
      ...(safeReportCustomNoteBn ? { reportCustomNoteBn: safeReportCustomNoteBn } : {}),
      ...(safeReportCustomImage ? { reportCustomImageDataUrl: safeReportCustomImage } : {}),
      ...(safeReportCustomImageScale !== undefined
        ? { reportCustomImageScale: safeReportCustomImageScale }
        : {}),
      ...(safeReportCustomImages.length > 0
        ? { reportCustomImages: safeReportCustomImages }
        : {}),
      ...(safeExtraSigBlanks ? { extraSignatureBlanks: safeExtraSigBlanks } : {}),
      ...(safeLogo ? { logoPngDataUrl: safeLogo } : {}),
      ...(safeLogoScale !== undefined ? { logoScale: safeLogoScale } : {}),
      ...(safeSignature ? { signaturePngDataUrl: safeSignature } : {}),
      ...(safeSigPos ? { signaturePosition: safeSigPos } : {}),
      ...(safeSignatureScale !== undefined ? { signatureScale: safeSignatureScale } : {}),
      ...(safeCustomPairs.length > 0 ? { customBilingualPairs: safeCustomPairs } : {}),
      ...(safeCustomTheme ? { customTheme: safeCustomTheme } : {}),
      ...(safeGradient ? { themeGradient: safeGradient } : {}),
      ...(safeThemeMode ? { themeMode: safeThemeMode } : {}),
      mfsAccounts: Array.isArray(rawProfile.mfsAccounts) ? rawProfile.mfsAccounts : [],
      language: rawProfile.language === 'bn' ? 'bn' : 'en',
      theme: safeTheme,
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
          const cleanNameBn =
            typeof p?.nameBn === 'string' && p.nameBn.trim()
              ? p.nameBn.trim().slice(0, 160)
              : undefined;
          const copy = { ...p };
          if (!cleanGroupKey) delete copy.groupKey;
          else copy.groupKey = cleanGroupKey;
          if (!cleanNameBn) delete copy.nameBn;
          else copy.nameBn = cleanNameBn;
          return copy;
        })
      : [],
    customProductClusters: Array.isArray(rawLedger.customProductClusters)
      ? rawLedger.customProductClusters
          .filter((c): c is CustomProductCluster => Boolean(c && typeof c.id === 'string' && typeof c.name === 'string'))
          .map((c) => {
            const nameBn =
              typeof c.nameBn === 'string' && c.nameBn.trim() ? c.nameBn.trim().slice(0, 120) : undefined;
            const autoKey =
              typeof c.autoKey === 'string' && c.autoKey.trim() ? c.autoKey.trim().slice(0, 80) : undefined;
            return {
              id: c.id.trim().slice(0, 80),
              name: c.name.trim().slice(0, 120),
              ...(nameBn ? { nameBn } : {}),
              productIds: Array.isArray(c.productIds)
                ? Array.from(new Set(c.productIds.filter((pid): pid is string => typeof pid === 'string' && pid.trim() !== '')))
                : [],
              ...(autoKey ? { autoKey } : {}),
              createdAt: typeof c.createdAt === 'string' ? c.createdAt : '',
              updatedAt: typeof c.updatedAt === 'string' ? c.updatedAt : '',
            };
          })
      : [],
    dismissedAutoClusterKeys: Array.isArray(rawLedger.dismissedAutoClusterKeys)
      ? Array.from(
          new Set(
            rawLedger.dismissedAutoClusterKeys.filter(
              (k): k is string => typeof k === 'string' && k.trim() !== ''
            )
          )
        )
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
    sales: Array.isArray(rawLedger.sales)
      ? rawLedger.sales.map((s) => {
          const copy = { ...s };
          if (typeof copy.discount === 'number' && Number.isFinite(copy.discount) && copy.discount > 0) {
            copy.discount = Math.round(copy.discount * 100) / 100;
          } else {
            delete copy.discount;
          }
          return copy;
        })
      : [],
    purchases: Array.isArray(rawLedger.purchases)
      ? rawLedger.purchases.map((p) => {
          if (p?.supplySourceType === 'factory' || p?.supplySourceType === 'vendor') {
            return p;
          }
          const copy = { ...p };
          delete copy.supplySourceType;
          return copy;
        })
      : [],
    settlements: Array.isArray(rawLedger.settlements)
      ? rawLedger.settlements.map((st) => {
          const copy = { ...st };
          if (typeof copy.discount === 'number' && Number.isFinite(copy.discount) && copy.discount > 0) {
            copy.discount = Math.round(copy.discount * 100) / 100;
          } else {
            delete copy.discount;
          }
          return copy;
        })
      : [],
    expenses: Array.isArray(rawLedger.expenses) ? rawLedger.expenses : [],
    transfers: Array.isArray(rawLedger.transfers) ? rawLedger.transfers : [],
    balanceAdjustments: Array.isArray(rawLedger.balanceAdjustments)
      ? rawLedger.balanceAdjustments
      : [],
    dailyTargetAdjustments: Array.isArray(rawLedger.dailyTargetAdjustments)
      ? rawLedger.dailyTargetAdjustments
      : [],
    savedCustomers: Array.isArray(rawLedger.savedCustomers) ? rawLedger.savedCustomers : [],
    savedSuppliers: Array.isArray(rawLedger.savedSuppliers)
      ? rawLedger.savedSuppliers.map((s) => {
          if (s?.sourceType === 'factory' || s?.sourceType === 'vendor') {
            return s;
          }
          const copy = { ...s };
          delete copy.sourceType;
          return copy;
        })
      : [],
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
    customProductClusters: mergeCollectionsById(
      safeServer.customProductClusters || [],
      safeClient.customProductClusters || [],
      deletedMap
    ),
    dismissedAutoClusterKeys: clientNewer
      ? safeClient.dismissedAutoClusterKeys || []
      : safeServer.dismissedAutoClusterKeys || [],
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
  const cleanCustomTheme = sanitizeCustomThemePalette(clean.profile?.customTheme);
  const cleanTheme = isValidThemeId(clean.profile?.theme)
    ? clean.profile.theme === 'custom' && !cleanCustomTheme
      ? 'emerald'
      : clean.profile.theme
    : 'emerald';
  const cleanGradient = isValidThemeGradientId(clean.profile?.themeGradient)
    ? clean.profile.themeGradient
    : undefined;
  const cleanThemeMode =
    clean.profile?.themeMode === 'solid' ||
    clean.profile?.themeMode === 'gradient' ||
    clean.profile?.themeMode === 'none'
      ? clean.profile.themeMode
      : undefined;

  const cleanBizNameBn =
    typeof clean.profile?.businessNameBn === 'string' && clean.profile.businessNameBn.trim()
      ? String(clean.profile.businessNameBn).trim().slice(0, 160)
      : '';
  const cleanAddressBn =
    typeof clean.profile?.addressBn === 'string' && clean.profile.addressBn.trim()
      ? String(clean.profile.addressBn).trim().slice(0, 300)
      : '';

  const cleanReportCustomNote =
    typeof clean.profile?.reportCustomNote === 'string' && clean.profile.reportCustomNote.trim()
      ? String(clean.profile.reportCustomNote).trim().slice(0, 1000)
      : '';
  const cleanReportCustomNoteBn =
    typeof clean.profile?.reportCustomNoteBn === 'string' && clean.profile.reportCustomNoteBn.trim()
      ? String(clean.profile.reportCustomNoteBn).trim().slice(0, 1000)
      : '';

  const cleanReportCustomImage = sanitizeImageDataUrl(clean.profile?.reportCustomImageDataUrl);
  const cleanReportCustomImageScale =
    cleanReportCustomImage &&
    typeof clean.profile?.reportCustomImageScale === 'number' &&
    Number.isFinite(clean.profile.reportCustomImageScale)
      ? clampAttachmentScale(clean.profile.reportCustomImageScale)
      : undefined;
  const cleanReportCustomImages = sanitizePdfPlacedImages(clean.profile?.reportCustomImages);
  const cleanExtraSigBlanks = sanitizeExtraSignatureBlanks(clean.profile?.extraSignatureBlanks);

  const cleanMonthlyTargetProfit =
    typeof clean.profile?.monthlyTargetProfit === 'number' &&
    Number.isFinite(clean.profile.monthlyTargetProfit) &&
    clean.profile.monthlyTargetProfit > 0
      ? Math.round(clean.profile.monthlyTargetProfit * 100) / 100
      : undefined;
  const timeRe = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const cleanOpenTime =
    typeof clean.profile?.businessOpenTime === 'string' &&
    timeRe.test(clean.profile.businessOpenTime.trim())
      ? clean.profile.businessOpenTime.trim()
      : undefined;
  const cleanCloseTime =
    typeof clean.profile?.businessCloseTime === 'string' &&
    timeRe.test(clean.profile.businessCloseTime.trim())
      ? clean.profile.businessCloseTime.trim()
      : undefined;

  const cleanProfileBase = { ...clean.profile };
  delete cleanProfileBase.businessNameBn;
  delete cleanProfileBase.addressBn;
  delete cleanProfileBase.reportCustomNote;
  delete cleanProfileBase.reportCustomNoteBn;
  delete cleanProfileBase.reportCustomImageDataUrl;
  delete cleanProfileBase.reportCustomImageScale;
  delete cleanProfileBase.reportCustomImages;
  delete cleanProfileBase.extraSignatureBlanks;
  delete cleanProfileBase.monthlyTargetProfit;
  delete cleanProfileBase.businessOpenTime;
  delete cleanProfileBase.businessCloseTime;
  delete cleanProfileBase.email;
  delete cleanProfileBase.address;
  delete cleanProfileBase.logoPngDataUrl;
  delete cleanProfileBase.logoScale;
  delete cleanProfileBase.signaturePngDataUrl;
  delete cleanProfileBase.signaturePosition;
  delete cleanProfileBase.signatureScale;
  delete cleanProfileBase.customBilingualPairs;
  delete cleanProfileBase.customTheme;
  delete cleanProfileBase.themeGradient;
  delete cleanProfileBase.themeMode;

  const trimOpt = (val: unknown, max = 160): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const t = val.trim().slice(0, max);
    return t ? t : undefined;
  };

  const constructed: LedgerData = {
    ...clean,
    profile: {
      ...cleanProfileBase,
      businessName: String(clean.profile?.businessName ?? '').slice(0, 160),
      ...(cleanBizNameBn ? { businessNameBn: cleanBizNameBn } : {}),
      phone: String(clean.profile?.phone ?? '').slice(0, 40),
      ...(hasProfileEmail ? { email: cleanEmail } : {}),
      ...(hasProfileAddress ? { address: cleanAddress } : {}),
      ...(cleanAddressBn ? { addressBn: cleanAddressBn } : {}),
      ...(cleanMonthlyTargetProfit !== undefined
        ? { monthlyTargetProfit: cleanMonthlyTargetProfit }
        : {}),
      ...(cleanOpenTime ? { businessOpenTime: cleanOpenTime } : {}),
      ...(cleanCloseTime ? { businessCloseTime: cleanCloseTime } : {}),
      ...(cleanReportCustomNote ? { reportCustomNote: cleanReportCustomNote } : {}),
      ...(cleanReportCustomNoteBn ? { reportCustomNoteBn: cleanReportCustomNoteBn } : {}),
      ...(cleanReportCustomImage ? { reportCustomImageDataUrl: cleanReportCustomImage } : {}),
      ...(cleanReportCustomImageScale !== undefined
        ? { reportCustomImageScale: cleanReportCustomImageScale }
        : {}),
      ...(cleanReportCustomImages.length > 0
        ? { reportCustomImages: cleanReportCustomImages }
        : {}),
      ...(cleanExtraSigBlanks ? { extraSignatureBlanks: cleanExtraSigBlanks } : {}),
      ...(cleanLogo ? { logoPngDataUrl: cleanLogo } : {}),
      ...(cleanLogoScale !== undefined ? { logoScale: cleanLogoScale } : {}),
      ...(cleanSignature ? { signaturePngDataUrl: cleanSignature } : {}),
      ...(cleanSigPos ? { signaturePosition: cleanSigPos } : {}),
      ...(cleanSignatureScale !== undefined ? { signatureScale: cleanSignatureScale } : {}),
      ...(cleanCustomPairs.length > 0 ? { customBilingualPairs: cleanCustomPairs } : {}),
      ...(cleanCustomTheme ? { customTheme: cleanCustomTheme } : {}),
      ...(cleanGradient ? { themeGradient: cleanGradient } : {}),
      ...(cleanThemeMode ? { themeMode: cleanThemeMode } : {}),
      language: clean.profile?.language === 'bn' ? 'bn' : 'en',
      theme: cleanTheme,
      fontSize: normalizeFontSize(clean.profile?.fontSize),
      fontStyle: normalizeFontStyle(clean.profile?.fontStyle),
      setupCompleted: !!clean.profile?.setupCompleted,
      dismissedOutOfStockIds: Array.isArray(clean.profile?.dismissedOutOfStockIds)
        ? clean.profile.dismissedOutOfStockIds.filter((id): id is string => typeof id === 'string').slice(-500)
        : [],
    },
    products: (clean.products || []).slice(0, 2000).map((p) => {
      const cleanGroupKey = trimOpt(p?.groupKey, 80);
      const cleanNameBn = trimOpt(p?.nameBn, 160);
      const copy = { ...p };
      if (!cleanGroupKey) delete copy.groupKey;
      else copy.groupKey = cleanGroupKey;
      if (!cleanNameBn) delete copy.nameBn;
      else copy.nameBn = cleanNameBn;
      return copy;
    }),
    customProductClusters: (clean.customProductClusters || []).slice(0, 500).map((c) => {
      const cleanNameBn = trimOpt(c?.nameBn, 120);
      const cleanAutoKey = trimOpt(c?.autoKey, 80);
      return {
        id: String(c.id || '').slice(0, 80),
        name: String(c.name || '').slice(0, 120),
        ...(cleanNameBn ? { nameBn: cleanNameBn } : {}),
        productIds: Array.from(
          new Set((c.productIds || []).filter((id): id is string => typeof id === 'string').slice(0, 500))
        ),
        ...(cleanAutoKey ? { autoKey: cleanAutoKey } : {}),
        createdAt: String(c.createdAt || '').slice(0, 64),
        updatedAt: String(c.updatedAt || '').slice(0, 64),
      };
    }),
    dismissedAutoClusterKeys: Array.from(
      new Set(
        (clean.dismissedAutoClusterKeys || [])
          .filter((k): k is string => typeof k === 'string' && k.trim() !== '')
          .slice(0, 500)
      )
    ),
    openingInventory: (clean.openingInventory || []).slice(0, 2000),
    sales: (clean.sales || []).slice(-5000).map((s) => {
      const copy = { ...s };
      const bnName = trimOpt(s?.customerNameBn, 160);
      const bnEnt = trimOpt(s?.customerEntityBn, 160);
      const bnAddr = trimOpt(s?.customerAddressBn, 300);
      if (bnName) copy.customerNameBn = bnName; else delete copy.customerNameBn;
      if (bnEnt) copy.customerEntityBn = bnEnt; else delete copy.customerEntityBn;
      if (bnAddr) copy.customerAddressBn = bnAddr; else delete copy.customerAddressBn;
      if (typeof s?.discount === 'number' && Number.isFinite(s.discount) && s.discount > 0) {
        copy.discount = Math.round(s.discount * 100) / 100;
      } else {
        delete copy.discount;
      }
      return copy;
    }),
    purchases: (clean.purchases || []).slice(-5000).map((p) => {
      const copy = { ...p };
      if (p?.supplySourceType !== 'factory' && p?.supplySourceType !== 'vendor') {
        delete copy.supplySourceType;
      }
      const bnName = trimOpt(p?.supplierNameBn, 160);
      const bnEnt = trimOpt(p?.supplierEntityBn, 160);
      const bnAddr = trimOpt(p?.supplierAddressBn, 300);
      if (bnName) copy.supplierNameBn = bnName; else delete copy.supplierNameBn;
      if (bnEnt) copy.supplierEntityBn = bnEnt; else delete copy.supplierEntityBn;
      if (bnAddr) copy.supplierAddressBn = bnAddr; else delete copy.supplierAddressBn;
      return copy;
    }),
    settlements: (clean.settlements || []).slice(-5000).map((st) => {
      const copy = { ...st };
      if (typeof st?.discount === 'number' && Number.isFinite(st.discount) && st.discount > 0) {
        copy.discount = Math.round(st.discount * 100) / 100;
      } else {
        delete copy.discount;
      }
      return copy;
    }),
    expenses: (clean.expenses || []).slice(-3000),
    transfers: (clean.transfers || []).slice(-3000),
    balanceAdjustments: (clean.balanceAdjustments || []).slice(-2000),
    dailyTargetAdjustments: (clean.dailyTargetAdjustments || []).slice(-1000),
    savedCustomers: (clean.savedCustomers || []).slice(-2000).map((c) => {
      const copy = { ...c };
      const bnName = trimOpt(c?.nameBn, 160);
      const bnEnt = trimOpt(c?.entityNameBn, 160);
      const bnAddr = trimOpt(c?.addressBn, 300);
      if (bnName) copy.nameBn = bnName; else delete copy.nameBn;
      if (bnEnt) copy.entityNameBn = bnEnt; else delete copy.entityNameBn;
      if (bnAddr) copy.addressBn = bnAddr; else delete copy.addressBn;
      return copy;
    }),
    savedSuppliers: (clean.savedSuppliers || []).slice(-2000).map((s) => {
      const copy = { ...s };
      if (s?.sourceType !== 'factory' && s?.sourceType !== 'vendor') {
        delete copy.sourceType;
      }
      const bnName = trimOpt(s?.nameBn, 160);
      const bnEnt = trimOpt(s?.entityNameBn, 160);
      const bnAddr = trimOpt(s?.addressBn, 300);
      if (bnName) copy.nameBn = bnName; else delete copy.nameBn;
      if (bnEnt) copy.entityNameBn = bnEnt; else delete copy.entityNameBn;
      if (bnAddr) copy.addressBn = bnAddr; else delete copy.addressBn;
      return copy;
    }),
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
