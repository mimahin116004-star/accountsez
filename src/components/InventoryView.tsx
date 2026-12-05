import React, { useMemo, useState } from 'react';
import { Edit2, History, Plus, Trash2, X } from 'lucide-react';
import type { Language, LedgerData, OpeningInventoryItem, Product, UnitType } from '../types/ledger';
import type { ComputedLedgerState, MonthSnapshot } from '../utils/accounting';
import { round2 } from '../utils/accounting';
import {
  BANGLA_ONLY_WARNING,
  isStrictBanglaTextValid,
  normalizeBanglaNFC,
} from '../utils/banglaInput';
import { localizeLedgerText, registerBilingualPair } from '../utils/bilingualEngine';
import { formatDateDDMMYYYY, formatMonthLabel } from '../utils/dateDhaka';
import { buildProductSearchItems } from '../utils/fuzzySearch';
import {
  formatBDT,
  formatNumber,
  getMovementTypeLabel,
  getPartyDisplayLabel,
  t,
} from '../utils/i18n';
import { getUnitDisplayLabel, isPresetUnit } from '../utils/units';
import { extractVocabularyWords } from '../utils/wordAutocomplete';
import { LocalizedNumberInput } from './BanglaInputs';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { DismissibleOverlay } from './DismissibleOverlay';
import { FuzzySearchDropdown } from './FuzzySearchDropdown';
import { UnitSelector } from './UnitSelector';
import { WordAutocompleteInput } from './WordAutocompleteInput';

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  monthSnapshot: MonthSnapshot;
  selectedMonth: string;
  lang: Language;
  onAddProduct: (product: Product) => void;
  onAddOpeningInventory: (product: Product, opening: OpeningInventoryItem) => void;
  onEditProduct: (updatedProduct: Product, updatedOpening?: OpeningInventoryItem | null) => void;
  onDeleteProduct: (productId: string) => void;
}

