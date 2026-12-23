import React, { useMemo, useState } from 'react';
import { ChevronDown, Edit2, Factory, FolderPlus, History, Layers, Plus, Trash2, Users, X } from 'lucide-react';
import type {
  CustomProductCluster,
  Language,
  LedgerData,
  OpeningInventoryItem,
  Product,
  SupplySourceType,
  UnitType,
} from '../types/ledger';
import type { ComputedLedgerState, MonthSnapshot } from '../utils/accounting';
import { round2 } from '../utils/accounting';
import {
  BANGLA_ONLY_WARNING,
  containsEnglishLetters,
  isStrictBanglaTextValid,
  normalizeBanglaNFC,
} from '../utils/banglaInput';
import {
  containsBanglaChars,
  localizeLedgerText,
  registerBilingualPair,
  resolveLocalizedRecordField,
} from '../utils/bilingualEngine';
import { formatDateDDMMYYYY, formatMonthLabel } from '../utils/dateDhaka';
import { buildProductSearchItems } from '../utils/fuzzySearch';
import {
  formatBDT,
  formatNumber,
  getMovementTypeLabel,
  getPartyDisplayLabel,
  t,
} from '../utils/i18n';
import { normalizePartyKey } from '../utils/invoice';
import {
  buildInventoryClusters,
  deleteOrDismissProductCluster,
  getGroupDisplayLabel,
  type InventoryCluster,
  type ProductGroupDescriptor,
  upsertCustomProductCluster,
} from '../utils/productGrouping';
import { normalizeAndAutoCorrectProfileText } from '../utils/textNormalization';
import { getUnitDisplayLabel, isPresetUnit } from '../utils/units';
import { extractVocabularyWords } from '../utils/wordAutocomplete';
import {
  fieldHighlightClass,
  FormFieldError,
  scrollAndFocusField,
} from '../utils/formErrorHelper';
import { BanglaTextInput, LocalizedNumberInput } from './BanglaInputs';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { DismissibleOverlay } from './DismissibleOverlay';
import { FormErrorBanner } from './FormErrorBanner';
import { FuzzySearchDropdown } from './FuzzySearchDropdown';
import { PartyProfileModal } from './PartyProfileModal';
import { PreRecordBanglaPreview } from './PreRecordBanglaPreview';
import { UnitSelector } from './UnitSelector';
import type { GlobalPartyEditPayload } from '../utils/partyDirectory';
import { WordAutocompleteInput } from './WordAutocompleteInput';

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  monthSnapshot: MonthSnapshot;
  selectedMonth: string;
  lang: Language;
  onAddProduct?: (product: Product) => void;
  onGoToPurchaseNewProduct?: (targetGroup?: ProductGroupDescriptor) => void;
  onGoToPurchaseProduct?: (productId: string) => void;
  onAddOpeningInventory: (product: Product, opening: OpeningInventoryItem) => void;
  onEditProduct: (updatedProduct: Product, updatedOpening?: OpeningInventoryItem | null) => void;
  onQuickEditProduct?: (productId: string, patch: { name: string; unit: UnitType }) => void;
  onDeleteProduct: (productId: string) => void;
  onUpdatePartyProfile?: (payload: GlobalPartyEditPayload) => void;
  onUpdateProductGrouping?: (payload: {
    customProductClusters: CustomProductCluster[];
    dismissedAutoClusterKeys: string[];
    products?: Product[];
    auditSummary: string;
  }) => void;
}

