import React, { useEffect, useMemo, useState } from 'react';
import { Edit2, Plus, Trash2 } from 'lucide-react';
import type { Language, LedgerData, PaymentAllocation, Product, PurchaseTransaction, UnitType } from '../types/ledger';
import {
  ComputedLedgerState,
  emptyPaymentAllocation,
  round2,
  sumPaymentAllocation,
} from '../utils/accounting';
import { getDhakaToday } from '../utils/dateDhaka';
import { formatBDT, formatNumber, t } from '../utils/i18n';
import { PaymentAllocationInputs } from './PaymentAllocationInputs';
import { UnitSelector } from './UnitSelector';

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  selectedMonth: string;
  lang: Language;
  onSavePurchase: (purchase: PurchaseTransaction, isEdit: boolean, newProduct?: Product) => void;
  onDeletePurchase: (purchaseId: string) => void;
  onGoToInventory: () => void;
}

export const PurchasesView: React.FC<Props> = ({
  ledger,
  ledgerState,
  selectedMonth,
  lang,
  onSavePurchase,
  onDeletePurchase,
}) => {
  const mfsAccounts = ledger.profile.mfsAccounts;
  const otherMfsIds = mfsAccounts.filter((m) => m.enabled && m.id !== 'bkash').map((m) => m.id);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [supplierName, setSupplierName] = useState('');
  const [supplierEntity, setSupplierEntity] = useState('');
  const [phone, setPhone] = useState('');
  const [date, setDate] = useState(getDhakaToday());

  // Existing product vs inline new product creation
  const [isNewProduct, setIsNewProduct] = useState(ledger.products.length === 0);
  const [productId, setProductId] = useState(ledger.products[0]?.id || '');
  const [newGoodName, setNewGoodName] = useState('');
  const [newGoodUnit, setNewGoodUnit] = useState<UnitType>('Piece');

  const [quantity, setQuantity] = useState('');
  const [totalPrice, setTotalPrice] = useState('');
  const [expectedPaymentDate, setExpectedPaymentDate] = useState('');
  const [payments, setPayments] = useState<PaymentAllocation>(() => emptyPaymentAllocation(mfsAccounts));
  const [error, setError] = useState('');

  // Keep productId synced if products are added/deleted outside
  useEffect(() => {
    if (!isNewProduct && (!productId || !ledger.products.some((p) => p.id === productId))) {
      if (ledger.products.length > 0) {
        setProductId(ledger.products[0].id);
      } else {
        setIsNewProduct(true);
      }
    }
  }, [ledger.products, productId, isNewProduct]);

  const matchedExistingByName = isNewProduct && newGoodName.trim()
    ? ledger.products.find((p) => p.name.trim().toLowerCase() === newGoodName.trim().toLowerCase())
    : undefined;

  const selectedProduct = isNewProduct
    ? matchedExistingByName || {
        id: 'preview-new',
        name: newGoodName.trim() || (lang === 'bn' ? 'নতুন পণ্য' : 'New Product'),
        unit: newGoodUnit.trim() || 'Piece',
        createdAt: '',
      }
    : ledger.products.find((p) => p.id === productId);

  const effectiveProductId = isNewProduct ? matchedExistingByName?.id || '' : productId;
  const qtyNum = Math.max(0, Number(quantity) || 0);
  const totalNum = Math.max(0, Number(totalPrice) || 0);

  const currentStock = effectiveProductId
    ? ledgerState.currentStockByProduct[effectiveProductId] || { quantity: 0, totalValue: 0, avgCost: 0 }
    : { quantity: 0, totalValue: 0, avgCost: 0 };

  // Adjust baseline if editing an existing purchase
  const editingOrig = editingId ? ledger.purchases.find((p) => p.id === editingId) : undefined;
  const baseQty =
    editingOrig && editingOrig.productId === effectiveProductId
      ? Math.max(0, currentStock.quantity - editingOrig.quantity)
      : currentStock.quantity;
  const baseVal =
    editingOrig && editingOrig.productId === effectiveProductId
      ? Math.max(0, currentStock.totalValue - editingOrig.totalPrice)
      : currentStock.totalValue;

  const preview = useMemo(() => {
    const unitCost = qtyNum > 0 ? totalNum / qtyNum : 0;
    const newQty = round2(baseQty + qtyNum);
    const newVal = round2(baseVal + totalNum);
    const newAvgCost = newQty > 0 ? newVal / newQty : 0;
    return { unitCost, newQty, newVal, newAvgCost };
  }, [qtyNum, totalNum, baseQty, baseVal]);

  const resetForm = () => {
    setEditingId(null);
    setSupplierName('');
    setSupplierEntity('');
    setPhone('');
    setDate(getDhakaToday());
    setIsNewProduct(ledger.products.length === 0);
    setNewGoodName('');
    setNewGoodUnit('Piece');
    setQuantity('');
    setTotalPrice('');
    setExpectedPaymentDate('');
    setPayments(emptyPaymentAllocation(mfsAccounts));
    setError('');
  };

  const handleEdit = (p: PurchaseTransaction) => {
    setEditingId(p.id);
    setSupplierName(p.supplierName);
    setSupplierEntity(p.supplierEntity || '');
    setPhone(p.phone || '');
    setDate(p.date);
    setIsNewProduct(false);
    setProductId(p.productId);
    setQuantity(String(p.quantity));
    setTotalPrice(String(p.totalPrice));
    setExpectedPaymentDate(p.expectedPaymentDate || '');
    setPayments({
      ...emptyPaymentAllocation(mfsAccounts),
      ...p.payments,
      otherMfs: { ...p.payments.otherMfs },
    });
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!supplierName.trim()) {
      setError(lang === 'bn' ? 'সরবরাহকারীর নাম আবশ্যক।' : 'Supplier Name is required.');
      return;
    }

    let resolvedProductId = productId;
    let newlyCreatedProduct: Product | undefined;

    if (isNewProduct) {
      const trimmedName = newGoodName.trim();
      const trimmedUnit = newGoodUnit.trim();
      if (!trimmedName) {
        setError(lang === 'bn' ? 'নতুন পণ্যের নাম লিখুন।' : 'Please enter the new goods name.');
        return;
      }
      if (!trimmedUnit) {
        setError(lang === 'bn' ? 'পণ্যের একক (Unit) লিখুন বা নির্বাচন করুন।' : 'Please select or enter a unit.');
        return;
      }
      if (matchedExistingByName) {
        resolvedProductId = matchedExistingByName.id;
      } else {
        const newProd: Product = {
          id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: trimmedName,
          unit: trimmedUnit,
          createdAt: new Date().toISOString(),
        };
        newlyCreatedProduct = newProd;
        resolvedProductId = newProd.id;
      }
    } else if (!resolvedProductId || !ledger.products.some((p) => p.id === resolvedProductId)) {
      setError(lang === 'bn' ? 'একটি পণ্য নির্বাচন করুন অথবা নতুন পণ্য লিখুন।' : 'Please select a product or add a new one.');
      return;
    }

    if (qtyNum <= 0 || totalNum <= 0) {
      setError(
        lang === 'bn'
          ? 'পরিমাণ এবং মোট ক্রয় মূল্য ০-এর বেশি হতে হবে।'
          : 'Quantity and Total Purchase Price must be greater than zero.'
      );
      return;
    }

    const allocated = sumPaymentAllocation(payments, otherMfsIds);
    if (Math.abs(allocated - totalNum) > 0.01) {
      setError(t('allocationMismatch', lang));
      return;
    }

    const now = new Date().toISOString();
    const record: PurchaseTransaction = {
      id: editingId || `pur_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      supplierName: supplierName.trim(),
      supplierEntity: supplierEntity.trim() || undefined,
      phone: phone.trim() || undefined,
      date,
      productId: resolvedProductId,
      quantity: qtyNum,
      totalPrice: round2(totalNum),
      payments,
      expectedPaymentDate: payments.credit > 0 && expectedPaymentDate ? expectedPaymentDate : undefined,
      createdAt: editingOrig?.createdAt || now,
      updatedAt: now,
    };

    onSavePurchase(record, !!editingId, newlyCreatedProduct);
    if (newlyCreatedProduct) {
      setProductId(newlyCreatedProduct.id);
    }
    resetForm();
  };

  const monthSnap = ledgerState.months[selectedMonth];
  const monthPurchases = monthSnap?.purchases || [];
  const summaryProd = ledger.products.find((p) => p.id === effectiveProductId) || ledger.products[0];
  const summaryStock = summaryProd ? ledgerState.currentStockByProduct[summaryProd.id] : undefined;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-8 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              {editingId
                ? lang === 'bn' ? 'ক্রয় সম্পাদনা' : 'Edit Purchase'
                : t('purchases', lang)}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-medium text-[var(--text-secondary)] hover:underline cursor-pointer"
              >
                {t('cancel', lang)}
              </button>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pur-supplier" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {t('supplierName', lang)} *
              </label>
              <input
                id="pur-supplier"
                type="text"
                required
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm"
              />
            </div>
            <div>
              <label htmlFor="pur-entity" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {t('supplierEntity', lang)}
              </label>
              <input
                id="pur-entity"
                type="text"
                value={supplierEntity}
                onChange={(e) => setSupplierEntity(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm"
              />
            </div>
            <div>
              <label htmlFor="pur-phone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {t('phone', lang)}
              </label>
              <input
                id="pur-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm"
              />
            </div>
            <div>
              <label htmlFor="pur-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {t('date', lang)}
              </label>
              <input
                id="pur-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num"
              />
            </div>
          </div>

          {/* Goods selection or inline New Goods entry */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                {t('goodsName', lang)} &amp; {t('unit', lang)} *
              </span>
              {ledger.products.length > 0 && (
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setIsNewProduct(false);
                      if (!productId && ledger.products[0]) {
                        setProductId(ledger.products[0].id);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                      !isNewProduct
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {lang === 'bn' ? 'বিদ্যমান পণ্য' : 'Existing Goods'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsNewProduct(true)}
                    className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      isNewProduct
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'নতুন পণ্য লিখুন' : 'New Goods'}</span>
                  </button>
                </div>
              )}
            </div>

            {isNewProduct ? (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
                <div className="sm:col-span-7">
                  <label htmlFor="pur-new-good" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {lang === 'bn' ? 'নতুন পণ্যের নাম *' : 'New Goods Name *'}
                  </label>
                  <input
                    id="pur-new-good"
                    type="text"
                    required
                    value={newGoodName}
                    onChange={(e) => setNewGoodName(e.target.value)}
                    placeholder={lang === 'bn' ? 'যেমন: অলিভ অয়েল (৫০০ মিলি)' : 'e.g. Olive Oil (500ml Bottle)'}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm"
                  />
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    {matchedExistingByName
                      ? lang === 'bn'
                        ? `বিদ্যমান পণ্য "${matchedExistingByName.name}" (${matchedExistingByName.unit})-এর সাথে যুক্ত হবে।`
                        : `Matches existing inventory item "${matchedExistingByName.name}" (${matchedExistingByName.unit}).`
                      : lang === 'bn'
                      ? 'সংরক্ষণ করলে পণ্যটি স্বয়ংক্রিয়ভাবে মজুদ তালিকায় (Inventory) যুক্ত হবে।'
                      : 'Automatically added to your Inventory Valuation Sheet on save.'}
                  </p>
                </div>
                <div className="sm:col-span-5">
                  <label htmlFor="pur-new-unit" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {t('unit', lang)} *
                  </label>
                  {matchedExistingByName ? (
                    <div className="min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center text-sm font-medium text-[var(--text-secondary)]">
                      {matchedExistingByName.unit}
                    </div>
                  ) : (
                    <UnitSelector
                      id="pur-new-unit"
                      value={newGoodUnit}
                      onChange={setNewGoodUnit}
                      lang={lang}
                    />
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-8">
                  <label htmlFor="pur-product" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {t('goodsName', lang)} *
                  </label>
                  <select
                    id="pur-product"
                    required
                    value={productId}
                    onChange={(e) => {
                      if (e.target.value === '__new__') {
                        setIsNewProduct(true);
                      } else {
                        setProductId(e.target.value);
                      }
                    }}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm"
                  >
                    <option value="">{t('selectGood', lang)}</option>
                    {ledger.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.unit})
                      </option>
                    ))}
                    <option value="__new__">
                      {lang === 'bn' ? '+ নতুন পণ্য যোগ করুন...' : '+ Add New Goods...'}
                    </option>
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {t('unit', lang)}
                  </label>
                  <div className="min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center text-sm font-medium text-[var(--text-secondary)]">
                    {selectedProduct?.unit || '—'}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pur-qty" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('quantity', lang)} ({selectedProduct?.unit || newGoodUnit}) *
                </label>
                <input
                  id="pur-qty"
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="pur-total" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('totalPurchasePrice', lang)} *
                </label>
                <input
                  id="pur-total"
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={totalPrice}
                  onChange={(e) => setTotalPrice(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num"
                />
              </div>
            </div>
          </div>

          <PaymentAllocationInputs
            totalAmount={totalNum}
            value={payments}
            onChange={setPayments}
            mfsAccounts={mfsAccounts}
            cashLabel={t('cashPaid', lang)}
            bankLabel={t('bankPaid', lang)}
            bkashLabel={t('bkashPaid', lang)}
            creditLabel={t('payLater', lang)}
            paidVerb={lang === 'bn' ? 'প্রদান' : 'Paid'}
            lang={lang}
          />

          {payments.credit > 0 && (
            <div className="max-w-xs">
              <label htmlFor="pur-due-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {t('expectedPaymentDate', lang)}
              </label>
              <input
                id="pur-due-date"
                type="date"
                value={expectedPaymentDate}
                onChange={(e) => setExpectedPaymentDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num"
              />
            </div>
          )}

          <button
            type="submit"
            className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer"
          >
            {editingId ? t('updatePurchase', lang) : t('recordPurchase', lang)}
          </button>
        </form>

        {/* Live Purchase Preview */}
        <div className="xl:col-span-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <h3 className="text-sm font-bold text-[var(--text-primary)] pb-2 border-b border-[var(--border-hairline)]">
            {lang === 'bn' ? 'স্বয়ংক্রিয় হিসাব (প্রিভিউ)' : 'Automatic Calculation Preview'}
          </h3>
          <dl className="space-y-2.5 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-[var(--text-secondary)]">{t('purchasePricePerUnit', lang)}</dt>
              <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                {formatBDT(preview.unitCost, lang)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[var(--text-secondary)]">{t('totalPurchasePrice', lang)}</dt>
              <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                {formatBDT(totalNum, lang)}
              </dd>
            </div>
            <div className="flex justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
              <dt className="text-[var(--text-secondary)]">{t('updatedStock', lang)}</dt>
              <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                {formatNumber(preview.newQty, lang)} {selectedProduct?.unit || ''}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[var(--text-secondary)]">{t('updatedAvgCost', lang)}</dt>
              <dd className="font-mono-num font-bold text-[var(--accent-ink)]">
                {formatBDT(preview.newAvgCost, lang)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[var(--text-secondary)]">{t('updatedStockValue', lang)}</dt>
              <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                {formatBDT(preview.newVal, lang)}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Immediate By-Product Information */}
      {summaryProd && summaryStock && (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <h3 className="text-sm font-bold text-[var(--text-primary)] mb-3">
            {t('byProductSummary', lang)} · {summaryProd.name}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <div className="text-[var(--text-muted)]">{t('updatedStock', lang)}</div>
              <div className="mt-1 text-base font-bold font-mono-num text-[var(--text-primary)]">
                {formatNumber(summaryStock.quantity, lang)} {summaryProd.unit}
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
        </div>
      )}

      {/* Recorded Purchases Table */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)]">
          <h3 className="text-base font-bold text-[var(--text-primary)]">
            {lang === 'bn' ? 'ক্রয় তালিকা' : 'Recorded Purchases'} ({monthPurchases.length})
          </h3>
        </div>
        {monthPurchases.length === 0 ? (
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
                  return (
                    <tr key={p.id} className="hover:bg-[var(--bg-subtle)]/40">
                      <td className="py-2.5 px-4 font-mono-num whitespace-nowrap">{p.date}</td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-[var(--text-primary)]">{p.supplierName}</div>
                        {p.supplierEntity && (
                          <div className="text-xs text-[var(--text-muted)]">{p.supplierEntity}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4">{prod?.name || '—'}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num whitespace-nowrap">
                        {formatNumber(p.quantity, lang)} {prod?.unit}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{formatBDT(p.unitCost, lang)}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                        {formatBDT(p.totalPrice, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num">
                        {p.payments.credit > 0 ? formatBDT(p.payments.credit, lang) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleEdit(p)}
                          aria-label={`Edit purchase from ${p.supplierName}`}
                          className="p-2 text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePurchase(p.id)}
                          aria-label={`Delete purchase from ${p.supplierName}`}
                          className="p-2 text-red-600 hover:text-red-800 cursor-pointer"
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
    </div>
  );
};
