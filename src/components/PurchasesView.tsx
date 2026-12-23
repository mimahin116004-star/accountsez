import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Edit2, Factory, FileDown, Plus, Store, Trash2, X } from 'lucide-react';
import type {
  BusinessProfile,
  Language,
  LedgerData,
  PartyAddressType,
  PaymentAllocation,
  Product,
  PurchaseTransaction,
  SavedParty,
  SupplySourceType,
  UnitType,
} from '../types/ledger';
import {
  addBackPaymentAllocation,
  allocateInvoicePayments,
  ComputedLedgerState,
  emptyPaymentAllocation,
  findPaymentBalanceDeficits,
  getClosingBalancesAsOfDate,
  getOutOfStockProducts,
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
import { formatBDT, formatDeficitSummary, formatNumber, t } from '../utils/i18n';
import {
  buildConsolidatedInvoices,
  computeInvoiceContentHash,
  ConsolidatedInvoice,
  findConsolidatedInvoiceForRow,
  makeInvoiceGroupKey,
} from '../utils/invoice';
import { downloadConsolidatedInvoicePdf } from '../utils/invoicePdf';
import {
  classifyProductGroup,
  getGroupDisplayLabel,
  type ProductGroupDescriptor,
} from '../utils/productGrouping';
import { getUnitDisplayLabel, isPresetUnit } from '../utils/units';
import { extractVocabularyWords } from '../utils/wordAutocomplete';
import { normalizeAndAutoCorrectProfileText } from '../utils/textNormalization';
import type { GlobalPartyEditPayload } from '../utils/partyDirectory';
import { BanglaTextInput, LocalizedNumberInput } from './BanglaInputs';
import { DateInput } from './DateInput';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { FormErrorBanner } from './FormErrorBanner';
import { FuzzySearchDropdown } from './FuzzySearchDropdown';
import { InlineInvoiceEditPayload, InvoicePreviewModal } from './InvoicePreviewModal';
import { InvoiceSelectorModal } from './InvoiceSelectorModal';
import { PartyProfileModal } from './PartyProfileModal';
import { PaymentAllocationInputs } from './PaymentAllocationInputs';
import { PreRecordBanglaPreview } from './PreRecordBanglaPreview';
import { UnitSelector } from './UnitSelector';
import { WordAutocompleteInput } from './WordAutocompleteInput';

interface PurchaseLineDraft {
  key: string;
  isNewProduct: boolean;
  productId: string;
  newGoodName: string;
  newGoodNameBn?: string;
  newGoodUnit: UnitType;
  quantity: string;
  totalPrice: string;
}

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  activeBusinessId?: string;
  selectedMonth: string;
  lang: Language;
  onSavePurchases: (
    purchases: PurchaseTransaction[],
    isEdit: boolean,
    newProducts: Product[],
    supplierInfo?: {
      name: string;
      nameBn?: string;
      sourceType?: SupplySourceType;
      entityName?: string;
      entityNameBn?: string;
      phone?: string;
      email?: string;
      address?: string;
      addressBn?: string;
      addressType?: PartyAddressType;
    },
    replacedIds?: string[]
  ) => void;
  onDeletePurchase: (purchaseId: string) => void;
  onGoToInventory: () => void;
  onDismissOutOfStockReminder?: (productId: string) => void;
  onQuickEditProduct?: (productId: string, patch: { name: string; unit: UnitType }) => void;
  openNewProductOnEnter?: boolean;
  targetProductGroup?: ProductGroupDescriptor | null;
  targetProductId?: string | null;
  onClearTargetProductGroup?: () => void;
  onNewProductIntentConsumed?: () => void;
  onTargetProductConsumed?: () => void;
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

export const PurchasesView: React.FC<Props> = ({
  ledger,
  ledgerState,
  activeBusinessId = 'biz_default',
  selectedMonth,
  lang,
  onSavePurchases,
  onDeletePurchase,
  onGoToInventory,
  onDismissOutOfStockReminder,
  onQuickEditProduct,
  openNewProductOnEnter = false,
  targetProductGroup = null,
  targetProductId = null,
  onClearTargetProductGroup,
  onNewProductIntentConsumed,
  onTargetProductConsumed,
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

  const makeLine = (preferNew = ledger.products.length === 0): PurchaseLineDraft => ({
    key: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    isNewProduct: preferNew,
    productId: ledger.products[0]?.id || '',
    newGoodName: '',
    newGoodUnit: 'Piece',
    quantity: '',
    totalPrice: '',
  });

  const [editingIds, setEditingIds] = useState<string[]>([]);
  const isEditing = editingIds.length > 0;
  const [supplySourceType, setSupplySourceType] = useState<SupplySourceType>('vendor');
  const [supplierName, setSupplierName] = useState('');
  const [supplierEntity, setSupplierEntity] = useState('');
  const [phone, setPhone] = useState('');
  const [supplierEmail, setSupplierEmail] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [supplierAddressType, setSupplierAddressType] = useState<PartyAddressType | undefined>(undefined);
  const [supplierNameBnDraft, setSupplierNameBnDraft] = useState<string | undefined>(undefined);
  const [supplierEntityBnDraft, setSupplierEntityBnDraft] = useState<string | undefined>(undefined);
  const [supplierAddressBnDraft, setSupplierAddressBnDraft] = useState<string | undefined>(undefined);
  const [editOrigSupplier, setEditOrigSupplier] = useState<{
    name: string;
    nameBn?: string;
    entityName?: string;
    entityNameBn?: string;
    address?: string;
    addressBn?: string;
  } | null>(null);
  const [date, setDate] = useState(getDhakaToday());
  const [lines, setLines] = useState<PurchaseLineDraft[]>(() => [
    makeLine(openNewProductOnEnter || ledger.products.length === 0),
  ]);
  const [entryOpen, setEntryOpen] = useState(
    () => Boolean(openNewProductOnEnter || targetProductGroup || targetProductId)
  );
  const [outOfStockOpen, setOutOfStockOpen] = useState(true);
  const [calcPreviewOpen, setCalcPreviewOpen] = useState(true);
  const [byProductOpen, setByProductOpen] = useState(false);
  const [purchasesTableOpen, setPurchasesTableOpen] = useState(true);
  const [expectedPaymentDate, setExpectedPaymentDate] = useState('');
  const [payments, setPayments] = useState<PaymentAllocation>(() => emptyPaymentAllocation(mfsAccounts));
  const [error, setError] = useState<FormFieldError | null>(null);
  const reportError = (next: FormFieldError) => {
    setEntryOpen(true);
    setError(next);
    scrollAndFocusField(next.fieldId);
  };
  const [profileSupplierName, setProfileSupplierName] = useState<string | null>(null);
  const [showInvoiceSelector, setShowInvoiceSelector] = useState(false);
  const [previewState, setPreviewState] = useState<{
    groupKey: string;
    fallbackInvoice: ConsolidatedInvoice;
    invoiceNumber: string;
    revisionCount: number;
  } | null>(null);
  const [generatingInvoiceKey, setGeneratingInvoiceKey] = useState<string | null>(null);
  const [invoiceFeedback, setInvoiceFeedback] = useState<string>('');
  const [pendingDeletePurchase, setPendingDeletePurchase] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [pendingRemoveLineKey, setPendingRemoveLineKey] = useState<string | null>(null);
  const [banglaWarnings, setBanglaWarnings] = useState<Record<string, boolean>>({});
  const setFieldWarning = (key: string, next: boolean) => {
    setBanglaWarnings((prev) => {
      if (Boolean(prev[key]) === next) return prev;
      return { ...prev, [key]: next };
    });
  };

  // Saved suppliers & factories combined with historical sources (saved directory takes priority)
  const knownSuppliers = useMemo<SavedParty[]>(() => {
    const map = new Map<string, SavedParty>();
    for (const p of ledger.purchases) {
      const k = p.supplierName.trim().toLowerCase();
      if (!k) continue;
      const existing = map.get(k);
      if (!existing || p.date >= existing.updatedAt) {
        map.set(k, {
          id: existing?.id || `sup_${k}`,
          role: 'supplier',
          sourceType: p.supplySourceType || existing?.sourceType,
          name: p.supplierName,
          nameBn: p.supplierNameBn || existing?.nameBn,
          entityName: p.supplierEntity || existing?.entityName,
          entityNameBn: p.supplierEntityBn || existing?.entityNameBn,
          phone: p.phone || existing?.phone,
          email: p.supplierEmail || existing?.email,
          address: p.supplierAddress || existing?.address,
          addressBn: p.supplierAddressBn || existing?.addressBn,
          addressType: p.supplierAddressType || existing?.addressType,
          updatedAt: p.date,
        });
      }
    }
    for (const s of ledger.savedSuppliers || []) {
      const k = s.name.trim().toLowerCase();
      if (k) map.set(k, s);
    }
    return Array.from(map.values());
  }, [ledger.purchases, ledger.savedSuppliers]);

  const knownSupplierByKey = useMemo(() => {
    const map = new Map<string, SavedParty>();
    for (const s of knownSuppliers) {
      const k = s.name.trim().toLowerCase();
      if (k) map.set(k, s);
    }
    return map;
  }, [knownSuppliers]);

  const supplierSpellingCorpus = useMemo(() => {
    const words = new Set<string>();
    for (const s of knownSuppliers) {
      if (s.name) words.add(s.name);
      if (s.entityName) words.add(s.entityName);
      if (s.address) words.add(s.address);
    }
    return Array.from(words);
  }, [knownSuppliers]);

  const knownSourceTypeMap = useMemo(() => {
    const m = new Map<string, SupplySourceType>();
    for (const s of knownSuppliers) {
      const k = s.name.trim().toLowerCase();
      if (k && (s.sourceType === 'factory' || s.sourceType === 'vendor')) {
        m.set(k, s.sourceType);
      }
    }
    return m;
  }, [knownSuppliers]);

  const handleSupplierNameChange = (val: string) => {
    setSupplierName(val);
    const normVal = val.trim().toLowerCase();
    const match = knownSuppliers.find((s) =>
      [
        s.name,
        s.nameBn || '',
        resolveLocalizedRecordField(s.name, s.nameBn, 'en', 'person'),
        resolveLocalizedRecordField(s.name, s.nameBn, 'bn', 'person'),
      ].some((candidate) => candidate.trim().toLowerCase() === normVal)
    );
    if (match) {
      if (match.sourceType === 'factory' || match.sourceType === 'vendor') {
        setSupplySourceType(match.sourceType);
      }
      const supDomain = match.sourceType === 'factory' ? 'business' : 'person';
      setSupplierNameBnDraft(
        lang === 'en'
          ? match.nameBn
          : containsEnglishLetters(match.name)
          ? match.name
          : localizeLedgerText(resolveLocalizedRecordField(match.name, match.nameBn, 'bn', supDomain), 'en', supDomain)
      );
      setSupplierEntity(
        match.entityName || match.entityNameBn
          ? resolveLocalizedRecordField(match.entityName, match.entityNameBn, lang, 'business')
          : ''
      );
      setSupplierEntityBnDraft(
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
      setSupplierEmail(match.email || '');
      setSupplierAddress(
        match.address || match.addressBn
          ? resolveLocalizedRecordField(match.address, match.addressBn, lang, 'address')
          : ''
      );
      setSupplierAddressBnDraft(
        lang === 'en'
          ? match.addressBn
          : match.address && containsEnglishLetters(match.address)
          ? match.address
          : undefined
      );
      setSupplierAddressType(match.addressType);
    } else if (!isEditing) {
      setSupplierNameBnDraft(undefined);
    }
  };

  const consolidatedInvoices = useMemo(
    () => buildConsolidatedInvoices(ledger, 'purchase', activeBusinessId),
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
    const revInfo = onEnsureInvoiceRevision('purchase', invoice.groupKey, hash);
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
          'purchase',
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
          ? 'ইনভয়েস তৈরি করার জন্য প্রথমে একটি ক্রয় সংরক্ষণ করুন।'
          : 'Record at least one purchase first to generate an invoice.'
      );
      return;
    }
    if (consolidatedInvoices.length === 1) {
      handleOpenInvoicePreview(consolidatedInvoices[0]);
      return;
    }
    setShowInvoiceSelector(true);
  };

  const handleDownloadRowPdf = (purchaseId: string) => {
    const consolidated = findConsolidatedInvoiceForRow(
      ledger,
      'purchase',
      activeBusinessId,
      purchaseId
    );
    if (consolidated) {
      handleOpenInvoicePreview(consolidated);
    }
  };

  const handleSaveInlineInvoiceEdit = (
    invoice: ConsolidatedInvoice,
    edit: InlineInvoiceEditPayload
  ): { ok: boolean; error?: string } => {
    const rows = invoice.items
      .map((item) => ledger.purchases.find((p) => p.id === item.transactionId))
      .filter((p): p is PurchaseTransaction => Boolean(p));
    if (rows.length === 0) {
      return { ok: false, error: lang === 'bn' ? 'লেনদেন পাওয়া যায়নি।' : 'Invoice rows not found.' };
    }

    const rowIds = rows.map((r) => r.id);
    const nextDate = edit.date || invoice.date;
    const resolvedSource = invoice.supplySourceType || 'vendor';
    const nameDomain = resolvedSource === 'factory' ? 'business' : 'person';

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
          ? normalizeAndAutoCorrectProfileText(edit.party.name, nameDomain).trim()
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

    if (edit.items && onQuickEditProduct) {
      for (const patch of edit.items) {
        const origProd = ledger.products.find((p) => p.id === patch.productId);
        if (origProd) {
          const origDisplay = resolveLocalizedRecordField(
            origProd.name,
            origProd.nameBn,
            lang,
            'product'
          );
          if (patch.productName.trim() && patch.productName.trim() !== origDisplay) {
            onQuickEditProduct(origProd.id, {
              name: patch.productName.trim(),
              unit: origProd.unit,
            });
          }
        }
      }
    }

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
    let targetExpectedDate = rows.map((r) => r.expectedPaymentDate).find(Boolean);

    if (edit.payments) {
      let availBal = getClosingBalancesAsOfDate(ledgerState, nextDate);
      const targetMonth = nextDate.slice(0, 7) || ledgerState.currentMonthKey;
      for (const orig of rows) {
        if (orig.date.slice(0, 7) <= targetMonth) {
          availBal = addBackPaymentAllocation(availBal, orig.payments, otherMfsIds);
        }
      }
      const deficits = findPaymentBalanceDeficits(
        edit.payments.allocation,
        availBal,
        otherMfsIds
      );
      if (deficits.length > 0) {
        return {
          ok: false,
          error: formatDeficitSummary(deficits, mfsAccounts, lang),
        };
      }
      targetAllocation = edit.payments.allocation;
      targetExpectedDate = edit.payments.expectedDate;
    } else {
      const curAlloc = emptyPaymentAllocation(mfsAccounts);
      let existingCredit = 0;
      for (const r of rows) {
        curAlloc.cash = round2(curAlloc.cash + (r.payments.cash || 0));
        curAlloc.bank = round2(curAlloc.bank + (r.payments.bank || 0));
        curAlloc.bkash = round2(curAlloc.bkash + (r.payments.bkash || 0));
        existingCredit = round2(existingCredit + (r.payments.credit || 0));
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
      if (resolvedSource === 'factory') {
        if (immediate + existingCredit <= newGrandTotal + 0.001) {
          curAlloc.credit = existingCredit;
        } else if (immediate <= newGrandTotal + 0.001) {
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
          curAlloc.credit = 0;
        }
      } else if (immediate <= newGrandTotal + 0.001) {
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
    const updatedRows: PurchaseTransaction[] = nextRowAmounts.map((item, idx) => {
      const lp = perLinePayments[idx];
      return {
        ...item.row,
        supplierName: nextPartyName,
        ...(nextPartyNameBn ? { supplierNameBn: nextPartyNameBn } : { supplierNameBn: undefined }),
        supplierEntity: nextPartyEntity,
        ...(nextPartyEntityBn
          ? { supplierEntityBn: nextPartyEntityBn }
          : { supplierEntityBn: undefined }),
        phone: nextPartyPhone,
        supplierEmail: nextPartyEmail,
        supplierAddress: nextPartyAddress,
        ...(nextPartyAddressBn
          ? { supplierAddressBn: nextPartyAddressBn }
          : { supplierAddressBn: undefined }),
        supplierAddressType: nextPartyAddressType,
        date: nextDate,
        quantity: item.quantity,
        totalPrice: round2(item.totalPrice),
        payments: lp,
        expectedPaymentDate: lp.credit > 0 && targetExpectedDate ? targetExpectedDate : undefined,
        updatedAt: now,
      };
    });

    onSavePurchases(
      updatedRows,
      true,
      [],
      {
        name: nextPartyName,
        ...(nextPartyNameBn ? { nameBn: nextPartyNameBn } : {}),
        sourceType: resolvedSource,
        entityName: nextPartyEntity,
        ...(nextPartyEntityBn ? { entityNameBn: nextPartyEntityBn } : {}),
        phone: nextPartyPhone,
        email: nextPartyEmail,
        address: nextPartyAddress,
        ...(nextPartyAddressBn ? { addressBn: nextPartyAddressBn } : {}),
        addressType: nextPartyAddressType,
      },
      rowIds
    );

    const nextGroupKey = makeInvoiceGroupKey('purchase', activeBusinessId, nextPartyName, nextDate);
    if (previewState && nextGroupKey !== previewState.groupKey) {
      onUpdateInvoiceNumber?.(previewState.groupKey, previewState.invoiceNumber, nextGroupKey);
      setPreviewState((prev) => (prev ? { ...prev, groupKey: nextGroupKey } : prev));
    }

    return { ok: true };
  };

  const purchaseSearchItems = useMemo(
    () =>
      buildProductSearchItems(
        ledger.products,
        (id) => ledgerState.currentStockByProduct[id],
        lang
      ),
    [ledger.products, ledgerState.currentStockByProduct, lang]
  );

  const productCorpusWords = useMemo(
    () => extractVocabularyWords(ledger.products.map((p) => p.name), lang),
    [ledger.products, lang]
  );

  // Keep existing-product lines synced if products are added/deleted outside
  useEffect(() => {
    setLines((prev) =>
      prev.map((line) => {
        if (!line.isNewProduct && (!line.productId || !ledger.products.some((p) => p.id === line.productId))) {
          if (ledger.products.length > 0) {
            return { ...line, productId: ledger.products[0].id };
          }
          return { ...line, isNewProduct: true, productId: '' };
        }
        return line;
      })
    );
  }, [ledger.products]);

  // Redirected from Inventory "Add New Product" -> activate New Goods entry and focus input
  useEffect(() => {
    if (!openNewProductOnEnter) return;
    setEntryOpen(true);
    setEditingIds([]);
    setError(null);
    let targetIdx = 0;
    setLines((prev) => {
      if (
        prev.length === 1 &&
        !prev[0].newGoodName.trim() &&
        !prev[0].quantity.trim() &&
        !prev[0].totalPrice.trim()
      ) {
        targetIdx = 0;
        return [{ ...prev[0], isNewProduct: true, newGoodName: '' }];
      }
      targetIdx = prev.length;
      return [...prev, makeLine(true)];
    });
    onNewProductIntentConsumed?.();
    window.requestAnimationFrame(() => {
      const el = document.getElementById(`pur-new-good-${targetIdx}`) as HTMLInputElement | null;
      if (el) {
        el.focus();
        el.scrollIntoView({ block: 'center', behavior: 'auto' });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNewProductOnEnter]);

  // Redirected from Inventory product "+" button -> open Purchase Entry with that specific product selected
  useEffect(() => {
    if (!targetProductId) return;
    if (!ledger.products.some((p) => p.id === targetProductId)) {
      onTargetProductConsumed?.();
      return;
    }
    setEntryOpen(true);
    setEditingIds([]);
    setError(null);
    let targetIdx = 0;
    setLines((prev) => {
      if (
        prev.length === 1 &&
        !prev[0].newGoodName.trim() &&
        !prev[0].quantity.trim() &&
        !prev[0].totalPrice.trim()
      ) {
        targetIdx = 0;
        return [{ ...prev[0], isNewProduct: false, productId: targetProductId, newGoodName: '' }];
      }
      targetIdx = prev.length;
      return [...prev, { ...makeLine(false), productId: targetProductId }];
    });
    onTargetProductConsumed?.();
    window.setTimeout(() => {
      const el = document.getElementById(`pur-qty-${targetIdx}`) as HTMLInputElement | null;
      if (el) {
        el.focus();
        el.scrollIntoView({ block: 'center', behavior: 'auto' });
      }
    }, 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetProductId]);

  const editingOrigRows = useMemo(
    () =>
      editingIds
        .map((id) => ledger.purchases.find((p) => p.id === id))
        .filter((p): p is PurchaseTransaction => Boolean(p)),
    [editingIds, ledger.purchases]
  );

  const lineComputations = useMemo(() => {
    return lines.map((line) => {
      const matchedExisting =
        line.isNewProduct && line.newGoodName.trim()
          ? ledger.products.find((p) => {
              const target = line.newGoodName.trim().toLowerCase();
              return [
                p.name,
                p.nameBn || '',
                resolveLocalizedRecordField(p.name, p.nameBn, 'en', 'product'),
                resolveLocalizedRecordField(p.name, p.nameBn, 'bn', 'product'),
              ].some((candidate) => candidate.trim().toLowerCase() === target);
            })
          : undefined;
      const selectedProduct = line.isNewProduct
        ? matchedExisting || {
            id: 'preview-new',
            name: line.newGoodName.trim() || (lang === 'bn' ? 'নতুন পণ্য' : 'New Product'),
            nameBn: line.newGoodNameBn,
            unit: line.newGoodUnit.trim() || 'Piece',
            createdAt: '',
          }
        : ledger.products.find((p) => p.id === line.productId);

      const effectiveProductId = line.isNewProduct ? matchedExisting?.id || '' : line.productId;
      const qtyNum = Math.max(0, Number(line.quantity) || 0);
      const totalNum = Math.max(0, Number(line.totalPrice) || 0);

      const currentStock = effectiveProductId
        ? ledgerState.currentStockByProduct[effectiveProductId] || { quantity: 0, totalValue: 0, avgCost: 0 }
        : { quantity: 0, totalValue: 0, avgCost: 0 };

      let origQtyForProd = 0;
      let origValForProd = 0;
      for (const orig of editingOrigRows) {
        if (orig.productId === effectiveProductId) {
          origQtyForProd += orig.quantity;
          origValForProd += orig.totalPrice;
        }
      }
      const baseQty = Math.max(0, currentStock.quantity - origQtyForProd);
      const baseVal = Math.max(0, currentStock.totalValue - origValForProd);

      const unitCost = qtyNum > 0 ? totalNum / qtyNum : 0;
      const newQty = round2(baseQty + qtyNum);
      const newVal = round2(baseVal + totalNum);
      const newAvgCost = newQty > 0 ? newVal / newQty : 0;

      return {
        line,
        matchedExisting,
        selectedProduct,
        effectiveProductId,
        qtyNum,
        totalNum,
        unitCost,
        newQty,
        newVal,
        newAvgCost,
      };
    });
  }, [lines, ledger.products, ledgerState.currentStockByProduct, editingOrigRows, lang]);

  const hasBanglaWarning = useMemo(() => {
    if (lang !== 'bn') return false;
    if (
      banglaWarnings.supplierName ||
      banglaWarnings.supplierEntity ||
      banglaWarnings.phone ||
      banglaWarnings.supplierAddress ||
      banglaWarnings.payments
    ) {
      return true;
    }
    for (const comp of lineComputations) {
      const k = comp.line.key;
      if (banglaWarnings[`qty:${k}`] || banglaWarnings[`total:${k}`]) return true;
      if (comp.line.isNewProduct && !comp.matchedExisting) {
        if (banglaWarnings[`newName:${k}`] || banglaWarnings[`newUnit:${k}`]) return true;
      }
    }
    return false;
  }, [lang, banglaWarnings, lineComputations]);

  const grandTotal = useMemo(
    () => round2(lineComputations.reduce((sum, c) => sum + c.totalNum, 0)),
    [lineComputations]
  );

  const availableBalances = useMemo(() => {
    let bal = getClosingBalancesAsOfDate(ledgerState, date);
    const targetMonth = date.slice(0, 7) || ledgerState.currentMonthKey;
    for (const orig of editingOrigRows) {
      if (orig.date.slice(0, 7) <= targetMonth) {
        bal = addBackPaymentAllocation(bal, orig.payments, otherMfsIds);
      }
    }
    return bal;
  }, [ledgerState, date, editingOrigRows, otherMfsIds]);

  const resetForm = () => {
    setEditingIds([]);
    setSupplySourceType('vendor');
    setSupplierName('');
    setSupplierEntity('');
    setPhone('');
    setSupplierEmail('');
    setSupplierAddress('');
    setSupplierAddressType(undefined);
    setSupplierNameBnDraft(undefined);
    setSupplierEntityBnDraft(undefined);
    setSupplierAddressBnDraft(undefined);
    setEditOrigSupplier(null);
    setDate(getDhakaToday());
    setLines([makeLine(ledger.products.length === 0)]);
    setExpectedPaymentDate('');
    setPayments(emptyPaymentAllocation(mfsAccounts));
    setBanglaWarnings({});
    setError(null);
    setEntryOpen(false);
    onClearTargetProductGroup?.();
  };

  const handleEdit = (p: PurchaseTransaction) => {
    setEntryOpen(true);
    const resolvedSource =
      p.supplySourceType ||
      knownSourceTypeMap.get(p.supplierName.trim().toLowerCase()) ||
      'vendor';
    const knownMatch = knownSupplierByKey.get(p.supplierName.trim().toLowerCase());
    const knownNameBn = p.supplierNameBn || knownMatch?.nameBn;
    const knownEntityBn = p.supplierEntityBn || knownMatch?.entityNameBn;
    const knownAddressBn = p.supplierAddressBn || knownMatch?.addressBn;
    const nameDomain = resolvedSource === 'factory' ? 'business' : 'person';

    setEditingIds([p.id]);
    setEditOrigSupplier({
      name: p.supplierName,
      nameBn: knownNameBn,
      entityName: p.supplierEntity,
      entityNameBn: knownEntityBn,
      address: p.supplierAddress,
      addressBn: knownAddressBn,
    });
    setSupplierNameBnDraft(
      lang === 'en'
        ? knownNameBn
        : containsEnglishLetters(p.supplierName)
        ? p.supplierName
        : undefined
    );
    setSupplierEntityBnDraft(
      lang === 'en'
        ? knownEntityBn
        : p.supplierEntity && containsEnglishLetters(p.supplierEntity)
        ? p.supplierEntity
        : undefined
    );
    setSupplierAddressBnDraft(
      lang === 'en'
        ? knownAddressBn
        : p.supplierAddress && containsEnglishLetters(p.supplierAddress)
        ? p.supplierAddress
        : undefined
    );
    setSupplySourceType(resolvedSource);
    setSupplierName(resolveLocalizedRecordField(p.supplierName, knownNameBn, lang, nameDomain));
    setSupplierEntity(
      p.supplierEntity || knownEntityBn
        ? resolveLocalizedRecordField(p.supplierEntity, knownEntityBn, lang, 'business')
        : ''
    );
    setPhone(
      p.phone
        ? lang === 'bn'
          ? toBanglaDigits(p.phone)
          : toAsciiDigits(p.phone)
        : ''
    );
    setSupplierEmail(p.supplierEmail || '');
    setSupplierAddress(
      p.supplierAddress || knownAddressBn
        ? resolveLocalizedRecordField(p.supplierAddress, knownAddressBn, lang, 'address')
        : ''
    );
    setSupplierAddressType(p.supplierAddressType);
    setDate(p.date);
    setLines([
      {
        key: p.id,
        isNewProduct: false,
        productId: p.productId,
        newGoodName: '',
        newGoodUnit: 'Piece',
        quantity: String(p.quantity),
        totalPrice: String(p.totalPrice),
      },
    ]);
    setExpectedPaymentDate(p.expectedPaymentDate || '');
    setPayments({
      ...emptyPaymentAllocation(mfsAccounts),
      ...p.payments,
      otherMfs: { ...p.payments.otherMfs },
    });
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEditOrder = (invoice: ConsolidatedInvoice) => {
    const rows = invoice.items
      .map((item) => ledger.purchases.find((p) => p.id === item.transactionId))
      .filter((p): p is PurchaseTransaction => Boolean(p));
    if (rows.length === 0) return;
    setEntryOpen(true);

    const resolvedSource =
      invoice.supplySourceType ||
      rows[0].supplySourceType ||
      knownSourceTypeMap.get(invoice.partyName.trim().toLowerCase()) ||
      'vendor';
    const knownMatch = knownSupplierByKey.get(invoice.partyName.trim().toLowerCase());
    const knownNameBn = invoice.partyNameBn || knownMatch?.nameBn;
    const knownEntityBn = invoice.partyEntityBn || knownMatch?.entityNameBn;
    const knownAddressBn = invoice.partyAddressBn || knownMatch?.addressBn;
    const nameDomain = resolvedSource === 'factory' ? 'business' : 'person';

    setEditingIds(rows.map((r) => r.id));
    setEditOrigSupplier({
      name: invoice.partyName,
      nameBn: knownNameBn,
      entityName: invoice.partyEntity,
      entityNameBn: knownEntityBn,
      address: invoice.partyAddress,
      addressBn: knownAddressBn,
    });
    setSupplierNameBnDraft(
      lang === 'en'
        ? knownNameBn
        : containsEnglishLetters(invoice.partyName)
        ? invoice.partyName
        : undefined
    );
    setSupplierEntityBnDraft(
      lang === 'en'
        ? knownEntityBn
        : invoice.partyEntity && containsEnglishLetters(invoice.partyEntity)
        ? invoice.partyEntity
        : undefined
    );
    setSupplierAddressBnDraft(
      lang === 'en'
        ? knownAddressBn
        : invoice.partyAddress && containsEnglishLetters(invoice.partyAddress)
        ? invoice.partyAddress
        : undefined
    );
    setSupplySourceType(resolvedSource);
    setSupplierName(resolveLocalizedRecordField(invoice.partyName, knownNameBn, lang, nameDomain));
    setSupplierEntity(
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
    setSupplierEmail(invoice.partyEmail || '');
    setSupplierAddress(
      invoice.partyAddress || knownAddressBn
        ? resolveLocalizedRecordField(invoice.partyAddress, knownAddressBn, lang, 'address')
        : ''
    );
    setSupplierAddressType(invoice.partyAddressType);
    setDate(invoice.date);
    setLines(
      rows.map((r) => ({
        key: r.id,
        isNewProduct: false,
        productId: r.productId,
        newGoodName: '',
        newGoodUnit: 'Piece',
        quantity: String(r.quantity),
        totalPrice: String(r.totalPrice),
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
    const dueDate = rows.map((r) => r.expectedPaymentDate).find((d) => Boolean(d)) || '';
    setExpectedPaymentDate(dueDate);
    setPreviewState(null);
    setBanglaWarnings({});
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const updateLine = (key: string, patch: Partial<PurchaseLineDraft>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    if (patch.isNewProduct === false) {
      setBanglaWarnings((prev) => {
        if (!prev[`newName:${key}`] && !prev[`newUnit:${key}`]) return prev;
        const next = { ...prev };
        delete next[`newName:${key}`];
        delete next[`newUnit:${key}`];
        return next;
      });
    }
  };

  const handleAddProductLine = () => {
    setLines((prev) => [...prev, makeLine(ledger.products.length === 0)]);
  };

  const commitRemoveLine = (key: string) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));
    setBanglaWarnings((prev) => {
      const next = { ...prev };
      delete next[`newName:${key}`];
      delete next[`newUnit:${key}`];
      delete next[`qty:${key}`];
      delete next[`total:${key}`];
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
      if (banglaWarnings.supplierName || (supplierName && !isStrictBanglaTextValid(supplierName))) {
        reportError({
          fieldId: 'pur-supplier',
          message: BANGLA_ONLY_WARNING,
          suggestion: 'সরবরাহকারীর নাম বাংলায় লিখুন (যেমন: আব্দুল করিম)।',
        });
        return;
      }
      if (banglaWarnings.supplierEntity || (supplierEntity && !isStrictBanglaTextValid(supplierEntity))) {
        reportError({
          fieldId: 'pur-entity',
          message: BANGLA_ONLY_WARNING,
          suggestion: 'সরবরাহকারীর প্রতিষ্ঠানের নাম বাংলায় লিখুন।',
        });
        return;
      }
      if (banglaWarnings.phone || containsEnglishLetters(phone)) {
        reportError({
          fieldId: 'pur-phone',
          message: BANGLA_ONLY_WARNING,
          suggestion: 'ফোন নম্বরে শুধুমাত্র বাংলা সংখ্যা (০-৯) ব্যবহার করুন।',
        });
        return;
      }
      if (banglaWarnings.supplierAddress || (supplierAddress && !isStrictBanglaTextValid(supplierAddress))) {
        reportError({
          fieldId: 'pur-address',
          message: BANGLA_ONLY_WARNING,
          suggestion: 'সরবরাহকারীর ঠিকানা বাংলায় লিখুন।',
        });
        return;
      }
      for (let i = 0; i < lineComputations.length; i++) {
        const comp = lineComputations[i];
        const l = comp.line;
        if (l.isNewProduct && !comp.matchedExisting) {
          if (banglaWarnings[`newName:${l.key}`] || (l.newGoodName && !isStrictBanglaTextValid(l.newGoodName))) {
            reportError({
              fieldId: `pur-new-good-${i}`,
              message: BANGLA_ONLY_WARNING,
              suggestion: 'নতুন পণ্যের নাম বাংলায় লিখুন।',
            });
            return;
          }
          if (
            banglaWarnings[`newUnit:${l.key}`] ||
            (l.newGoodUnit && !isPresetUnit(l.newGoodUnit) && !isStrictBanglaTextValid(l.newGoodUnit))
          ) {
            reportError({
              fieldId: `pur-new-unit-${i}`,
              message: BANGLA_ONLY_WARNING,
              suggestion: 'তালিকা থেকে একক নির্বাচন করুন অথবা বাংলায় লিখুন।',
            });
            return;
          }
        }
        if (banglaWarnings[`qty:${l.key}`]) {
          reportError({
            fieldId: `pur-qty-${i}`,
            message: BANGLA_ONLY_WARNING,
            suggestion: 'পরিমাণে শুধুমাত্র বাংলা সংখ্যা (০-৯) লিখুন।',
          });
          return;
        }
        if (banglaWarnings[`total:${l.key}`]) {
          reportError({
            fieldId: `pur-total-${i}`,
            message: BANGLA_ONLY_WARNING,
            suggestion: 'মোট ক্রয় মূল্যে শুধুমাত্র বাংলা সংখ্যা (০-৯) লিখুন।',
          });
          return;
        }
      }
      if (banglaWarnings.payments) {
        reportError({
          fieldId: 'pur-payments-section',
          message: BANGLA_ONLY_WARNING,
          suggestion: 'পেমেন্ট বিভাজনের ঘরে বাংলা সংখ্যা (০-৯) লিখুন।',
        });
        return;
      }
    }

    if (!supplierName.trim()) {
      reportError({
        fieldId: 'pur-supplier',
        message: lang === 'bn' ? 'সরবরাহকারীর নাম আবশ্যক।' : 'Supplier Name is required.',
        suggestion:
          lang === 'bn'
            ? 'সরবরাহকারীর নাম লিখুন বা তালিকা থেকে বেছে নিন।'
            : 'Enter the supplier name or choose a saved supplier.',
      });
      return;
    }

    if (!date) {
      reportError({
        fieldId: 'pur-date',
        message: lang === 'bn' ? 'তারিখ আবশ্যক।' : 'Purchase Date is required.',
        suggestion:
          lang === 'bn'
            ? 'ক্যালেন্ডার থেকে ক্রয়ের তারিখ নির্বাচন করুন।'
            : 'Pick the purchase date using the calendar icon or dd/mm/yyyy format.',
      });
      return;
    }

    if (supplierEmail.trim() && !isValidFlexibleEmail(supplierEmail)) {
      reportError({
        fieldId: 'pur-email',
        message:
          lang === 'bn' ? 'সরবরাহকারীর ইমেইল ঠিকানা সঠিক নয়।' : 'Supplier email format is invalid.',
        suggestion:
          lang === 'bn'
            ? 'সঠিক ইমেইল লিখুন (যেমন: name@example.com) অথবা ঘরটি খালি রাখুন।'
            : 'Enter a valid email like supplier@example.com or leave it blank.',
      });
      return;
    }

    const newlyCreatedProducts: Product[] = [];
    const resolvedProductIds: string[] = [];

    for (let i = 0; i < lineComputations.length; i++) {
      const comp = lineComputations[i];
      const { line, matchedExisting, qtyNum, totalNum } = comp;
      let resolvedId = line.productId;

      if (line.isNewProduct) {
        const trimmedName = normalizeBanglaNFC(line.newGoodName).trim();
        const trimmedUnit = normalizeBanglaNFC(line.newGoodUnit).trim();
        if (!trimmedName) {
          reportError({
            fieldId: `pur-new-good-${i}`,
            message:
              lang === 'bn'
                ? `পণ্য #${formatNumber(i + 1, lang)}: নতুন পণ্যের নাম লিখুন।`
                : `Item #${i + 1}: Please enter the new goods name.`,
            suggestion:
              lang === 'bn'
                ? 'নতুন পণ্যের নাম লিখুন অথবা "বিদ্যমান পণ্য" ট্যাব থেকে বাছুন।'
                : 'Type the new product name or switch to "Existing Goods".',
          });
          return;
        }
        if (!trimmedUnit) {
          reportError({
            fieldId: `pur-new-unit-${i}`,
            message:
              lang === 'bn'
                ? `পণ্য #${formatNumber(i + 1, lang)}: একক লিখুন।`
                : `Item #${i + 1}: Please select or enter a unit.`,
            suggestion:
              lang === 'bn'
                ? 'একক তালিকা থেকে পিস, কেজি বা কাস্টম একক লিখুন।'
                : 'Choose a preset unit (e.g. Piece, KG) or enter a custom unit.',
          });
          return;
        }
        const alreadyCreatedInBatch = newlyCreatedProducts.find(
          (np) => np.name.trim().toLowerCase() === trimmedName.toLowerCase()
        );
        if (matchedExisting) {
          resolvedId = matchedExisting.id;
        } else if (alreadyCreatedInBatch) {
          resolvedId = alreadyCreatedInBatch.id;
        } else {
          const naturalGroup = classifyProductGroup({ name: trimmedName });
          const assignedGroupKey =
            targetProductGroup &&
            i === 0 &&
            (targetProductGroup.isCustom || !naturalGroup || naturalGroup.key !== targetProductGroup.key)
              ? targetProductGroup.key
              : undefined;
          const lockedProdNameEn =
            lang === 'en'
              ? trimmedName
              : line.newGoodNameBn?.trim()
              ? normalizeAndAutoCorrectProfileText(line.newGoodNameBn.trim(), 'product').trim()
              : localizeLedgerText(trimmedName, 'en', 'product');
          const lockedProdNameBn =
            lang === 'en'
              ? line.newGoodNameBn?.trim()
                ? normalizeBanglaNFC(line.newGoodNameBn.trim())
                : localizeLedgerText(trimmedName, 'bn', 'product')
              : trimmedName;
          if (
            containsEnglishLetters(lockedProdNameEn) &&
            containsBanglaChars(lockedProdNameBn)
          ) {
            registerBilingualPair(lockedProdNameEn, lockedProdNameBn);
          }
          const newProd: Product = {
            id: `prod_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
            name: lockedProdNameEn,
            ...(lockedProdNameBn ? { nameBn: lockedProdNameBn } : {}),
            unit: trimmedUnit,
            ...(assignedGroupKey ? { groupKey: assignedGroupKey } : {}),
            createdAt: new Date().toISOString(),
          };
          newlyCreatedProducts.push(newProd);
          resolvedId = newProd.id;
        }
      } else if (!resolvedId || !ledger.products.some((p) => p.id === resolvedId)) {
        reportError({
          fieldId: `pur-product-${i}`,
          message:
            lang === 'bn'
              ? `পণ্য #${formatNumber(i + 1, lang)}: একটি পণ্য নির্বাচন করুন অথবা নতুন পণ্য লিখুন।`
              : `Item #${i + 1}: Please select a product or add a new one.`,
          suggestion:
            lang === 'bn'
              ? 'সার্চ বক্স থেকে পণ্য নির্বাচন করুন বা "+ নতুন পণ্য যোগ করুন" বাটনে ক্লিক করুন।'
              : 'Pick a product from the search dropdown or click "+ Add New Goods...".',
        });
        return;
      }

      if (qtyNum <= 0) {
        reportError({
          fieldId: `pur-qty-${i}`,
          message:
            lang === 'bn'
              ? `পণ্য #${formatNumber(i + 1, lang)}: পরিমাণ ০-এর বেশি হতে হবে।`
              : `Item #${i + 1}: Quantity must be greater than zero.`,
          suggestion:
            lang === 'bn'
              ? 'ক্রয়ের পরিমাণ ১ বা তার বেশি লিখুন।'
              : 'Enter a quantity greater than 0.',
        });
        return;
      }
      if (totalNum <= 0) {
        reportError({
          fieldId: `pur-total-${i}`,
          message:
            lang === 'bn'
              ? `পণ্য #${formatNumber(i + 1, lang)}: মোট ক্রয় মূল্য ০-এর বেশি হতে হবে।`
              : `Item #${i + 1}: Total Purchase Price must be greater than zero.`,
          suggestion:
            lang === 'bn'
              ? 'এই পণ্যের মোট ক্রয় মূল্য লিখুন।'
              : 'Enter the total purchase price for this item.',
        });
        return;
      }
      resolvedProductIds.push(resolvedId);
    }

    const deficits = findPaymentBalanceDeficits(payments, availableBalances, otherMfsIds);
    if (deficits.length > 0) {
      reportError({
        fieldId: 'pur-payments-section',
        message: formatDeficitSummary(deficits, mfsAccounts, lang),
        suggestion:
          lang === 'bn'
            ? 'উপলব্ধ ব্যালেন্সের মধ্যে পেমেন্ট সমন্বয় করুন অথবা বাকি অংশ "বকেয়া"-তে দিন।'
            : 'Lower cash/bank/MFS payment to match available balance or click "Put Balance in Payable".',
      });
      return;
    }

    const allocated = sumPaymentAllocation(payments, otherMfsIds);
    if (supplySourceType === 'factory') {
      if (allocated > grandTotal + 0.01) {
        reportError({
          fieldId: 'pur-payments-section',
          message:
            lang === 'bn'
              ? 'পরিশোধিত ও বকেয়ার যোগফল পণ্যের মোট মূল্যের বেশি হতে পারবে না।'
              : 'Payment and payable total cannot exceed the total goods price.',
          suggestion:
            lang === 'bn'
              ? 'পেমেন্ট বা বকেয়ার পরিমাণ কমিয়ে পণ্যের মূল্যের মধ্যে রাখুন অথবা শূন্য (০) রাখুন।'
              : 'Reduce payment/payable to fit within total goods price, or leave at 0 (optional for factory).',
        });
        return;
      }
    } else if (Math.abs(allocated - grandTotal) > 0.01) {
      reportError({
        fieldId: 'pur-payments-section',
        message: t('allocationMismatch', lang),
        suggestion:
          lang === 'bn'
            ? '"সম্পূর্ণ নগদ" অথবা "সম্পূর্ণ বাকি" বাটনে ক্লিক করে মোট মূল্য বিভাজন করুন।'
            : 'Click "All Cash" or "All Payable" (or adjust amounts) so Allocated Total matches the total bill.',
      });
      return;
    }

    const now = new Date().toISOString();
    const perLinePayments = allocateInvoicePayments(
      lineComputations.map((c) => ({ totalPrice: c.totalNum })),
      payments,
      otherMfsIds
    );
    const existingGroupId = editingOrigRows.find((r) => r.invoiceGroupId)?.invoiceGroupId;
    const groupId =
      existingGroupId || (lineComputations.length > 1 ? `inv_p_${Date.now()}` : undefined);

    const nameDomain = supplySourceType === 'factory' ? 'business' : 'person';
    const rawSupplierName =
      lang === 'en'
        ? normalizeAndAutoCorrectProfileText(supplierName, nameDomain).trim()
        : normalizeBanglaNFC(supplierName).trim();
    const rawSupplierEntity =
      lang === 'en'
        ? normalizeAndAutoCorrectProfileText(supplierEntity, 'business').trim()
        : normalizeBanglaNFC(supplierEntity).trim();
    const rawSupplierAddress =
      lang === 'en'
        ? normalizeAndAutoCorrectProfileText(supplierAddress, 'address').trim()
        : normalizeBanglaNFC(supplierAddress).trim();

    let cleanSupplierName = rawSupplierName;
    let cleanSupplierNameBn: string | undefined;
    let cleanSupplierEntity: string | undefined = rawSupplierEntity || undefined;
    let cleanSupplierEntityBn: string | undefined;
    let cleanSupplierAddress: string | undefined = rawSupplierAddress || undefined;
    let cleanSupplierAddressBn: string | undefined;

    if (isEditing && editOrigSupplier) {
      if (lang === 'bn') {
        cleanSupplierName = supplierNameBnDraft?.trim()
          ? normalizeAndAutoCorrectProfileText(supplierNameBnDraft.trim(), nameDomain).trim()
          : editOrigSupplier.name && containsEnglishLetters(editOrigSupplier.name)
          ? editOrigSupplier.name
          : localizeLedgerText(rawSupplierName, 'en', nameDomain);
        cleanSupplierNameBn = rawSupplierName;
        if (containsEnglishLetters(cleanSupplierName) && containsBanglaChars(cleanSupplierNameBn)) {
          registerBilingualPair(cleanSupplierName, cleanSupplierNameBn);
        }
        if (rawSupplierEntity) {
          cleanSupplierEntity = supplierEntityBnDraft?.trim()
            ? normalizeAndAutoCorrectProfileText(supplierEntityBnDraft.trim(), 'business').trim()
            : editOrigSupplier.entityName && containsEnglishLetters(editOrigSupplier.entityName)
            ? editOrigSupplier.entityName
            : localizeLedgerText(rawSupplierEntity, 'en', 'business');
          cleanSupplierEntityBn = rawSupplierEntity;
          if (containsEnglishLetters(cleanSupplierEntity) && containsBanglaChars(cleanSupplierEntityBn)) {
            registerBilingualPair(cleanSupplierEntity, cleanSupplierEntityBn);
          }
        } else {
          cleanSupplierEntity = undefined;
          cleanSupplierEntityBn = undefined;
        }
        if (rawSupplierAddress) {
          cleanSupplierAddress = supplierAddressBnDraft?.trim()
            ? normalizeAndAutoCorrectProfileText(supplierAddressBnDraft.trim(), 'address').trim()
            : editOrigSupplier.address && containsEnglishLetters(editOrigSupplier.address)
            ? editOrigSupplier.address
            : localizeLedgerText(rawSupplierAddress, 'en', 'address');
          cleanSupplierAddressBn = rawSupplierAddress;
          if (containsEnglishLetters(cleanSupplierAddress) && containsBanglaChars(cleanSupplierAddressBn)) {
            registerBilingualPair(cleanSupplierAddress, cleanSupplierAddressBn);
          }
        } else {
          cleanSupplierAddress = undefined;
          cleanSupplierAddressBn = undefined;
        }
      } else {
        cleanSupplierName = rawSupplierName;
        cleanSupplierNameBn = supplierNameBnDraft?.trim()
          ? normalizeBanglaNFC(supplierNameBnDraft.trim())
          : editOrigSupplier.nameBn || localizeLedgerText(rawSupplierName, 'bn', nameDomain);
        if (cleanSupplierNameBn && containsEnglishLetters(cleanSupplierName)) {
          registerBilingualPair(cleanSupplierName, cleanSupplierNameBn);
        }
        cleanSupplierEntity = rawSupplierEntity || undefined;
        cleanSupplierEntityBn = cleanSupplierEntity
          ? supplierEntityBnDraft?.trim()
            ? normalizeBanglaNFC(supplierEntityBnDraft.trim())
            : editOrigSupplier.entityNameBn || localizeLedgerText(cleanSupplierEntity, 'bn', 'business')
          : undefined;
        if (cleanSupplierEntity && cleanSupplierEntityBn && containsEnglishLetters(cleanSupplierEntity)) {
          registerBilingualPair(cleanSupplierEntity, cleanSupplierEntityBn);
        }
        cleanSupplierAddress = rawSupplierAddress || undefined;
        cleanSupplierAddressBn = cleanSupplierAddress
          ? supplierAddressBnDraft?.trim()
            ? normalizeBanglaNFC(supplierAddressBnDraft.trim())
            : editOrigSupplier.addressBn || localizeLedgerText(cleanSupplierAddress, 'bn', 'address')
          : undefined;
        if (cleanSupplierAddress && cleanSupplierAddressBn && containsEnglishLetters(cleanSupplierAddress)) {
          registerBilingualPair(cleanSupplierAddress, cleanSupplierAddressBn);
        }
      }
    } else if (lang === 'en') {
      cleanSupplierName = rawSupplierName;
      cleanSupplierNameBn = supplierNameBnDraft?.trim()
        ? normalizeBanglaNFC(supplierNameBnDraft.trim())
        : localizeLedgerText(rawSupplierName, 'bn', nameDomain);
      if (containsEnglishLetters(rawSupplierName) && containsBanglaChars(cleanSupplierNameBn)) {
        registerBilingualPair(rawSupplierName, cleanSupplierNameBn);
      }
      if (rawSupplierEntity) {
        cleanSupplierEntityBn = supplierEntityBnDraft?.trim()
          ? normalizeBanglaNFC(supplierEntityBnDraft.trim())
          : localizeLedgerText(rawSupplierEntity, 'bn', 'business');
        if (containsEnglishLetters(rawSupplierEntity) && containsBanglaChars(cleanSupplierEntityBn)) {
          registerBilingualPair(rawSupplierEntity, cleanSupplierEntityBn);
        }
      }
      if (rawSupplierAddress) {
        cleanSupplierAddressBn = supplierAddressBnDraft?.trim()
          ? normalizeBanglaNFC(supplierAddressBnDraft.trim())
          : localizeLedgerText(rawSupplierAddress, 'bn', 'address');
        if (containsEnglishLetters(rawSupplierAddress) && containsBanglaChars(cleanSupplierAddressBn)) {
          registerBilingualPair(rawSupplierAddress, cleanSupplierAddressBn);
        }
      }
    } else {
      cleanSupplierNameBn = rawSupplierName;
      cleanSupplierName = supplierNameBnDraft?.trim()
        ? normalizeAndAutoCorrectProfileText(supplierNameBnDraft.trim(), nameDomain).trim()
        : localizeLedgerText(rawSupplierName, 'en', nameDomain);
      if (containsEnglishLetters(cleanSupplierName) && containsBanglaChars(cleanSupplierNameBn)) {
        registerBilingualPair(cleanSupplierName, cleanSupplierNameBn);
      }
      if (rawSupplierEntity) {
        cleanSupplierEntityBn = rawSupplierEntity;
        cleanSupplierEntity = supplierEntityBnDraft?.trim()
          ? normalizeAndAutoCorrectProfileText(supplierEntityBnDraft.trim(), 'business').trim()
          : localizeLedgerText(rawSupplierEntity, 'en', 'business');
        if (containsEnglishLetters(cleanSupplierEntity) && containsBanglaChars(cleanSupplierEntityBn)) {
          registerBilingualPair(cleanSupplierEntity, cleanSupplierEntityBn);
        }
      }
      if (rawSupplierAddress) {
        cleanSupplierAddressBn = rawSupplierAddress;
        cleanSupplierAddress = supplierAddressBnDraft?.trim()
          ? normalizeAndAutoCorrectProfileText(supplierAddressBnDraft.trim(), 'address').trim()
          : localizeLedgerText(rawSupplierAddress, 'en', 'address');
        if (containsEnglishLetters(cleanSupplierAddress) && containsBanglaChars(cleanSupplierAddressBn)) {
          registerBilingualPair(cleanSupplierAddress, cleanSupplierAddressBn);
        }
      }
    }

    const records: PurchaseTransaction[] = lineComputations.map((c, idx) => {
      const lp = perLinePayments[idx];
      const reusedId =
        idx < editingIds.length
          ? editingIds[idx]
          : `pur_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      const matchedOrig = ledger.purchases.find((p) => p.id === reusedId);
      return {
        id: reusedId,
        invoiceGroupId: groupId,
        supplierName: cleanSupplierName,
        ...(cleanSupplierNameBn ? { supplierNameBn: cleanSupplierNameBn } : {}),
        supplierEntity: cleanSupplierEntity,
        ...(cleanSupplierEntityBn ? { supplierEntityBn: cleanSupplierEntityBn } : {}),
        supplySourceType,
        phone: phone.trim() || undefined,
        supplierEmail: supplierEmail.trim() || undefined,
        supplierAddress: cleanSupplierAddress,
        ...(cleanSupplierAddressBn ? { supplierAddressBn: cleanSupplierAddressBn } : {}),
        supplierAddressType: rawSupplierAddress ? supplierAddressType : undefined,
        date,
        productId: resolvedProductIds[idx],
        quantity: c.qtyNum,
        totalPrice: round2(c.totalNum),
        payments: lp,
        expectedPaymentDate: lp.credit > 0 && expectedPaymentDate ? expectedPaymentDate : undefined,
        createdAt: matchedOrig?.createdAt || editingOrigRows[0]?.createdAt || now,
        updatedAt: now,
      };
    });

    onSavePurchases(
      records,
      isEditing,
      newlyCreatedProducts,
      {
        name: cleanSupplierName,
        ...(cleanSupplierNameBn ? { nameBn: cleanSupplierNameBn } : {}),
        sourceType: supplySourceType,
        entityName: cleanSupplierEntity,
        ...(cleanSupplierEntityBn ? { entityNameBn: cleanSupplierEntityBn } : {}),
        phone: phone.trim() || undefined,
        email: supplierEmail.trim() || undefined,
        address: cleanSupplierAddress,
        ...(cleanSupplierAddressBn ? { addressBn: cleanSupplierAddressBn } : {}),
        addressType: rawSupplierAddress ? supplierAddressType : undefined,
      },
      isEditing ? editingIds : undefined
    );
    resetForm();
  };

  const monthSnap = ledgerState.months[selectedMonth];
  const monthPurchases = monthSnap?.purchases || [];
  const primaryComp = lineComputations[0];
  const summaryProd =
    ledger.products.find((p) => p.id === primaryComp?.effectiveProductId) || ledger.products[0];
  const summaryStock = summaryProd ? ledgerState.currentStockByProduct[summaryProd.id] : undefined;

  const tableTotals = useMemo(() => {
    return monthPurchases.reduce(
      (acc, p) => ({
        qty: round2(acc.qty + p.quantity),
        total: round2(acc.total + p.totalPrice),
        credit: round2(acc.credit + (p.payments.credit || 0)),
      }),
      { qty: 0, total: 0, credit: 0 }
    );
  }, [monthPurchases]);

  const [localDismissedIds, setLocalDismissedIds] = useState<string[]>([]);

  const outOfStockProducts = useMemo(
    () =>
      getOutOfStockProducts(ledger, ledgerState, [
        ...(ledger.profile.dismissedOutOfStockIds || []),
        ...localDismissedIds,
      ]),
    [ledger, ledgerState, localDismissedIds]
  );

  const handleDismissOutOfStock = (productId: string) => {
    if (onDismissOutOfStockReminder) {
      onDismissOutOfStockReminder(productId);
    } else {
      setLocalDismissedIds((prev) => (prev.includes(productId) ? prev : [...prev, productId]));
    }
  };

  const handleSelectOutOfStockForPurchase = (productId: string) => {
    setEntryOpen(true);
    setLines((prev) => {
      if (prev.length === 0) {
        return [{ ...makeLine(false), productId }];
      }
      return prev.map((l, idx) =>
        idx === 0 ? { ...l, isNewProduct: false, productId } : l
      );
    });
    window.setTimeout(() => {
      document.getElementById('pur-qty-0')?.focus();
    }, 50);
  };

  return (
    <div className="space-y-6">
      {outOfStockProducts.length > 0 && (
        <div
          role="region"
          aria-label={lang === 'bn' ? 'স্টক শেষ রিমাইন্ডার' : 'Out of stock restock reminder'}
          data-testid="purchase-out-of-stock-reminder"
          className="rounded-2xl border border-amber-300 bg-amber-50/90 px-4 py-3.5 text-amber-950 space-y-2.5"
        >
          <button
            type="button"
            data-testid="purchase-outofstock-collapse-toggle"
            aria-expanded={outOfStockOpen}
            onClick={() => setOutOfStockOpen((v) => !v)}
            className="w-full flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                {lang === 'bn'
                  ? `স্টক শেষ রিমাইন্ডার (${formatNumber(outOfStockProducts.length, lang)}টি পণ্যের মজুদ ০)`
                  : `Out of Stock Reminder (${outOfStockProducts.length} item${outOfStockProducts.length === 1 ? '' : 's'} at 0 units)`}
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-800">
              <span>
                {lang === 'bn'
                  ? 'ক্রয় করতে পণ্যে ক্লিক করুন বা সরাতে × চাপুন'
                  : 'Click an item to restock or × to dismiss'}
              </span>
              {outOfStockOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </button>
          {outOfStockOpen && (
            <div className="flex flex-wrap gap-2 pt-1">
              {outOfStockProducts.map((p) => (
                <div
                  key={p.id}
                  data-testid={`out-of-stock-chip-${p.id}`}
                  className="inline-flex items-stretch rounded-lg border border-amber-300 bg-white overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectOutOfStockForPurchase(p.id)}
                    className="min-h-[36px] px-3 py-1.5 hover:bg-amber-100/70 text-xs font-semibold text-amber-950 inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <span>{resolveLocalizedRecordField(p.name, p.nameBn, lang, 'product')}</span>
                    <span className="font-mono-num text-[11px] text-red-700 font-bold">
                      {formatNumber(0, lang)} {getUnitDisplayLabel(p.unit, lang)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissOutOfStock(p.id)}
                    aria-label={
                      lang === 'bn'
                        ? `${resolveLocalizedRecordField(p.name, p.nameBn, 'bn', 'product')} রিমাইন্ডার সরান`
                        : `Dismiss ${resolveLocalizedRecordField(p.name, p.nameBn, 'en', 'product')} out of stock reminder`
                    }
                    title={lang === 'bn' ? 'রিমাইন্ডার সরান' : 'Dismiss reminder'}
                    className="min-w-[34px] min-h-[36px] px-2 border-l border-amber-200 text-amber-700 hover:bg-red-50 hover:text-red-700 inline-flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {!entryOpen ? (
        <div className="aez-card-decorated rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
          <CardBrushAccents corners="tr" tone="subtle" />
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              data-testid="purchases-entry-collapse-toggle"
              aria-expanded={entryOpen}
              onClick={() => setEntryOpen(true)}
              className="aez-btn-brush min-h-[46px] px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{t('createPurchaseEntry', lang)}</span>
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
        <form
          onSubmit={handleSubmit}
          noValidate
          className="aez-card-decorated xl:col-span-8 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5"
        >
          <CardBrushAccents corners="tr" tone="subtle" />
          <div className="relative z-10 flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-hairline)]">
            <button
              type="button"
              data-testid="purchases-entry-collapse-toggle"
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
                    ? lang === 'bn' ? 'ক্রয় সম্পাদনা' : 'Edit Purchase'
                    : t('createPurchaseEntry', lang)}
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

          {/* Supply Source Selector: Customer/Vendor Purchase vs Supplied from Factory */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 p-3 space-y-2">
            <span className="block text-xs font-semibold text-[var(--text-secondary)]">
              {lang === 'bn' ? 'সরবরাহের উৎস নির্বাচন করুন' : 'Supply Source Type'}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="purchase-source-vendor"
                onClick={() => setSupplySourceType('vendor')}
                className={`min-h-[40px] px-3 rounded-lg border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  supplySourceType === 'vendor'
                    ? 'bg-[var(--accent)] text-white border-[var(--accent)] aez-gradient-active shadow-xs'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Store className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'bn' ? 'ক্রেতা / ভেন্ডর থেকে ক্রয়' : 'Customer / Vendor Purchase'}
                </span>
              </button>
              <button
                type="button"
                data-testid="purchase-source-factory"
                onClick={() => setSupplySourceType('factory')}
                className={`min-h-[40px] px-3 rounded-lg border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  supplySourceType === 'factory'
                    ? 'bg-purple-700 text-white border-purple-700 shadow-xs'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Factory className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'bn' ? 'কারখানা থেকে সরবরাহ' : 'Supplied from Factory'}
                </span>
              </button>
            </div>
            {supplySourceType === 'factory' && (
              <p
                data-testid="factory-cost-mandatory-note"
                className="text-[11px] font-medium text-purple-900 bg-purple-50 border border-purple-200 rounded-lg px-3 py-1.5"
              >
                {lang === 'bn'
                  ? 'প্রতিটি পণ্যের খরচ (মূল্য) অবশ্যই লিখতে হবে এবং এটি সাধারণ ক্রয়ের মতো মজুদে হিসাব হবে; পেমেন্ট বা বকেয়া ঐচ্ছিক।'
                  : 'Each product cost is mandatory and counts in Inventory & average cost like a normal purchase; payment or payables are optional.'}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pur-supplier" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {supplySourceType === 'factory'
                  ? lang === 'bn'
                    ? 'কারখানার নাম *'
                    : 'Factory Name *'
                  : `${t('supplierName', lang)} *`}
              </label>
              <BanglaTextInput
                id="pur-supplier"
                type="text"
                lang={lang}
                domainHint={supplySourceType === 'factory' ? 'business' : 'person'}
                profileDomain={supplySourceType === 'factory' ? 'business' : 'person'}
                spellingCorpus={supplierSpellingCorpus}
                list="saved-suppliers-list"
                required
                value={supplierName}
                onChangeValue={handleSupplierNameChange}
                onWarningChange={(w) => setFieldWarning('supplierName', w)}
                placeholder={
                  supplySourceType === 'factory'
                    ? lang === 'bn'
                      ? 'কারখানার নাম লিখুন বা তালিকা থেকে বাছুন'
                      : 'Type factory name or pick saved factory'
                    : lang === 'bn'
                    ? 'নাম লিখুন বা সেভ করা সরবরাহকারী বাছুন'
                    : 'Type name or pick saved supplier'
                }
                className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm ${fieldHighlightClass('pur-supplier', error?.fieldId)}`}
              />
              <datalist id="saved-suppliers-list">
                {knownSuppliers.map((s) => (
                  <option
                    key={s.id}
                    value={resolveLocalizedRecordField(
                      s.name,
                      s.nameBn,
                      lang,
                      s.sourceType === 'factory' ? 'business' : 'person'
                    )}
                  >
                    {[
                      s.sourceType === 'factory'
                        ? lang === 'bn'
                          ? 'কারখানা'
                          : 'Factory'
                        : lang === 'bn'
                        ? 'ভেন্ডর'
                        : 'Vendor',
                      s.entityName
                        ? resolveLocalizedRecordField(s.entityName, s.entityNameBn, lang, 'business')
                        : '',
                      s.phone
                        ? lang === 'bn'
                          ? toBanglaDigits(s.phone)
                          : toAsciiDigits(s.phone)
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
                englishValue={supplierName}
                domainHint={supplySourceType === 'factory' ? 'business' : 'person'}
                customBn={supplierNameBnDraft}
                onChangeCustomBn={setSupplierNameBnDraft}
                testId="pur-supplier-bn-preview"
              />
            </div>
            <div>
              <label htmlFor="pur-entity" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {supplySourceType === 'factory'
                  ? lang === 'bn'
                    ? 'কারখানা / মিলের প্রতিষ্ঠান'
                    : 'Factory / Company Group'
                  : t('supplierEntity', lang)}
              </label>
              <BanglaTextInput
                id="pur-entity"
                type="text"
                lang={lang}
                domainHint="business"
                profileDomain="business"
                spellingCorpus={supplierSpellingCorpus}
                value={supplierEntity}
                onChangeValue={(val) => {
                  setSupplierEntity(val);
                  if (!isEditing) setSupplierEntityBnDraft(undefined);
                }}
                onWarningChange={(w) => setFieldWarning('supplierEntity', w)}
                className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm ${fieldHighlightClass('pur-entity', error?.fieldId)}`}
              />
              <PreRecordBanglaPreview
                visible={true}
                lang={lang}
                englishValue={supplierEntity}
                domainHint="business"
                customBn={supplierEntityBnDraft}
                onChangeCustomBn={setSupplierEntityBnDraft}
                testId="pur-entity-bn-preview"
              />
            </div>
            <div>
              <label htmlFor="pur-phone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {t('phone', lang)}
              </label>
              <BanglaTextInput
                id="pur-phone"
                type="tel"
                lang={lang}
                validationMode="phone"
                value={phone}
                onChangeValue={setPhone}
                onWarningChange={(w) => setFieldWarning('phone', w)}
                className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm ${fieldHighlightClass('pur-phone', error?.fieldId)}`}
              />
            </div>
            <div>
              <label htmlFor="pur-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {t('date', lang)}
              </label>
              <DateInput
                id="pur-date"
                lang={lang}
                required
                value={date}
                onChange={setDate}
                className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num ${fieldHighlightClass('pur-date', error?.fieldId)}`}
              />
            </div>
            <div>
              <label htmlFor="pur-email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {t('supplierEmail', lang)}
              </label>
              <input
                id="pur-email"
                type="text"
                inputMode="email"
                autoComplete="email"
                value={supplierEmail}
                onChange={(e) => setSupplierEmail(e.target.value)}
                placeholder={lang === 'bn' ? 'সরবরাহকারীর ইমেইল (ইংরেজি বা বাংলা)' : 'supplier@example.com'}
                className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm ${fieldHighlightClass('pur-email', error?.fieldId)}`}
              />
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label htmlFor="pur-address" className="block text-xs font-medium text-[var(--text-secondary)]">
                  {t('supplierAddress', lang)}
                </label>
                <div className="flex items-center gap-3 text-xs font-medium text-[var(--text-secondary)]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={supplierAddressType === 'entity'}
                      onChange={() =>
                        setSupplierAddressType((prev) => (prev === 'entity' ? undefined : 'entity'))
                      }
                      className="w-3.5 h-3.5 accent-[var(--accent)] rounded"
                    />
                    <span>{t('entityAddressTick', lang)}</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={supplierAddressType === 'home'}
                      onChange={() =>
                        setSupplierAddressType((prev) => (prev === 'home' ? undefined : 'home'))
                      }
                      className="w-3.5 h-3.5 accent-[var(--accent)] rounded"
                    />
                    <span>{t('homeAddressTick', lang)}</span>
                  </label>
                </div>
              </div>
              <BanglaTextInput
                id="pur-address"
                type="text"
                lang={lang}
                domainHint="address"
                profileDomain="address"
                spellingCorpus={supplierSpellingCorpus}
                value={supplierAddress}
                onChangeValue={(val) => {
                  setSupplierAddress(val);
                  if (!isEditing) setSupplierAddressBnDraft(undefined);
                }}
                onWarningChange={(w) => setFieldWarning('supplierAddress', w)}
                placeholder={
                  supplierAddressType === 'home'
                    ? lang === 'bn' ? 'বাসার ঠিকানা লিখুন' : 'Enter home address'
                    : supplierAddressType === 'entity'
                    ? lang === 'bn' ? 'প্রতিষ্ঠান / কারখানার ঠিকানা লিখুন' : 'Enter entity / factory address'
                    : lang === 'bn' ? 'ঠিকানা লিখুন (ঐচ্ছিক)' : 'Enter address (optional)'
                }
                className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm ${fieldHighlightClass('pur-address', error?.fieldId)}`}
              />
              <PreRecordBanglaPreview
                visible={true}
                lang={lang}
                englishValue={supplierAddress}
                domainHint="address"
                customBn={supplierAddressBnDraft}
                onChangeCustomBn={setSupplierAddressBnDraft}
                testId="pur-address-bn-preview"
              />
            </div>
          </div>

          {/* Multi-Product Lines */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wide">
                {lang === 'bn' ? 'পণ্য সমূহ' : 'Products'} ({formatNumber(lines.length, lang)})
              </span>
              {targetProductGroup && (
                <div
                  data-testid="purchase-target-group-banner"
                  className="inline-flex items-center gap-2 px-3 py-1 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)]/70 text-xs font-semibold text-[var(--accent-ink)]"
                >
                  <span>
                    {lang === 'bn'
                      ? `গ্রুপে যোগ হচ্ছে: ${getGroupDisplayLabel(targetProductGroup, 'bn')}`
                      : `Adding into group: ${getGroupDisplayLabel(targetProductGroup, 'en')}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => onClearTargetProductGroup?.()}
                    aria-label={lang === 'bn' ? 'গ্রুপ নির্বাচন বাতিল' : 'Clear target group'}
                    className="p-0.5 rounded hover:bg-[var(--bg-surface)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {lineComputations.map((comp, idx) => {
              const { line, matchedExisting, selectedProduct } = comp;
              return (
                <div
                  key={line.key}
                  className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 p-4 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {lang === 'bn'
                        ? `পণ্য #${formatNumber(idx + 1, lang)}`
                        : `Item #${idx + 1}`}{' '}
                      · {t('goodsName', lang)} &amp; {t('unit', lang)} *
                    </span>
                    <div className="flex items-center gap-2">
                      {ledger.products.length > 0 && (
                        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              updateLine(line.key, {
                                isNewProduct: false,
                                productId: line.productId || ledger.products[0]?.id || '',
                              })
                            }
                            className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                              !line.isNewProduct
                                ? 'bg-[var(--accent)] text-white'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {lang === 'bn' ? 'বিদ্যমান পণ্য' : 'Existing Goods'}
                          </button>
                          <button
                            type="button"
                            onClick={() => updateLine(line.key, { isNewProduct: true })}
                            className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1 cursor-pointer ${
                              line.isNewProduct
                                ? 'bg-[var(--accent)] text-white'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{lang === 'bn' ? 'নতুন পণ্য লিখুন' : 'New Goods'}</span>
                          </button>
                        </div>
                      )}
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(line.key)}
                          aria-label={
                            lang === 'bn'
                              ? `ক্রয় পণ্য ${formatNumber(idx + 1, lang)} সরান`
                              : `Remove purchase item ${idx + 1}`
                          }
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {line.isNewProduct ? (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
                      <div className="sm:col-span-7">
                        <label
                          htmlFor={`pur-new-good-${idx}`}
                          className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                        >
                          {lang === 'bn' ? 'নতুন পণ্যের নাম *' : 'New Goods Name *'}
                        </label>
                        <WordAutocompleteInput
                          id={`pur-new-good-${idx}`}
                          lang={lang}
                          corpusWords={productCorpusWords}
                          required
                          value={line.newGoodName}
                          onChangeValue={(val) => updateLine(line.key, { newGoodName: val, newGoodNameBn: undefined })}
                          onWarningChange={(w) => setFieldWarning(`newName:${line.key}`, w)}
                          placeholder={lang === 'bn' ? 'যেমন: অলিভ অয়েল (৫০০ মিলি)' : 'e.g. Drill Machine / Olive Oil'}
                          className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm ${fieldHighlightClass(`pur-new-good-${idx}`, error?.fieldId)}`}
                          belowInput={
                            <PreRecordBanglaPreview
                              visible={!matchedExisting}
                              lang={lang}
                              englishValue={line.newGoodName}
                              domainHint="product"
                              customBn={line.newGoodNameBn}
                              onChangeCustomBn={(next) => updateLine(line.key, { newGoodNameBn: next })}
                              testId={`pur-new-good-bn-preview-${idx}`}
                            />
                          }
                        />
                        <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                          {matchedExisting
                            ? lang === 'bn'
                              ? `বিদ্যমান পণ্য "${resolveLocalizedRecordField(matchedExisting.name, matchedExisting.nameBn, 'bn', 'product')}" (${getUnitDisplayLabel(matchedExisting.unit, lang)})-এর সাথে যুক্ত হবে।`
                              : `Matches existing inventory item "${resolveLocalizedRecordField(matchedExisting.name, matchedExisting.nameBn, 'en', 'product')}" (${matchedExisting.unit}).`
                            : lang === 'bn'
                            ? 'সংরক্ষণ করলে পণ্যটি স্বয়ংক্রিয়ভাবে মজুদ তালিকায় যুক্ত হবে।'
                            : 'Automatically added to your Inventory Valuation Sheet on save.'}
                        </p>
                      </div>
                      <div className="sm:col-span-5">
                        <label
                          htmlFor={`pur-new-unit-${idx}`}
                          className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                        >
                          {t('unit', lang)} *
                        </label>
                        {matchedExisting ? (
                          <div className="min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center text-sm font-medium text-[var(--text-secondary)]">
                            {getUnitDisplayLabel(matchedExisting.unit, lang)}
                          </div>
                        ) : (
                          <UnitSelector
                            id={`pur-new-unit-${idx}`}
                            value={line.newGoodUnit}
                            onChange={(val) => updateLine(line.key, { newGoodUnit: val })}
                            onWarningChange={(w) => setFieldWarning(`newUnit:${line.key}`, w)}
                            lang={lang}
                          />
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                      <div className="sm:col-span-8">
                        <label
                          htmlFor={`pur-product-${idx}`}
                          className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                        >
                          {t('goodsName', lang)} *
                        </label>
                        <FuzzySearchDropdown
                          id={`pur-product-${idx}`}
                          testId={`purchase-product-search-${idx}`}
                          items={purchaseSearchItems}
                          corpusWords={productCorpusWords}
                          selectedId={line.productId}
                          onSelect={(item) =>
                            updateLine(line.key, { productId: item.id, isNewProduct: false })
                          }
                          onEditItem={(item, patch) => {
                            onQuickEditProduct?.(item.id, patch);
                          }}
                          lang={lang}
                          required
                          ariaLabel={`${t('goodsName', lang)} ${formatNumber(idx + 1, lang)}`}
                          placeholder={
                            lang === 'bn'
                              ? 'পণ্যের নাম বা কোড লিখে খুঁজুন...'
                              : 'Search product by name or SKU...'
                          }
                          footerAction={{
                            label:
                              lang === 'bn' ? '+ নতুন পণ্য যোগ করুন...' : '+ Add New Goods...',
                            onClick: () => updateLine(line.key, { isNewProduct: true }),
                          }}
                          inputClassName={fieldHighlightClass(`pur-product-${idx}`, error?.fieldId)}
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          {t('unit', lang)}
                        </label>
                        <div className="min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center text-sm font-medium text-[var(--text-secondary)]">
                          {selectedProduct?.unit ? getUnitDisplayLabel(selectedProduct.unit, lang) : '—'}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor={`pur-qty-${idx}`}
                        className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                      >
                        {t('quantity', lang)} ({getUnitDisplayLabel(selectedProduct?.unit || line.newGoodUnit, lang)}) *
                      </label>
                      <LocalizedNumberInput
                        id={`pur-qty-${idx}`}
                        lang={lang}
                        min="0.01"
                        step="any"
                        required
                        value={line.quantity}
                        onChangeValue={(val) => updateLine(line.key, { quantity: val })}
                        onWarningChange={(w) => setFieldWarning(`qty:${line.key}`, w)}
                        className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num ${fieldHighlightClass(`pur-qty-${idx}`, error?.fieldId)}`}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`pur-total-${idx}`}
                        className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                      >
                        {supplySourceType === 'factory'
                          ? lang === 'bn'
                            ? 'পণ্যের মোট খরচ (মজুদের জন্য আবশ্যক) *'
                            : 'Total Product Cost (Mandatory for Inventory) *'
                          : `${t('totalPurchasePrice', lang)} *`}
                      </label>
                      <LocalizedNumberInput
                        id={`pur-total-${idx}`}
                        lang={lang}
                        min="0.01"
                        step="any"
                        required
                        value={line.totalPrice}
                        onChangeValue={(val) => updateLine(line.key, { totalPrice: val })}
                        onWarningChange={(w) => setFieldWarning(`total:${line.key}`, w)}
                        className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num ${fieldHighlightClass(`pur-total-${idx}`, error?.fieldId)}`}
                      />
                    </div>
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              data-testid="purchase-add-product-btn"
              onClick={handleAddProductLine}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border-2 border-dashed border-[var(--accent-border)] bg-[var(--accent-soft)]/70 hover:bg-[var(--accent-soft)] text-[var(--accent-ink)] text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>{t('addProductLine', lang)}</span>
            </button>
          </div>

          <PaymentAllocationInputs
            id="pur-payments-section"
            className={fieldHighlightClass('pur-payments-section', error?.fieldId)}
            totalAmount={grandTotal}
            value={payments}
            onChange={(next) => {
              setPayments(next);
              if (error) setError(null);
            }}
            mfsAccounts={mfsAccounts}
            cashLabel={t('cashPaid', lang)}
            bankLabel={t('bankPaid', lang)}
            bkashLabel={t('bkashPaid', lang)}
            creditLabel={t('payLater', lang)}
            allCreditLabel={t('allPayable', lang)}
            putBalanceCreditLabel={t('putBalancePayable', lang)}
            paidVerb={lang === 'bn' ? 'প্রদান' : 'Paid'}
            lang={lang}
            availableBalances={availableBalances}
            onWarningChange={(w) => setFieldWarning('payments', w)}
            optional={supplySourceType === 'factory'}
          />

          {payments.credit > 0 && (
            <div className="max-w-xs">
              <label htmlFor="pur-due-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {t('expectedPaymentDate', lang)}
              </label>
              <DateInput
                id="pur-due-date"
                lang={lang}
                openCalendarOnClick
                value={expectedPaymentDate}
                onChange={setExpectedPaymentDate}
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
              {isEditing ? t('updatePurchase', lang) : t('recordPurchase', lang)}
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

        {/* Live Purchase Preview (Collapsible) */}
        <div className="xl:col-span-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <button
            type="button"
            data-testid="purchases-calc-collapse-toggle"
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
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-secondary)]">
                  {t('totalPurchasePrice', lang)} ({formatNumber(lines.length, lang)} {lang === 'bn' ? 'টি পণ্য' : 'items'})
                </dt>
                <dd className="font-mono-num font-bold text-[var(--text-primary)]">
                  {formatBDT(grandTotal, lang)}
                </dd>
              </div>
              {lineComputations.map((c, idx) => (
                <div key={c.line.key} className="pt-2 border-t border-[var(--border-hairline)] space-y-1.5">
                  {lines.length > 1 && (
                    <div className="font-semibold text-[var(--text-primary)] whitespace-normal break-words leading-snug">
                      #{formatNumber(idx + 1, lang)} · {c.selectedProduct?.name ? resolveLocalizedRecordField(c.selectedProduct.name, c.selectedProduct.nameBn, lang, 'product') : ''}
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--text-secondary)]">{t('purchasePricePerUnit', lang)}</dt>
                    <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                      {formatBDT(c.unitCost, lang)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--text-secondary)]">{t('updatedStock', lang)}</dt>
                    <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                      {formatNumber(c.newQty, lang)}{' '}
                      {c.selectedProduct?.unit ? getUnitDisplayLabel(c.selectedProduct.unit, lang) : ''}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--text-secondary)]">{t('updatedAvgCost', lang)}</dt>
                    <dd className="font-mono-num font-bold text-[var(--accent-ink)]">
                      {formatBDT(c.newAvgCost, lang)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--text-secondary)]">{t('updatedStockValue', lang)}</dt>
                    <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                      {formatBDT(c.newVal, lang)}
                    </dd>
                  </div>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
      )}

      {/* Immediate By-Product Information (Collapsible) */}
      {summaryProd && summaryStock && (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <button
            type="button"
            data-testid="purchases-byproduct-collapse-toggle"
            aria-expanded={byProductOpen}
            onClick={() => setByProductOpen((v) => !v)}
            className="w-full px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[var(--bg-subtle)]/50 transition-colors cursor-pointer"
          >
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {t('byProductSummary', lang)} · {resolveLocalizedRecordField(summaryProd.name, summaryProd.nameBn, lang, 'product')}
            </h3>
            <span className="inline-flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <span className="font-mono-num">
                {formatNumber(summaryStock.quantity, lang)} {getUnitDisplayLabel(summaryProd.unit, lang)} · {formatBDT(summaryStock.avgCost, lang)}
              </span>
              {byProductOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </button>
          {byProductOpen && (
            <div className="px-5 pb-5 pt-3 border-t border-[var(--border-hairline)] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <div className="text-[var(--text-muted)]">{t('updatedStock', lang)}</div>
                <div className="mt-1 text-base font-bold font-mono-num text-[var(--text-primary)]">
                  {formatNumber(summaryStock.quantity, lang)} {getUnitDisplayLabel(summaryProd.unit, lang)}
                </div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">{t('avgCostPerUnit', lang)}</div>
                <div className="mt-1 text-base font-bold font-mono-num text-[var(--accent-ink)]">
                  {formatBDT(summaryStock.avgCost, lang)}
                </div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">{t('totalStockValue', lang)}</div>
                <div className="mt-1 text-base font-bold font-mono-num text-[var(--text-primary)]">
                  {formatBDT(summaryStock.totalValue, lang)}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Recorded Purchases Table (Collapsible) */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <button
          type="button"
          data-testid="purchases-table-collapse-toggle"
          aria-expanded={purchasesTableOpen}
          onClick={() => setPurchasesTableOpen((v) => !v)}
          className="w-full px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between text-left hover:bg-[var(--bg-subtle)]/40 transition-colors cursor-pointer"
        >
          <h3 className="text-base font-bold text-[var(--text-primary)]">
            {lang === 'bn' ? 'ক্রয় তালিকা' : 'Recorded Purchases'} ({formatNumber(monthPurchases.length, lang)})
          </h3>
          <span className="inline-flex items-center gap-2 text-xs font-mono-num font-semibold text-[var(--text-secondary)]">
            {!purchasesTableOpen && <span>{formatBDT(tableTotals.total, lang)}</span>}
            {purchasesTableOpen ? <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" /> : <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />}
          </span>
        </button>
        {purchasesTableOpen && (monthPurchases.length === 0 ? (
          <p className="p-6 text-sm text-[var(--text-muted)] text-center">
            {lang === 'bn' ? 'এই মাসে কোনো ক্রয় রেকর্ড করা হয়নি।' : 'No purchases recorded for this month yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
                  <th className="py-2.5 px-4 font-semibold">{t('date', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold">{t('supplierName', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold">{t('goodsName', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('quantity', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('purchasePricePerUnit', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('totalPurchasePrice', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('payLater', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{lang === 'bn' ? 'কার্যক্রম' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {[...monthPurchases].reverse().map((p) => {
                  const prod = ledger.products.find((pr) => pr.id === p.productId);
                  const knownSup = knownSupplierByKey.get(p.supplierName.trim().toLowerCase());
                  const supDomain =
                    (p.supplySourceType || knownSourceTypeMap.get(p.supplierName.trim().toLowerCase())) === 'factory'
                      ? 'business'
                      : 'person';
                  const dispSupplier = resolveLocalizedRecordField(
                    p.supplierName,
                    p.supplierNameBn || knownSup?.nameBn,
                    lang,
                    supDomain
                  );
                  const dispSupplierBn = resolveLocalizedRecordField(
                    p.supplierName,
                    p.supplierNameBn || knownSup?.nameBn,
                    'bn',
                    supDomain
                  );
                  const dispSupplierEn = resolveLocalizedRecordField(
                    p.supplierName,
                    p.supplierNameBn || knownSup?.nameBn,
                    'en',
                    supDomain
                  );
                  const dispEntity = p.supplierEntity
                    ? resolveLocalizedRecordField(
                        p.supplierEntity,
                        p.supplierEntityBn || knownSup?.entityNameBn,
                        lang,
                        'business'
                      )
                    : '';
                  return (
                    <tr key={p.id} className="hover:bg-[var(--bg-subtle)]/40">
                      <td className="py-2.5 px-4 font-mono-num whitespace-nowrap">{formatDateDDMMYYYY(p.date, lang)}</td>
                      <td className="py-2.5 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setProfileSupplierName(p.supplierName)}
                            className="text-left font-semibold text-blue-600 hover:text-blue-800 underline underline-offset-2 cursor-pointer"
                          >
                            {dispSupplier}
                          </button>
                          {(p.supplySourceType ||
                            knownSourceTypeMap.get(p.supplierName.trim().toLowerCase())) ===
                          'factory' ? (
                            <span
                              data-testid={`purchase-row-source-factory-${p.id}`}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold whitespace-nowrap"
                            >
                              <Factory className="w-2.5 h-2.5" />
                              <span>{lang === 'bn' ? 'কারখানা' : 'Factory'}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold whitespace-nowrap">
                              {lang === 'bn' ? 'ভেন্ডর' : 'Vendor'}
                            </span>
                          )}
                        </div>
                        {dispEntity && (
                          <div className="text-xs text-[var(--text-muted)]">
                            {dispEntity}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs sm:text-[13px] whitespace-normal break-words min-w-[140px]">
                        {prod ? resolveLocalizedRecordField(prod.name, prod.nameBn, lang, 'product') : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num whitespace-nowrap">
                        {formatNumber(p.quantity, lang)} {prod?.unit ? getUnitDisplayLabel(prod.unit, lang) : ''}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{formatBDT(p.unitCost, lang)}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                        {formatBDT(p.totalPrice, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num">
                        {p.payments.credit > 0 ? (
                          formatBDT(p.payments.credit, lang)
                        ) : (p.supplySourceType ||
                            knownSourceTypeMap.get(p.supplierName.trim().toLowerCase())) ===
                            'factory' &&
                          sumPaymentAllocation(p.payments, otherMfsIds) < p.totalPrice - 0.01 ? (
                          <span className="text-xs font-medium text-purple-700">
                            {lang === 'bn' ? 'ঐচ্ছিক (নেই)' : 'Optional (None)'}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={generatingInvoiceKey !== null}
                          onClick={() => handleDownloadRowPdf(p.id)}
                          aria-label={
                            lang === 'bn'
                              ? `${dispSupplierBn}-এর ক্রয় ইনভয়েস পিডিএফ ডাউনলোড`
                              : `Download PDF invoice for purchase from ${dispSupplierEn}`
                          }
                          title={t('downloadPdf', lang)}
                          className="p-2 text-[var(--accent-ink)] hover:text-[var(--accent)] disabled:opacity-50 cursor-pointer"
                        >
                          <FileDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEdit(p)}
                          aria-label={
                            lang === 'bn'
                              ? `${dispSupplierBn}-এর ক্রয় সম্পাদনা`
                              : `Edit purchase from ${dispSupplierEn}`
                          }
                          className="p-2 text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDeletePurchase({
                              id: p.id,
                              label: `${dispSupplier}${prod ? ` · ${resolveLocalizedRecordField(prod.name, prod.nameBn, lang, 'product')}` : ''}`,
                            })
                          }
                          aria-label={
                            lang === 'bn'
                              ? `${dispSupplierBn}-এর ক্রয় মুছুন`
                              : `Delete purchase from ${dispSupplierEn}`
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
                    {t('totalRow', lang)} ({formatNumber(monthPurchases.length, lang)})
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {formatNumber(tableTotals.qty, lang)}
                  </td>
                  <td className="py-3 px-4 text-right text-[var(--text-muted)]">—</td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {formatBDT(tableTotals.total, lang)}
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

      {profileSupplierName && (
        <PartyProfileModal
          ledger={ledger}
          ledgerState={ledgerState}
          role="supplier"
          partyName={profileSupplierName}
          lang={lang}
          onUpdatePartyProfile={onUpdatePartyProfile}
          onRename={(nextName) => setProfileSupplierName(nextName)}
          onClose={() => setProfileSupplierName(null)}
        />
      )}

      {showInvoiceSelector && (
        <InvoiceSelectorModal
          invoices={consolidatedInvoices}
          kind="purchase"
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
        open={Boolean(pendingDeletePurchase || pendingRemoveLineKey)}
        lang={lang}
        message={
          pendingRemoveLineKey
            ? lang === 'bn'
              ? 'আপনি কি নিশ্চিতভাবে এই পণ্যটি ইনভয়েস থেকে সরাতে চান?'
              : 'Are you sure you want to remove this product item from the purchase invoice?'
            : lang === 'bn'
            ? `আপনি কি নিশ্চিতভাবে "${pendingDeletePurchase?.label}" ক্রয় রেকর্ডটি মুছে ফেলতে চান? এটি মজুদের হিসাবকেও প্রভাবিত করবে।`
            : `Are you sure you want to delete the purchase "${pendingDeletePurchase?.label}"? This will also update stock balances.`
        }
        onCancel={() => {
          setPendingDeletePurchase(null);
          setPendingRemoveLineKey(null);
        }}
        onConfirm={() => {
          if (pendingRemoveLineKey) {
            commitRemoveLine(pendingRemoveLineKey);
            setPendingRemoveLineKey(null);
          } else if (pendingDeletePurchase) {
            onDeletePurchase(pendingDeletePurchase.id);
            setPendingDeletePurchase(null);
          }
        }}
      />
    </div>
  );
};
