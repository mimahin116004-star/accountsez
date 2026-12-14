import type {
  InvoiceRegistry,
  LedgerData,
  PartyAddressType,
  PdfPlacedImage,
  PurchaseTransaction,
  SaleTransaction,
  SavedParty,
  SupplySourceType,
} from '../types/ledger';
import { round2 } from './accounting';
import { normalizePdfImagesWithLegacyFallback } from './pdfPageLayout';

export type InvoiceKind = 'sale' | 'purchase';

export interface ConsolidatedInvoiceItem {
  sl: number;
  transactionId: string;
  productId: string;
  productName: string;
  productNameBn?: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  grossTotalPrice?: number;
  discount?: number;
  totalPrice: number;
}

export interface InvoicePaymentSummary {
  cash: number;
  bank: number;
  bkash: number;
  otherMfs: Record<string, number>;
  immediateTotal: number;
  credit: number; // Accounts Receivable (sale) or Accounts Payable (purchase)
  expectedDates: string[]; // Unique sorted YYYY-MM-DD dates from qualifying rows
}

export interface ConsolidatedInvoice {
  groupKey: string;
  kind: InvoiceKind;
  businessId: string;
  date: string; // YYYY-MM-DD
  partyName: string;
  partyNameBn?: string;
  partyEntity?: string;
  partyEntityBn?: string;
  partyPhone?: string;
  partyEmail?: string;
  partyAddress?: string;
  partyAddressBn?: string;
  partyAddressType?: PartyAddressType;
  supplySourceType?: SupplySourceType;
  items: ConsolidatedInvoiceItem[];
  subtotal: number;
  totalDiscount?: number;
  grandTotal: number;
  paymentSummary: InvoicePaymentSummary;
  invoiceNumber?: string;
  contentHash?: string;
  revisionCount?: number;
  isRevised?: boolean;
  customNote?: string;
  customImageDataUrl?: string;
  customImageScale?: number;
  customImages?: PdfPlacedImage[];
}

export function normalizePartyKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function makeInvoiceGroupKey(
  kind: InvoiceKind,
  businessId: string,
  partyName: string,
  date: string
): string {
  const cleanBiz = (businessId || 'biz_default').trim() || 'biz_default';
  return `${kind}::${cleanBiz}::${normalizePartyKey(partyName)}::${date.trim()}`;
}

function cleanOptional(val?: string): string | undefined {
  const trimmed = val?.trim();
  return trimmed ? trimmed : undefined;
}

function findSavedParty(
  list: SavedParty[] | undefined,
  partyName: string
): SavedParty | undefined {
  if (!list || list.length === 0) return undefined;
  const target = normalizePartyKey(partyName);
  return list.find((p) => normalizePartyKey(p.name) === target);
}

function aggregatePaymentSummary(
  rows: Array<
    Pick<SaleTransaction, 'payments'> & {
      expectedCollectionDate?: string;
      expectedPaymentDate?: string;
    }
  >,
  kind: InvoiceKind
): InvoicePaymentSummary {
  let cash = 0;
  let bank = 0;
  let bkash = 0;
  let credit = 0;
  const otherMfs: Record<string, number> = {};
  const expectedDateSet = new Set<string>();

  for (const r of rows) {
    const p = r.payments;
    if (!p) continue;
    cash = round2(cash + (Number.isFinite(p.cash) ? p.cash : 0));
    bank = round2(bank + (Number.isFinite(p.bank) ? p.bank : 0));
    bkash = round2(bkash + (Number.isFinite(p.bkash) ? p.bkash : 0));
    const rowCredit = Number.isFinite(p.credit) ? p.credit : 0;
    credit = round2(credit + rowCredit);

    if (p.otherMfs) {
      for (const [mfsId, rawAmt] of Object.entries(p.otherMfs)) {
        const amt = Number.isFinite(rawAmt) ? rawAmt : 0;
        if (amt > 0) {
          otherMfs[mfsId] = round2((otherMfs[mfsId] || 0) + amt);
        }
      }
    }

    const rawDue =
      kind === 'sale' ? cleanOptional(r.expectedCollectionDate) : cleanOptional(r.expectedPaymentDate);
    if (rowCredit > 0 && rawDue) {
      expectedDateSet.add(rawDue);
    }
  }

  const otherMfsSum = Object.values(otherMfs).reduce((sum, amt) => sum + amt, 0);
  const immediateTotal = round2(cash + bank + bkash + otherMfsSum);
  const expectedDates = Array.from(expectedDateSet).sort((a, b) => a.localeCompare(b));

  return {
    cash,
    bank,
    bkash,
    otherMfs,
    immediateTotal,
    credit,
    expectedDates,
  };
}

