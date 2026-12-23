import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, Edit2, FileDown, Plus, Trash2 } from 'lucide-react';
import type {
  BusinessProfile,
  Language,
  LedgerData,
  PartyAddressType,
  PaymentAllocation,
  SaleTransaction,
  UnitType,
} from '../types/ledger';
import {
  allocateInvoicePayments,
  ComputedLedgerState,
  computeSaleDraftDailyTargetCascade,
  emptyPaymentAllocation,
  getSaleAvailabilityMap,
  getSellableProducts,
  round2,
  sumPaymentAllocation,
} from '../utils/accounting';
import {
  BANGLA_ONLY_WARNING,
  containsEnglishLetters,
  isStrictBanglaTextValid,
  isValidFlexibleEmail,
  normalizeBanglaNFC,
  toAsciiDigits,
  toBanglaDigits,
} from '../utils/banglaInput';
import { formatDateDDMMYYYY, getDhakaToday } from '../utils/dateDhaka';
import {
  containsBanglaChars,
  localizeLedgerText,
  registerBilingualPair,
  resolveLocalizedRecordField,
} from '../utils/bilingualEngine';
import {
  fieldHighlightClass,
  FormFieldError,
  scrollAndFocusField,
} from '../utils/formErrorHelper';
import { buildProductSearchItems } from '../utils/fuzzySearch';
import { formatBDT, formatNumber, formatPercent, t } from '../utils/i18n';
import {
  buildConsolidatedInvoices,
  computeInvoiceContentHash,
  ConsolidatedInvoice,
  findConsolidatedInvoiceForRow,
  makeInvoiceGroupKey,
} from '../utils/invoice';
import { downloadConsolidatedInvoicePdf } from '../utils/invoicePdf';
import { normalizeAndAutoCorrectProfileText } from '../utils/textNormalization';
import { getUnitDisplayLabel } from '../utils/units';
import { extractVocabularyWords } from '../utils/wordAutocomplete';
import { BanglaTextInput, LocalizedNumberInput } from './BanglaInputs';
import { DateInput } from './DateInput';
import type { GlobalPartyEditPayload } from '../utils/partyDirectory';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { FormErrorBanner } from './FormErrorBanner';
import { FuzzySearchDropdown } from './FuzzySearchDropdown';
import { InlineInvoiceEditPayload, InvoicePreviewModal } from './InvoicePreviewModal';
import { InvoiceSelectorModal } from './InvoiceSelectorModal';
import { PartyProfileModal } from './PartyProfileModal';
import { PaymentAllocationInputs } from './PaymentAllocationInputs';
import { PreRecordBanglaPreview } from './PreRecordBanglaPreview';

interface SaleLineDraft {
  key: string;
  productId: string;
  quantity: string;
  totalPrice: string;
  discount: string;
  variableCost: string;
}

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  activeBusinessId?: string;
  selectedMonth: string;
  lang: Language;
  onSaveSales: (
    sales: SaleTransaction[],
    isEdit: boolean,
    frequentCustomer?: {
      name: string;
      nameBn?: string;
      entityName?: string;
      entityNameBn?: string;
      phone?: string;
      email?: string;
      address?: string;
      addressBn?: string;
      addressType?: PartyAddressType;
    } | null,
    replacedIds?: string[]
  ) => void;
  onDeleteSale: (saleId: string) => void;
  onGoToInventory: () => void;
  onQuickEditProduct?: (productId: string, patch: { name: string; unit: UnitType }) => void;
  onEnsureInvoiceRevision: (
    kind: 'sale' | 'purchase',
    groupKey: string,
    contentHash: string
  ) => { invoiceNumber: string; revisionCount: number };
  onUpdateInvoiceNumber?: (
    groupKey: string,
    nextInvoiceNumber: string,
    nextGroupKey?: string
  ) => void;
  onUpdateInvoiceNote?: (groupKey: string, customNote: string) => void;
  onUpdateInvoiceImage?: (
    groupKey: string,
    customImageDataUrl: string | undefined,
    customImageScale?: number
  ) => void;
  onUpdateInvoiceImageScale?: (groupKey: string, customImageScale: number) => void;
  onUpdateInvoiceImages?: (groupKey: string, images: import('../types/ledger').PdfPlacedImage[]) => void;
  onUpdateProfilePatch?: (patch: Partial<BusinessProfile>) => void;
  onUpdatePartyProfile?: (payload: GlobalPartyEditPayload) => void;
}

