import React, { useState } from 'react';
import { History, Plus, X } from 'lucide-react';
import type { Language, LedgerData, OpeningInventoryItem, Product, UnitType } from '../types/ledger';
import type { ComputedLedgerState, MonthSnapshot } from '../utils/accounting';
import { round2 } from '../utils/accounting';
import { formatMonthLabel, getDhakaToday } from '../utils/dateDhaka';
import { formatBDT, formatNumber, t } from '../utils/i18n';

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  monthSnapshot: MonthSnapshot;
  selectedMonth: string;
  lang: Language;
  onAddProduct: (product: Product) => void;
  onAddOpeningInventory: (product: Product, opening: OpeningInventoryItem) => void;
}

export const InventoryView: React.FC<Props> = ({
  ledger,
  ledgerState,
  monthSnapshot,
  selectedMonth,
  lang,
  onAddProduct,
  onAddOpeningInventory,
}) => {
  const [showOpeningModal, setShowOpeningModal] = useState(false);
  const [showNewProductModal, setShowNewProductModal] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(
    ledger.products[0]?.id || null
  );

  // Opening balance modal form state
  const [openGoodName, setOpenGoodName] = useState('');
  const [openUnit, setOpenUnit] = useState<UnitType>('Piece');
  const [openQty, setOpenQty] = useState('');
  const [openTotalCost, setOpenTotalCost] = useState('');
  const [openError, setOpenError] = useState('');

  // New fixed product modal state
  const [newProdName, setNewProdName] = useState('');
  const [newProdUnit, setNewProdUnit] = useState<UnitType>('Piece');
  const [newProdError, setNewProdError] = useState('');

  const isFirstMonth = selectedMonth === ledger.profile.initialMonthKey;
  const openQtyNum = Math.max(0, Number(openQty) || 0);
  const openCostNum = Math.max(0, Number(openTotalCost) || 0);
  const openAvgCost = openQtyNum > 0 ? openCostNum / openQtyNum : 0;

  const handleSaveOpening = (e: React.FormEvent) => {
    e.preventDefault();
    setOpenError('');
    if (!openGoodName.trim()) {
      setOpenError(lang === 'bn' ? 'পণ্যের নাম আবশ্যক।' : 'Name of Good is required.');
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

    const existingProd = ledger.products.find(
      (p) => p.name.trim().toLowerCase() === openGoodName.trim().toLowerCase()
    );
    const now = new Date().toISOString();
    const product: Product = existingProd || {
      id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: openGoodName.trim(),
      unit: openUnit,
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
    setOpenQty('');
    setOpenTotalCost('');
    setShowOpeningModal(false);
  };

  const handleSaveNewProduct = (e: React.FormEvent) => {
    e.preventDefault();
    setNewProdError('');
    if (!newProdName.trim()) {
      setNewProdError(lang === 'bn' ? 'পণ্যের নাম আবশ্যক।' : 'Product name is required.');
      return;
    }
    if (ledger.products.some((p) => p.name.trim().toLowerCase() === newProdName.trim().toLowerCase())) {
      setNewProdError(lang === 'bn' ? 'এই নামের পণ্য ইতিমধ্যেই আছে।' : 'A product with this name already exists.');
      return;
    }
    const product: Product = {
      id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: newProdName.trim(),
      unit: newProdUnit,
      createdAt: new Date().toISOString(),
    };
    onAddProduct(product);
    setSelectedProductId(product.id);
    setNewProdName('');
    setShowNewProductModal(false);
  };

  const selectedProduct = ledger.products.find((p) => p.id === selectedProductId) || null;
  const movements = selectedProductId ? ledgerState.productMovements[selectedProductId] || [] : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--text-muted)]">
            {formatMonthLabel(selectedMonth, lang)} ·{' '}
            {lang === 'bn' ? 'চলমান গড় ক্রয়মূল্য পদ্ধতি (Moving Weighted Average)' : 'Moving Weighted Average Cost Method'}
          </p>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">{t('inventory', lang)}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isFirstMonth && (
            <button
              type="button"
              onClick={() => setShowOpeningModal(true)}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('openingBalance', lang)}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowNewProductModal(true)}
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
          <div className="mt-1 text-2xl font-bold font-mono-num">{ledger.products.length}</div>
        </div>
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs text-[var(--text-muted)]">
            {lang === 'bn' ? 'মাস শুরুর মজুদ মূল্য' : 'Opening Inventory Value'}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num">
            {formatBDT(monthSnapshot.totalOpeningInventoryValue, lang)}
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <div className="text-xs text-[var(--text-muted)]">
            {lang === 'bn' ? 'মাস শেষের / বর্তমান মজুদ মূল্য' : 'Closing / Current Inventory Value'}
          </div>
          <div className="mt-1 text-2xl font-bold font-mono-num text-[var(--accent-ink)]">
            {formatBDT(monthSnapshot.totalClosingInventoryValue, lang)}
          </div>
        </div>
      </div>

      {/* Spreadsheet-style Inventory Table */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            {lang === 'bn'
              ? 'পণ্য তালিকা (বিস্তারিত দেখতে যেকোনো সারিতে ক্লিক করুন)'
              : 'Inventory Valuation Sheet (Click a product to view movement history)'}
          </h3>
        </div>
        {ledger.products.length === 0 ? (
          <p className="p-6 text-sm text-[var(--text-muted)] text-center">
            {lang === 'bn'
              ? 'কোনো পণ্য যুক্ত করা হয়নি। শুরু করতে "প্রারম্ভিক ব্যালেন্স" অথবা "নতুন পণ্য যোগ করুন" বাটনে ক্লিক করুন।'
              : 'No products yet. Click "Opening Balance" or "Add New Product" to start.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-b border-[var(--border-hairline)]">
                  <th className="py-2.5 px-4 font-semibold">{lang === 'bn' ? 'পণ্য' : 'Product'}</th>
                  <th className="py-2.5 px-4 font-semibold">{t('unit', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('quantity', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('avgCostPerUnit', lang)}</th>
                  <th className="py-2.5 px-4 font-semibold text-right">{t('totalStockValue', lang)}</th>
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
                      className={`transition-colors ${
                        isSelected ? 'bg-[var(--accent-soft)]/60' : 'hover:bg-[var(--bg-subtle)]/50'
                      }`}
                    >
                      <td className="py-2.5 px-4 font-medium">
                        <button
                          type="button"
                          onClick={() => setSelectedProductId(p.id)}
                          className="text-left font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] underline-offset-2 hover:underline cursor-pointer"
                        >
                          {p.name}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-[var(--text-secondary)]">{p.unit}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">
                        {formatNumber(st.quantity, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num">
                        {formatBDT(st.avgCost, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                        {formatBDT(st.totalValue, lang)}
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
                {t('movementHistory', lang)} · {selectedProduct.name} ({selectedProduct.unit})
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
                      <td className="py-2 px-3 font-mono-num whitespace-nowrap">{m.date}</td>
                      <td className="py-2 px-3 font-medium capitalize">{m.type}</td>
                      <td className="py-2 px-3">{m.partyName}</td>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {t('openingInventoryTitle', lang)}
              </h3>
              <button
                type="button"
                onClick={() => setShowOpeningModal(false)}
                aria-label="Close"
                className="p-2 rounded-lg hover:bg-[var(--bg-subtle)]"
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
                <input
                  id="open-good-name"
                  type="text"
                  required
                  value={openGoodName}
                  onChange={(e) => setOpenGoodName(e.target.value)}
                  placeholder={lang === 'bn' ? 'যেমন: মিনিকেট চাল' : 'e.g. Miniket Rice'}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('unit', lang)} *
                </label>
                <div className="flex gap-2">
                  {(['Piece', 'KG'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setOpenUnit(u)}
                      className={`flex-1 min-h-[44px] rounded-lg border text-sm font-medium cursor-pointer ${
                        openUnit === u
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                          : 'border-[var(--border-hairline)]'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="open-qty" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {t('quantity', lang)} *
                  </label>
                  <input
                    id="open-qty"
                    type="number"
                    min="0.01"
                    step="any"
                    required
                    value={openQty}
                    onChange={(e) => setOpenQty(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label htmlFor="open-cost" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {t('totalPurchaseCost', lang)} *
                  </label>
                  <input
                    id="open-cost"
                    type="number"
                    min="0.01"
                    step="any"
                    required
                    value={openTotalCost}
                    onChange={(e) => setOpenTotalCost(e.target.value)}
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
                className="w-full min-h-[46px] rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer"
              >
                {t('save', lang)}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add New Fixed Product Modal */}
      {showNewProductModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[var(--text-primary)]">{t('addGood', lang)}</h3>
              <button
                type="button"
                onClick={() => setShowNewProductModal(false)}
                aria-label="Close"
                className="p-2 rounded-lg hover:bg-[var(--bg-subtle)]"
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
                <input
                  id="new-prod-name"
                  type="text"
                  required
                  value={newProdName}
                  onChange={(e) => setNewProdName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('unit', lang)} *
                </label>
                <div className="flex gap-2">
                  {(['Piece', 'KG'] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setNewProdUnit(u)}
                      className={`flex-1 min-h-[44px] rounded-lg border text-sm font-medium cursor-pointer ${
                        newProdUnit === u
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                          : 'border-[var(--border-hairline)]'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="submit"
                className="w-full min-h-[46px] rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer"
              >
                {t('save', lang)}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