/**
 * Groups saved sales or purchases into consolidated invoices by:
 *   - transaction kind ('sale' | 'purchase')
 *   - business entity ID
 *   - normalized customer/supplier name
 *   - transaction date (YYYY-MM-DD)
 *
 * Preserves every individual line row (even if the same product appears multiple
 * times on that date) with each row's exact saved quantity, derived unit price,
 * and saved totalPrice. Never creates or mutates ledger entries.
 */
export function buildConsolidatedInvoices(
  ledger: LedgerData,
  kind: InvoiceKind,
  businessId: string
): ConsolidatedInvoice[] {
  const cleanBiz = (businessId || 'biz_default').trim() || 'biz_default';
  const productMap = new Map(ledger.products.map((p) => [p.id, p]));
  const registryEntries = ledger.invoiceRegistry?.entries || {};

  if (kind === 'sale') {
    const buckets = new Map<string, SaleTransaction[]>();
    for (const s of ledger.sales) {
      if (!s.customerName?.trim() || !s.date?.trim()) continue;
      const key = makeInvoiceGroupKey('sale', cleanBiz, s.customerName, s.date);
      const list = buckets.get(key);
      if (list) list.push(s);
      else buckets.set(key, [s]);
    }

    const out: ConsolidatedInvoice[] = [];
    for (const [groupKey, rows] of buckets.entries()) {
      const sortedRows = [...rows].sort((a, b) =>
        (a.createdAt || a.id).localeCompare(b.createdAt || b.id)
      );
      const saved = findSavedParty(ledger.savedCustomers, sortedRows[0].customerName);
      let displayName = sortedRows[0].customerName.trim();
      let partyNameBn: string | undefined;
      let partyEntity: string | undefined;
      let partyEntityBn: string | undefined;
      let partyPhone: string | undefined;
      let partyEmail: string | undefined;
      let partyAddress: string | undefined;
      let partyAddressBn: string | undefined;
      let partyAddressType: PartyAddressType | undefined;

      for (const r of sortedRows) {
        if (r.customerName.trim()) displayName = r.customerName.trim();
        if (cleanOptional(r.customerNameBn)) partyNameBn = cleanOptional(r.customerNameBn);
        if (cleanOptional(r.customerEntity)) partyEntity = cleanOptional(r.customerEntity);
        if (cleanOptional(r.customerEntityBn)) partyEntityBn = cleanOptional(r.customerEntityBn);
        if (cleanOptional(r.phone)) partyPhone = cleanOptional(r.phone);
        if (cleanOptional(r.customerEmail)) partyEmail = cleanOptional(r.customerEmail);
        if (cleanOptional(r.customerAddress)) {
          partyAddress = cleanOptional(r.customerAddress);
          partyAddressType = r.customerAddressType || partyAddressType;
        } else if (!partyAddressType && r.customerAddressType) {
          partyAddressType = r.customerAddressType;
        }
        if (cleanOptional(r.customerAddressBn)) partyAddressBn = cleanOptional(r.customerAddressBn);
      }

      if (!partyNameBn) partyNameBn = cleanOptional(saved?.nameBn);
      if (!partyEntity) partyEntity = cleanOptional(saved?.entityName);
      if (!partyEntityBn) partyEntityBn = cleanOptional(saved?.entityNameBn);
      if (!partyPhone) partyPhone = cleanOptional(saved?.phone);
      if (!partyEmail) partyEmail = cleanOptional(saved?.email);
      if (!partyAddress && cleanOptional(saved?.address)) {
        partyAddress = cleanOptional(saved?.address);
        partyAddressType = partyAddressType || saved?.addressType;
      }
      if (!partyAddressBn) partyAddressBn = cleanOptional(saved?.addressBn);

      const items: ConsolidatedInvoiceItem[] = sortedRows.map((r, idx) => {
        const prod = productMap.get(r.productId);
        const qty = Number.isFinite(r.quantity) ? r.quantity : 0;
        const netTotal = round2(Number.isFinite(r.totalPrice) ? r.totalPrice : 0);
        const disc = round2(typeof r.discount === 'number' && Number.isFinite(r.discount) && r.discount > 0 ? r.discount : 0);
        const grossTotal = round2(netTotal + disc);
        const unitPrice = qty > 0 ? round2((disc > 0 ? grossTotal : netTotal) / qty) : 0;
        return {
          sl: idx + 1,
          transactionId: r.id,
          productId: r.productId,
          productName: prod?.name || 'Item',
          ...(cleanOptional(prod?.nameBn) ? { productNameBn: cleanOptional(prod?.nameBn) } : {}),
          unit: prod?.unit || '',
          quantity: qty,
          unitPrice,
          ...(disc > 0 ? { grossTotalPrice: grossTotal, discount: disc } : {}),
          totalPrice: netTotal,
        };
      });

      const totalDiscount = round2(items.reduce((sum, item) => sum + (item.discount || 0), 0));
      const grandTotal = round2(items.reduce((sum, item) => sum + item.totalPrice, 0));
      const subtotal = round2(grandTotal + totalDiscount);
      const paymentSummary = aggregatePaymentSummary(sortedRows, 'sale');
      const baseInv: ConsolidatedInvoice = {
        groupKey,
        kind: 'sale',
        businessId: cleanBiz,
        date: sortedRows[0].date,
        partyName: displayName,
        ...(partyNameBn ? { partyNameBn } : {}),
        partyEntity,
        ...(partyEntityBn ? { partyEntityBn } : {}),
        partyPhone,
        partyEmail,
        partyAddress,
        ...(partyAddressBn ? { partyAddressBn } : {}),
        partyAddressType: partyAddress ? partyAddressType : undefined,
        items,
        subtotal,
        ...(totalDiscount > 0 ? { totalDiscount } : {}),
        grandTotal,
        paymentSummary,
        invoiceNumber: registryEntries[groupKey]?.invoiceNumber,
      };
      const liveHash = computeInvoiceContentHash(baseInv);
      const entry = registryEntries[groupKey];
      const storedRev = entry?.revisionCount || 0;
      const hashChanged = Boolean(entry?.contentHash && entry.contentHash !== liveHash);
      const normalizedImages = normalizePdfImagesWithLegacyFallback(
        entry?.customImages,
        entry?.customImageDataUrl,
        entry?.customImageScale
      );
      out.push({
        ...baseInv,
        contentHash: liveHash,
        revisionCount: hashChanged ? storedRev + 1 : storedRev,
        isRevised: storedRev > 0 || hashChanged,
        ...(entry?.customNote ? { customNote: entry.customNote } : {}),
        ...(entry?.customImageDataUrl ? { customImageDataUrl: entry.customImageDataUrl } : {}),
        ...(entry?.customImageDataUrl && entry?.customImageScale !== undefined
          ? { customImageScale: entry.customImageScale }
          : {}),
        ...(normalizedImages.length > 0 ? { customImages: normalizedImages } : {}),
      });
    }

    return out.sort(
      (a, b) => b.date.localeCompare(a.date) || a.partyName.localeCompare(b.partyName)
    );
  }

  // Purchases
  const buckets = new Map<string, PurchaseTransaction[]>();
  for (const p of ledger.purchases) {
    if (!p.supplierName?.trim() || !p.date?.trim()) continue;
    const key = makeInvoiceGroupKey('purchase', cleanBiz, p.supplierName, p.date);
    const list = buckets.get(key);
    if (list) list.push(p);
    else buckets.set(key, [p]);
  }

  const out: ConsolidatedInvoice[] = [];
  for (const [groupKey, rows] of buckets.entries()) {
    const sortedRows = [...rows].sort((a, b) =>
      (a.createdAt || a.id).localeCompare(b.createdAt || b.id)
    );
    const saved = findSavedParty(ledger.savedSuppliers, sortedRows[0].supplierName);
    let displayName = sortedRows[0].supplierName.trim();
    let partyNameBn: string | undefined;
    let partyEntity: string | undefined;
    let partyEntityBn: string | undefined;
    let partyPhone: string | undefined;
    let partyEmail: string | undefined;
    let partyAddress: string | undefined;
    let partyAddressBn: string | undefined;
    let partyAddressType: PartyAddressType | undefined;

    let supplySourceType: SupplySourceType | undefined;
    for (const r of sortedRows) {
      if (r.supplierName.trim()) displayName = r.supplierName.trim();
      if (cleanOptional(r.supplierNameBn)) partyNameBn = cleanOptional(r.supplierNameBn);
      if (cleanOptional(r.supplierEntity)) partyEntity = cleanOptional(r.supplierEntity);
      if (cleanOptional(r.supplierEntityBn)) partyEntityBn = cleanOptional(r.supplierEntityBn);
      if (cleanOptional(r.phone)) partyPhone = cleanOptional(r.phone);
      if (cleanOptional(r.supplierEmail)) partyEmail = cleanOptional(r.supplierEmail);
      if (r.supplySourceType === 'factory' || r.supplySourceType === 'vendor') {
        supplySourceType = r.supplySourceType;
      }
      if (cleanOptional(r.supplierAddress)) {
        partyAddress = cleanOptional(r.supplierAddress);
        partyAddressType = r.supplierAddressType || partyAddressType;
      } else if (!partyAddressType && r.supplierAddressType) {
        partyAddressType = r.supplierAddressType;
      }
      if (cleanOptional(r.supplierAddressBn)) partyAddressBn = cleanOptional(r.supplierAddressBn);
    }

    if (!supplySourceType && (saved?.sourceType === 'factory' || saved?.sourceType === 'vendor')) {
      supplySourceType = saved.sourceType;
    }
    if (!partyNameBn) partyNameBn = cleanOptional(saved?.nameBn);
    if (!partyEntity) partyEntity = cleanOptional(saved?.entityName);
    if (!partyEntityBn) partyEntityBn = cleanOptional(saved?.entityNameBn);
    if (!partyPhone) partyPhone = cleanOptional(saved?.phone);
    if (!partyEmail) partyEmail = cleanOptional(saved?.email);
    if (!partyAddress && cleanOptional(saved?.address)) {
      partyAddress = cleanOptional(saved?.address);
      partyAddressType = partyAddressType || saved?.addressType;
    }
    if (!partyAddressBn) partyAddressBn = cleanOptional(saved?.addressBn);

    const items: ConsolidatedInvoiceItem[] = sortedRows.map((r, idx) => {
      const prod = productMap.get(r.productId);
      const qty = Number.isFinite(r.quantity) ? r.quantity : 0;
      const total = round2(Number.isFinite(r.totalPrice) ? r.totalPrice : 0);
      const unitPrice = qty > 0 ? round2(total / qty) : 0;
      return {
        sl: idx + 1,
        transactionId: r.id,
        productId: r.productId,
        productName: prod?.name || 'Item',
        ...(cleanOptional(prod?.nameBn) ? { productNameBn: cleanOptional(prod?.nameBn) } : {}),
        unit: prod?.unit || '',
        quantity: qty,
        unitPrice,
        totalPrice: total,
      };
    });

    const subtotal = round2(items.reduce((sum, item) => sum + item.totalPrice, 0));
    const paymentSummary = aggregatePaymentSummary(sortedRows, 'purchase');
    const baseInv: ConsolidatedInvoice = {
      groupKey,
      kind: 'purchase',
      businessId: cleanBiz,
      date: sortedRows[0].date,
      partyName: displayName,
      ...(partyNameBn ? { partyNameBn } : {}),
      partyEntity,
      ...(partyEntityBn ? { partyEntityBn } : {}),
      partyPhone,
      partyEmail,
      partyAddress,
      ...(partyAddressBn ? { partyAddressBn } : {}),
      partyAddressType: partyAddress ? partyAddressType : undefined,
      ...(supplySourceType ? { supplySourceType } : {}),
      items,
      subtotal,
      grandTotal: subtotal,
      paymentSummary,
      invoiceNumber: registryEntries[groupKey]?.invoiceNumber,
    };
    const liveHash = computeInvoiceContentHash(baseInv);
    const entry = registryEntries[groupKey];
    const storedRev = entry?.revisionCount || 0;
    const hashChanged = Boolean(entry?.contentHash && entry.contentHash !== liveHash);
    const normalizedImages = normalizePdfImagesWithLegacyFallback(
      entry?.customImages,
      entry?.customImageDataUrl,
      entry?.customImageScale
    );
    out.push({
      ...baseInv,
      contentHash: liveHash,
      revisionCount: hashChanged ? storedRev + 1 : storedRev,
      isRevised: storedRev > 0 || hashChanged,
      ...(entry?.customNote ? { customNote: entry.customNote } : {}),
      ...(entry?.customImageDataUrl ? { customImageDataUrl: entry.customImageDataUrl } : {}),
      ...(entry?.customImageDataUrl && entry?.customImageScale !== undefined
        ? { customImageScale: entry.customImageScale }
        : {}),
      ...(normalizedImages.length > 0 ? { customImages: normalizedImages } : {}),
    });
  }

  return out.sort(
    (a, b) => b.date.localeCompare(a.date) || a.partyName.localeCompare(b.partyName)
  );
}