export const SalesView: React.FC<Props> = ({
  ledger,
  ledgerState,
  activeBusinessId = 'biz_default',
  selectedMonth,
  lang,
  onSaveSales,
  onDeleteSale,
  onGoToInventory,
  onQuickEditProduct: _onQuickEditProduct,
  onEnsureInvoiceRevision,
  onUpdateInvoiceNumber,
  onUpdateInvoiceNote,
  onUpdateInvoiceImage,
  onUpdateInvoiceImageScale,
  onUpdateInvoiceImages,
  onUpdateProfilePatch,
  onUpdatePartyProfile,
}) => {
  const mfsAccounts = ledger.profile.mfsAccounts;
  const otherMfsIds = mfsAccounts.filter((m) => m.enabled && m.id !== 'bkash').map((m) => m.id);

  const [editingIds, setEditingIds] = useState<string[]>([]);
  const isEditing = editingIds.length > 0;
  const [customerName, setCustomerName] = useState('');
  const [customerEntity, setCustomerEntity] = useState('');
  const [phone, setPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerAddressType, setCustomerAddressType] = useState<PartyAddressType | undefined>(undefined);
  const [customerNameBnDraft, setCustomerNameBnDraft] = useState<string | undefined>(undefined);
  const [customerEntityBnDraft, setCustomerEntityBnDraft] = useState<string | undefined>(undefined);
  const [customerAddressBnDraft, setCustomerAddressBnDraft] = useState<string | undefined>(undefined);
  const [editOrigParty, setEditOrigParty] = useState<{
    name: string;
    nameBn?: string;
    entityName?: string;
    entityNameBn?: string;
    address?: string;
    addressBn?: string;
  } | null>(null);
  const [saveAsFrequent, setSaveAsFrequent] = useState(false);
  const [date, setDate] = useState(getDhakaToday());
  const [showInvoiceSelector, setShowInvoiceSelector] = useState(false);
  const [previewState, setPreviewState] = useState<{
    groupKey: string;
    fallbackInvoice: ConsolidatedInvoice;
    invoiceNumber: string;
    revisionCount: number;
  } | null>(null);
  const [generatingInvoiceKey, setGeneratingInvoiceKey] = useState<string | null>(null);
  const [invoiceFeedback, setInvoiceFeedback] = useState<string>('');
  const [pendingDeleteSale, setPendingDeleteSale] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [pendingRemoveLineKey, setPendingRemoveLineKey] = useState<string | null>(null);

  const makeLine = (prodId: string): SaleLineDraft => ({
    key: `sl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    productId: prodId,
    quantity: '',
    totalPrice: '',
    discount: '',
    variableCost: '',
  });

  const [lines, setLines] = useState<SaleLineDraft[]>(() => {
    const initialSellable = getSellableProducts(ledger, getDhakaToday());
    return [makeLine(initialSellable[0]?.id || '')];
  });
  const [entryOpen, setEntryOpen] = useState(false);
  const [calcPreviewOpen, setCalcPreviewOpen] = useState(true);
  const [byProductOpen, setByProductOpen] = useState(false);
  const [salesTableOpen, setSalesTableOpen] = useState(true);
  const [expectedCollectionDate, setExpectedCollectionDate] = useState('');
  const [payments, setPayments] = useState<PaymentAllocation>(() => emptyPaymentAllocation(mfsAccounts));
  const [error, setError] = useState<FormFieldError | null>(null);
  const reportError = (next: FormFieldError) => {
    setEntryOpen(true);
    setError(next);
    scrollAndFocusField(next.fieldId);
  };
  const [lastSavedProductId, setLastSavedProductId] = useState<string | null>(null);
  const [profileCustomerName, setProfileCustomerName] = useState<string | null>(null);
  const [banglaWarnings, setBanglaWarnings] = useState<Record<string, boolean>>({});
  const setFieldWarning = (key: string, next: boolean) => {
    setBanglaWarnings((prev) => {
      if (Boolean(prev[key]) === next) return prev;
      return { ...prev, [key]: next };
    });
  };

  const effectiveSaleDate = date || getDhakaToday();

  const availabilityByProduct = useMemo(
    () => getSaleAvailabilityMap(ledger, effectiveSaleDate, isEditing ? editingIds : undefined),
    [ledger, effectiveSaleDate, isEditing, editingIds]
  );

  const sellableProducts = useMemo(
    () =>
      getSellableProducts(
        ledger,
        effectiveSaleDate,
        isEditing ? editingIds : undefined,
        isEditing ? lines.map((l) => l.productId) : []
      ),
    [ledger, effectiveSaleDate, isEditing, editingIds, lines]
  );

  const saleSearchItems = useMemo(
    () =>
      buildProductSearchItems(
        sellableProducts,
        (id) => {
          const avail = availabilityByProduct[id];
          return avail
            ? { quantity: avail.availableQty, avgCost: avail.currentAvgCost }
            : undefined;
        },
        lang
      ),
    [sellableProducts, availabilityByProduct, lang]
  );

  const productCorpusWords = useMemo(
    () => extractVocabularyWords(sellableProducts.map((p) => p.name), lang),
    [sellableProducts, lang]
  );

  // Keep selected product lines valid when inventory changes or stock reaches 0
  useEffect(() => {
    if (isEditing) return;
    const sellableIds = new Set(sellableProducts.map((p) => p.id));
    const fallbackId = sellableProducts[0]?.id || '';
    setLines((prev) => {
      let changed = false;
      const next = prev.map((l) => {
        if (l.productId && !sellableIds.has(l.productId)) {
          changed = true;
          return { ...l, productId: fallbackId };
        }
        if (!l.productId && fallbackId && prev.length === 1) {
          changed = true;
          return { ...l, productId: fallbackId };
        }
        return l;
      });
      return changed ? next : prev;
    });
  }, [sellableProducts, isEditing]);

  const savedCustomers = ledger.savedCustomers || [];
  const savedCustomerByKey = useMemo(() => {
    const map = new Map<string, (typeof savedCustomers)[number]>();
    for (const c of savedCustomers) {
      const k = c.name.trim().toLowerCase();
      if (k) map.set(k, c);
    }
    return map;
  }, [savedCustomers]);

  const handleCustomerNameChange = (val: string) => {
    setCustomerName(val);
    const normVal = val.trim().toLowerCase();
    const match = savedCustomers.find((c) =>
      [
        c.name,
        c.nameBn || '',
        resolveLocalizedRecordField(c.name, c.nameBn, 'en', 'person'),
        resolveLocalizedRecordField(c.name, c.nameBn, 'bn', 'person'),
      ].some((candidate) => candidate.trim().toLowerCase() === normVal)
    );
    if (match) {
      setCustomerNameBnDraft(
        lang === 'en'
          ? match.nameBn
          : containsEnglishLetters(match.name)
          ? match.name
          : localizeLedgerText(resolveLocalizedRecordField(match.name, match.nameBn, 'bn', 'person'), 'en', 'person')
      );
      setCustomerEntity(
        match.entityName || match.entityNameBn
          ? resolveLocalizedRecordField(match.entityName, match.entityNameBn, lang, 'business')
          : ''
      );
      setCustomerEntityBnDraft(
        lang === 'en'
          ? match.entityNameBn
          : match.entityName && containsEnglishLetters(match.entityName)
          ? match.entityName
          : undefined
      );
      setPhone(
        match.phone
          ? lang === 'bn'
            ? toBanglaDigits(match.phone)
            : toAsciiDigits(match.phone)
          : ''
      );
      setCustomerEmail(match.email || '');
      setCustomerAddress(
        match.address || match.addressBn
          ? resolveLocalizedRecordField(match.address, match.addressBn, lang, 'address')
          : ''
      );
      setCustomerAddressBnDraft(
        lang === 'en'
          ? match.addressBn
          : match.address && containsEnglishLetters(match.address)
          ? match.address
          : undefined
      );
      setCustomerAddressType(match.addressType);
      setSaveAsFrequent(true);
    } else if (!isEditing) {
      setCustomerNameBnDraft(undefined);
    }
  };

  const consolidatedInvoices = useMemo(
    () => buildConsolidatedInvoices(ledger, 'sale', activeBusinessId),
    [ledger, activeBusinessId]
  );

  const livePreviewInvoice = useMemo(() => {
    if (!previewState) return null;
    return (
      consolidatedInvoices.find((inv) => inv.groupKey === previewState.groupKey) ||
      previewState.fallbackInvoice
    );
  }, [previewState, consolidatedInvoices]);

  const handleOpenInvoicePreview = (invoice: ConsolidatedInvoice) => {
    setError(null);
    setInvoiceFeedback('');
    const hash = invoice.contentHash || computeInvoiceContentHash(invoice);
    const revInfo = onEnsureInvoiceRevision('sale', invoice.groupKey, hash);
    setShowInvoiceSelector(false);
    setPreviewState({
      groupKey: invoice.groupKey,
      fallbackInvoice: invoice,
      invoiceNumber: revInfo.invoiceNumber,
      revisionCount: revInfo.revisionCount,
    });
  };

  const handleDownloadConsolidatedInvoice = async (
    invoice: ConsolidatedInvoice,
    overrideMeta?: {
      invoiceNumber: string;
      revisionCount: number;
      logoScale?: number;
      signatureScale?: number;
    }
  ) => {
    setInvoiceFeedback('');
    setGeneratingInvoiceKey(invoice.groupKey);
    try {
      const revInfo =
        overrideMeta ||
        onEnsureInvoiceRevision(
          'sale',
          invoice.groupKey,
          invoice.contentHash || computeInvoiceContentHash(invoice)
        );
      const fileName = await downloadConsolidatedInvoicePdf({
        invoice,
        invoiceNumber: revInfo.invoiceNumber,
        revisionCount: revInfo.revisionCount,
        businessProfile: ledger.profile,
        logoScale: overrideMeta?.logoScale ?? ledger.profile.logoScale,
        signatureScale: overrideMeta?.signatureScale ?? ledger.profile.signatureScale,
        lang,
      });
      setShowInvoiceSelector(false);
      setInvoiceFeedback(
        lang === 'bn'
          ? `ইনভয়েস ${toBanglaDigits(revInfo.invoiceNumber)} (${fileName}) ডাউনলোড হয়েছে।`
          : `Downloaded invoice ${revInfo.invoiceNumber} (${fileName}).`
      );
    } catch {
      reportError({
        message:
          lang === 'bn'
            ? 'ইনভয়েস পিডিএফ তৈরি করা যায়নি। আবার চেষ্টা করুন।'
            : 'Failed to generate PDF invoice. Please try again.',
        suggestion:
          lang === 'bn'
            ? 'পপ-আপ বা ডাউনলোড অনুমতি পরীক্ষা করে আবার ক্লিক করুন।'
            : 'Check browser download permissions and click Download PDF again.',
      });
    } finally {
      setGeneratingInvoiceKey(null);
    }
  };

  const handleGenerateInvoiceClick = () => {
    setError(null);
    setInvoiceFeedback('');
    if (consolidatedInvoices.length === 0) {
      setInvoiceFeedback(
        lang === 'bn'
          ? 'ইনভয়েস তৈরি করার জন্য প্রথমে একটি বিক্রয় সংরক্ষণ করুন।'
          : 'Record at least one sale first to generate an invoice.'
      );
      return;
    }
    if (consolidatedInvoices.length === 1) {
      handleOpenInvoicePreview(consolidatedInvoices[0]);
      return;
    }
    setShowInvoiceSelector(true);
  };

  const handleDownloadRowPdf = (saleId: string) => {
    const consolidated = findConsolidatedInvoiceForRow(ledger, 'sale', activeBusinessId, saleId);
    if (consolidated) {
      handleOpenInvoicePreview(consolidated);
    }
  };

  const handleSaveInlineInvoiceEdit = (
    invoice: ConsolidatedInvoice,
    edit: InlineInvoiceEditPayload
  ): { ok: boolean; error?: string } => {
    const rows = invoice.items
      .map((item) => ledger.sales.find((s) => s.id === item.transactionId))
      .filter((s): s is SaleTransaction => Boolean(s));
    if (rows.length === 0) {
      return { ok: false, error: lang === 'bn' ? 'লেনদেন পাওয়া যায়নি।' : 'Invoice rows not found.' };
    }

    const rowIds = rows.map((r) => r.id);
    const nextDate = edit.date || invoice.date;
    let nextPartyName = invoice.partyName;
    let nextPartyNameBn = invoice.partyNameBn;
    let nextPartyEntity = invoice.partyEntity;
    let nextPartyEntityBn = invoice.partyEntityBn;
    let nextPartyPhone = invoice.partyPhone;
    let nextPartyEmail = invoice.partyEmail;
    let nextPartyAddress = invoice.partyAddress;
    let nextPartyAddressBn = invoice.partyAddressBn;
    let nextPartyAddressType = invoice.partyAddressType;

    if (edit.party) {
      const cleanName =
        lang === 'en'
          ? normalizeAndAutoCorrectProfileText(edit.party.name, 'person').trim()
          : normalizeBanglaNFC(edit.party.name).trim();
      const cleanEntity = edit.party.entityName
        ? lang === 'en'
          ? normalizeAndAutoCorrectProfileText(edit.party.entityName, 'business').trim()
          : normalizeBanglaNFC(edit.party.entityName).trim()
        : undefined;
      const cleanAddr = edit.party.address
        ? lang === 'en'
          ? normalizeAndAutoCorrectProfileText(edit.party.address, 'address').trim()
          : normalizeBanglaNFC(edit.party.address).trim()
        : undefined;

      if (lang === 'bn') {
        nextPartyNameBn = cleanName;
        if (!containsEnglishLetters(invoice.partyName)) {
          nextPartyName = cleanName;
        } else {
          registerBilingualPair(invoice.partyName, cleanName);
        }
        nextPartyEntityBn = cleanEntity;
        if (cleanEntity && invoice.partyEntity && containsEnglishLetters(invoice.partyEntity)) {
          registerBilingualPair(invoice.partyEntity, cleanEntity);
        } else if (!cleanEntity) {
          nextPartyEntity = undefined;
        } else if (!containsEnglishLetters(invoice.partyEntity || '')) {
          nextPartyEntity = cleanEntity;
        }
        nextPartyAddressBn = cleanAddr;
        if (cleanAddr && invoice.partyAddress && containsEnglishLetters(invoice.partyAddress)) {
          registerBilingualPair(invoice.partyAddress, cleanAddr);
        } else if (!cleanAddr) {
          nextPartyAddress = undefined;
        } else if (!containsEnglishLetters(invoice.partyAddress || '')) {
          nextPartyAddress = cleanAddr;
        }
      } else {
        nextPartyName = cleanName;
        nextPartyEntity = cleanEntity;
        nextPartyAddress = cleanAddr;
      }
      nextPartyPhone = edit.party.phone?.trim() || undefined;
      nextPartyEmail = edit.party.email?.trim() || undefined;
      nextPartyAddressType = cleanAddr ? edit.party.addressType : undefined;
    }

    const itemPatchMap = new Map(
      (edit.items || []).map((it) => [it.transactionId, it])
    );

    // Stock validation when quantities or date change
    if (edit.items || edit.date) {
      const availMap = getSaleAvailabilityMap(ledger, nextDate, rowIds);
      const qtyByProd = new Map<string, number>();
      for (const r of rows) {
        const patch = itemPatchMap.get(r.id);
        const qty = patch ? patch.quantity : r.quantity;
        qtyByProd.set(r.productId, round2((qtyByProd.get(r.productId) || 0) + qty));
      }
      for (const [prodId, needed] of qtyByProd.entries()) {
        const avail = availMap[prodId]?.availableQty || 0;
        if (needed > avail + 0.0001) {
          const prod = ledger.products.find((p) => p.id === prodId);
          return {
            ok: false,
            error:
              lang === 'bn'
                ? `${prod?.nameBn || prod?.name || 'পণ্য'}: পর্যাপ্ত মজুদ নেই (সর্বোচ্চ ${formatNumber(avail, lang)})।`
                : `${prod?.name || 'Product'}: Insufficient stock (max ${formatNumber(avail, lang)} available).`,
          };
        }
      }
    }

    // Product names remain locked during sales; edits are managed in Inventory.

    const nextRowAmounts = rows.map((r) => {
      const patch = itemPatchMap.get(r.id);
      return {
        row: r,
        quantity: patch ? patch.quantity : r.quantity,
        totalPrice: patch ? patch.totalPrice : r.totalPrice,
      };
    });
    const newGrandTotal = round2(
      nextRowAmounts.reduce((s, item) => s + item.totalPrice, 0)
    );

    let targetAllocation: PaymentAllocation;
    let targetExpectedDate = rows.map((r) => r.expectedCollectionDate).find(Boolean);

    if (edit.payments) {
      targetAllocation = edit.payments.allocation;
      targetExpectedDate = edit.payments.expectedDate;
    } else {
      const curAlloc = emptyPaymentAllocation(mfsAccounts);
      for (const r of rows) {
        curAlloc.cash = round2(curAlloc.cash + (r.payments.cash || 0));
        curAlloc.bank = round2(curAlloc.bank + (r.payments.bank || 0));
        curAlloc.bkash = round2(curAlloc.bkash + (r.payments.bkash || 0));
        for (const mId of otherMfsIds) {
          curAlloc.otherMfs[mId] = round2(
            (curAlloc.otherMfs[mId] || 0) + (r.payments.otherMfs?.[mId] || 0)
          );
        }
      }
      const immediate = round2(
        curAlloc.cash +
          curAlloc.bank +
          curAlloc.bkash +
          Object.values(curAlloc.otherMfs).reduce((s, v) => s + v, 0)
      );
      if (immediate <= newGrandTotal + 0.001) {
        curAlloc.credit = Math.max(0, round2(newGrandTotal - immediate));
      } else if (immediate > 0) {
        const ratio = newGrandTotal / immediate;
        curAlloc.cash = round2(curAlloc.cash * ratio);
        curAlloc.bank = round2(curAlloc.bank * ratio);
        curAlloc.bkash = round2(curAlloc.bkash * ratio);
        for (const mId of otherMfsIds) {
          curAlloc.otherMfs[mId] = round2((curAlloc.otherMfs[mId] || 0) * ratio);
        }
        const scaledImm = round2(
          curAlloc.cash +
            curAlloc.bank +
            curAlloc.bkash +
            Object.values(curAlloc.otherMfs).reduce((s, v) => s + v, 0)
        );
        const diff = round2(newGrandTotal - scaledImm);
        if (Math.abs(diff) > 0) {
          if (curAlloc.cash > 0) curAlloc.cash = round2(curAlloc.cash + diff);
          else if (curAlloc.bank > 0) curAlloc.bank = round2(curAlloc.bank + diff);
          else curAlloc.bkash = round2(curAlloc.bkash + diff);
        }
        curAlloc.credit = 0;
      } else {
        curAlloc.credit = newGrandTotal;
      }
      targetAllocation = curAlloc;
    }

    const perLinePayments = allocateInvoicePayments(
      nextRowAmounts.map((x) => ({ totalPrice: x.totalPrice })),
      targetAllocation,
      otherMfsIds
    );
    const now = new Date().toISOString();
    const updatedRows: SaleTransaction[] = nextRowAmounts.map((item, idx) => {
      const lp = perLinePayments[idx];
      return {
        ...item.row,
        customerName: nextPartyName,
        ...(nextPartyNameBn ? { customerNameBn: nextPartyNameBn } : { customerNameBn: undefined }),
        customerEntity: nextPartyEntity,
        ...(nextPartyEntityBn
          ? { customerEntityBn: nextPartyEntityBn }
          : { customerEntityBn: undefined }),
        phone: nextPartyPhone,
        customerEmail: nextPartyEmail,
        customerAddress: nextPartyAddress,
        ...(nextPartyAddressBn
          ? { customerAddressBn: nextPartyAddressBn }
          : { customerAddressBn: undefined }),
        customerAddressType: nextPartyAddressType,
        date: nextDate,
        quantity: item.quantity,
        totalPrice: round2(item.totalPrice),
        payments: lp,
        expectedCollectionDate: lp.credit > 0 && targetExpectedDate ? targetExpectedDate : undefined,
        updatedAt: now,
      };
    });

    const savedMatch = savedCustomerByKey.get(invoice.partyName.trim().toLowerCase());
    const partySummary = savedMatch || edit.party
      ? {
          name: nextPartyName,
          ...(nextPartyNameBn ? { nameBn: nextPartyNameBn } : {}),
          entityName: nextPartyEntity,
          ...(nextPartyEntityBn ? { entityNameBn: nextPartyEntityBn } : {}),
          phone: nextPartyPhone,
          email: nextPartyEmail,
          address: nextPartyAddress,
          ...(nextPartyAddressBn ? { addressBn: nextPartyAddressBn } : {}),
          addressType: nextPartyAddressType,
        }
      : null;

    onSaveSales(updatedRows, true, partySummary, rowIds);

    const nextGroupKey = makeInvoiceGroupKey('sale', activeBusinessId, nextPartyName, nextDate);
    if (previewState && nextGroupKey !== previewState.groupKey) {
      onUpdateInvoiceNumber?.(previewState.groupKey, previewState.invoiceNumber, nextGroupKey);
      setPreviewState((prev) => (prev ? { ...prev, groupKey: nextGroupKey } : prev));
    }

    return { ok: true };
  };

  const lineComputations = useMemo(() => {
    const qtyByProduct = new Map<string, number>();
    return lines.map((line) => {
      const prod = ledger.products.find((p) => p.id === line.productId);
      const qtyNum = Math.max(0, Number(line.quantity) || 0);
      const grossTotalNum = Math.max(0, Number(line.totalPrice) || 0);
      const discountNum = Math.max(0, Number(line.discount) || 0);
      const totalNum = round2(Math.max(0, grossTotalNum - discountNum));
      const hasPriceEntry = String(line.totalPrice).trim() !== '' && grossTotalNum > 0;
      const varCostNum = Math.max(0, Number(line.variableCost) || 0);

      const priorQtyForProd = qtyByProduct.get(line.productId) || 0;
      const cumulativeQty = priorQtyForProd + qtyNum;
      if (line.productId) qtyByProduct.set(line.productId, cumulativeQty);

      const stockCheck = line.productId
        ? availabilityByProduct[line.productId] || { availableQty: 0, currentAvgCost: 0 }
        : { availableQty: 0, currentAvgCost: 0 };

      const availableForLine = round2(Math.max(0, stockCheck.availableQty - priorQtyForProd));
      const unitSellingPrice = qtyNum > 0 ? grossTotalNum / qtyNum : 0;
      const avgCost = stockCheck.currentAvgCost;
      const cogs = round2(qtyNum * avgCost);
      const remainingQty = round2(Math.max(0, availableForLine - qtyNum));
      const remainingValue = remainingQty === 0 ? 0 : round2(Math.max(0, availableForLine * avgCost - cogs));
      const updatedAvgCost = remainingQty > 0 ? remainingValue / remainingQty : 0;
      const totalGrossProfit = round2(totalNum - cogs);
      const grossProfitPerUnit = qtyNum > 0 ? totalGrossProfit / qtyNum : 0;
      const grossMarginPct = totalNum > 0 ? (totalGrossProfit / totalNum) * 100 : 0;
      const contribution = varCostNum > 0 ? round2(totalGrossProfit - varCostNum) : null;

      return {
        line,
        prod,
        qtyNum,
        grossTotalNum,
        discountNum,
        totalNum,
        hasPriceEntry,
        varCostNum,
        availableForLine,
        stockValid: line.productId ? qtyNum <= availableForLine + 0.0001 : false,
        unitSellingPrice,
        avgCost,
        cogs,
        remainingQty,
        remainingValue,
        updatedAvgCost,
        totalGrossProfit,
        grossProfitPerUnit,
        grossMarginPct,
        contribution,
      };
    });
  }, [lines, ledger.products, availabilityByProduct]);

  const targetCascade = useMemo(
    () =>
      computeSaleDraftDailyTargetCascade({
        ledger,
        ledgerState,
        saleDate: effectiveSaleDate,
        excludeSaleIds: isEditing ? editingIds : undefined,
        lines: lineComputations.map((c) => ({
          hasPriceEntry: c.hasPriceEntry,
          grossProfit: c.totalGrossProfit,
        })),
      }),
    [ledger, ledgerState, effectiveSaleDate, isEditing, editingIds, lineComputations]
  );

  const hasBanglaWarning = useMemo(() => {
    if (lang !== 'bn') return false;
    if (
      banglaWarnings.customerName ||
      banglaWarnings.customerEntity ||
      banglaWarnings.phone ||
      banglaWarnings.customerAddress ||
      banglaWarnings.payments
    ) {
      return true;
    }
    for (const comp of lineComputations) {
      const k = comp.line.key;
      if (
        banglaWarnings[`qty:${k}`] ||
        banglaWarnings[`total:${k}`] ||
        banglaWarnings[`discount:${k}`] ||
        banglaWarnings[`varCost:${k}`]
      ) {
        return true;
      }
    }
    return false;
  }, [lang, banglaWarnings, lineComputations]);

  const totalGrossBeforeDiscount = useMemo(
    () => round2(lineComputations.reduce((sum, c) => sum + c.grossTotalNum, 0)),
    [lineComputations]
  );
  const totalDiscountAmount = useMemo(
    () => round2(lineComputations.reduce((sum, c) => sum + c.discountNum, 0)),
    [lineComputations]
  );
  const grandTotal = useMemo(
    () => round2(lineComputations.reduce((sum, c) => sum + c.totalNum, 0)),
    [lineComputations]
  );

  const previewSummary = useMemo(() => {
    const totalCogs = round2(lineComputations.reduce((s, c) => s + c.cogs, 0));
    const totalGp = round2(grandTotal - totalCogs);
    const marginPct = grandTotal > 0 ? (totalGp / grandTotal) * 100 : 0;
    const totalVarCost = round2(lineComputations.reduce((s, c) => s + c.varCostNum, 0));
    return {
      totalCogs,
      totalGp,
      marginPct,
      contribution: totalVarCost > 0 ? round2(totalGp - totalVarCost) : null,
      primary: lineComputations[0],
    };
  }, [lineComputations, grandTotal]);

  const resetForm = (nextDate = getDhakaToday()) => {
    setEditingIds([]);
    setCustomerName('');
    setCustomerEntity('');
    setPhone('');
    setCustomerEmail('');
    setCustomerAddress('');
    setCustomerAddressType(undefined);
    setCustomerNameBnDraft(undefined);
    setCustomerEntityBnDraft(undefined);
    setCustomerAddressBnDraft(undefined);
    setEditOrigParty(null);
    setSaveAsFrequent(false);
    setDate(nextDate);
    const nextSellable = getSellableProducts(ledger, nextDate);
    setLines([makeLine(nextSellable[0]?.id || '')]);
    setExpectedCollectionDate('');
    setPayments(emptyPaymentAllocation(mfsAccounts));
    setBanglaWarnings({});
    setError(null);
    setEntryOpen(false);
  };

  const handleEdit = (sale: SaleTransaction) => {
    setEntryOpen(true);
    const savedMatch = savedCustomerByKey.get(sale.customerName.trim().toLowerCase());
    const knownNameBn = sale.customerNameBn || savedMatch?.nameBn;
    const knownEntityBn = sale.customerEntityBn || savedMatch?.entityNameBn;
    const knownAddressBn = sale.customerAddressBn || savedMatch?.addressBn;

    setEditingIds([sale.id]);
    setEditOrigParty({
      name: sale.customerName,
      nameBn: knownNameBn,
      entityName: sale.customerEntity,
      entityNameBn: knownEntityBn,
      address: sale.customerAddress,
      addressBn: knownAddressBn,
    });
    setCustomerNameBnDraft(
      lang === 'en'
        ? knownNameBn
        : containsEnglishLetters(sale.customerName)
        ? sale.customerName
        : undefined
    );
    setCustomerEntityBnDraft(
      lang === 'en'
        ? knownEntityBn
        : sale.customerEntity && containsEnglishLetters(sale.customerEntity)
        ? sale.customerEntity
        : undefined
    );
    setCustomerAddressBnDraft(
      lang === 'en'
        ? knownAddressBn
        : sale.customerAddress && containsEnglishLetters(sale.customerAddress)
        ? sale.customerAddress
        : undefined
    );
    setCustomerName(resolveLocalizedRecordField(sale.customerName, knownNameBn, lang, 'person'));
    setCustomerEntity(
      sale.customerEntity || knownEntityBn
        ? resolveLocalizedRecordField(sale.customerEntity, knownEntityBn, lang, 'business')
        : ''
    );
    setPhone(
      sale.phone
        ? lang === 'bn'
          ? toBanglaDigits(sale.phone)
          : toAsciiDigits(sale.phone)
        : ''
    );
    setCustomerEmail(sale.customerEmail || '');
    setCustomerAddress(
      sale.customerAddress || knownAddressBn
        ? resolveLocalizedRecordField(sale.customerAddress, knownAddressBn, lang, 'address')
        : ''
    );
    setCustomerAddressType(sale.customerAddressType);
    setSaveAsFrequent(Boolean(savedMatch));
    setDate(sale.date);
    setLines([
      {
        key: sale.id,
        productId: sale.productId,
        quantity: String(sale.quantity),
        totalPrice: String(round2(sale.totalPrice + (sale.discount || 0))),
        discount: sale.discount ? String(sale.discount) : '',
        variableCost: sale.variableCost ? String(sale.variableCost) : '',
      },
    ]);
    setExpectedCollectionDate(sale.expectedCollectionDate || '');
    setPayments({
      ...emptyPaymentAllocation(mfsAccounts),
      ...sale.payments,
      otherMfs: { ...sale.payments.otherMfs },
    });
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEditOrder = (invoice: ConsolidatedInvoice) => {
    const rows = invoice.items
      .map((item) => ledger.sales.find((s) => s.id === item.transactionId))
      .filter((s): s is SaleTransaction => Boolean(s));
    if (rows.length === 0) return;
    setEntryOpen(true);

    const savedMatch = savedCustomerByKey.get(invoice.partyName.trim().toLowerCase());
    const knownNameBn = invoice.partyNameBn || savedMatch?.nameBn;
    const knownEntityBn = invoice.partyEntityBn || savedMatch?.entityNameBn;
    const knownAddressBn = invoice.partyAddressBn || savedMatch?.addressBn;

    setEditingIds(rows.map((r) => r.id));
    setEditOrigParty({
      name: invoice.partyName,
      nameBn: knownNameBn,
      entityName: invoice.partyEntity,
      entityNameBn: knownEntityBn,
      address: invoice.partyAddress,
      addressBn: knownAddressBn,
    });
    setCustomerNameBnDraft(
      lang === 'en'
        ? knownNameBn
        : containsEnglishLetters(invoice.partyName)
        ? invoice.partyName
        : undefined
    );
    setCustomerEntityBnDraft(
      lang === 'en'
        ? knownEntityBn
        : invoice.partyEntity && containsEnglishLetters(invoice.partyEntity)
        ? invoice.partyEntity
        : undefined
    );
    setCustomerAddressBnDraft(
      lang === 'en'
        ? knownAddressBn
        : invoice.partyAddress && containsEnglishLetters(invoice.partyAddress)
        ? invoice.partyAddress
        : undefined
    );
    setCustomerName(resolveLocalizedRecordField(invoice.partyName, knownNameBn, lang, 'person'));
    setCustomerEntity(
      invoice.partyEntity || knownEntityBn
        ? resolveLocalizedRecordField(invoice.partyEntity, knownEntityBn, lang, 'business')
        : ''
    );
    setPhone(
      invoice.partyPhone
        ? lang === 'bn'
          ? toBanglaDigits(invoice.partyPhone)
          : toAsciiDigits(invoice.partyPhone)
        : ''
    );
    setCustomerEmail(invoice.partyEmail || '');
    setCustomerAddress(
      invoice.partyAddress || knownAddressBn
        ? resolveLocalizedRecordField(invoice.partyAddress, knownAddressBn, lang, 'address')
        : ''
    );
    setCustomerAddressType(invoice.partyAddressType);
    setSaveAsFrequent(Boolean(savedMatch));
    setDate(invoice.date);
    setLines(
      rows.map((r) => ({
        key: r.id,
        productId: r.productId,
        quantity: String(r.quantity),
        totalPrice: String(round2(r.totalPrice + (r.discount || 0))),
        discount: r.discount ? String(r.discount) : '',
        variableCost: r.variableCost ? String(r.variableCost) : '',
      }))
    );

    const combined = emptyPaymentAllocation(mfsAccounts);
    for (const r of rows) {
      combined.cash = round2(combined.cash + (r.payments.cash || 0));
      combined.bank = round2(combined.bank + (r.payments.bank || 0));
      combined.bkash = round2(combined.bkash + (r.payments.bkash || 0));
      combined.credit = round2(combined.credit + (r.payments.credit || 0));
      for (const [mId, amt] of Object.entries(r.payments.otherMfs || {})) {
        combined.otherMfs[mId] = round2((combined.otherMfs[mId] || 0) + (amt || 0));
      }
    }
    setPayments(combined);
    const dueDate = rows.map((r) => r.expectedCollectionDate).find((d) => Boolean(d)) || '';
    setExpectedCollectionDate(dueDate);
    setPreviewState(null);
    setBanglaWarnings({});
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const updateLine = (key: string, patch: Partial<SaleLineDraft>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const handleAddProductLine = () => {
    setLines((prev) => [...prev, makeLine(sellableProducts[0]?.id || '')]);
  };

  const commitRemoveLine = (key: string) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));
    setBanglaWarnings((prev) => {
      const next = { ...prev };
      delete next[`qty:${key}`];
      delete next[`total:${key}`];
      delete next[`discount:${key}`];
      delete next[`varCost:${key}`];
      return next;
    });
  };

  const handleRemoveLine = (key: string) => {
    if (isEditing && editingIds.includes(key)) {
      setPendingRemoveLineKey(key);
      return;
    }
    commitRemoveLine(key);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (lang === 'bn') {
      if (banglaWarnings.customerName || (customerName && !isStrictBanglaTextValid(customerName))) {
        reportError({
          fieldId: 'sale-customer',
          message: BANGLA_ONLY_WARNING,
          suggestion: 'ক্রেতার নাম বাংলায় লিখুন (যেমন: আব্দুর রহমান)।',
        });
        return;
      }
      if (banglaWarnings.customerEntity || (customerEntity && !isStrictBanglaTextValid(customerEntity))) {
        reportError({
          fieldId: 'sale-entity',
          message: BANGLA_ONLY_WARNING,
          suggestion: 'ক্রেতার প্রতিষ্ঠানের নাম বাংলায় লিখুন।',
        });
        return;
      }
      if (banglaWarnings.phone || containsEnglishLetters(phone)) {
        reportError({
          fieldId: 'sale-phone',
          message: BANGLA_ONLY_WARNING,
          suggestion: 'ফোন নম্বরে শুধুমাত্র বাংলা সংখ্যা (০-৯) ব্যবহার করুন।',
        });
        return;
      }
      if (banglaWarnings.customerAddress || (customerAddress && !isStrictBanglaTextValid(customerAddress))) {
        reportError({
          fieldId: 'sale-address',
          message: BANGLA_ONLY_WARNING,
          suggestion: 'ক্রেতার ঠিকানা বাংলায় লিখুন।',
        });
        return;
      }
      for (let i = 0; i < lineComputations.length; i++) {
        const k = lineComputations[i].line.key;
        if (banglaWarnings[`qty:${k}`]) {
          reportError({
            fieldId: `sale-qty-${i}`,
            message: BANGLA_ONLY_WARNING,
            suggestion: 'পরিমাণে শুধুমাত্র বাংলা সংখ্যা (০-৯) লিখুন।',
          });
          return;
        }
        if (banglaWarnings[`total:${k}`]) {
          reportError({
            fieldId: `sale-total-${i}`,
            message: BANGLA_ONLY_WARNING,
            suggestion: 'মোট বিক্রয় মূল্যে শুধুমাত্র বাংলা সংখ্যা (০-৯) লিখুন।',
          });
          return;
        }
        if (banglaWarnings[`discount:${k}`]) {
          reportError({
            fieldId: `sale-discount-${i}`,
            message: BANGLA_ONLY_WARNING,
            suggestion: 'ছাড়ের ঘরে শুধুমাত্র বাংলা সংখ্যা (০-৯) লিখুন।',
          });
          return;
        }
        if (banglaWarnings[`varCost:${k}`]) {
          reportError({
            fieldId: `sale-varcost-${i}`,
            message: BANGLA_ONLY_WARNING,
            suggestion: 'পরিবর্তনশীল ব্যয়ে বাংলা সংখ্যা (০-৯) লিখুন।',
          });
          return;
        }
      }
      if (banglaWarnings.payments) {
        reportError({
          fieldId: 'sale-payments-section',
          message: BANGLA_ONLY_WARNING,
          suggestion: 'পেমেন্ট বিভাজনের ঘরে বাংলা সংখ্যা (০-৯) লিখুন।',
        });
        return;
      }
    }

    if (!customerName.trim()) {
      reportError({
        fieldId: 'sale-customer',
        message: lang === 'bn' ? 'ক্রেতার নাম আবশ্যক।' : 'Customer Name is required.',
        suggestion:
          lang === 'bn'
            ? 'ক্রেতার নাম লিখুন বা নিয়মিত ক্রেতাদের তালিকা থেকে বাছুন।'
            : 'Enter the customer name or select a frequent customer.',
      });
      return;
    }

    if (!date) {
      reportError({
        fieldId: 'sale-date',
        message: lang === 'bn' ? 'তারিখ আবশ্যক।' : 'Sale Date is required.',
        suggestion:
          lang === 'bn'
            ? 'বিক্রয়ের তারিখ নির্বাচন করুন।'
            : 'Pick the sale date before recording.',
      });
      return;
    }

    if (customerEmail.trim() && !isValidFlexibleEmail(customerEmail)) {
      reportError({
        fieldId: 'sale-email',
        message: lang === 'bn' ? 'ক্রেতার ইমেইল ঠিকানা সঠিক নয়।' : 'Customer email format is invalid.',
        suggestion:
          lang === 'bn'
            ? 'সঠিক ইমেইল লিখুন (যেমন: name@example.com) অথবা ঘরটি খালি রাখুন।'
            : 'Enter a valid email like customer@example.com or leave it blank.',
      });
      return;
    }

    for (let i = 0; i < lineComputations.length; i++) {
      const c = lineComputations[i];
      if (!c.line.productId || !c.prod) {
        reportError({
          fieldId: `sale-product-${i}`,
          message:
            lang === 'bn'
              ? `পণ্য #${formatNumber(i + 1, lang)} নির্বাচন করুন।`
              : `Please select a product for item #${i + 1}.`,
          suggestion:
            lang === 'bn'
              ? 'সার্চ বক্স থেকে মজুদ থাকা একটি পণ্য নির্বাচন করুন।'
              : 'Pick an in-stock item from the search dropdown.',
        });
        return;
      }
      const dispProdName = resolveLocalizedRecordField(c.prod.name, c.prod.nameBn, lang, 'product');
      if (c.qtyNum <= 0) {
        reportError({
          fieldId: `sale-qty-${i}`,
          message: lang === 'bn' ? `${dispProdName}: পরিমাণ ০-এর বেশি হতে হবে।` : `${dispProdName}: Quantity must be greater than zero.`,
          suggestion:
            lang === 'bn'
              ? 'সর্বনিম্ন বিক্রয় পরিমাণ লিখুন।'
              : 'Enter a positive selling quantity.',
        });
        return;
      }
      if (!c.stockValid) {
        reportError({
          fieldId: `sale-qty-${i}`,
          message: `${t('insufficientStock', lang)} (${dispProdName} · ${lang === 'bn' ? 'মজুদ আছে' : 'Available'}: ${formatNumber(
            c.availableForLine,
            lang
          )} ${getUnitDisplayLabel(c.prod.unit, lang)})`,
          suggestion:
            lang === 'bn'
              ? `পরিমাণ কমিয়ে ${formatNumber(c.availableForLine, lang)} বা তার নিচে আনুন অথবা আগে ক্রয় যোগ করুন।`
              : `Reduce quantity to ${c.availableForLine} or less, or record a Purchase first.`,
        });
        return;
      }
      if (c.grossTotalNum <= 0) {
        reportError({
          fieldId: `sale-total-${i}`,
          message:
            lang === 'bn' ? `${dispProdName}: মোট বিক্রয় মূল্য লিখুন।` : `${dispProdName}: Total Selling Price must be greater than zero.`,
          suggestion:
            lang === 'bn'
              ? 'এই পণ্যের মোট বিক্রয় মূল্য লিখুন।'
              : 'Enter the total selling price for this item.',
        });
        return;
      }
      if (c.discountNum > c.grossTotalNum + 0.001) {
        reportError({
          fieldId: `sale-discount-${i}`,
          message:
            lang === 'bn'
              ? `${dispProdName}: ছাড় মোট বিক্রয় মূল্যের বেশি হতে পারবে না।`
              : `${dispProdName}: Discount cannot exceed Total Selling Price.`,
          suggestion:
            lang === 'bn'
              ? `সর্বোচ্চ ${formatBDT(c.grossTotalNum, lang)} বা তার কম ছাড় লিখুন।`
              : `Enter a discount of ${formatBDT(c.grossTotalNum, lang)} or less.`,
        });
        return;
      }
    }

    const allocated = sumPaymentAllocation(payments, otherMfsIds);
    if (Math.abs(allocated - grandTotal) > 0.01) {
      reportError({
        fieldId: 'sale-payments-section',
        message: t('allocationMismatch', lang),
        suggestion:
          lang === 'bn'
            ? '"সম্পূর্ণ নগদ" অথবা "সম্পূর্ণ পাওনা" বাটনে ক্লিক করে মোট মূল্য বিভাজন করুন।'
            : 'Click "All Cash" or "All Receivable" (or adjust amounts) so Allocated Total matches total selling price.',
      });
      return;
    }

    const now = new Date().toISOString();
    const existingRows = editingIds
      .map((id) => ledger.sales.find((s) => s.id === id))
      .filter((s): s is SaleTransaction => Boolean(s));
    const perLinePayments = allocateInvoicePayments(
      lineComputations.map((c) => ({ totalPrice: c.totalNum })),
      payments,
      otherMfsIds
    );
    const existingGroupId = existingRows.find((r) => r.invoiceGroupId)?.invoiceGroupId;
    const groupId =
      existingGroupId || (lineComputations.length > 1 ? `inv_s_${Date.now()}` : undefined);

    const trimmedName =
      lang === 'en'
        ? normalizeAndAutoCorrectProfileText(customerName, 'person').trim()
        : normalizeBanglaNFC(customerName).trim();
    const trimmedEntity =
      lang === 'en'
        ? normalizeAndAutoCorrectProfileText(customerEntity, 'business').trim()
        : normalizeBanglaNFC(customerEntity).trim();
    const trimmedAddress =
      lang === 'en'
        ? normalizeAndAutoCorrectProfileText(customerAddress, 'address').trim()
        : normalizeBanglaNFC(customerAddress).trim();

    let finalCustomerName = trimmedName;
    let finalCustomerNameBn: string | undefined;
    let finalCustomerEntity: string | undefined = trimmedEntity || undefined;
    let finalCustomerEntityBn: string | undefined;
    let finalCustomerAddress: string | undefined = trimmedAddress || undefined;
    let finalCustomerAddressBn: string | undefined;

    if (isEditing && editOrigParty) {
      if (lang === 'bn') {
        finalCustomerName = customerNameBnDraft?.trim()
          ? normalizeAndAutoCorrectProfileText(customerNameBnDraft.trim(), 'person').trim()
          : editOrigParty.name && containsEnglishLetters(editOrigParty.name)
          ? editOrigParty.name
          : localizeLedgerText(trimmedName, 'en', 'person');
        finalCustomerNameBn = trimmedName;
        if (containsEnglishLetters(finalCustomerName) && containsBanglaChars(finalCustomerNameBn)) {
          registerBilingualPair(finalCustomerName, finalCustomerNameBn);
        }
        if (trimmedEntity) {
          finalCustomerEntity = customerEntityBnDraft?.trim()
            ? normalizeAndAutoCorrectProfileText(customerEntityBnDraft.trim(), 'business').trim()
            : editOrigParty.entityName && containsEnglishLetters(editOrigParty.entityName)
            ? editOrigParty.entityName
            : localizeLedgerText(trimmedEntity, 'en', 'business');
          finalCustomerEntityBn = trimmedEntity;
          if (containsEnglishLetters(finalCustomerEntity) && containsBanglaChars(finalCustomerEntityBn)) {
            registerBilingualPair(finalCustomerEntity, finalCustomerEntityBn);
          }
        } else {
          finalCustomerEntity = undefined;
          finalCustomerEntityBn = undefined;
        }
        if (trimmedAddress) {
          finalCustomerAddress = customerAddressBnDraft?.trim()
            ? normalizeAndAutoCorrectProfileText(customerAddressBnDraft.trim(), 'address').trim()
            : editOrigParty.address && containsEnglishLetters(editOrigParty.address)
            ? editOrigParty.address
            : localizeLedgerText(trimmedAddress, 'en', 'address');
          finalCustomerAddressBn = trimmedAddress;
          if (containsEnglishLetters(finalCustomerAddress) && containsBanglaChars(finalCustomerAddressBn)) {
            registerBilingualPair(finalCustomerAddress, finalCustomerAddressBn);
          }
        } else {
          finalCustomerAddress = undefined;
          finalCustomerAddressBn = undefined;
        }
      } else {
        finalCustomerName = trimmedName;
        finalCustomerNameBn = customerNameBnDraft?.trim()
          ? normalizeBanglaNFC(customerNameBnDraft.trim())
          : editOrigParty.nameBn || localizeLedgerText(trimmedName, 'bn', 'person');
        if (finalCustomerNameBn && containsEnglishLetters(finalCustomerName)) {
          registerBilingualPair(finalCustomerName, finalCustomerNameBn);
        }
        finalCustomerEntity = trimmedEntity || undefined;
        finalCustomerEntityBn = finalCustomerEntity
          ? customerEntityBnDraft?.trim()
            ? normalizeBanglaNFC(customerEntityBnDraft.trim())
            : editOrigParty.entityNameBn || localizeLedgerText(finalCustomerEntity, 'bn', 'business')
          : undefined;
        if (finalCustomerEntity && finalCustomerEntityBn && containsEnglishLetters(finalCustomerEntity)) {
          registerBilingualPair(finalCustomerEntity, finalCustomerEntityBn);
        }
        finalCustomerAddress = trimmedAddress || undefined;
        finalCustomerAddressBn = finalCustomerAddress
          ? customerAddressBnDraft?.trim()
            ? normalizeBanglaNFC(customerAddressBnDraft.trim())
            : editOrigParty.addressBn || localizeLedgerText(finalCustomerAddress, 'bn', 'address')
          : undefined;
        if (finalCustomerAddress && finalCustomerAddressBn && containsEnglishLetters(finalCustomerAddress)) {
          registerBilingualPair(finalCustomerAddress, finalCustomerAddressBn);
        }
      }
    } else if (lang === 'en') {
      finalCustomerName = trimmedName;
      finalCustomerNameBn = customerNameBnDraft?.trim()
        ? normalizeBanglaNFC(customerNameBnDraft.trim())
        : localizeLedgerText(trimmedName, 'bn', 'person');
      if (containsEnglishLetters(trimmedName) && containsBanglaChars(finalCustomerNameBn)) {
        registerBilingualPair(trimmedName, finalCustomerNameBn);
      }
      if (trimmedEntity) {
        finalCustomerEntityBn = customerEntityBnDraft?.trim()
          ? normalizeBanglaNFC(customerEntityBnDraft.trim())
          : localizeLedgerText(trimmedEntity, 'bn', 'business');
        if (containsEnglishLetters(trimmedEntity) && containsBanglaChars(finalCustomerEntityBn)) {
          registerBilingualPair(trimmedEntity, finalCustomerEntityBn);
        }
      }
      if (trimmedAddress) {
        finalCustomerAddressBn = customerAddressBnDraft?.trim()
          ? normalizeBanglaNFC(customerAddressBnDraft.trim())
          : localizeLedgerText(trimmedAddress, 'bn', 'address');
        if (containsEnglishLetters(trimmedAddress) && containsBanglaChars(finalCustomerAddressBn)) {
          registerBilingualPair(trimmedAddress, finalCustomerAddressBn);
        }
      }
    } else {
      finalCustomerNameBn = trimmedName;
      finalCustomerName = customerNameBnDraft?.trim()
        ? normalizeAndAutoCorrectProfileText(customerNameBnDraft.trim(), 'person').trim()
        : localizeLedgerText(trimmedName, 'en', 'person');
      if (containsEnglishLetters(finalCustomerName) && containsBanglaChars(finalCustomerNameBn)) {
        registerBilingualPair(finalCustomerName, finalCustomerNameBn);
      }
      if (trimmedEntity) {
        finalCustomerEntityBn = trimmedEntity;
        finalCustomerEntity = customerEntityBnDraft?.trim()
          ? normalizeAndAutoCorrectProfileText(customerEntityBnDraft.trim(), 'business').trim()
          : localizeLedgerText(trimmedEntity, 'en', 'business');
        if (containsEnglishLetters(finalCustomerEntity) && containsBanglaChars(finalCustomerEntityBn)) {
          registerBilingualPair(finalCustomerEntity, finalCustomerEntityBn);
        }
      }
      if (trimmedAddress) {
        finalCustomerAddressBn = trimmedAddress;
        finalCustomerAddress = customerAddressBnDraft?.trim()
          ? normalizeAndAutoCorrectProfileText(customerAddressBnDraft.trim(), 'address').trim()
          : localizeLedgerText(trimmedAddress, 'en', 'address');
        if (containsEnglishLetters(finalCustomerAddress) && containsBanglaChars(finalCustomerAddressBn)) {
          registerBilingualPair(finalCustomerAddress, finalCustomerAddressBn);
        }
      }
    }

    const records: SaleTransaction[] = lineComputations.map((c, idx) => {
      const lp = perLinePayments[idx];
      const reusedId =
        idx < editingIds.length
          ? editingIds[idx]
          : `sale_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      const matchedOrig = ledger.sales.find((s) => s.id === reusedId);
      return {
        id: reusedId,
        invoiceGroupId: groupId,
        customerName: finalCustomerName,
        ...(finalCustomerNameBn ? { customerNameBn: finalCustomerNameBn } : {}),
        customerEntity: finalCustomerEntity,
        ...(finalCustomerEntityBn ? { customerEntityBn: finalCustomerEntityBn } : {}),
        phone: phone.trim() || undefined,
        customerEmail: customerEmail.trim() || undefined,
        customerAddress: finalCustomerAddress,
        ...(finalCustomerAddressBn ? { customerAddressBn: finalCustomerAddressBn } : {}),
        customerAddressType: trimmedAddress ? customerAddressType : undefined,
        date,
        productId: c.line.productId,
        quantity: c.qtyNum,
        totalPrice: round2(c.totalNum),
        ...(c.discountNum > 0 ? { discount: round2(c.discountNum) } : {}),
        payments: lp,
        expectedCollectionDate: lp.credit > 0 && expectedCollectionDate ? expectedCollectionDate : undefined,
        variableCost: c.varCostNum > 0 ? round2(c.varCostNum) : undefined,
        createdAt: matchedOrig?.createdAt || existingRows[0]?.createdAt || now,
        updatedAt: now,
      };
    });

    const frequentCustomer = saveAsFrequent
      ? {
          name: finalCustomerName,
          ...(finalCustomerNameBn ? { nameBn: finalCustomerNameBn } : {}),
          entityName: finalCustomerEntity,
          ...(finalCustomerEntityBn ? { entityNameBn: finalCustomerEntityBn } : {}),
          phone: phone.trim() || undefined,
          email: customerEmail.trim() || undefined,
          address: finalCustomerAddress,
          ...(finalCustomerAddressBn ? { addressBn: finalCustomerAddressBn } : {}),
          addressType: trimmedAddress ? customerAddressType : undefined,
        }
      : null;

    onSaveSales(records, isEditing, frequentCustomer, isEditing ? editingIds : undefined);
    setLastSavedProductId(lineComputations[0]?.line.productId || null);
    resetForm();
  };

  const monthSnap = ledgerState.months[selectedMonth];
  const monthSales = monthSnap?.sales || [];
  const summaryProdId = lines[0]?.productId || lastSavedProductId || ledger.products[0]?.id;
  const summaryProduct = ledger.products.find((p) => p.id === summaryProdId);
  const summaryStock = summaryProdId ? ledgerState.currentStockByProduct[summaryProdId] : undefined;
  const summarySalesForProd = monthSales.filter((s) => s.productId === summaryProdId);
  const summaryProdRevenue = summarySalesForProd.reduce((a, b) => a + b.totalPrice, 0);
  const summaryProdProfit = summarySalesForProd.reduce((a, b) => a + b.grossProfit, 0);

  const tableTotals = useMemo(() => {
    return monthSales.reduce(
      (acc, s) => ({
        qty: round2(acc.qty + s.quantity),
        sales: round2(acc.sales + s.totalPrice),
        cogs: round2(acc.cogs + s.cogs),
        gp: round2(acc.gp + s.grossProfit),
        credit: round2(acc.credit + (s.payments.credit || 0)),
      }),
      { qty: 0, sales: 0, cogs: 0, gp: 0, credit: 0 }
    );
  }, [monthSales]);

  return (
    <div className="space-y-6">
      {ledger.products.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center space-y-3">
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            {lang === 'bn' ? 'প্রথমে মজুদ পণ্যের তালিকা তৈরি করুন' : 'No products in your Fixed Goods list yet'}
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            {lang === 'bn'
              ? 'বিক্রয় এন্ট্রি করার আগে ইনভেন্টরি থেকে পণ্য যোগ করুন বা প্রারম্ভিক মজুদ লিখুন।'
              : 'Add products or enter Opening Inventory before recording your first sale.'}
          </p>
          <button
            type="button"
            onClick={onGoToInventory}
            className="min-h-[44px] px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('inventory', lang)}</span>
          </button>
        </div>
      ) : !entryOpen ? (
        <div className="aez-card-decorated rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
          <CardBrushAccents corners="tr" tone="subtle" />
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              data-testid="sales-entry-collapse-toggle"
              aria-expanded={entryOpen}
              onClick={() => setEntryOpen(true)}
              className="aez-btn-brush min-h-[46px] px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{t('createSalesEntry', lang)}</span>
              <ChevronDown className="w-4 h-4 shrink-0 opacity-85" />
            </button>

            <button
              type="button"
              disabled={generatingInvoiceKey !== null}
              onClick={handleGenerateInvoiceClick}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] hover:opacity-90 text-[var(--accent-ink)] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              <span>{t('generateInvoice', lang)}</span>
            </button>
          </div>
          {invoiceFeedback && (
            <div
              role="status"
              className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)]/70 px-3.5 py-2 text-xs font-medium text-[var(--accent-ink)]"
            >
              {invoiceFeedback}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Sales Entry Form */}
          <form
            onSubmit={handleSubmit}
            noValidate
            className="aez-card-decorated xl:col-span-8 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5"
          >
            <CardBrushAccents corners="tr" tone="subtle" />
            <div className="relative z-10 flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-hairline)]">
              <button
                type="button"
                data-testid="sales-entry-collapse-toggle"
                aria-expanded={entryOpen}
                onClick={() => {
                  if (isEditing) resetForm();
                  else setEntryOpen(false);
                }}
                className="text-left inline-flex items-center gap-2 cursor-pointer group"
              >
                <Plus className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
                <div>
                  <h2 className="text-lg font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-ink)] transition-colors">
                    {isEditing
                      ? lang === 'bn' ? 'বিক্রয় সম্পাদনা' : 'Edit Sale'
                      : t('createSalesEntry', lang)}
                  </h2>
                  <PageHeaderBrush />
                </div>
                <ChevronUp className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => (isEditing ? resetForm() : setEntryOpen(false))}
                className="min-h-[34px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                {isEditing ? t('cancel', lang) : lang === 'bn' ? 'সংকুচিত করুন' : 'Collapse'}
              </button>
            </div>

            <FormErrorBanner error={error} lang={lang} />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="sale-customer" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('customerName', lang)} *
                </label>
                <BanglaTextInput
                  id="sale-customer"
                  type="text"
                  lang={lang}
                  domainHint="person"
                  list="saved-customers-list"
                  required
                  value={customerName}
                  onChangeValue={handleCustomerNameChange}
                  onWarningChange={(w) => setFieldWarning('customerName', w)}
                  placeholder={lang === 'bn' ? 'নাম লিখুন বা সেভ করা ক্রেতা বেছে নিন' : 'Type name or pick saved frequent customer'}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm ${fieldHighlightClass('sale-customer', error?.fieldId)}`}
                />
                <datalist id="saved-customers-list">
                  {savedCustomers.map((c) => (
                    <option key={c.id} value={resolveLocalizedRecordField(c.name, c.nameBn, lang, 'person')}>
                      {[
                        c.entityName
                          ? resolveLocalizedRecordField(c.entityName, c.entityNameBn, lang, 'business')
                          : '',
                        c.phone
                          ? lang === 'bn'
                            ? toBanglaDigits(c.phone)
                            : toAsciiDigits(c.phone)
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </option>
                  ))}
                </datalist>
                <PreRecordBanglaPreview
                  visible={true}
                  lang={lang}
                  englishValue={customerName}
                  domainHint="person"
                  customBn={customerNameBnDraft}
                  onChangeCustomBn={setCustomerNameBnDraft}
                  testId="sale-customer-bn-preview"
                />
              </div>
              <div>
                <label htmlFor="sale-entity" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('customerEntity', lang)}
                </label>
                <BanglaTextInput
                  id="sale-entity"
                  type="text"
                  lang={lang}
                  domainHint="business"
                  value={customerEntity}
                  onChangeValue={(val) => {
                    setCustomerEntity(val);
                    if (!isEditing) setCustomerEntityBnDraft(undefined);
                  }}
                  onWarningChange={(w) => setFieldWarning('customerEntity', w)}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm ${fieldHighlightClass('sale-entity', error?.fieldId)}`}
                />
                <PreRecordBanglaPreview
                  visible={true}
                  lang={lang}
                  englishValue={customerEntity}
                  domainHint="business"
                  customBn={customerEntityBnDraft}
                  onChangeCustomBn={setCustomerEntityBnDraft}
                  testId="sale-entity-bn-preview"
                />
              </div>
              <div>
                <label htmlFor="sale-phone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('phone', lang)}
                </label>
                <BanglaTextInput
                  id="sale-phone"
                  type="tel"
                  lang={lang}
                  validationMode="phone"
                  value={phone}
                  onChangeValue={setPhone}
                  onWarningChange={(w) => setFieldWarning('phone', w)}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm ${fieldHighlightClass('sale-phone', error?.fieldId)}`}
                />
              </div>
              <div>
                <label htmlFor="sale-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('date', lang)}
                </label>
                <DateInput
                  id="sale-date"
                  lang={lang}
                  required
                  value={date}
                  onChange={setDate}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num ${fieldHighlightClass('sale-date', error?.fieldId)}`}
                />
              </div>
              <div>
                <label htmlFor="sale-email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('customerEmail', lang)}
                </label>
                <input
                  id="sale-email"
                  type="text"
                  inputMode="email"
                  autoComplete="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder={lang === 'bn' ? 'ক্রেতার ইমেইল (ইংরেজি বা বাংলা)' : 'customer@example.com'}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm ${fieldHighlightClass('sale-email', error?.fieldId)}`}
                />
              </div>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label htmlFor="sale-address" className="block text-xs font-medium text-[var(--text-secondary)]">
                    {t('customerAddress', lang)}
                  </label>
                  <div className="flex items-center gap-3 text-xs font-medium text-[var(--text-secondary)]">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={customerAddressType === 'entity'}
                        onChange={() =>
                          setCustomerAddressType((prev) => (prev === 'entity' ? undefined : 'entity'))
                        }
                        className="w-3.5 h-3.5 accent-[var(--accent)] rounded"
                      />
                      <span>{t('entityAddressTick', lang)}</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={customerAddressType === 'home'}
                        onChange={() =>
                          setCustomerAddressType((prev) => (prev === 'home' ? undefined : 'home'))
                        }
                        className="w-3.5 h-3.5 accent-[var(--accent)] rounded"
                      />
                      <span>{t('homeAddressTick', lang)}</span>
                    </label>
                  </div>
                </div>
                <BanglaTextInput
                  id="sale-address"
                  type="text"
                  lang={lang}
                  domainHint="address"
                  value={customerAddress}
                  onChangeValue={(val) => {
                    setCustomerAddress(val);
                    if (!isEditing) setCustomerAddressBnDraft(undefined);
                  }}
                  onWarningChange={(w) => setFieldWarning('customerAddress', w)}
                  placeholder={
                    customerAddressType === 'home'
                      ? lang === 'bn' ? 'বাসার ঠিকানা লিখুন' : 'Enter home address'
                      : customerAddressType === 'entity'
                      ? lang === 'bn' ? 'প্রতিষ্ঠানের ঠিকানা লিখুন' : 'Enter entity / shop address'
                      : lang === 'bn' ? 'ঠিকানা লিখুন (ঐচ্ছিক)' : 'Enter address (optional)'
                  }
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm ${fieldHighlightClass('sale-address', error?.fieldId)}`}
                />
                <PreRecordBanglaPreview
                  visible={true}
                  lang={lang}
                  englishValue={customerAddress}
                  domainHint="address"
                  customBn={customerAddressBnDraft}
                  onChangeCustomBn={setCustomerAddressBnDraft}
                  testId="sale-address-bn-preview"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={saveAsFrequent}
                onChange={(e) => setSaveAsFrequent(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent)] rounded"
              />
              <span>{t('saveFrequentCustomer', lang)}</span>
            </label>

            {/* Multi-Product Line Items */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wide">
                  {lang === 'bn' ? 'পণ্য সমূহ' : 'Products'} ({formatNumber(lines.length, lang)})
                </span>
                <button
                  type="button"
                  onClick={onGoToInventory}
                  data-testid="sale-rename-in-inventory-hint"
                  className="text-[11px] font-medium text-[var(--accent-ink)] hover:underline cursor-pointer"
                >
                  {lang === 'bn'
                    ? 'পণ্যের নাম পরিবর্তন করতে ইনভেন্টরিতে যান →'
                    : 'To rename products, edit in Inventory →'}
                </button>
              </div>

              {sellableProducts.length === 0 && !isEditing && (
                <div
                  data-testid="sale-no-stock-notice"
                  className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium text-amber-900"
                >
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    {lang === 'bn'
                      ? 'সব পণ্যের মজুদ বর্তমানে ০ (শূন্য)। বিক্রয় করার আগে ক্রয় এন্ট্রি বা ইনভেন্টরি থেকে মজুদ যোগ করুন।'
                      : 'All products currently have 0 units in stock, so none appear in the sales list. Record a purchase or opening stock to sell.'}
                  </span>
                </div>
              )}

              {lineComputations.map((comp, idx) => {
                const { line, prod, qtyNum, availableForLine, stockValid } = comp;
                const cascadeRow = targetCascade.rows[idx];
                return (
                  <div
                    key={line.key}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/35 p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        {lang === 'bn'
                          ? `পণ্য #${formatNumber(idx + 1, lang)}`
                          : `Item #${idx + 1}`}
                      </span>
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(line.key)}
                          aria-label={
                            lang === 'bn'
                              ? `পণ্য ${formatNumber(idx + 1, lang)} সরান`
                              : `Remove item ${idx + 1}`
                          }
                          className="p-1 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-5">
                        <label
                          htmlFor={`sale-product-${idx}`}
                          className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                        >
                          {t('goodsName', lang)} *
                        </label>
                        <FuzzySearchDropdown
                          id={`sale-product-${idx}`}
                          testId={`sale-product-search-${idx}`}
                          items={saleSearchItems}
                          corpusWords={productCorpusWords}
                          selectedId={line.productId}
                          onSelect={(item) => updateLine(line.key, { productId: item.id })}
                          lang={lang}
                          required
                          ariaLabel={`${t('goodsName', lang)} ${formatNumber(idx + 1, lang)}`}
                          placeholder={
                            lang === 'bn'
                              ? 'পণ্যের নাম বা কোড লিখে খুঁজুন...'
                              : 'Search item by name or SKU...'
                          }
                          emptyMessage={
                            lang === 'bn'
                              ? 'মজুদ থাকা কোনো পণ্য নেই'
                              : 'No in-stock items available'
                          }
                          inputClassName={fieldHighlightClass(`sale-product-${idx}`, error?.fieldId)}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          {t('unit', lang)}
                        </label>
                        <div className="min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center text-sm font-medium text-[var(--text-secondary)]">
                          {prod?.unit ? getUnitDisplayLabel(prod.unit, lang) : '—'}
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`sale-qty-${idx}`}
                          className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                        >
                          {t('quantity', lang)} *
                        </label>
                        <LocalizedNumberInput
                          id={`sale-qty-${idx}`}
                          lang={lang}
                          min="0.01"
                          step="any"
                          required
                          value={line.quantity}
                          onChangeValue={(val) => updateLine(line.key, { quantity: val })}
                          onWarningChange={(w) => setFieldWarning(`qty:${line.key}`, w)}
                          className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num ${fieldHighlightClass(`sale-qty-${idx}`, error?.fieldId)}`}
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label
                          htmlFor={`sale-total-${idx}`}
                          className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                        >
                          {t('totalSellingPrice', lang)} *
                        </label>
                        <LocalizedNumberInput
                          id={`sale-total-${idx}`}
                          lang={lang}
                          min="0.01"
                          step="any"
                          required
                          value={line.totalPrice}
                          onChangeValue={(val) => updateLine(line.key, { totalPrice: val })}
                          onWarningChange={(w) => setFieldWarning(`total:${line.key}`, w)}
                          className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num ${fieldHighlightClass(`sale-total-${idx}`, error?.fieldId)}`}
                        />
                      </div>
                    </div>

                    {cascadeRow && (
                      <div
                        data-testid={`sale-gp-target-status-${idx}`}
                        className={`rounded-lg border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold ${
                          cascadeRow.remainingAfterRow > 0.005
                            ? 'border-red-200 bg-red-50 text-red-700'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        <span>
                          {cascadeRow.remainingAfterRow > 0.005
                            ? lang === 'bn'
                              ? `দৈনিক লক্ষ্য অর্জনে বাকি গ্রস লাভ: ${formatBDT(cascadeRow.remainingAfterRow, lang)}`
                              : `Remaining GP to earn daily target: ${formatBDT(cascadeRow.remainingAfterRow, lang)}`
                            : targetCascade.isHoliday
                            ? lang === 'bn'
                              ? `ছুটির দিন · অতিরিক্ত গ্রস লাভ: +${formatBDT(cascadeRow.surplusAfterRow, lang)}`
                              : `Holiday · Surplus GP: +${formatBDT(cascadeRow.surplusAfterRow, lang)}`
                            : lang === 'bn'
                            ? `দৈনিক লক্ষ্যের চেয়ে অতিরিক্ত গ্রস লাভ: +${formatBDT(cascadeRow.surplusAfterRow, lang)}`
                            : `Surplus GP over daily target: +${formatBDT(cascadeRow.surplusAfterRow, lang)}`}
                        </span>
                        <span className="text-[11px] font-medium opacity-85 font-mono-num">
                          {targetCascade.isHoliday
                            ? lang === 'bn'
                              ? 'ছুটির লক্ষ্য: ৳০'
                              : 'Holiday Target: ৳0'
                            : lang === 'bn'
                            ? `দৈনিক লক্ষ্য: ${formatBDT(targetCascade.targetForDate, lang)}`
                            : `Daily Target: ${formatBDT(targetCascade.targetForDate, lang)}`}
                          {!comp.hasPriceEntry &&
                            (lang === 'bn' ? ' · মূল্য লেখা হয়নি' : ' · awaiting selling price')}
                          {comp.discountNum > 0 &&
                            ` · ${lang === 'bn' ? 'নিট' : 'Net'}: ${formatBDT(comp.totalNum, lang)}`}
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div
                        data-testid={`sale-item-meta-${idx}`}
                        className="sm:col-span-6 text-xs text-[var(--text-muted)] leading-relaxed self-center"
                      >
                        {prod && (
                          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span>
                              {lang === 'bn' ? 'মজুদ আছে' : 'Available'}:{' '}
                              <strong className="font-mono-num text-[var(--text-primary)]">
                                {formatNumber(availableForLine, lang)} {getUnitDisplayLabel(prod.unit, lang)}
                              </strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {lang === 'bn' ? 'ব্যয়' : 'Cost'}:{' '}
                              <strong className="font-mono-num text-[var(--text-primary)]">
                                {formatNumber(qtyNum, lang)} {getUnitDisplayLabel(prod.unit, lang)} × {formatBDT(comp.avgCost, lang)} ={' '}
                                {formatBDT(comp.cogs, lang)}
                              </strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {lang === 'bn' ? 'লাভ' : 'GP'}:{' '}
                              <strong
                                className={`font-mono-num ${
                                  comp.totalNum > 0
                                    ? comp.totalGrossProfit < 0
                                      ? 'text-red-700'
                                      : 'text-[var(--accent-ink)]'
                                    : 'text-[var(--text-secondary)]'
                                }`}
                              >
                                {comp.totalNum > 0 ? formatBDT(comp.totalGrossProfit, lang) : '—'}
                              </strong>
                            </span>
                          </span>
                        )}
                      </div>
                      <div className="sm:col-span-3">
                        <label
                          htmlFor={`sale-discount-${idx}`}
                          className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1"
                        >
                          {t('discount', lang)}
                        </label>
                        <LocalizedNumberInput
                          id={`sale-discount-${idx}`}
                          data-testid={`sale-discount-${idx}`}
                          lang={lang}
                          min="0"
                          step="any"
                          placeholder="0"
                          value={line.discount}
                          onChangeValue={(val) => updateLine(line.key, { discount: val })}
                          onWarningChange={(w) => setFieldWarning(`discount:${line.key}`, w)}
                          className={`w-full min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-mono-num ${fieldHighlightClass(`sale-discount-${idx}`, error?.fieldId)}`}
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label
                          htmlFor={`sale-varcost-${idx}`}
                          className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1"
                        >
                          {t('variableCost', lang)}
                        </label>
                        <LocalizedNumberInput
                          id={`sale-varcost-${idx}`}
                          lang={lang}
                          min="0"
                          step="any"
                          value={line.variableCost}
                          onChangeValue={(val) => updateLine(line.key, { variableCost: val })}
                          onWarningChange={(w) => setFieldWarning(`varCost:${line.key}`, w)}
                          placeholder="0"
                          aria-label={
                            lang === 'bn'
                              ? `${t('variableCost', lang)} ${formatNumber(idx + 1, lang)}`
                              : `${t('variableCost', lang)} item ${idx + 1}`
                          }
                          className={`w-full min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-mono-num ${fieldHighlightClass(`sale-varcost-${idx}`, error?.fieldId)}`}
                        />
                      </div>
                    </div>

                    {qtyNum > 0 && !stockValid && (
                      <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-800">
                        {t('insufficientStock', lang)} ({lang === 'bn' ? 'বর্তমান মজুদ' : 'Available'}:{' '}
                        {formatNumber(availableForLine, lang)} {prod?.unit ? getUnitDisplayLabel(prod.unit, lang) : ''})
                      </div>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                data-testid="sale-add-product-btn"
                onClick={handleAddProductLine}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border-2 border-dashed border-[var(--accent-border)] bg-[var(--accent-soft)]/70 hover:bg-[var(--accent-soft)] text-[var(--accent-ink)] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{t('addProductLine', lang)}</span>
              </button>
            </div>

            <PaymentAllocationInputs
              id="sale-payments-section"
              className={fieldHighlightClass('sale-payments-section', error?.fieldId)}
              totalAmount={grandTotal}
              value={payments}
              onChange={(next) => {
                setPayments(next);
                if (error) setError(null);
              }}
              mfsAccounts={mfsAccounts}
              cashLabel={t('cashReceived', lang)}
              bankLabel={t('bankReceived', lang)}
              bkashLabel={t('bkashReceived', lang)}
              creditLabel={t('receiveLater', lang)}
              allCreditLabel={t('allReceivable', lang)}
              putBalanceCreditLabel={t('putBalanceReceivable', lang)}
              paidVerb={lang === 'bn' ? 'গ্রহণ' : 'Received'}
              lang={lang}
              onWarningChange={(w) => setFieldWarning('payments', w)}
            />

            {payments.credit > 0 && (
              <div className="max-w-xs">
                <label htmlFor="sale-due-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('expectedCollectionDate', lang)}
                </label>
                <DateInput
                  id="sale-due-date"
                  lang={lang}
                  openCalendarOnClick
                  value={expectedCollectionDate}
                  onChange={setExpectedCollectionDate}
                />
              </div>
            )}

            {invoiceFeedback && (
              <div
                role="status"
                className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)]/70 px-3.5 py-2 text-xs font-medium text-[var(--accent-ink)]"
              >
                {invoiceFeedback}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={hasBanglaWarning}
                className="aez-btn-brush w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {isEditing ? t('updateSale', lang) : t('recordSale', lang)}
              </button>
              <button
                type="button"
                disabled={generatingInvoiceKey !== null}
                onClick={handleGenerateInvoiceClick}
                className="w-full sm:w-auto min-h-[46px] px-5 py-2.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] hover:opacity-90 text-[var(--accent-ink)] text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                <FileDown className="w-4 h-4" />
                <span>{t('generateInvoice', lang)}</span>
              </button>
            </div>
          </form>

          {/* Live Calculation Preview Panel (Collapsible) */}
          <div className="xl:col-span-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
            <button
              type="button"
              data-testid="sales-calc-collapse-toggle"
              aria-expanded={calcPreviewOpen}
              onClick={() => setCalcPreviewOpen((v) => !v)}
              className="w-full px-5 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-subtle)]/50 transition-colors cursor-pointer"
            >
              <span className="text-sm font-bold text-[var(--text-primary)]">
                {lang === 'bn' ? 'স্বয়ংক্রিয় হিসাব (প্রিভিউ)' : 'Automatic Calculation Preview'}
              </span>
              <span className="inline-flex items-center gap-2 shrink-0 text-xs font-mono-num font-bold text-[var(--accent-ink)]">
                {!calcPreviewOpen && <span>{formatBDT(grandTotal, lang)}</span>}
                {calcPreviewOpen ? <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" /> : <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />}
              </span>
            </button>
            {calcPreviewOpen && (
              <dl className="px-5 pb-5 pt-3 border-t border-[var(--border-hairline)] space-y-2.5 text-xs">
                {lines.length === 1 && previewSummary.primary && (
                  <>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-secondary)]">{t('sellingPricePerUnit', lang)}</dt>
                      <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                        {formatBDT(previewSummary.primary.unitSellingPrice, lang)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-secondary)]">{t('remainingStock', lang)}</dt>
                      <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                        {formatNumber(previewSummary.primary.remainingQty, lang)}{' '}
                        {previewSummary.primary.prod?.unit
                          ? getUnitDisplayLabel(previewSummary.primary.prod.unit, lang)
                          : ''}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-secondary)]">{t('updatedStockValue', lang)}</dt>
                      <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                        {formatBDT(previewSummary.primary.remainingValue, lang)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-secondary)]">{t('grossProfitPerUnit', lang)}</dt>
                      <dd className="font-mono-num font-semibold text-[var(--accent-ink)]">
                        {formatBDT(previewSummary.primary.grossProfitPerUnit, lang)}
                      </dd>
                    </div>
                  </>
                )}
                {totalDiscountAmount > 0.005 && (
                  <>
                    <div className="flex justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                      <dt className="text-[var(--text-secondary)]">
                        {lang === 'bn' ? 'মোট বিক্রয় মূল্য (ছাড় পূর্বে)' : 'Gross Selling Price'}
                      </dt>
                      <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                        {formatBDT(totalGrossBeforeDiscount, lang)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--text-secondary)]">{t('discount', lang)}</dt>
                      <dd className="font-mono-num font-semibold text-amber-700">
                        -{formatBDT(totalDiscountAmount, lang)}
                      </dd>
                    </div>
                  </>
                )}
                <div className={`flex justify-between gap-2 ${totalDiscountAmount <= 0.005 ? 'pt-2 border-t border-[var(--border-hairline)]' : ''}`}>
                  <dt className="text-[var(--text-secondary)]">
                    {t('totalSellingPrice', lang)} ({formatNumber(lines.length, lang)} {lang === 'bn' ? 'টি পণ্য' : 'items'})
                  </dt>
                  <dd className="font-mono-num font-bold text-[var(--text-primary)]">
                    {formatBDT(grandTotal, lang)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-secondary)]">{t('cogs', lang)}</dt>
                  <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                    {formatBDT(previewSummary.totalCogs, lang)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-secondary)]">{t('totalGrossProfit', lang)}</dt>
                  <dd className="font-mono-num font-bold text-[var(--accent-ink)]">
                    {formatBDT(previewSummary.totalGp, lang)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-secondary)]">{t('grossMargin', lang)}</dt>
                  <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                    {formatPercent(previewSummary.marginPct, lang)}
                  </dd>
                </div>
                {previewSummary.contribution !== null && (
                  <div className="flex justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                    <dt className="text-[var(--text-secondary)]">{t('contribution', lang)}</dt>
                    <dd className="font-mono-num font-bold text-[var(--accent-ink)]">
                      {formatBDT(previewSummary.contribution, lang)}
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </div>
        </div>
      )}

      {/* Immediate By-Product Information Card (Collapsible) */}
      {summaryProduct && summaryStock && (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <button
            type="button"
            data-testid="sales-byproduct-collapse-toggle"
            aria-expanded={byProductOpen}
            onClick={() => setByProductOpen((v) => !v)}
            className="w-full px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[var(--bg-subtle)]/50 transition-colors cursor-pointer"
          >
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {t('byProductSummary', lang)} · {resolveLocalizedRecordField(summaryProduct.name, summaryProduct.nameBn, lang, 'product')}
            </h3>
            <span className="inline-flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <span className="font-mono-num">
                {formatNumber(summaryStock.quantity, lang)} {getUnitDisplayLabel(summaryProduct.unit, lang)}
              </span>
              {byProductOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </button>
          {byProductOpen && (
            <div className="px-5 pb-5 pt-3 border-t border-[var(--border-hairline)] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <div className="text-[var(--text-muted)]">{t('stockQty', lang)}</div>
                <div className="mt-1 text-base font-bold font-mono-num text-[var(--text-primary)]">
                  {formatNumber(summaryStock.quantity, lang)} {getUnitDisplayLabel(summaryProduct.unit, lang)}
                </div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">{t('totalStockValue', lang)}</div>
                <div className="mt-1 text-base font-bold font-mono-num text-[var(--text-primary)]">
                  {formatBDT(summaryStock.totalValue, lang)}
                </div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">
                  {lang === 'bn' ? 'মাসিক বিক্রয় ও গ্রস লাভ' : 'Month Sales & GP'}
                </div>
                <div className="mt-1 text-base font-bold font-mono-num text-[var(--accent-ink)]">
                  {formatBDT(summaryProdRevenue, lang)} · {formatBDT(summaryProdProfit, lang)}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sales Ledger Table (Collapsible) */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <button
          type="button"
          data-testid="sales-table-collapse-toggle"
          aria-expanded={salesTableOpen}
          onClick={() => setSalesTableOpen((v) => !v)}
          className="w-full px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between text-left hover:bg-[var(--bg-subtle)]/40 transition-colors cursor-pointer"
        >
          <h3 className="text-base font-bold text-[var(--text-primary)]">
            {lang === 'bn' ? 'বিক্রয় তালিকা' : 'Recorded Sales'} ({formatNumber(monthSales.length, lang)})
          </h3>
          <span className="inline-flex items-center gap-2 text-xs font-mono-num font-semibold text-[var(--text-secondary)]">
            {!salesTableOpen && <span>{formatBDT(tableTotals.sales, lang)}</span>}
            {salesTableOpen ? <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" /> : <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />}
          </span>
        </button>
        {salesTableOpen && (monthSales.length === 0 ? (
          <p className="p-6 text-sm text-[var(--text-muted)] text-center">
            {lang === 'bn' ? 'এই মাসে কোনো বিক্রয় রেকর্ড করা হয়নি।' : 'No sales recorded for this month yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
                  <th className="py-2.5 px-4 font-semibold">{t('date', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold">{t('customerName', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold">{t('goodsName', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('quantity', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('totalSellingPrice', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('cogs', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('totalGrossProfit', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('receiveLater', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{lang === 'bn' ? 'কার্যক্রম' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {[...monthSales].reverse().map((s) => {
                  const prod = ledger.products.find((p) => p.id === s.productId);
                  const savedCust = savedCustomerByKey.get(s.customerName.trim().toLowerCase());
                  const dispCustomer = resolveLocalizedRecordField(
                    s.customerName,
                    s.customerNameBn || savedCust?.nameBn,
                    lang,
                    'person'
                  );
                  const dispCustomerBn = resolveLocalizedRecordField(
                    s.customerName,
                    s.customerNameBn || savedCust?.nameBn,
                    'bn',
                    'person'
                  );
                  const dispCustomerEn = resolveLocalizedRecordField(
                    s.customerName,
                    s.customerNameBn || savedCust?.nameBn,
                    'en',
                    'person'
                  );
                  const dispEntity = s.customerEntity
                    ? resolveLocalizedRecordField(
                        s.customerEntity,
                        s.customerEntityBn || savedCust?.entityNameBn,
                        lang,
                        'business'
                      )
                    : '';
                  return (
                    <tr key={s.id} className="hover:bg-[var(--bg-subtle)]/40">
                      <td className="py-2.5 px-4 font-mono-num whitespace-nowrap">{formatDateDDMMYYYY(s.date, lang)}</td>
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => setProfileCustomerName(s.customerName)}
                          className="text-left font-semibold text-blue-600 hover:text-blue-800 underline underline-offset-2 cursor-pointer"
                        >
                          {dispCustomer}
                        </button>
                        {dispEntity && (
                          <div className="text-xs text-[var(--text-muted)]">
                            {dispEntity}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs sm:text-[13px] whitespace-normal break-words min-w-[140px] leading-snug">
                        {prod ? resolveLocalizedRecordField(prod.name, prod.nameBn, lang, 'product') : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num whitespace-nowrap">
                        {formatNumber(s.quantity, lang)} {prod?.unit ? getUnitDisplayLabel(prod.unit, lang) : ''}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                        <div>{formatBDT(s.totalPrice, lang)}</div>
                        {(s.discount || 0) > 0.005 && (
                          <div className="text-[10px] font-medium text-amber-700">
                            {lang === 'bn' ? 'ছাড়' : 'Disc'} -{formatBDT(s.discount || 0, lang)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-[var(--text-secondary)]">
                        {formatBDT(s.cogs, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[var(--accent-ink)]">
                        {formatBDT(s.grossProfit, lang)} ({formatPercent(s.grossMarginPct, lang)})
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num">
                        {s.payments.credit > 0 ? formatBDT(s.payments.credit, lang) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={generatingInvoiceKey !== null}
                          onClick={() => handleDownloadRowPdf(s.id)}
                          aria-label={
                            lang === 'bn'
                              ? `${dispCustomerBn}-এর বিক্রয় ইনভয়েস পিডিএফ ডাউনলোড`
                              : `Download PDF invoice for sale to ${dispCustomerEn}`
                          }
                          title={t('downloadPdf', lang)}
                          className="p-2 text-[var(--accent-ink)] hover:text-[var(--accent)] disabled:opacity-50 cursor-pointer"
                        >
                          <FileDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEdit(s)}
                          aria-label={
                            lang === 'bn'
                              ? `${dispCustomerBn}-এর বিক্রয় সম্পাদনা`
                              : `Edit sale to ${dispCustomerEn}`
                          }
                          className="p-2 text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDeleteSale({
                              id: s.id,
                              label: `${dispCustomer}${prod ? ` · ${resolveLocalizedRecordField(prod.name, prod.nameBn, lang, 'product')}` : ''}`,
                            })
                          }
                          aria-label={
                            lang === 'bn'
                              ? `${dispCustomerBn}-এর বিক্রয় মুছুন`
                              : `Delete sale to ${dispCustomerEn}`
                          }
                          className="p-2 text-red-600 hover:text-red-800 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[var(--accent-soft)]/50 border-t-2 border-[var(--border-hairline)] font-bold text-[var(--text-primary)]">
                  <td colSpan={3} className="py-3 px-4">
                    {t('totalRow', lang)} ({formatNumber(monthSales.length, lang)})
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {formatNumber(tableTotals.qty, lang)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {formatBDT(tableTotals.sales, lang)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {formatBDT(tableTotals.cogs, lang)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-[var(--accent-ink)]">
                    {formatBDT(tableTotals.gp, lang)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-amber-700">
                    {formatBDT(tableTotals.credit, lang)}
                  </td>
                  <td className="py-3 px-4" />
                </tr>
              </tfoot>
            </table>
          </div>
        ))}
      </div>

      {profileCustomerName && (
        <PartyProfileModal
          ledger={ledger}
          ledgerState={ledgerState}
          role="customer"
          partyName={profileCustomerName}
          lang={lang}
          onUpdatePartyProfile={onUpdatePartyProfile}
          onRename={(nextName) => setProfileCustomerName(nextName)}
          onClose={() => setProfileCustomerName(null)}
        />
      )}

      {showInvoiceSelector && (
        <InvoiceSelectorModal
          invoices={consolidatedInvoices}
          kind="sale"
          lang={lang}
          generatingKey={generatingInvoiceKey}
          onSelect={(inv) => {
            handleOpenInvoicePreview(inv);
          }}
          onClose={() => setShowInvoiceSelector(false)}
        />
      )}

      {previewState && livePreviewInvoice && (
        <InvoicePreviewModal
          invoice={livePreviewInvoice}
          invoiceNumber={previewState.invoiceNumber}
          revisionCount={previewState.revisionCount}
          businessProfile={ledger.profile}
          lang={lang}
          downloading={generatingInvoiceKey === livePreviewInvoice.groupKey}
          onEditOrder={handleEditOrder}
          onDownloadPdf={(opts) => {
            void handleDownloadConsolidatedInvoice(livePreviewInvoice, {
              invoiceNumber: previewState.invoiceNumber,
              revisionCount: previewState.revisionCount,
              logoScale: opts?.logoScale,
              signatureScale: opts?.signatureScale,
            });
          }}
          onChangeLogoScale={
            onUpdateProfilePatch
              ? (scale: number) => {
                  onUpdateProfilePatch({ logoScale: scale });
                }
              : undefined
          }
          onChangeSignatureScale={
            onUpdateProfilePatch
              ? (scale: number) => {
                  onUpdateProfilePatch({ signatureScale: scale });
                }
              : undefined
          }
          onUploadSignaturePng={
            onUpdateProfilePatch
              ? (dataUrl: string) => {
                  onUpdateProfilePatch({ signaturePngDataUrl: dataUrl });
                }
              : undefined
          }
          onUpdateBusinessProfile={onUpdateProfilePatch}
          onUpdateInvoiceNumber={
            onUpdateInvoiceNumber
              ? (gKey, nextNo) => {
                  onUpdateInvoiceNumber(gKey, nextNo);
                  setPreviewState((prev) =>
                    prev ? { ...prev, invoiceNumber: nextNo } : prev
                  );
                }
              : undefined
          }
          onUpdateInvoiceNote={onUpdateInvoiceNote}
          onUpdateInvoiceImage={onUpdateInvoiceImage}
          onUpdateInvoiceImageScale={onUpdateInvoiceImageScale}
          onUpdateInvoiceImages={onUpdateInvoiceImages}
          onSaveInlineInvoiceEdit={(edit) =>
            handleSaveInlineInvoiceEdit(livePreviewInvoice, edit)
          }
          onClose={() => setPreviewState(null)}
        />
      )}

      <ConfirmDeleteModal
        open={Boolean(pendingDeleteSale || pendingRemoveLineKey)}
        lang={lang}
        message={
          pendingRemoveLineKey
            ? lang === 'bn'
              ? 'আপনি কি নিশ্চিতভাবে এই পণ্যটি বিক্রয় ইনভয়েস থেকে সরাতে চান?'
              : 'Are you sure you want to remove this product item from the sale invoice?'
            : lang === 'bn'
            ? `আপনি কি নিশ্চিতভাবে "${pendingDeleteSale?.label}" বিক্রয় রেকর্ডটি মুছে ফেলতে চান? এটি মজুদের হিসাবকেও প্রভাবিত করবে।`
            : `Are you sure you want to delete the sale "${pendingDeleteSale?.label}"? This will also restore stock balances.`
        }
        onCancel={() => {
          setPendingDeleteSale(null);
          setPendingRemoveLineKey(null);
        }}
        onConfirm={() => {
          if (pendingRemoveLineKey) {
            commitRemoveLine(pendingRemoveLineKey);
            setPendingRemoveLineKey(null);
          } else if (pendingDeleteSale) {
            onDeleteSale(pendingDeleteSale.id);
            setPendingDeleteSale(null);
          }
        }}
      />
    </div>
  );
};