export const InventoryView: React.FC<Props> = ({
  ledger,
  ledgerState,
  monthSnapshot,
  selectedMonth,
  lang,
  onGoToPurchaseNewProduct,
  onGoToPurchaseProduct,
  onAddOpeningInventory,
  onEditProduct,
  onQuickEditProduct,
  onDeleteProduct,
  onUpdatePartyProfile,
  onUpdateProductGrouping,
}) => {
  const [showOpeningModal, setShowOpeningModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [profileParty, setProfileParty] = useState<{
    role: 'customer' | 'supplier';
    name: string;
  } | null>(null);

  // Customizable Product Group modal / delete state
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingClusterId, setEditingClusterId] = useState<string | undefined>(undefined);
  const [promotingAutoKey, setPromotingAutoKey] = useState<string | undefined>(undefined);
  const [groupNameDraft, setGroupNameDraft] = useState('');
  const [groupNameAltDraft, setGroupNameAltDraft] = useState<string | undefined>(undefined);
  const [groupSelectedProductIds, setGroupSelectedProductIds] = useState<string[]>([]);
  const [groupNameWarning, setGroupNameWarning] = useState(false);
  const [groupModalError, setGroupModalError] = useState<FormFieldError | null>(null);
  const [groupMemberSearch, setGroupMemberSearch] = useState('');
  const [deletingCluster, setDeletingCluster] = useState<InventoryCluster | null>(null);

  const [selectedProductId, setSelectedProductId] = useState<string | null>(
    ledger.products[0]?.id || null
  );

  // Opening balance modal form state
  const [openGoodName, setOpenGoodName] = useState('');
  const [openGoodNameBn, setOpenGoodNameBn] = useState<string | undefined>(undefined);
  const [openUnit, setOpenUnit] = useState<UnitType>('Piece');
  const [openQty, setOpenQty] = useState('');
  const [openTotalCost, setOpenTotalCost] = useState('');
  const [openError, setOpenError] = useState<FormFieldError | null>(null);
  const [openWarnings, setOpenWarnings] = useState({
    name: false,
    unit: false,
    qty: false,
    cost: false,
  });

  // Edit product modal state
  const [editName, setEditName] = useState('');
  const [editNameBnDraft, setEditNameBnDraft] = useState<string | undefined>(undefined);
  const [editUnit, setEditUnit] = useState<UnitType>('Piece');
  const [editOpeningId, setEditOpeningId] = useState<string | null>(null);
  const [editOpeningQty, setEditOpeningQty] = useState('');
  const [editOpeningCost, setEditOpeningCost] = useState('');
  const [editError, setEditError] = useState<FormFieldError | null>(null);
  const [editWarnings, setEditWarnings] = useState({
    name: false,
    unit: false,
    qty: false,
    cost: false,
  });

  const reportOpenError = (next: FormFieldError) => {
    setOpenError(next);
    scrollAndFocusField(next.fieldId);
  };

  const reportEditError = (next: FormFieldError) => {
    setEditError(next);
    scrollAndFocusField(next.fieldId);
  };

  const hasOpenBanglaWarning =
    lang === 'bn' && Object.values(openWarnings).some(Boolean);
  const hasEditBanglaWarning =
    lang === 'bn' && Object.values(editWarnings).some(Boolean);

  const isFirstMonth = selectedMonth === ledger.profile.initialMonthKey;
  const openQtyNum = Math.max(0, Number(openQty) || 0);
  const openCostNum = Math.max(0, Number(openTotalCost) || 0);
  const openAvgCost = openQtyNum > 0 ? openCostNum / openQtyNum : 0;

  const handleSaveOpening = (e: React.FormEvent) => {
    e.preventDefault();
    setOpenError(null);
    const normalizedGoodName = normalizeBanglaNFC(openGoodName.trim());
    const normalizedUnit = normalizeBanglaNFC(openUnit.trim());
    if (
      lang === 'bn' &&
      (openWarnings.name || (normalizedGoodName && !isStrictBanglaTextValid(normalizedGoodName)))
    ) {
      reportOpenError({
        fieldId: 'open-good-name',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'পণ্যের নাম শুধুমাত্র বাংলায় লিখুন।',
      });
      return;
    }
    if (
      lang === 'bn' &&
      (openWarnings.unit ||
        (normalizedUnit && !isPresetUnit(normalizedUnit) && !isStrictBanglaTextValid(normalizedUnit)))
    ) {
      reportOpenError({
        fieldId: 'open-unit-select',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'তালিকা থেকে একক বাছাই করুন অথবা বাংলায় লিখুন।',
      });
      return;
    }
    if (lang === 'bn' && openWarnings.qty) {
      reportOpenError({
        fieldId: 'open-qty',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'পরিমাণে শুধুমাত্র বাংলা সংখ্যা (০-৯) ব্যবহার করুন।',
      });
      return;
    }
    if (lang === 'bn' && openWarnings.cost) {
      reportOpenError({
        fieldId: 'open-cost',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'মূল্যে শুধুমাত্র বাংলা সংখ্যা (০-৯) ব্যবহার করুন।',
      });
      return;
    }
    if (!normalizedGoodName) {
      reportOpenError({
        fieldId: 'open-good-name',
        message: lang === 'bn' ? 'পণ্যের নাম আবশ্যক।' : 'Name of Good is required.',
        suggestion:
          lang === 'bn' ? 'মজুদে যোগ করার জন্য পণ্যের নাম লিখুন।' : 'Enter the product name to record opening inventory.',
      });
      return;
    }
    if (!normalizedUnit) {
      reportOpenError({
        fieldId: 'open-unit-select',
        message: lang === 'bn' ? 'একক নির্বাচন বা লিখুন।' : 'Unit is required.',
        suggestion:
          lang === 'bn' ? 'পিস, কেজি বা পছন্দের একক নির্বাচন করুন।' : 'Pick a preset unit or type a custom unit.',
      });
      return;
    }
    if (openQtyNum <= 0) {
      reportOpenError({
        fieldId: 'open-qty',
        message:
          lang === 'bn'
            ? 'পরিমাণ ০-এর বেশি হতে হবে।'
            : 'Total Quantity must be greater than zero.',
        suggestion:
          lang === 'bn'
            ? 'সর্বনিম্ন ১ বা তার বেশি পরিমাণ লিখুন।'
            : 'Enter a positive opening quantity.',
      });
      return;
    }
    if (openCostNum <= 0) {
      reportOpenError({
        fieldId: 'open-cost',
        message:
          lang === 'bn'
            ? 'মোট ক্রয় মূল্য ০-এর বেশি হতে হবে।'
            : 'Total Purchase Cost must be greater than zero.',
        suggestion:
          lang === 'bn'
            ? 'প্রারম্ভিক মজুদের মোট ক্রয় মূল্য লিখুন।'
            : 'Enter the total cost of the opening stock.',
      });
      return;
    }

    const existingProd = ledger.products.find((p) => {
      const target = normalizedGoodName.toLowerCase();
      return [
        p.name,
        p.nameBn || '',
        localizeLedgerText(p.name, 'en', 'product'),
        localizeLedgerText(p.name, 'bn', 'product'),
      ].some((cand) => normalizeBanglaNFC(cand.trim()).toLowerCase() === target);
    });
    const resolvedOpenEn =
      lang === 'en'
        ? normalizedGoodName
        : openGoodNameBn?.trim()
        ? normalizeAndAutoCorrectProfileText(openGoodNameBn.trim(), 'product').trim()
        : localizeLedgerText(normalizedGoodName, 'en', 'product');
    const resolvedOpenBn =
      lang === 'en'
        ? normalizeBanglaNFC(
            (openGoodNameBn || localizeLedgerText(normalizedGoodName, 'bn', 'product')).trim()
          )
        : normalizedGoodName;
    if (
      containsEnglishLetters(resolvedOpenEn) &&
      resolvedOpenBn &&
      containsBanglaChars(resolvedOpenBn)
    ) {
      registerBilingualPair(resolvedOpenEn, resolvedOpenBn);
    }
    const now = new Date().toISOString();
    const product: Product = existingProd || {
      id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: resolvedOpenEn,
      ...(resolvedOpenBn ? { nameBn: resolvedOpenBn } : {}),
      unit: normalizedUnit,
      createdAt: now,
    };
    const opening: OpeningInventoryItem = {
      id: `open_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      productId: product.id,
      monthKey: selectedMonth,
      quantity: round2(openQtyNum),
      totalCost: round2(openCostNum),
      date: `${selectedMonth}-01`,
    };

    onAddOpeningInventory(product, opening);
    setSelectedProductId(product.id);
    setOpenGoodName('');
    setOpenGoodNameBn(undefined);
    setOpenUnit('Piece');
    setOpenQty('');
    setOpenTotalCost('');
    setOpenWarnings({ name: false, unit: false, qty: false, cost: false });
    setShowOpeningModal(false);
  };

  const openEditModal = (product: Product) => {
    const existingOpen = ledger.openingInventory.find((o) => o.productId === product.id);
    setEditingProduct(product);
    setEditName(resolveLocalizedRecordField(product.name, product.nameBn, lang, 'product'));
    setEditNameBnDraft(
      lang === 'en'
        ? product.nameBn
        : containsEnglishLetters(product.name)
        ? product.name
        : undefined
    );
    setEditUnit(
      isPresetUnit(product.unit)
        ? product.unit
        : localizeLedgerText(product.unit, lang, 'product')
    );
    setEditOpeningId(existingOpen?.id || null);
    setEditOpeningQty(existingOpen ? String(existingOpen.quantity) : '');
    setEditOpeningCost(existingOpen ? String(existingOpen.totalCost) : '');
    setEditError(null);
    setEditWarnings({ name: false, unit: false, qty: false, cost: false });
  };

  const handleSaveEditProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    setEditError(null);

    const trimmedName = normalizeBanglaNFC(editName.trim());
    const trimmedUnit = normalizeBanglaNFC(editUnit.trim());
    if (
      lang === 'bn' &&
      (editWarnings.name || (trimmedName && !isStrictBanglaTextValid(trimmedName)))
    ) {
      reportEditError({
        fieldId: 'edit-prod-name',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'পণ্যের নাম শুধুমাত্র বাংলায় লিখুন।',
      });
      return;
    }
    if (
      lang === 'bn' &&
      (editWarnings.unit ||
        (trimmedUnit && !isPresetUnit(trimmedUnit) && !isStrictBanglaTextValid(trimmedUnit)))
    ) {
      reportEditError({
        fieldId: 'edit-prod-unit-select',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'তালিকা থেকে একক নির্বাচন করুন অথবা বাংলায় লিখুন।',
      });
      return;
    }
    if (lang === 'bn' && editWarnings.qty) {
      reportEditError({
        fieldId: 'edit-open-qty',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'প্রারম্ভিক পরিমাণে বাংলা সংখ্যা লিখুন।',
      });
      return;
    }
    if (lang === 'bn' && editWarnings.cost) {
      reportEditError({
        fieldId: 'edit-open-cost',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'প্রারম্ভিক খরচে বাংলা সংখ্যা লিখুন।',
      });
      return;
    }
    if (!trimmedName) {
      reportEditError({
        fieldId: 'edit-prod-name',
        message: lang === 'bn' ? 'পণ্যের নাম আবশ্যক।' : 'Product name is required.',
        suggestion: lang === 'bn' ? 'পণ্যের নাম লিখুন।' : 'Enter a product name.',
      });
      return;
    }
    if (!trimmedUnit) {
      reportEditError({
        fieldId: 'edit-prod-unit-select',
        message: lang === 'bn' ? 'পণ্যের একক আবশ্যক।' : 'Unit is required.',
        suggestion: lang === 'bn' ? 'একটি একক নির্বাচন বা লিখুন।' : 'Select or enter a unit.',
      });
      return;
    }
    if (
      ledger.products.some(
        (p) =>
          p.id !== editingProduct.id &&
          [
            p.name,
            p.nameBn || '',
            resolveLocalizedRecordField(p.name, p.nameBn, 'en', 'product'),
            resolveLocalizedRecordField(p.name, p.nameBn, 'bn', 'product'),
          ].some((cand) => normalizeBanglaNFC(cand.trim()).toLowerCase() === trimmedName.toLowerCase())
      )
    ) {
      reportEditError({
        fieldId: 'edit-prod-name',
        message: lang === 'bn' ? 'এই নামের আরেকটি পণ্য ইতিমধ্যেই আছে।' : 'Another product with this name already exists.',
        suggestion:
          lang === 'bn'
            ? 'পণ্য আলাদা করতে নামের সাথে ধরন বা সাইজ যোগ করুন।'
            : 'Choose a distinct product name or include size/grade.',
      });
      return;
    }

    const nextPrimaryName =
      lang === 'en'
        ? trimmedName
        : editNameBnDraft?.trim()
        ? normalizeAndAutoCorrectProfileText(editNameBnDraft.trim(), 'product').trim()
        : containsBanglaChars(trimmedName) && containsEnglishLetters(editingProduct.name)
        ? editingProduct.name
        : localizeLedgerText(trimmedName, 'en', 'product');
    const nextNameBn =
      lang === 'bn' && containsBanglaChars(trimmedName)
        ? trimmedName
        : lang === 'en'
        ? editNameBnDraft?.trim()
          ? normalizeBanglaNFC(editNameBnDraft.trim())
          : editingProduct.nameBn || localizeLedgerText(trimmedName, 'bn', 'product')
        : editingProduct.nameBn;

    if (
      containsEnglishLetters(nextPrimaryName) &&
      nextNameBn &&
      containsBanglaChars(nextNameBn)
    ) {
      registerBilingualPair(nextPrimaryName, nextNameBn);
    }

    let updatedOpening: OpeningInventoryItem | null = null;
    if (editOpeningId || (isFirstMonth && (editOpeningQty.trim() !== '' || editOpeningCost.trim() !== ''))) {
      const q = Math.max(0, Number(editOpeningQty) || 0);
      const c = Math.max(0, Number(editOpeningCost) || 0);
      if (q < 0 || c < 0) {
        reportEditError({
          fieldId: q < 0 ? 'edit-open-qty' : 'edit-open-cost',
          message: lang === 'bn' ? 'পরিমাণ ও মূল্য ঋণাত্মক হতে পারবে না।' : 'Opening quantity and cost cannot be negative.',
          suggestion: lang === 'bn' ? '০ বা ধনাত্মক সংখ্যা লিখুন।' : 'Enter 0 or a positive number.',
        });
        return;
      }
      const origOpen = editOpeningId ? ledger.openingInventory.find((o) => o.id === editOpeningId) : undefined;
      updatedOpening = {
        id: origOpen?.id || `open_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        productId: editingProduct.id,
        monthKey: origOpen?.monthKey || ledger.profile.initialMonthKey,
        quantity: round2(q),
        totalCost: round2(c),
        date: origOpen?.date || `${ledger.profile.initialMonthKey}-01`,
      };
    }

    onEditProduct(
      {
        ...editingProduct,
        name: nextPrimaryName,
        ...(nextNameBn ? { nameBn: nextNameBn } : {}),
        unit: trimmedUnit,
      },
      updatedOpening
    );
    setEditingProduct(null);
  };

  const handleConfirmDelete = () => {
    if (!deletingProduct) return;
    const idToDelete = deletingProduct.id;
    onDeleteProduct(idToDelete);
    if (selectedProductId === idToDelete) {
      const remaining = ledger.products.filter((p) => p.id !== idToDelete);
      setSelectedProductId(remaining[0]?.id || null);
    }
    setDeletingProduct(null);
  };

  const selectedProduct = ledger.products.find((p) => p.id === selectedProductId) || null;
  const movements = selectedProductId ? ledgerState.productMovements[selectedProductId] || [] : [];

  const inventorySearchItems = useMemo(
    () =>
      buildProductSearchItems(
        ledger.products,
        (id) => monthSnapshot.closingInventoryByProduct[id],
        lang
      ),
    [ledger.products, monthSnapshot.closingInventoryByProduct, lang]
  );

  const productCorpusWords = useMemo(
    () => extractVocabularyWords(ledger.products.map((p) => p.name), lang),
    [ledger.products, lang]
  );

  const customProductClusters = useMemo(
    () => ledger.customProductClusters || [],
    [ledger.customProductClusters]
  );
  const dismissedAutoClusterKeys = useMemo(
    () => ledger.dismissedAutoClusterKeys || [],
    [ledger.dismissedAutoClusterKeys]
  );

  const inventoryClusters = useMemo(
    () =>
      buildInventoryClusters(
        ledger.products,
        (id) => monthSnapshot.closingInventoryByProduct[id],
        {
          customClusters: customProductClusters,
          dismissedAutoClusterKeys,
        }
      ),
    [ledger.products, monthSnapshot.closingInventoryByProduct, customProductClusters, dismissedAutoClusterKeys]
  );

  const openCreateGroupModal = () => {
    setEditingClusterId(undefined);
    setPromotingAutoKey(undefined);
    setGroupNameDraft('');
    setGroupNameAltDraft(undefined);
    setGroupSelectedProductIds([]);
    setGroupNameWarning(false);
    setGroupModalError(null);
    setGroupMemberSearch('');
    setGroupModalOpen(true);
  };

  const openEditGroupModal = (cluster: InventoryCluster) => {
    const customCluster =
      cluster.source === 'custom' && cluster.customClusterId
        ? customProductClusters.find((c) => c.id === cluster.customClusterId)
        : undefined;
    setEditingClusterId(customCluster?.id);
    setPromotingAutoKey(cluster.source === 'auto' ? cluster.autoKey : customCluster?.autoKey);
    const primaryLabel = lang === 'bn' ? cluster.labelBn : cluster.labelEn;
    setGroupNameDraft(primaryLabel);
    setGroupNameAltDraft(
      lang === 'en'
        ? cluster.labelBn
        : containsEnglishLetters(cluster.labelEn)
        ? cluster.labelEn
        : undefined
    );
    setGroupSelectedProductIds(cluster.items.map((it) => it.product.id));
    setGroupNameWarning(false);
    setGroupModalError(null);
    setGroupMemberSearch('');
    setGroupModalOpen(true);
  };

  const handleSaveGroupModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateProductGrouping) return;
    setGroupModalError(null);
    const cleanInput = normalizeBanglaNFC(groupNameDraft.trim());
    if (
      lang === 'bn' &&
      (groupNameWarning || (cleanInput && !isStrictBanglaTextValid(cleanInput)))
    ) {
      setGroupModalError({
        fieldId: 'group-modal-name-input',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'গ্রুপের নাম শুধুমাত্র বাংলায় লিখুন।',
      });
      return;
    }
    if (!cleanInput) {
      setGroupModalError({
        fieldId: 'group-modal-name-input',
        message: lang === 'bn' ? 'গ্রুপের নাম আবশ্যক।' : 'Group name is required.',
        suggestion:
          lang === 'bn'
            ? 'গ্রুপের জন্য একটি নাম লিখুন।'
            : 'Enter a name for this product group.',
      });
      return;
    }

    const nameEn =
      lang === 'en'
        ? cleanInput
        : groupNameAltDraft?.trim()
        ? normalizeAndAutoCorrectProfileText(groupNameAltDraft.trim(), 'product').trim()
        : localizeLedgerText(cleanInput, 'en', 'product');
    const nameBn =
      lang === 'bn'
        ? cleanInput
        : groupNameAltDraft?.trim()
        ? normalizeBanglaNFC(groupNameAltDraft.trim())
        : localizeLedgerText(cleanInput, 'bn', 'product');

    if (containsEnglishLetters(nameEn) && containsBanglaChars(nameBn)) {
      registerBilingualPair(nameEn, nameBn);
    }

    const result = upsertCustomProductCluster({
      clusterId: editingClusterId,
      autoKeyToPromote: promotingAutoKey,
      name: nameEn,
      nameBn,
      productIds: groupSelectedProductIds,
      customClusters: customProductClusters,
      dismissedAutoClusterKeys,
      products: ledger.products,
    });

    onUpdateProductGrouping({
      ...result,
      auditSummary: `${editingClusterId ? 'Updated' : 'Created'} product group "${nameEn}" (${groupSelectedProductIds.length} products)`,
    });

    const createdOrUpdated = result.customProductClusters.find(
      (c) =>
        (editingClusterId && c.id === editingClusterId) ||
        (!editingClusterId && promotingAutoKey && c.autoKey === promotingAutoKey) ||
        c.name === nameEn
    );
    if (createdOrUpdated) {
      setExpandedGroups((prev) => ({ ...prev, [createdOrUpdated.id]: true }));
    }
    setGroupModalOpen(false);
  };

  const handleConfirmDeleteCluster = () => {
    if (!deletingCluster || !onUpdateProductGrouping) return;
    const result = deleteOrDismissProductCluster({
      clusterId: deletingCluster.customClusterId,
      autoKey: deletingCluster.autoKey,
      customClusters: customProductClusters,
      dismissedAutoClusterKeys,
      products: ledger.products,
    });
    onUpdateProductGrouping({
      ...result,
      auditSummary: `${deletingCluster.source === 'custom' ? 'Deleted' : 'Ungrouped'} product group "${deletingCluster.labelEn}"`,
    });
    setDeletingCluster(null);
  };

  const groupClusters = useMemo(
    () => inventoryClusters.filter((c) => c.isGroup),
    [inventoryClusters]
  );

  const defaultExpanded = false;
  const isClusterExpanded = (key: string) =>
    key in expandedGroups ? Boolean(expandedGroups[key]) : defaultExpanded;

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => ({
      ...prev,
      [key]: !(key in prev ? Boolean(prev[key]) : defaultExpanded),
    }));
  };

  const allGroupsExpanded =
    groupClusters.length > 0 && groupClusters.every((c) => isClusterExpanded(c.key));

  const setAllGroupsExpanded = (expand: boolean) => {
    const next: Record<string, boolean> = {};
    for (const c of groupClusters) {
      next[c.key] = expand;
    }
    setExpandedGroups(next);
  };

  const partyDirectory = useMemo(() => {
    const supMap = new Map<
      string,
      {
        name: string;
        nameBn?: string;
        entityName?: string;
        entityNameBn?: string;
        phone?: string;
        sourceType?: SupplySourceType;
      }
    >();
    for (const s of ledger.savedSuppliers || []) {
      const k = normalizePartyKey(s.name);
      if (k) {
        supMap.set(k, {
          name: s.name,
          nameBn: s.nameBn,
          entityName: s.entityName,
          entityNameBn: s.entityNameBn,
          phone: s.phone,
          sourceType: s.sourceType,
        });
      }
    }
    for (const p of ledger.purchases) {
      const k = normalizePartyKey(p.supplierName);
      if (!k) continue;
      const prev = supMap.get(k);
      if (!prev) {
        supMap.set(k, {
          name: p.supplierName,
          nameBn: p.supplierNameBn,
          entityName: p.supplierEntity,
          entityNameBn: p.supplierEntityBn,
          phone: p.phone,
          sourceType: p.supplySourceType,
        });
      } else {
        if (!prev.nameBn && p.supplierNameBn) prev.nameBn = p.supplierNameBn;
        if (!prev.entityNameBn && p.supplierEntityBn) prev.entityNameBn = p.supplierEntityBn;
      }
    }

    const custMap = new Map<
      string,
      {
        name: string;
        nameBn?: string;
        entityName?: string;
        entityNameBn?: string;
        phone?: string;
      }
    >();
    for (const c of ledger.savedCustomers || []) {
      const k = normalizePartyKey(c.name);
      if (k) {
        custMap.set(k, {
          name: c.name,
          nameBn: c.nameBn,
          entityName: c.entityName,
          entityNameBn: c.entityNameBn,
          phone: c.phone,
        });
      }
    }
    const saleCustomerBn = new Map<string, { nameBn?: string; entityNameBn?: string }>();
    for (const s of ledger.sales) {
      const k = normalizePartyKey(s.customerName);
      if (!k) continue;
      const cur = saleCustomerBn.get(k) || {};
      if (!cur.nameBn && s.customerNameBn) cur.nameBn = s.customerNameBn;
      if (!cur.entityNameBn && s.customerEntityBn) cur.entityNameBn = s.customerEntityBn;
      saleCustomerBn.set(k, cur);
      const saved = custMap.get(k);
      if (saved) {
        if (!saved.nameBn && s.customerNameBn) saved.nameBn = s.customerNameBn;
        if (!saved.entityNameBn && s.customerEntityBn) saved.entityNameBn = s.customerEntityBn;
      }
    }

    return {
      suppliers: Array.from(supMap.values()),
      savedCustomers: Array.from(custMap.values()),
      supMap,
      custMap,
      saleCustomerBn,
    };
  }, [ledger.savedSuppliers, ledger.purchases, ledger.savedCustomers, ledger.sales]);

  const deletingStats = deletingProduct
    ? {
        purchasesCount: ledger.purchases.filter((p) => p.productId === deletingProduct.id).length,
        salesCount: ledger.sales.filter((s) => s.productId === deletingProduct.id).length,
      }
    : { purchasesCount: 0, salesCount: 0 };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--text-muted)]">
            {formatMonthLabel(selectedMonth, lang)} ·{' '}
            {lang === 'bn' ? 'চলমান গড় ক্রয়মূল্য পদ্ধতি' : 'Moving Weighted Average Cost Method'}
          </p>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">{t('inventory', lang)}</h2>
          <PageHeaderBrush />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isFirstMonth && (
            <button
              type="button"
              onClick={() => {
                setOpenWarnings({ name: false, unit: false, qty: false, cost: false });
                setOpenError(null);
                setShowOpeningModal(true);
              }}
              className="aez-btn-brush min-h-[44px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('openingBalance', lang)}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="inventory-add-product-btn"
            onClick={() => onGoToPurchaseNewProduct?.()}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('addGood', lang)}</span>
          </button>
        </div>
      </div>

      {/* Summary Totals */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs text-[var(--text-muted)]">
            {lang === 'bn' ? 'মোট পণ্য সংখ্যা' : 'Total Products'}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num">{formatNumber(ledger.products.length, lang)}</div>
        </div>
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs text-[var(--text-muted)]">
            {lang === 'bn' ? 'মাস শুরুর মজুদ মূল্য' : 'Opening Inventory Value'}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num">
            {formatBDT(monthSnapshot.totalOpeningInventoryValue, lang)}
          </div>
        </div>
        <div className="aez-card-decorated rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <CardBrushAccents corners="tr" tone="subtle" />
          <div className="text-xs text-[var(--text-muted)]">
            {lang === 'bn' ? 'মাস শেষের / বর্তমান মজুদ মূল্য' : 'Closing / Current Inventory Value'}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num text-[var(--accent-ink)]">
            {formatBDT(monthSnapshot.totalClosingInventoryValue, lang)}
          </div>
        </div>
      </div>

      {/* Spreadsheet-style Grouped Inventory Valuation Sheet */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] rounded-t-2xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {lang === 'bn'
                ? 'পণ্য তালিকা (বিস্তারিত দেখতে গ্রুপ বা পণ্যে ক্লিক করুন)'
                : 'Inventory Valuation Sheet (Click any group or product row)'}
            </h3>
            {groupClusters.length >= 1 && (
              <button
                type="button"
                onClick={() => setAllGroupsExpanded(!allGroupsExpanded)}
                className="text-xs font-semibold px-2.5 py-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface)] text-[var(--text-secondary)] cursor-pointer whitespace-nowrap"
              >
                {allGroupsExpanded
                  ? lang === 'bn'
                    ? 'সব সংকুচিত করুন'
                    : 'Collapse All'
                  : lang === 'bn'
                  ? 'সব প্রসারিত করুন'
                  : 'Expand All'}
              </button>
            )}
            {onUpdateProductGrouping && (
              <button
                type="button"
                data-testid="inventory-new-group-btn"
                onClick={openCreateGroupModal}
                className="text-xs font-semibold px-2.5 py-1.5 rounded-md border border-[var(--accent-border)] bg-[var(--accent-soft)]/70 hover:bg-[var(--accent-soft)] text-[var(--accent-ink)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'নতুন গ্রুপ' : 'New Group'}</span>
              </button>
            )}
          </div>
          {ledger.products.length > 0 && (
            <FuzzySearchDropdown
              id="inventory-product-search"
              testId="inventory-product-search"
              items={inventorySearchItems}
              corpusWords={productCorpusWords}
              selectedId={selectedProductId}
              syncInputWithSelected={false}
              onSelect={(item) => {
                const parentCluster = inventoryClusters.find((c) =>
                  c.items.some((r) => r.product.id === item.id)
                );
                if (parentCluster?.isGroup) {
                  setExpandedGroups((prev) => ({ ...prev, [parentCluster.key]: true }));
                }
                setSelectedProductId(item.id);
                window.setTimeout(() => {
                  const rowEl = document.querySelector(`[data-testid="inventory-row-${item.id}"]`);
                  rowEl?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                }, 40);
              }}
              onEditItem={(item, patch) => {
                onQuickEditProduct?.(item.id, patch);
              }}
              lang={lang}
              ariaLabel={lang === 'bn' ? 'ইনভেন্টরি পণ্য খুঁজুন' : 'Search inventory items'}
              placeholder={
                lang === 'bn'
                  ? 'নাম বা কোড দিয়ে পণ্য খুঁজুন...'
                  : 'Search inventory by name or SKU...'
              }
              inputClassName="!min-h-[40px]"
              dropdownClassName="sm:left-auto sm:right-0 sm:min-w-[380px]"
              className="w-full sm:w-80 shrink-0"
            />
          )}
        </div>
        {ledger.products.length === 0 && customProductClusters.length === 0 ? (
          <p className="p-6 text-sm text-[var(--text-muted)] text-center rounded-b-2xl">
            {lang === 'bn'
              ? 'কোনো পণ্য যুক্ত করা হয়নি। শুরু করতে "প্রারম্ভিক ব্যালেন্স" অথবা "নতুন পণ্য যোগ করুন" বাটনে ক্লিক করুন।'
              : 'No products yet. Click "Opening Balance" or "Add New Product" to start.'}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-b-2xl">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
                  <th className="py-2.5 px-4 font-semibold">{lang === 'bn' ? 'পণ্য' : 'Product'}</th>
                  <th className="py-2.5 px-4 font-semibold">{t('unit', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('quantity', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('avgCostPerUnit', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('totalStockValue', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{lang === 'bn' ? 'কার্যক্রম' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {inventoryClusters.map((cluster) => {
                  const renderProductRow = (
                    p: Product,
                    st: { quantity: number; avgCost: number; totalValue: number },
                    indented: boolean
                  ) => {
                    const isSelected = selectedProductId === p.id;
                    const isOutOfStock = st.quantity <= 0.0001;
                    const localizedName = resolveLocalizedRecordField(p.name, p.nameBn, lang, 'product');
                    return (
                      <tr
                        key={p.id}
                        onClick={() => setSelectedProductId(p.id)}
                        data-testid={`inventory-row-${p.id}`}
                        data-out-of-stock={isOutOfStock ? 'true' : 'false'}
                        aria-selected={isSelected}
                        className={`cursor-pointer transition-colors ${
                          isOutOfStock
                            ? isSelected
                              ? 'bg-red-100 hover:bg-red-100 border-l-4 border-l-red-600'
                              : 'bg-red-50/90 hover:bg-red-100/80 border-l-4 border-l-red-500'
                            : isSelected
                            ? 'bg-[var(--accent-soft)]/70'
                            : 'hover:bg-[var(--bg-subtle)]/75'
                        }`}
                      >
                        <td className={`py-2.5 pr-4 font-medium ${indented ? 'pl-9 sm:pl-11' : 'px-4'}`}>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedProductId(p.id);
                              }}
                              className={`text-left font-semibold underline-offset-2 hover:underline cursor-pointer whitespace-normal break-words ${
                                isOutOfStock
                                  ? 'text-red-700 hover:text-red-900 font-bold'
                                  : 'text-[var(--text-primary)] hover:text-[var(--accent)]'
                              }`}
                            >
                              {localizedName}
                            </button>
                            {isOutOfStock && (
                              <span
                                data-testid={`inventory-zero-badge-${p.id}`}
                                className="inline-flex items-center px-1.5 py-0.5 rounded bg-red-100 text-red-800 border border-red-300 text-[10px] font-bold whitespace-nowrap"
                              >
                                {lang === 'bn' ? 'মজুদ ০' : 'Out of Stock'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td
                          className={`py-2.5 px-4 ${
                            isOutOfStock ? 'text-red-700/90 font-medium' : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {getUnitDisplayLabel(p.unit, lang)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono-num ${
                            isOutOfStock ? 'text-red-700 font-bold' : ''
                          }`}
                        >
                          {formatNumber(st.quantity, lang)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono-num ${
                            isOutOfStock ? 'text-red-700/90' : ''
                          }`}
                        >
                          {formatBDT(st.avgCost, lang)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono-num font-semibold ${
                            isOutOfStock ? 'text-red-700' : ''
                          }`}
                        >
                          {formatBDT(st.totalValue, lang)}
                        </td>
                        <td
                          className="py-2.5 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {onGoToPurchaseProduct && (
                            <button
                              type="button"
                              data-testid={`inventory-purchase-product-${p.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onGoToPurchaseProduct(p.id);
                              }}
                              title={
                                lang === 'bn'
                                  ? `${localizedName} ক্রয় করুন`
                                  : `Purchase / restock ${localizedName}`
                              }
                              aria-label={
                                lang === 'bn'
                                  ? `${localizedName} ক্রয় পেজে যান`
                                  : `Go to purchase entry for ${localizedName}`
                              }
                              className="p-2 mr-0.5 rounded-lg text-emerald-700 hover:text-emerald-900 hover:bg-emerald-100/80 border border-transparent hover:border-emerald-300 cursor-pointer"
                            >
                              <Plus className="w-4 h-4 stroke-[2.5]" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(p);
                            }}
                            aria-label={`${lang === 'bn' ? 'সম্পাদনা' : 'Edit'} ${localizedName}`}
                            className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeletingProduct(p);
                            }}
                            aria-label={`${lang === 'bn' ? 'মুছুন' : 'Delete'} ${localizedName}`}
                            className="p-2 rounded-lg text-red-600 hover:text-red-800 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  };

                  if (!cluster.isGroup) {
                    const only = cluster.items[0];
                    return renderProductRow(only.product, only.stock, false);
                  }

                  const expanded = isClusterExpanded(cluster.key);
                  const groupTitle = getGroupDisplayLabel(cluster, lang);
                  const outOfStockCount = cluster.items.filter(
                    (it) => it.stock.quantity <= 0.0001
                  ).length;

                  return (
                    <React.Fragment key={cluster.key}>
                      <tr
                        className={
                          outOfStockCount > 0
                            ? 'bg-red-50/55 hover:bg-red-50/90 border-l-4 border-l-red-400'
                            : 'bg-[var(--bg-subtle)]/75 hover:bg-[var(--bg-subtle)]'
                        }
                      >
                        <td colSpan={6} className="p-0">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              data-testid={`inventory-group-bar-${cluster.key}`}
                              aria-expanded={expanded}
                              onClick={() => toggleGroup(cluster.key)}
                              className="flex-1 min-w-0 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-left cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                            >
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <ChevronDown
                                  className={`w-4 h-4 shrink-0 text-[var(--accent-ink)] transition-transform duration-150 ${
                                    expanded ? 'rotate-0' : '-rotate-90'
                                  }`}
                                />
                                <Layers className="w-4 h-4 shrink-0 text-[var(--accent-ink)]" />
                                <span className="font-bold text-sm text-[var(--text-primary)] whitespace-normal break-words">
                                  {groupTitle}
                                </span>
                                <span className="text-xs text-[var(--text-muted)] font-medium whitespace-nowrap tabular-nums">
                                  · {formatNumber(cluster.items.length, lang)}{' '}
                                  {lang === 'bn'
                                    ? 'টি পণ্য'
                                    : cluster.items.length === 1
                                    ? 'item'
                                    : 'items'}
                                  {cluster.source === 'custom'
                                    ? lang === 'bn'
                                      ? ' · কাস্টম'
                                      : ' · Custom'
                                    : ''}
                                </span>
                                {outOfStockCount > 0 && (
                                  <span
                                    data-testid={`group-zero-badge-${cluster.key}`}
                                    className="inline-flex items-center px-1.5 py-0.5 rounded bg-red-100 text-red-800 border border-red-300 text-[10px] font-bold whitespace-nowrap"
                                  >
                                    {lang === 'bn'
                                      ? `${formatNumber(outOfStockCount, lang)}টি মজুদ ০`
                                      : `${outOfStockCount} out of stock`}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-num">
                                {cluster.unitSummaries.length === 0 ? (
                                  <span
                                    data-testid={`group-total-summary-${cluster.key}`}
                                    className="text-[var(--text-muted)] font-semibold whitespace-nowrap"
                                  >
                                    {formatNumber(0, lang)} {lang === 'bn' ? 'টি' : 'qty'} ·{' '}
                                    <span className="text-[var(--accent-ink)] font-bold">
                                      {formatBDT(0, lang)}
                                    </span>
                                  </span>
                                ) : (
                                  <>
                                    {cluster.unitSummaries.map((us) => (
                                      <span
                                        key={us.unit}
                                        data-testid={`group-unit-summary-${cluster.key}-${us.unit.toLowerCase()}`}
                                        className="px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold whitespace-nowrap"
                                      >
                                        {getUnitDisplayLabel(us.unit, lang)} ·{' '}
                                        {formatNumber(us.totalQty, lang)} ·{' '}
                                        <span className="text-[var(--accent-ink)] font-bold">
                                          {formatBDT(us.totalValue, lang)}
                                        </span>
                                      </span>
                                    ))}
                                    {cluster.unitSummaries.length > 1 && (
                                      <span
                                        data-testid={`group-total-summary-${cluster.key}`}
                                        className="text-[var(--text-secondary)] font-bold whitespace-nowrap"
                                      >
                                        {lang === 'bn' ? 'মোট:' : 'Total:'}{' '}
                                        {formatNumber(cluster.totalQtyAllUnits, lang)} ·{' '}
                                        <span className="text-[var(--accent-ink)]">
                                          {formatBDT(cluster.totalValueAllUnits, lang)}
                                        </span>
                                      </span>
                                    )}
                                  </>
                                )}
                              </div>
                            </button>

                            {onUpdateProductGrouping && (
                              <div className="flex items-center gap-1 pr-3 shrink-0">
                                <button
                                  type="button"
                                  data-testid={`group-edit-btn-${cluster.key}`}
                                  onClick={() => openEditGroupModal(cluster)}
                                  aria-label={
                                    lang === 'bn'
                                      ? `${groupTitle} গ্রুপ সম্পাদনা করুন`
                                      : `Edit ${groupTitle} group`
                                  }
                                  title={lang === 'bn' ? 'গ্রুপ ও পণ্য সম্পাদনা' : 'Edit group & items'}
                                  className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface)] cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  data-testid={`group-delete-btn-${cluster.key}`}
                                  onClick={() => setDeletingCluster(cluster)}
                                  aria-label={
                                    lang === 'bn'
                                      ? `${groupTitle} গ্রুপ মুছুন`
                                      : `Delete or ungroup ${groupTitle}`
                                  }
                                  title={
                                    cluster.source === 'custom'
                                      ? lang === 'bn'
                                        ? 'গ্রুপ মুছুন (পণ্য থাকবে)'
                                        : 'Delete group (keeps products)'
                                      : lang === 'bn'
                                      ? 'স্বয়ংক্রিয় গ্রুপ আলাদা করুন'
                                      : 'Ungroup items'
                                  }
                                  className="p-2 rounded-lg text-red-600 hover:text-red-800 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>

                      {expanded && cluster.items.length === 0 && (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-3 pl-9 sm:pl-11 pr-4 text-xs text-[var(--text-muted)] italic"
                          >
                            {lang === 'bn'
                              ? 'এই গ্রুপে এখনো কোনো পণ্য যোগ করা হয়নি।'
                              : 'No products assigned to this group yet.'}
                          </td>
                        </tr>
                      )}

                      {expanded &&
                        cluster.items.map((item) =>
                          renderProductRow(item.product, item.stock, true)
                        )}

                      {expanded && (
                        <tr className="bg-[var(--bg-subtle)]/25">
                          <td colSpan={6} className="py-2 pl-9 sm:pl-11 pr-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                data-testid={`group-add-product-${cluster.key}`}
                                onClick={() =>
                                  onGoToPurchaseNewProduct?.({
                                    key: cluster.key,
                                    labelEn: cluster.labelEn,
                                    labelBn: cluster.labelBn,
                                    isCustom: cluster.source === 'custom',
                                    autoKey: cluster.autoKey,
                                  })
                                }
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-dashed border-[var(--accent-border)] bg-[var(--accent-soft)]/50 hover:bg-[var(--accent-soft)] text-[var(--accent-ink)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>
                                  {lang === 'bn'
                                    ? `${groupTitle} গ্রুপে নতুন পণ্য যোগ করুন`
                                    : `Add New Product to ${groupTitle}`}
                                </span>
                              </button>
                              {onUpdateProductGrouping && ledger.products.length > 0 && (
                                <button
                                  type="button"
                                  data-testid={`group-manage-items-${cluster.key}`}
                                  onClick={() => openEditGroupModal(cluster)}
                                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                  <span>
                                    {lang === 'bn' ? 'পণ্য বাছাই ও নাম পরিবর্তন' : 'Edit Group / Assign Items'}
                                  </span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Product Movement History Panel */}
      {selectedProduct && (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[var(--accent-ink)]" />
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                {t('movementHistory', lang)} · {resolveLocalizedRecordField(selectedProduct.name, selectedProduct.nameBn, lang, 'product')} ({getUnitDisplayLabel(selectedProduct.unit, lang)})
              </h3>
            </div>
          </div>

          {movements.length === 0 ? (
            <p className="p-5 text-xs text-[var(--text-muted)]">
              {lang === 'bn' ? 'এই পণ্যের কোনো লেনদেন এখনো হয়নি।' : 'No inventory movements recorded for this product yet.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
                    <th className="py-2 px-3 font-semibold">{t('date', lang)}</th>
                    <th className="py-2 px-3 font-semibold">{lang === 'bn' ? 'ধরন' : 'Type'}</th>
                    <th className="py-2 px-3 font-semibold">{lang === 'bn' ? 'বিবরণ / পক্ষ' : 'Party / Source'}</th>
                    <th className="py-2 px-3 font-semibold text-right">{lang === 'bn' ? 'যোগ (+)' : 'Qty Added'}</th>
                    <th className="py-2 px-3 font-semibold text-right">{lang === 'bn' ? 'বাদ (-)' : 'Qty Deducted'}</th>
                    <th className="py-2 px-3 font-semibold text-right">{lang === 'bn' ? 'গড় মূল্য (আগে → পরে)' : 'Avg Cost (Before → After)'}</th>
                    <th className="py-2 px-3 font-semibold text-right">{lang === 'bn' ? 'সমাপনী মজুদ' : 'Closing Qty'}</th>
                    <th className="py-2 px-3 font-semibold text-right">{lang === 'bn' ? 'সমাপনী মূল্য' : 'Closing Value'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {movements.map((m) => (
                    <tr key={m.id} className="hover:bg-[var(--bg-subtle)]/40">
                      <td className="py-2 px-3 font-mono-num whitespace-nowrap">{formatDateDDMMYYYY(m.date, lang)}</td>
                      <td className="py-2 px-3 font-medium capitalize">{getMovementTypeLabel(m.type, lang)}</td>
                      <td className="py-2 px-3">
                        {m.type === 'purchase' || m.type === 'sale' ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              data-testid={`movement-party-link-${m.id}`}
                              onClick={() =>
                                setProfileParty({
                                  role: m.type === 'purchase' ? 'supplier' : 'customer',
                                  name: m.partyName,
                                })
                              }
                              className="text-left font-semibold text-blue-600 hover:text-blue-800 underline underline-offset-2 cursor-pointer"
                            >
                              {resolveLocalizedRecordField(
                                m.partyName,
                                m.type === 'purchase'
                                  ? partyDirectory.supMap.get(normalizePartyKey(m.partyName))?.nameBn
                                  : partyDirectory.saleCustomerBn.get(normalizePartyKey(m.partyName))?.nameBn,
                                lang,
                                'person'
                              )}
                            </button>
                            {m.type === 'purchase' &&
                              (m.supplySourceType === 'factory' ? (
                                <span
                                  data-testid={`movement-source-factory-${m.id}`}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold"
                                >
                                  <Factory className="w-2.5 h-2.5" />
                                  <span>{lang === 'bn' ? 'কারখানা' : 'Factory'}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold">
                                  {lang === 'bn' ? 'ভেন্ডর' : 'Vendor'}
                                </span>
                              ))}
                          </div>
                        ) : (
                          getPartyDisplayLabel(m.partyName, lang)
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num text-emerald-700">
                        {m.qtyAdded > 0 ? `+${formatNumber(m.qtyAdded, lang)}` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num text-amber-700">
                        {m.qtyDeducted > 0 ? `-${formatNumber(m.qtyDeducted, lang)}` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num whitespace-nowrap">
                        {formatBDT(m.avgCostBefore, lang)} → <strong>{formatBDT(m.avgCostAfter, lang)}</strong>
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num font-semibold">
                        {formatNumber(m.closingQty, lang)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num font-semibold">
                        {formatBDT(m.closingValue, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Suppliers & Saved Customers Quick Directory */}
      {(partyDirectory.suppliers.length > 0 || partyDirectory.savedCustomers.length > 0) && (
        <div
          data-testid="inventory-parties-directory"
          className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[var(--accent-ink)]" />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {lang === 'bn'
                ? 'সরবরাহকারী ও সংরক্ষিত ক্রেতা তালিকা (ক্রয়-বিক্রয় ইতিহাস দেখতে ক্লিক করুন)'
                : 'Suppliers & Saved Customers (Click any name for Buy & Sell history)'}
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/35 p-3.5 space-y-2">
              <div className="text-xs font-bold text-[var(--text-secondary)]">
                {lang === 'bn' ? 'সরবরাহকারী' : 'Suppliers'} (
                {formatNumber(partyDirectory.suppliers.length, lang)})
              </div>
              {partyDirectory.suppliers.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  {lang === 'bn' ? 'কোনো সরবরাহকারী নেই।' : 'No suppliers recorded yet.'}
                </p>
              ) : (
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {partyDirectory.suppliers.map((sup) => (
                    <button
                      key={`sup-${sup.name}`}
                      type="button"
                      onClick={() => setProfileParty({ role: 'supplier', name: sup.name })}
                      className="text-left text-xs sm:text-sm font-semibold text-blue-600 hover:text-blue-800 underline underline-offset-2 cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <span>
                        {resolveLocalizedRecordField(sup.name, sup.nameBn, lang, 'person')}
                        {sup.entityName
                          ? ` (${resolveLocalizedRecordField(sup.entityName, sup.entityNameBn, lang, 'business')})`
                          : ''}
                      </span>
                      {sup.sourceType === 'factory' && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold no-underline">
                          <Factory className="w-2.5 h-2.5" />
                          <span>{lang === 'bn' ? 'কারখানা' : 'Factory'}</span>
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/35 p-3.5 space-y-2">
              <div className="text-xs font-bold text-[var(--text-secondary)]">
                {lang === 'bn' ? 'সংরক্ষিত ক্রেতা' : 'Saved Customers'} (
                {formatNumber(partyDirectory.savedCustomers.length, lang)})
              </div>
              {partyDirectory.savedCustomers.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  {lang === 'bn' ? 'কোনো সংরক্ষিত ক্রেতা নেই।' : 'No saved customers yet.'}
                </p>
              ) : (
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {partyDirectory.savedCustomers.map((cust) => (
                    <button
                      key={`cust-${cust.name}`}
                      type="button"
                      onClick={() => setProfileParty({ role: 'customer', name: cust.name })}
                      className="text-left text-xs sm:text-sm font-semibold text-blue-600 hover:text-blue-800 underline underline-offset-2 cursor-pointer"
                    >
                      {resolveLocalizedRecordField(cust.name, cust.nameBn, lang, 'person')}
                      {cust.entityName
                        ? ` (${resolveLocalizedRecordField(cust.entityName, cust.entityNameBn, lang, 'business')})`
                        : ''}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Opening Month's Inventory Balance Modal */}
      {showOpeningModal && (
        <DismissibleOverlay
          onClose={() => setShowOpeningModal(false)}
          ariaLabel={t('openingInventoryTitle', lang)}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {t('openingInventoryTitle', lang)}
              </h3>
              <button
                type="button"
                onClick={() => setShowOpeningModal(false)}
                aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                className="p-2 rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <FormErrorBanner error={openError} lang={lang} className="mb-3" />

            <form onSubmit={handleSaveOpening} noValidate className="space-y-4">
              <div>
                <label htmlFor="open-good-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('goodsName', lang)} *
                </label>
                <WordAutocompleteInput
                  id="open-good-name"
                  required
                  corpusWords={productCorpusWords}
                  value={openGoodName}
                  onChangeValue={(v) => {
                    setOpenGoodName(v);
                    setOpenGoodNameBn(undefined);
                  }}
                  lang={lang}
                  onWarningChange={(w) => setOpenWarnings((p) => ({ ...p, name: w }))}
                  placeholder={lang === 'bn' ? 'যেমন: মিনিকেট চাল' : 'e.g. Drill Machine / Miniket Rice'}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('open-good-name', openError?.fieldId)}`}
                  belowInput={
                    <PreRecordBanglaPreview
                      visible={true}
                      lang={lang}
                      englishValue={openGoodName}
                      domainHint="product"
                      customBn={openGoodNameBn}
                      onChangeCustomBn={setOpenGoodNameBn}
                      testId="open-good-bn-preview"
                    />
                  }
                />
              </div>

              <div>
                <label htmlFor="open-unit-select" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('unit', lang)} *
                </label>
                <UnitSelector
                  id="open-unit-select"
                  value={openUnit}
                  onChange={setOpenUnit}
                  lang={lang}
                  onWarningChange={(w) => setOpenWarnings((p) => ({ ...p, unit: w }))}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="open-qty" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {t('quantity', lang)} *
                  </label>
                  <LocalizedNumberInput
                    id="open-qty"
                    min="0.01"
                    step="any"
                    required
                    value={openQty}
                    onChangeValue={setOpenQty}
                    lang={lang}
                    onWarningChange={(w) => setOpenWarnings((p) => ({ ...p, qty: w }))}
                    className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num ${fieldHighlightClass('open-qty', openError?.fieldId)}`}
                  />
                </div>
                <div>
                  <label htmlFor="open-cost" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {t('totalPurchaseCost', lang)} *
                  </label>
                  <LocalizedNumberInput
                    id="open-cost"
                    min="0.01"
                    step="any"
                    required
                    value={openTotalCost}
                    onChangeValue={setOpenTotalCost}
                    lang={lang}
                    onWarningChange={(w) => setOpenWarnings((p) => ({ ...p, cost: w }))}
                    className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num ${fieldHighlightClass('open-cost', openError?.fieldId)}`}
                  />
                </div>
              </div>

              <div className="rounded-lg bg-[var(--bg-subtle)] p-3 flex justify-between items-center text-xs">
                <span className="text-[var(--text-secondary)]">{t('avgCostPerUnit', lang)}</span>
                <strong className="font-mono-num text-sm text-[var(--accent-ink)]">
                  {formatBDT(openAvgCost, lang)}
                </strong>
              </div>

              <button
                type="submit"
                disabled={hasOpenBanglaWarning}
                className="w-full min-h-[46px] rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {t('save', lang)}
              </button>
            </form>
          </div>
        </DismissibleOverlay>
      )}

      {/* Edit Product Modal */}
      {editingProduct && (
        <DismissibleOverlay
          onClose={() => setEditingProduct(null)}
          ariaLabel={lang === 'bn' ? 'পণ্য সম্পাদনা করুন' : 'Edit Product'}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {lang === 'bn' ? 'পণ্য সম্পাদনা করুন' : 'Edit Product'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                className="p-2 rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <FormErrorBanner error={editError} lang={lang} className="mb-3" />
            <form onSubmit={handleSaveEditProduct} noValidate className="space-y-4">
              <div>
                <label htmlFor="edit-prod-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('goodsName', lang)} *
                </label>
                <WordAutocompleteInput
                  id="edit-prod-name"
                  required
                  corpusWords={productCorpusWords}
                  value={editName}
                  onChangeValue={setEditName}
                  lang={lang}
                  onWarningChange={(w) => setEditWarnings((p) => ({ ...p, name: w }))}
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('edit-prod-name', editError?.fieldId)}`}
                  belowInput={
                    <PreRecordBanglaPreview
                      visible={true}
                      lang={lang}
                      englishValue={editName}
                      domainHint="product"
                      customBn={editNameBnDraft}
                      onChangeCustomBn={setEditNameBnDraft}
                      testId="edit-good-bn-preview"
                    />
                  }
                />
              </div>
              <div>
                <label htmlFor="edit-prod-unit-select" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('unit', lang)} *
                </label>
                <UnitSelector
                  id="edit-prod-unit-select"
                  value={editUnit}
                  onChange={setEditUnit}
                  lang={lang}
                  onWarningChange={(w) => setEditWarnings((p) => ({ ...p, unit: w }))}
                />
              </div>

              {(editOpeningId || isFirstMonth) && (
                <div className="pt-3 border-t border-[var(--border-hairline)] space-y-3">
                  <div className="text-xs font-semibold text-[var(--text-secondary)]">
                    {lang === 'bn' ? 'প্রারম্ভিক মজুদ সমন্বয় (ঐচ্ছিক)' : 'Opening Stock Adjustment (Optional)'}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="edit-open-qty" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                        {lang === 'bn' ? 'প্রারম্ভিক পরিমাণ' : 'Opening Qty'}
                      </label>
                      <LocalizedNumberInput
                        id="edit-open-qty"
                        min="0"
                        step="any"
                        value={editOpeningQty}
                        onChangeValue={setEditOpeningQty}
                        lang={lang}
                        onWarningChange={(w) => setEditWarnings((p) => ({ ...p, qty: w }))}
                        className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num ${fieldHighlightClass('edit-open-qty', editError?.fieldId)}`}
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-open-cost" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                        {lang === 'bn' ? 'প্রারম্ভিক মোট খরচ' : 'Opening Total Cost'}
                      </label>
                      <LocalizedNumberInput
                        id="edit-open-cost"
                        min="0"
                        step="any"
                        value={editOpeningCost}
                        onChangeValue={setEditOpeningCost}
                        lang={lang}
                        onWarningChange={(w) => setEditWarnings((p) => ({ ...p, cost: w }))}
                        className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num ${fieldHighlightClass('edit-open-cost', editError?.fieldId)}`}
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="flex-1 min-h-[44px] rounded-lg border border-[var(--border-hairline)] text-sm font-medium cursor-pointer"
                >
                  {t('cancel', lang)}
                </button>
                <button
                  type="submit"
                  disabled={hasEditBanglaWarning}
                  className="flex-1 min-h-[44px] rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {t('save', lang)}
                </button>
              </div>
            </form>
          </div>
        </DismissibleOverlay>
      )}

      {/* Create / Edit Custom Product Group Modal */}
      {groupModalOpen && (
        <DismissibleOverlay
          onClose={() => setGroupModalOpen(false)}
          ariaLabel={
            editingClusterId || promotingAutoKey
              ? lang === 'bn'
                ? 'পণ্যের গ্রুপ সম্পাদনা'
                : 'Edit Product Group'
              : lang === 'bn'
              ? 'নতুন পণ্যের গ্রুপ তৈরি'
              : 'Create Product Group'
          }
        >
          <div
            data-testid="inventory-group-modal"
            className="w-full max-w-lg rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {editingClusterId || promotingAutoKey
                  ? lang === 'bn'
                    ? 'পণ্যের গ্রুপ সম্পাদনা করুন'
                    : 'Edit Product Group'
                  : lang === 'bn'
                  ? 'নতুন পণ্যের গ্রুপ তৈরি করুন'
                  : 'Create Product Group'}
              </h3>
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                className="p-2 rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <FormErrorBanner error={groupModalError} lang={lang} />

            <form onSubmit={handleSaveGroupModal} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="group-modal-name-input"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                >
                  {lang === 'bn' ? 'গ্রুপের নাম *' : 'Group Name *'}
                </label>
                <BanglaTextInput
                  id="group-modal-name-input"
                  data-testid="group-modal-name-input"
                  type="text"
                  required
                  lang={lang}
                  domainHint="product"
                  value={groupNameDraft}
                  onChangeValue={setGroupNameDraft}
                  onWarningChange={setGroupNameWarning}
                  placeholder={
                    lang === 'bn'
                      ? 'যেমন: দরজা ও কাঠ বা রান্নার তেল'
                      : 'e.g. Doors & Frames or Cooking Oils'
                  }
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm ${fieldHighlightClass(
                    'group-modal-name-input',
                    groupModalError?.fieldId
                  )}`}
                />
                <PreRecordBanglaPreview
                  visible={true}
                  lang={lang}
                  englishValue={groupNameDraft}
                  domainHint="product"
                  customBn={groupNameAltDraft}
                  onChangeCustomBn={setGroupNameAltDraft}
                  testId="group-modal-alt-preview"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {lang === 'bn'
                      ? `গ্রুপে পণ্য নির্বাচন করুন (${formatNumber(groupSelectedProductIds.length, lang)}টি নির্বাচিত)`
                      : `Select products for this group (${groupSelectedProductIds.length} selected)`}
                  </span>
                  {groupSelectedProductIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setGroupSelectedProductIds([])}
                      className="text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
                    >
                      {lang === 'bn' ? 'সব বাদ দিন' : 'Clear all'}
                    </button>
                  )}
                </div>

                {ledger.products.length > 5 && (
                  <input
                    type="text"
                    value={groupMemberSearch}
                    onChange={(e) => setGroupMemberSearch(e.target.value)}
                    placeholder={lang === 'bn' ? 'পণ্য খুঁজুন...' : 'Filter products...'}
                    className="w-full min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs"
                  />
                )}

                {ledger.products.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-2">
                    {lang === 'bn'
                      ? 'এখনো কোনো পণ্য নেই। খালি গ্রুপ তৈরি করে পরে পণ্য যোগ করতে পারেন।'
                      : 'No products yet. You can create an empty group now and add products later.'}
                  </p>
                ) : (
                  <div className="max-h-56 overflow-y-auto rounded-xl border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
                    {ledger.products
                      .filter((p) => {
                        const q = groupMemberSearch.trim().toLowerCase();
                        if (!q) return true;
                        const labelEn = resolveLocalizedRecordField(p.name, p.nameBn, 'en', 'product').toLowerCase();
                        const labelBn = resolveLocalizedRecordField(p.name, p.nameBn, 'bn', 'product').toLowerCase();
                        return labelEn.includes(q) || labelBn.includes(q);
                      })
                      .map((p) => {
                        const checked = groupSelectedProductIds.includes(p.id);
                        const dispName = resolveLocalizedRecordField(p.name, p.nameBn, lang, 'product');
                        const st = monthSnapshot.closingInventoryByProduct[p.id];
                        return (
                          <label
                            key={p.id}
                            data-testid={`group-member-checkbox-${p.id}`}
                            className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-[var(--bg-subtle)]/60 cursor-pointer text-xs"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  setGroupSelectedProductIds((prev) =>
                                    prev.includes(p.id)
                                      ? prev.filter((id) => id !== p.id)
                                      : [...prev, p.id]
                                  );
                                }}
                                className="w-4 h-4 accent-[var(--accent)] rounded shrink-0"
                              />
                              <span className="font-semibold text-[var(--text-primary)] truncate">
                                {dispName}
                              </span>
                            </div>
                            <span className="font-mono-num text-[var(--text-muted)] shrink-0">
                              {formatNumber(st?.quantity || 0, lang)} {getUnitDisplayLabel(p.unit, lang)}
                            </span>
                          </label>
                        );
                      })}
                  </div>
                )}
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setGroupModalOpen(false)}
                  className="flex-1 min-h-[44px] rounded-lg border border-[var(--border-hairline)] text-sm font-medium cursor-pointer"
                >
                  {t('cancel', lang)}
                </button>
                <button
                  type="submit"
                  data-testid="group-modal-save-btn"
                  disabled={lang === 'bn' && groupNameWarning}
                  className="flex-1 min-h-[44px] rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {t('save', lang)}
                </button>
              </div>
            </form>
          </div>
        </DismissibleOverlay>
      )}

      {/* Delete Product Warning Modal */}
      <ConfirmDeleteModal
        open={Boolean(deletingProduct)}
        lang={lang}
        title={lang === 'bn' ? 'পণ্য মুছে ফেলার সতর্কতা' : 'Delete Product Warning'}
        message={
          deletingProduct
            ? `${
                lang === 'bn'
                  ? `আপনি কি নিশ্চিতভাবে "${resolveLocalizedRecordField(deletingProduct.name, deletingProduct.nameBn, 'bn', 'product')}" (${getUnitDisplayLabel(deletingProduct.unit, lang)}) মুছে ফেলতে চান?`
                  : `Are you sure you want to delete "${resolveLocalizedRecordField(deletingProduct.name, deletingProduct.nameBn, 'en', 'product')}" (${deletingProduct.unit})?`
              }${
                deletingStats.purchasesCount > 0 || deletingStats.salesCount > 0
                  ? lang === 'bn'
                    ? ` সতর্কতা: এই পণ্যের সাথে ${formatNumber(deletingStats.purchasesCount, lang)}টি ক্রয় ও ${formatNumber(deletingStats.salesCount, lang)}টি বিক্রয় রেকর্ড রয়েছে, সেগুলোও মুছে যাবে।`
                    : ` Warning: This item has ${deletingStats.purchasesCount} purchase(s) and ${deletingStats.salesCount} sale(s) that will also be deleted.`
                  : ''
              }`
            : ''
        }
        confirmLabel={t('delete', lang)}
        onCancel={() => setDeletingProduct(null)}
        onConfirm={handleConfirmDelete}
      />

      {/* Delete / Ungroup Product Group Warning Modal */}
      <ConfirmDeleteModal
        open={Boolean(deletingCluster)}
        lang={lang}
        title={
          deletingCluster?.source === 'custom'
            ? lang === 'bn'
              ? 'গ্রুপ মুছে ফেলার সতর্কতা'
              : 'Delete Product Group'
            : lang === 'bn'
            ? 'গ্রুপ আলাদা করার সতর্কতা'
            : 'Ungroup Products'
        }
        message={
          deletingCluster
            ? lang === 'bn'
              ? `আপনি কি নিশ্চিতভাবে "${getGroupDisplayLabel(deletingCluster, 'bn')}" গ্রুপটি সরাতে চান? গ্রুপের ভেতরের পণ্যগুলো মুছে যাবে না, শুধু তালিকা থেকে আলাদা দেখাবে।`
              : `Are you sure you want to remove the group "${getGroupDisplayLabel(deletingCluster, 'en')}"? The products inside it will NOT be deleted—they will remain in inventory as standalone items.`
            : ''
        }
        confirmLabel={
          deletingCluster?.source === 'custom'
            ? lang === 'bn'
              ? 'হ্যাঁ, গ্রুপ মুছুন'
              : 'Yes, Delete Group'
            : lang === 'bn'
            ? 'হ্যাঁ, আলাদা করুন'
            : 'Yes, Ungroup'
        }
        onCancel={() => setDeletingCluster(null)}
        onConfirm={handleConfirmDeleteCluster}
      />

      {profileParty && (
        <PartyProfileModal
          ledger={ledger}
          ledgerState={ledgerState}
          role={profileParty.role}
          partyName={profileParty.name}
          lang={lang}
          onUpdatePartyProfile={onUpdatePartyProfile}
          onRename={(nextName) =>
            setProfileParty((prev) => (prev ? { ...prev, name: nextName } : null))
          }
          onClose={() => setProfileParty(null)}
        />
      )}
    </div>
  );
};