/**
 * Finds the full consolidated invoice containing a specific transaction row ID.
 */
export function findConsolidatedInvoiceForRow(
  ledger: LedgerData,
  kind: InvoiceKind,
  businessId: string,
  transactionId: string
): ConsolidatedInvoice | null {
  const all = buildConsolidatedInvoices(ledger, kind, businessId);
  return all.find((inv) => inv.items.some((item) => item.transactionId === transactionId)) || null;
}

export function createEmptyInvoiceRegistry(): InvoiceRegistry {
  return {
    salesSeq: 0,
    purchasesSeq: 0,
    entries: {},
  };
}

/**
 * Computes a stable, deterministic content hash for a consolidated invoice so
 * subsequent edits (quantities, prices, added/removed lines, payment split, due date,
 * or party metadata) reliably flag the regenerated invoice as Revised.
 */
export function computeInvoiceContentHash(
  invoice: Pick<
    ConsolidatedInvoice,
    | 'kind'
    | 'date'
    | 'partyName'
    | 'partyEntity'
    | 'partyPhone'
    | 'partyEmail'
    | 'partyAddress'
    | 'partyAddressType'
    | 'items'
    | 'subtotal'
    | 'totalDiscount'
    | 'grandTotal'
    | 'paymentSummary'
  >
): string {
  const sortedOtherMfs = Object.entries(invoice.paymentSummary.otherMfs || {})
    .filter(([, amt]) => Number.isFinite(amt) && amt > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => [k, round2(v)]);

  const canonical = JSON.stringify({
    kind: invoice.kind,
    date: invoice.date.trim(),
    partyName: normalizePartyKey(invoice.partyName),
    partyEntity: cleanOptional(invoice.partyEntity) || '',
    partyPhone: cleanOptional(invoice.partyPhone) || '',
    partyEmail: cleanOptional(invoice.partyEmail) || '',
    partyAddress: cleanOptional(invoice.partyAddress) || '',
    partyAddressType: invoice.partyAddress ? invoice.partyAddressType || '' : '',
    items: invoice.items.map((it) => ({
      productId: it.productId,
      productName: it.productName.trim(),
      quantity: round2(it.quantity),
      unitPrice: round2(it.unitPrice),
      discount: round2(it.discount || 0),
      totalPrice: round2(it.totalPrice),
    })),
    subtotal: round2(invoice.subtotal),
    totalDiscount: round2(invoice.totalDiscount || 0),
    grandTotal: round2(invoice.grandTotal),
    payments: {
      cash: round2(invoice.paymentSummary.cash),
      bank: round2(invoice.paymentSummary.bank),
      bkash: round2(invoice.paymentSummary.bkash),
      otherMfs: sortedOtherMfs,
      credit: round2(invoice.paymentSummary.credit),
      expectedDates: [...invoice.paymentSummary.expectedDates].sort(),
    },
  });

  // Dual 32-bit FNV-1a digest -> 16-char deterministic hex string
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Idempotently looks up or allocates a sequential invoice number for a
 * consolidated groupKey.
 *   - Sales sequence: INV-S-0001, INV-S-0002, ...
 *   - Purchase sequence: INV-P-0001, INV-P-0002, ...
 * Separate per ledger (business entity), never mutates existing assignments.
 */
export function getOrAssignInvoiceNumber(
  currentRegistry: InvoiceRegistry | undefined,
  kind: InvoiceKind,
  groupKey: string,
  nowIso: string = new Date().toISOString()
): {
  invoiceNumber: string;
  registry: InvoiceRegistry;
  changed: boolean;
} {
  const base: InvoiceRegistry = currentRegistry
    ? {
        salesSeq: currentRegistry.salesSeq || 0,
        purchasesSeq: currentRegistry.purchasesSeq || 0,
        entries: { ...(currentRegistry.entries || {}) },
      }
    : createEmptyInvoiceRegistry();

  const existing = base.entries[groupKey];
  if (existing?.invoiceNumber) {
    return {
      invoiceNumber: existing.invoiceNumber,
      registry: base,
      changed: false,
    };
  }

  const nextSeq = kind === 'sale' ? base.salesSeq + 1 : base.purchasesSeq + 1;
  const prefix = kind === 'sale' ? 'INV-S-' : 'INV-P-';
  const invoiceNumber = `${prefix}${String(nextSeq).padStart(4, '0')}`;

  const nextRegistry: InvoiceRegistry = {
    salesSeq: kind === 'sale' ? nextSeq : base.salesSeq,
    purchasesSeq: kind === 'purchase' ? nextSeq : base.purchasesSeq,
    entries: {
      ...base.entries,
      [groupKey]: {
        invoiceNumber,
        createdAt: nowIso,
      },
    },
  };

  return {
    invoiceNumber,
    registry: nextRegistry,
    changed: true,
  };
}

/**
 * Records invoice generation/preview in `invoiceRegistry` and tracks revisions:
 *   - First generation stores `contentHash` with `revisionCount = 0` (`isRevised = false`).
 *   - Re-opening with identical `contentHash` leaves `revisionCount` unchanged.
 *   - Re-opening after any transaction edit (`contentHash` differs) bumps
 *     `revisionCount` and marks `isRevised = true` while preserving `invoiceNumber`.
 */
export function recordInvoicePreviewOrExport(
  currentRegistry: InvoiceRegistry | undefined,
  kind: InvoiceKind,
  groupKey: string,
  contentHash: string,
  nowIso: string = new Date().toISOString()
): {
  invoiceNumber: string;
  revisionCount: number;
  isRevised: boolean;
  registry: InvoiceRegistry;
  changed: boolean;
} {
  const assigned = getOrAssignInvoiceNumber(currentRegistry, kind, groupKey, nowIso);
  const existing = assigned.registry.entries[groupKey];
  const prevRev = existing?.revisionCount || 0;

  // Brand-new invoice entry -> record initial hash with revisionCount = 0
  if (assigned.changed) {
    const nextRegistry: InvoiceRegistry = {
      ...assigned.registry,
      entries: {
        ...assigned.registry.entries,
        [groupKey]: {
          ...existing,
          invoiceNumber: assigned.invoiceNumber,
          createdAt: existing?.createdAt || nowIso,
          contentHash,
          revisionCount: 0,
          updatedAt: nowIso,
        },
      },
    };
    return {
      invoiceNumber: assigned.invoiceNumber,
      revisionCount: 0,
      isRevised: false,
      registry: nextRegistry,
      changed: true,
    };
  }

  // Legacy entry without a stored contentHash -> store baseline hash without bumping revision
  if (!existing?.contentHash) {
    const nextRegistry: InvoiceRegistry = {
      ...assigned.registry,
      entries: {
        ...assigned.registry.entries,
        [groupKey]: {
          ...existing,
          contentHash,
          revisionCount: prevRev,
          updatedAt: nowIso,
        },
      },
    };
    return {
      invoiceNumber: assigned.invoiceNumber,
      revisionCount: prevRev,
      isRevised: prevRev > 0,
      registry: nextRegistry,
      changed: true,
    };
  }

  // Content unchanged since last preview/export
  if (existing.contentHash === contentHash) {
    return {
      invoiceNumber: assigned.invoiceNumber,
      revisionCount: prevRev,
      isRevised: prevRev > 0,
      registry: assigned.registry,
      changed: false,
    };
  }

  // Order changed after previous preview/export -> increment revision
  const nextRev = prevRev + 1;
  const nextRegistry: InvoiceRegistry = {
    ...assigned.registry,
    entries: {
      ...assigned.registry.entries,
      [groupKey]: {
        ...existing,
        contentHash,
        revisionCount: nextRev,
        updatedAt: nowIso,
      },
    },
  };

  return {
    invoiceNumber: assigned.invoiceNumber,
    revisionCount: nextRev,
    isRevised: true,
    registry: nextRegistry,
    changed: true,
  };
}

/**
 * Splits consolidated line items across fixed A4 pages without cutting any row.
 * Page 1 holds fewer rows to accommodate Business Header + Party/Invoice Info;
 * subsequent pages hold more rows with repeated column headings.
 */
export function paginateInvoiceItems<T>(
  items: T[],
  firstPageLimit = 11,
  nextPageLimit = 16
): T[][] {
  if (items.length === 0) return [[]];
  const pages: T[][] = [];
  pages.push(items.slice(0, firstPageLimit));
  let cursor = firstPageLimit;
  while (cursor < items.length) {
    pages.push(items.slice(cursor, cursor + nextPageLimit));
    cursor += nextPageLimit;
  }
  return pages;
}

export function buildInvoicePdfFileName(
  invoiceNumber: string,
  partyName: string,
  date: string,
  lang: 'en' | 'bn' = 'en'
): string {
  const fallback = lang === 'bn' ? 'পক্ষ' : 'Party';
  const safeParty =
    partyName
      .trim()
      .replace(/[^a-zA-Z0-9\u0980-\u09FF_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || fallback;
  return `${invoiceNumber}_${safeParty}_${date}.pdf`;
}
