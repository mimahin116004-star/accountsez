import React, { useMemo, useState } from 'react';
import { Edit2, Plus, Trash2 } from 'lucide-react';
import type { Language, LedgerData, PaymentAllocation, SaleTransaction } from '../types/ledger';
import {
  ComputedLedgerState,
  emptyPaymentAllocation,
  round2,
  sumPaymentAllocation,
  validateSaleStock,
} from '../utils/accounting';
import { getDhakaToday } from '../utils/dateDhaka';
import { formatBDT, formatNumber, t } from '../utils/i18n';
import { PaymentAllocationInputs } from './PaymentAllocationInputs';

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  selectedMonth: string;
  lang: Language;
  onSaveSale: (sale: SaleTransaction, isEdit: boolean) => void;
  onDeleteSale: (saleId: string) => void;
  onGoToInventory: () => void;
}

export const SalesView: React.FC<Props> = ({
  ledger,
  ledgerState,
  selectedMonth,
  lang,
  onSaveSale,
  onDeleteSale,
  onGoToInventory,
}) => {
  const mfsAccounts = ledger.profile.mfsAccounts;
  const otherMfsIds = mfsAccounts.filter((m) => m.enabled && m.id !== 'bkash').map((m) => m.id);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerEntity, setCustomerEntity] = useState('');
  const [phone, setPhone] = useState('');
  const [date, setDate] = useState(getDhakaToday());
  const [productId, setProductId] = useState(ledger.products[0]?.id || '');
  const [quantity, setQuantity] = useState('');
  const [totalPrice, setTotalPrice] = useState('');
  const [variableCost, setVariableCost] = useState('');
  const [expectedCollectionDate, setExpectedCollectionDate] = useState('');
  const [payments, setPayments] = useState<PaymentAllocation>(() => emptyPaymentAllocation(mfsAccounts));
  const [error, setError] = useState('');
  const [lastSavedProductId, setLastSavedProductId] = useState<string | null>(null);

  const selectedProduct = ledger.products.find((p) => p.id === productId);
  const qtyNum = Math.max(0, Number(quantity) || 0);
  const totalNum = Math.max(0, Number(totalPrice) || 0);
  const varCostNum = Math.max(0, Number(variableCost) || 0);

  // Live stock check and calculations
  const stockCheck = useMemo(() => {
    if (!productId) return { valid: false, availableQty: 0, currentAvgCost: 0 };
    return validateSaleStock(ledger, productId, date || getDhakaToday(), qtyNum, editingId || undefined);
  }, [ledger, productId, date, qtyNum, editingId]);

  const preview = useMemo(() => {
    const unitSellingPrice = qtyNum > 0 ? totalNum / qtyNum : 0;
    const avgCost = stockCheck.currentAvgCost;
    const cogs = round2(qtyNum * avgCost);
    const remainingQty = round2(Math.max(0, stockCheck.availableQty - qtyNum));
    const remainingValue = remainingQty === 0 ? 0 : round2(Math.max(0, stockCheck.availableQty * avgCost - cogs));
    const updatedAvgCost = remainingQty > 0 ? remainingValue / remainingQty : 0;
    const totalGrossProfit = round2(totalNum - cogs);
    const grossProfitPerUnit = qtyNum > 0 ? totalGrossProfit / qtyNum : 0;
    const grossMarginPct = totalNum > 0 ? (totalGrossProfit / totalNum) * 100 : 0;
    const contribution = varCostNum > 0 ? round2(totalGrossProfit - varCostNum) : null;

    return {
      unitSellingPrice,
      cogs,
      remainingQty,
      remainingValue,
      updatedAvgCost,
      totalGrossProfit,
      grossProfitPerUnit,
      grossMarginPct,
      contribution,
    };
  }, [qtyNum, totalNum, varCostNum, stockCheck]);

  const resetForm = () => {
    setEditingId(null);
    setCustomerName('');
    setCustomerEntity('');
    setPhone('');
    setDate(getDhakaToday());
    setQuantity('');
    setTotalPrice('');
    setVariableCost('');
    setExpectedCollectionDate('');
    setPayments(emptyPaymentAllocation(mfsAccounts));
    setError('');
  };

  const handleEdit = (sale: SaleTransaction) => {
    setEditingId(sale.id);
    setCustomerName(sale.customerName);
    setCustomerEntity(sale.customerEntity || '');
    setPhone(sale.phone || '');
    setDate(sale.date);
    setProductId(sale.productId);
    setQuantity(String(sale.quantity));
    setTotalPrice(String(sale.totalPrice));
    setVariableCost(sale.variableCost ? String(sale.variableCost) : '');
    setExpectedCollectionDate(sale.expectedCollectionDate || '');
    setPayments({
      ...emptyPaymentAllocation(mfsAccounts),
      ...sale.payments,
      otherMfs: { ...sale.payments.otherMfs },
    });
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!customerName.trim()) {
      setError(lang === 'bn' ? 'ক্রেতার নাম আবশ্যক।' : 'Customer Name is required.');
      return;
    }
    if (!productId || !selectedProduct) {
      setError(lang === 'bn' ? 'একটি পণ্য নির্বাচন করুন।' : 'Please select a product.');
      return;
    }
    if (qtyNum <= 0) {
      setError(lang === 'bn' ? 'পরিমাণ ০-এর বেশি হতে হবে।' : 'Quantity must be greater than zero.');
      return;
    }
    if (!stockCheck.valid) {
      setError(
        `${t('insufficientStock', lang)} (${lang === 'bn' ? 'মজুদ আছে' : 'Available'}: ${formatNumber(
          stockCheck.availableQty,
          lang
        )} ${selectedProduct.unit})`
      );
      return;
    }
    if (totalNum <= 0) {
      setError(lang === 'bn' ? 'মোট বিক্রয় মূল্য লিখুন।' : 'Total Selling Price must be greater than zero.');
      return;
    }

    const allocated = sumPaymentAllocation(payments, otherMfsIds);
    if (Math.abs(allocated - totalNum) > 0.01) {
      setError(t('allocationMismatch', lang));
      return;
    }

    const now = new Date().toISOString();
    const existing = editingId ? ledger.sales.find((s) => s.id === editingId) : undefined;
    const record: SaleTransaction = {
      id: editingId || `sale_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      customerName: customerName.trim(),
      customerEntity: customerEntity.trim() || undefined,
      phone: phone.trim() || undefined,
      date,
      productId,
      quantity: qtyNum,
      totalPrice: round2(totalNum),
      payments,
      expectedCollectionDate: payments.credit > 0 && expectedCollectionDate ? expectedCollectionDate : undefined,
      variableCost: varCostNum > 0 ? round2(varCostNum) : undefined,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    onSaveSale(record, !!editingId);
    setLastSavedProductId(productId);
    resetForm();
  };

  const monthSnap = ledgerState.months[selectedMonth];
  const monthSales = monthSnap?.sales || [];
  const summaryProdId = productId || lastSavedProductId || ledger.products[0]?.id;
  const summaryProduct = ledger.products.find((p) => p.id === summaryProdId);
  const summaryStock = summaryProdId ? ledgerState.currentStockByProduct[summaryProdId] : undefined;
  const summarySalesForProd = monthSales.filter((s) => s.productId === summaryProdId);
  const summaryProdRevenue = summarySalesForProd.reduce((a, b) => a + b.totalPrice, 0);
  const summaryProdProfit = summarySalesForProd.reduce((a, b) => a + b.grossProfit, 0);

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
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Sales Entry Form */}
          <form
            onSubmit={handleSubmit}
            className="xl:col-span-8 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                {editingId
                  ? lang === 'bn' ? 'বিক্রয় সম্পাদনা' : 'Edit Sale'
                  : t('sales', lang)}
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
                <label htmlFor="sale-customer" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('customerName', lang)} *
                </label>
                <input
                  id="sale-customer"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm"
                />
              </div>
              <div>
                <label htmlFor="sale-entity" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('customerEntity', lang)}
                </label>
                <input
                  id="sale-entity"
                  type="text"
                  value={customerEntity}
                  onChange={(e) => setCustomerEntity(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm"
                />
              </div>
              <div>
                <label htmlFor="sale-phone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('phone', lang)}
                </label>
                <input
                  id="sale-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm"
                />
              </div>
              <div>
                <label htmlFor="sale-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('date', lang)}
                </label>
                <input
                  id="sale-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-5">
                <label htmlFor="sale-product" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('goodsName', lang)} *
                </label>
                <select
                  id="sale-product"
                  required
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm"
                >
                  <option value="">{t('selectGood', lang)}</option>
                  {ledger.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('unit', lang)}
                </label>
                <div className="min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center text-sm font-medium text-[var(--text-secondary)]">
                  {selectedProduct?.unit || '—'}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="sale-qty" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('quantity', lang)} *
                </label>
                <input
                  id="sale-qty"
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num"
                />
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="sale-total" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('totalSellingPrice', lang)} *
                </label>
                <input
                  id="sale-total"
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

            {qtyNum > 0 && !stockCheck.valid && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800">
                {t('insufficientStock', lang)} ({lang === 'bn' ? 'বর্তমান মজুদ' : 'Available'}:{' '}
                {formatNumber(stockCheck.availableQty, lang)} {selectedProduct?.unit})
              </div>
            )}

            <PaymentAllocationInputs
              totalAmount={totalNum}
              value={payments}
              onChange={setPayments}
              mfsAccounts={mfsAccounts}
              cashLabel={t('cashReceived', lang)}
              bankLabel={t('bankReceived', lang)}
              bkashLabel={t('bkashReceived', lang)}
              creditLabel={t('receiveLater', lang)}
              paidVerb={lang === 'bn' ? 'গ্রহণ' : 'Received'}
              lang={lang}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {payments.credit > 0 && (
                <div>
                  <label htmlFor="sale-due-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {t('expectedCollectionDate', lang)}
                  </label>
                  <input
                    id="sale-due-date"
                    type="date"
                    value={expectedCollectionDate}
                    onChange={(e) => setExpectedCollectionDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num"
                  />
                </div>
              )}

              <div>
                <label htmlFor="sale-var-cost" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('variableCost', lang)}
                </label>
                <input
                  id="sale-var-cost"
                  type="number"
                  min="0"
                  step="any"
                  value={variableCost}
                  onChange={(e) => setVariableCost(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer"
            >
              {editingId ? t('updateSale', lang) : t('recordSale', lang)}
            </button>
          </form>

          {/* Live Calculation Preview Panel */}
          <div className="xl:col-span-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
            <h3 className="text-sm font-bold text-[var(--text-primary)] pb-2 border-b border-[var(--border-hairline)]">
              {lang === 'bn' ? 'স্বয়ংক্রিয় হিসাব (প্রিভিউ)' : 'Automatic Calculation Preview'}
            </h3>
            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-secondary)]">{t('sellingPricePerUnit', lang)}</dt>
                <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {formatBDT(preview.unitSellingPrice, lang)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-secondary)]">{t('totalSellingPrice', lang)}</dt>
                <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {formatBDT(totalNum, lang)}
                </dd>
              </div>
              <div className="flex justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                <dt className="text-[var(--text-secondary)]">{t('remainingStock', lang)}</dt>
                <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {formatNumber(preview.remainingQty, lang)} {selectedProduct?.unit || ''}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-secondary)]">{t('updatedAvgCost', lang)}</dt>
                <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {formatBDT(preview.updatedAvgCost, lang)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-secondary)]">{t('updatedStockValue', lang)}</dt>
                <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {formatBDT(preview.remainingValue, lang)}
                </dd>
              </div>
              <div className="flex justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                <dt className="text-[var(--text-secondary)]">{t('cogs', lang)}</dt>
                <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {formatBDT(preview.cogs, lang)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-secondary)]">{t('grossProfitPerUnit', lang)}</dt>
                <dd className="font-mono-num font-semibold text-[var(--accent-ink)]">
                  {formatBDT(preview.grossProfitPerUnit, lang)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-secondary)]">{t('totalGrossProfit', lang)}</dt>
                <dd className="font-mono-num font-bold text-[var(--accent-ink)]">
                  {formatBDT(preview.totalGrossProfit, lang)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-secondary)]">{t('grossMargin', lang)}</dt>
                <dd className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {preview.grossMarginPct.toFixed(1)}%
                </dd>
              </div>
              {preview.contribution !== null && (
                <div className="flex justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                  <dt className="text-[var(--text-secondary)]">{t('contribution', lang)}</dt>
                  <dd className="font-mono-num font-bold text-[var(--accent-ink)]">
                    {formatBDT(preview.contribution, lang)}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      )}

      {/* Immediate By-Product Information Card */}
      {summaryProduct && summaryStock && (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {t('byProductSummary', lang)} · {summaryProduct.name}
            </h3>
            <span className="text-xs text-[var(--text-muted)]">
              {lang === 'bn' ? 'একক' : 'Unit'}: {summaryProduct.unit}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <div className="text-[var(--text-muted)]">{t('stockQty', lang)}</div>
              <div className="mt-1 text-base font-bold font-mono-num text-[var(--text-primary)]">
                {formatNumber(summaryStock.quantity, lang)} {summaryProduct.unit}
              </div>
            </div>
            <div>
              <div className="text-[var(--text-muted)]">{t('avgCostPerUnit', lang)}</div>
              <div className="mt-1 text-base font-bold font-mono-num text-[var(--text-primary)]">
                {formatBDT(summaryStock.avgCost, lang)}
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
        </div>
      )}

      {/* Sales Ledger Table */}
      <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <h3 className="text-base font-bold text-[var(--text-primary)]">
            {lang === 'bn' ? 'বিক্রয় তালিকা' : 'Recorded Sales'} ({monthSales.length})
          </h3>
        </div>
        {monthSales.length === 0 ? (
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
                  return (
                    <tr key={s.id} className="hover:bg-[var(--bg-subtle)]/40">
                      <td className="py-2.5 px-4 font-mono-num whitespace-nowrap">{s.date}</td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-[var(--text-primary)]">{s.customerName}</div>
                        {s.customerEntity && (
                          <div className="text-xs text-[var(--text-muted)]">{s.customerEntity}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4">{prod?.name || '—'}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num whitespace-nowrap">
                        {formatNumber(s.quantity, lang)} {prod?.unit}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                        {formatBDT(s.totalPrice, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-[var(--text-secondary)]">
                        {formatBDT(s.cogs, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[var(--accent-ink)]">
                        {formatBDT(s.grossProfit, lang)} ({s.grossMarginPct.toFixed(1)}%)
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num">
                        {s.payments.credit > 0 ? formatBDT(s.payments.credit, lang) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleEdit(s)}
                          aria-label={`Edit sale to ${s.customerName}`}
                          className="p-2 text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSale(s.id)}
                          aria-label={`Delete sale to ${s.customerName}`}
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