export const InventoryView: React.FC<Props> = ({
  ledger,
  ledgerState,
  monthSnapshot,
  selectedMonth,
  lang,
  onAddProduct,
  onAddOpeningInventory,
  onEditProduct,
  onDeleteProduct,
}) => {
  const [showOpeningModal, setShowOpeningModal] = useState(false);
  const [showNewProductModal, setShowNewProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);

  const [selectedProductId, setSelectedProductId] = useState<string | null>(
    ledger.products[0]?.id || null
  );

  // Opening balance modal form state
  const [openGoodName, setOpenGoodName] = useState('');
  const [openUnit, setOpenUnit] = useState<UnitType>('Piece');
  const [openQty, setOpenQty] = useState('');
  const [openTotalCost, setOpenTotalCost] = useState('');
  const [openError, setOpenError] = useState('');
  const [openWarnings, setOpenWarnings] = useState({
    name: false,
    unit: false,
    qty: false,
    cost: false,
  });

  // New fixed product modal state
  const [newProdName, setNewProdName] = useState('');
  const [newProdUnit, setNewProdUnit] = useState<UnitType>('Piece');
  const [newProdError, setNewProdError] = useState('');
  const [newProdWarnings, setNewProdWarnings] = useState({
    name: false,
    unit: false,
  });

  // Edit product modal state
  const [editName, setEditName] = useState('');
  const [editUnit, setEditUnit] = useState<UnitType>('Piece');
  const [editOpeningId, setEditOpeningId] = useState<string | null>(null);
  const [editOpeningQty, setEditOpeningQty] = useState('');
  const [editOpeningCost, setEditOpeningCost] = useState('');
  const [editError, setEditError] = useState('');
  const [editWarnings, setEditWarnings] = useState({
    name: false,
    unit: false,
    qty: false,
    cost: false,
  });

  const hasOpenBanglaWarning =
    lang === 'bn' && Object.values(openWarnings).some(Boolean);
  const hasNewProdBanglaWarning =
    lang === 'bn' && Object.values(newProdWarnings).some(Boolean);
  const hasEditBanglaWarning =
    lang === 'bn' && Object.values(editWarnings).some(Boolean);

  const isFirstMonth = selectedMonth === ledger.profile.initialMonthKey;
  const openQtyNum = Math.max(0, Number(openQty) || 0);
  const openCostNum = Math.max(0, Number(openTotalCost) || 0);
  const openAvgCost = openQtyNum > 0 ? openCostNum / openQtyNum : 0;

  const handleSaveOpening = (e: React.FormEvent) => {
    e.preventDefault();
    setOpenError('');
    const normalizedGoodName = normalizeBanglaNFC(openGoodName.trim());
    const normalizedUnit = normalizeBanglaNFC(openUnit.trim());
    if (!normalizedGoodName) {
      setOpenError(lang === 'bn' ? 'পণ্যের নাম আবশ্যক।' : 'Name of Good is required.');
      return;
    }
    if (!normalizedUnit) {
      setOpenError(lang === 'bn' ? 'একক নির্বাচন বা লিখুন।' : 'Unit is required.');
      return;
    }
    if (
      lang === 'bn' &&
      (hasOpenBanglaWarning ||
        !isStrictBanglaTextValid(normalizedGoodName) ||
        !isStrictBanglaTextValid(normalizedUnit))
    ) {
      setOpenError(BANGLA_ONLY_WARNING);
      return;
    }
    if (openQtyNum <= 0 || openCostNum <= 0) {
      setOpenError(
        lang === 'bn'
          ? 'পরিমাণ এবং মোট ক্রয় মূল্য ০-এর বেশি হতে হবে।'
          : 'Total Quantity and Total Purchase Cost must be greater than zero.'
      );
      return;
    }

    const existingProd = ledger.products.find((p) => {
      const target = normalizedGoodName.toLowerCase();
      return [
        p.name,
        localizeLedgerText(p.name, 'en', 'product'),
        localizeLedgerText(p.name, 'bn', 'product'),
      ].some((cand) => normalizeBanglaNFC(cand.trim()).toLowerCase() === target);
    });
    const now = new Date().toISOString();
    const product: Product = existingProd || {
      id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: normalizedGoodName,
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
    setOpenUnit('Piece');
    setOpenQty('');
    setOpenTotalCost('');
    setOpenWarnings({ name: false, unit: false, qty: false, cost: false });
    setShowOpeningModal(false);
  };

  const handleSaveNewProduct = (e: React.FormEvent) => {
    e.preventDefault();
    setNewProdError('');
    const normalizedName = normalizeBanglaNFC(newProdName.trim());
    const normalizedUnit = normalizeBanglaNFC(newProdUnit.trim());
    if (!normalizedName) {
      setNewProdError(lang === 'bn' ? 'পণ্যের নাম আবশ্যক।' : 'Product name is required.');
      return;
    }
    if (!normalizedUnit) {
      setNewProdError(lang === 'bn' ? 'একক আবশ্যক।' : 'Unit is required.');
      return;
    }
    if (
      lang === 'bn' &&
      (hasNewProdBanglaWarning ||
        !isStrictBanglaTextValid(normalizedName) ||
        !isStrictBanglaTextValid(normalizedUnit))
    ) {
      setNewProdError(BANGLA_ONLY_WARNING);
      return;
    }
    if (
      ledger.products.some((p) => {
        const target = normalizedName.toLowerCase();
        return [
          p.name,
          localizeLedgerText(p.name, 'en', 'product'),
          localizeLedgerText(p.name, 'bn', 'product'),
        ].some((cand) => normalizeBanglaNFC(cand.trim()).toLowerCase() === target);
      })
    ) {
      setNewProdError(lang === 'bn' ? 'এই নামের পণ্য ইতিমধ্যেই আছে।' : 'A product with this name already exists.');
      return;
    }
    const product: Product = {
      id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: normalizedName,
      unit: normalizedUnit,
      createdAt: new Date().toISOString(),
    };
    onAddProduct(product);
    setSelectedProductId(product.id);
    setNewProdName('');
    setNewProdUnit('Piece');
    setNewProdWarnings({ name: false, unit: false });
    setShowNewProductModal(false);
  };

  const openEditModal = (product: Product) => {
    const existingOpen = ledger.openingInventory.find((o) => o.productId === product.id);
    setEditingProduct(product);
    setEditName(localizeLedgerText(product.name, lang, 'product'));
    setEditUnit(
      isPresetUnit(product.unit)
        ? product.unit
        : localizeLedgerText(product.unit, lang, 'product')
    );
    setEditOpeningId(existingOpen?.id || null);
    setEditOpeningQty(existingOpen ? String(existingOpen.quantity) : '');
    setEditOpeningCost(existingOpen ? String(existingOpen.totalCost) : '');
    setEditError('');
    setEditWarnings({ name: false, unit: false, qty: false, cost: false });
  };

  const handleSaveEditProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    setEditError('');

    const trimmedName = normalizeBanglaNFC(editName.trim());
    const trimmedUnit = normalizeBanglaNFC(editUnit.trim());
    if (!trimmedName) {
      setEditError(lang === 'bn' ? 'পণ্যের নাম আবশ্যক।' : 'Product name is required.');
      return;
    }
    if (!trimmedUnit) {
      setEditError(lang === 'bn' ? 'পণ্যের একক আবশ্যক।' : 'Unit is required.');
      return;
    }
    if (
      lang === 'bn' &&
      (hasEditBanglaWarning ||
        !isStrictBanglaTextValid(trimmedName) ||
        !isStrictBanglaTextValid(trimmedUnit))
    ) {
      setEditError(BANGLA_ONLY_WARNING);
      return;
    }
    if (
      ledger.products.some(
        (p) =>
          p.id !== editingProduct.id &&
          [
            p.name,
            localizeLedgerText(p.name, 'en', 'product'),
            localizeLedgerText(p.name, 'bn', 'product'),
          ].some((cand) => normalizeBanglaNFC(cand.trim()).toLowerCase() === trimmedName.toLowerCase())
      )
    ) {
      setEditError(lang === 'bn' ? 'এই নামের আরেকটি পণ্য ইতিমধ্যেই আছে।' : 'Another product with this name already exists.');
      return;
    }

    if (editingProduct.name !== trimmedName) {
      registerBilingualPair(editingProduct.name, trimmedName);
    }

    let updatedOpening: OpeningInventoryItem | null = null;
    if (editOpeningId || (isFirstMonth && (editOpeningQty.trim() !== '' || editOpeningCost.trim() !== ''))) {
      const q = Math.max(0, Number(editOpeningQty) || 0);
      const c = Math.max(0, Number(editOpeningCost) || 0);
      if (q < 0 || c < 0) {
        setEditError(lang === 'bn' ? 'পরিমাণ ও মূল্য ঋণাত্মক হতে পারবে না।' : 'Opening quantity and cost cannot be negative.');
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
        name: trimmedName,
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
                setOpenError('');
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
            onClick={() => {
              setNewProdWarnings({ name: false, unit: false });
              setNewProdError('');
              setShowNewProductModal(true);
            }}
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

      {/* Spreadsheet-style Inventory Valuation Sheet */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] rounded-t-2xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            {lang === 'bn'
              ? 'পণ্য তালিকা (বিস্তারিত দেখতে যেকোনো পণ্যের সারিতে ক্লিক করুন)'
              : 'Inventory Valuation Sheet (Click any product row to view movement history)'}
          </h3>
          {ledger.products.length > 0 && (
            <FuzzySearchDropdown
              id="inventory-product-search"
              testId="inventory-product-search"
              items={inventorySearchItems}
              corpusWords={productCorpusWords}
              selectedId={selectedProductId}
              syncInputWithSelected={false}
              onSelect={(item) => {
                setSelectedProductId(item.id);
                window.setTimeout(() => {
                  const rowEl = document.querySelector(`[data-testid="inventory-row-${item.id}"]`);
                  rowEl?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                }, 20);
              }}
              lang={lang}
              ariaLabel={lang === 'bn' ? 'ইনভেন্টরি পণ্য খুঁজুন' : 'Search inventory items'}
              placeholder={
                lang === 'bn'
                  ? 'নাম বা কোড দিয়ে পণ্য খুঁজুন...'
                  : 'Search inventory by name or SKU...'
              }
              inputClassName="!min-h-[40px]"
              dropdownClassName="sm:left-auto sm:right-0 sm:min-w-[360px]"
              className="w-full sm:w-80 shrink-0"
            />
          )}
        </div>
        {ledger.products.length === 0 ? (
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
                {ledger.products.map((p) => {
                  const st = monthSnapshot.closingInventoryByProduct[p.id] || {
                    quantity: 0,
                    avgCost: 0,
                    totalValue: 0,
                  };
                  const isSelected = selectedProductId === p.id;
                  return (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedProductId(p.id)}
                      data-testid={`inventory-row-${p.id}`}
                      aria-selected={isSelected}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[var(--accent-soft)]/70'
                          : 'hover:bg-[var(--bg-subtle)]/75'
                      }`}
                    >
                      <td className="py-2.5 px-4 font-medium">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedProductId(p.id);
                          }}
                          className="text-left font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] underline-offset-2 hover:underline cursor-pointer"
                        >
                          {localizeLedgerText(p.name, lang, 'product')}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-[var(--text-secondary)]">{getUnitDisplayLabel(p.unit, lang)}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">
                        {formatNumber(st.quantity, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num">
                        {formatBDT(st.avgCost, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                        {formatBDT(st.totalValue, lang)}
                      </td>
                      <td
                        className="py-2.5 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(p);
                          }}
                          aria-label={`${lang === 'bn' ? 'সম্পাদনা' : 'Edit'} ${localizeLedgerText(p.name, lang, 'product')}`}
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
                          aria-label={`${lang === 'bn' ? 'মুছুন' : 'Delete'} ${localizeLedgerText(p.name, lang, 'product')}`}
                          className="p-2 rounded-lg text-red-600 hover:text-red-800 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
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
                {t('movementHistory', lang)} · {localizeLedgerText(selectedProduct.name, lang, 'product')} ({getUnitDisplayLabel(selectedProduct.unit, lang)})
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
                      <td className="py-2 px-3">{getPartyDisplayLabel(m.partyName, lang)}</td>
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

            {openError && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {openError}
              </div>
            )}

            <form onSubmit={handleSaveOpening} className="space-y-4">
              <div>
                <label htmlFor="open-good-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('goodsName', lang)} *
                </label>
                <WordAutocompleteInput
                  id="open-good-name"
                  required
                  corpusWords={productCorpusWords}
                  value={openGoodName}
                  onChangeValue={setOpenGoodName}
                  lang={lang}
                  onWarningChange={(w) => setOpenWarnings((p) => ({ ...p, name: w }))}
                  placeholder={lang === 'bn' ? 'যেমন: মিনিকেট চাল' : 'e.g. Drill Machine / Miniket Rice'}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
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
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num"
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
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num"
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

      {/* Add New Fixed Product Modal */}
      {showNewProductModal && (
        <DismissibleOverlay
          onClose={() => setShowNewProductModal(false)}
          ariaLabel={t('addGood', lang)}
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[var(--text-primary)]">{t('addGood', lang)}</h3>
              <button
                type="button"
                onClick={() => setShowNewProductModal(false)}
                aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                className="p-2 rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {newProdError && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {newProdError}
              </div>
            )}
            <form onSubmit={handleSaveNewProduct} className="space-y-4">
              <div>
                <label htmlFor="new-prod-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('goodsName', lang)} *
                </label>
                <WordAutocompleteInput
                  id="new-prod-name"
                  required
                  corpusWords={productCorpusWords}
                  value={newProdName}
                  onChangeValue={setNewProdName}
                  lang={lang}
                  onWarningChange={(w) => setNewProdWarnings((p) => ({ ...p, name: w }))}
                  placeholder={lang === 'bn' ? 'যেমন: ড্রিল মেশিন' : 'e.g. Drill Machine'}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
                />
              </div>
              <div>
                <label htmlFor="new-prod-unit-select" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('unit', lang)} *
                </label>
                <UnitSelector
                  id="new-prod-unit-select"
                  value={newProdUnit}
                  onChange={setNewProdUnit}
                  lang={lang}
                  onWarningChange={(w) => setNewProdWarnings((p) => ({ ...p, unit: w }))}
                />
              </div>
              <button
                type="submit"
                disabled={hasNewProdBanglaWarning}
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
            {editError && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {editError}
              </div>
            )}
            <form onSubmit={handleSaveEditProduct} className="space-y-4">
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
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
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
                        className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num"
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
                        className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num"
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

      {/* Delete Product Confirmation Modal */}
      {deletingProduct && (
        <DismissibleOverlay
          onClose={() => setDeletingProduct(null)}
          ariaLabelledBy="delete-product-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="delete-product-title" className="text-base font-bold text-red-700">
                {lang === 'bn' ? 'পণ্য মুছে ফেলুন' : 'Delete Product'}
              </h3>
              <button
                type="button"
                onClick={() => setDeletingProduct(null)}
                aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                className="p-2 rounded-lg hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[var(--text-primary)]">
              {lang === 'bn'
                ? `আপনি কি নিশ্চিতভাবে "${localizeLedgerText(deletingProduct.name, 'bn', 'product')}" (${getUnitDisplayLabel(deletingProduct.unit, lang)}) মুছে ফেলতে চান?`
                : `Are you sure you want to delete "${localizeLedgerText(deletingProduct.name, 'en', 'product')}" (${deletingProduct.unit})?`}
            </p>
            {(deletingStats.purchasesCount > 0 || deletingStats.salesCount > 0) && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                {lang === 'bn'
                  ? `সতর্কতা: এই পণ্যের সাথে ${formatNumber(deletingStats.purchasesCount, lang)}টি ক্রয় ও ${formatNumber(deletingStats.salesCount, lang)}টি বিক্রয় রেকর্ড রয়েছে। মুছে ফেললে সেগুলোও মুছে যাবে।`
                  : `Notice: This item has ${deletingStats.purchasesCount} purchase(s) and ${deletingStats.salesCount} sale(s). Deleting it will also remove those linked records.`}
              </div>
            )}
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setDeletingProduct(null)}
                className="flex-1 min-h-[44px] rounded-lg border border-[var(--border-hairline)] text-sm font-medium cursor-pointer"
              >
                {t('cancel', lang)}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 min-h-[44px] rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
              >
                {t('delete', lang)}
              </button>
            </div>
          </div>
        </DismissibleOverlay>
      )}
    </div>
  );
};
