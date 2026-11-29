import React, { useMemo, useState } from 'react';
import { Edit2, Plus, Trash2 } from 'lucide-react';
import type { Language, LedgerData, PaymentAllocation, PurchaseTransaction } from '../types/ledger';
import {
  ComputedLedgerState,
  emptyPaymentAllocation,
  round2,
  sumPaymentAllocation,
} from '../utils/accounting';
import { getDhakaToday } from '../utils/dateDhaka';
import { formatBDT, formatNumber, t } from '../utils/i18n';
import { PaymentAllocationInputs } from './PaymentAllocationInputs';

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  selectedMonth: string;
  lang: Language;
  onSavePurchase: (purchase: PurchaseTransaction, isEdit: boolean) => void;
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
  onGoToInventory,
}) => {
  const mfsAccounts = ledger.profile.mfsAccounts;
  const otherMfsIds = mfsAccounts.filter((m) => m.enabled && m.id !== 'bkash').map((m) => m.id);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [supplierName, setSupplierName] = useState('');
  const [supplierEntity, setSupplierEntity] = useState('');
  const [phone, setPhone] = useState('');
  const [date, setDate] = useState(getDhakaToday());
  const [productId, setProductId] = useState(ledger.products[0]?.id || '');
  const [quantity, setQuantity] = useState('');
  const [totalPrice, setTotalPrice] = useState('');
  const [expectedPaymentDate, setExpectedPaymentDate] = useState('');
  const [payments, setPayments] = useState<PaymentAllocation>(() => emptyPaymentAllocation(mfsAccounts));
  const [error, setError] = useState('');

  const selectedProduct = ledger.products.find((p) => p.id === productId);
  const qtyNum = Math.max(0, Number(quantity) || 0);
  const totalNum = Math.max(0, Number(totalPrice) || 0);

  const currentStock = productId
    ? ledgerState.currentStockByProduct[productId] || { quantity: 0, totalValue: 0, avgCost: 0 }
    : { quantity: 0, totalValue: 0, avgCost: 0 };

  // Adjust baseline if editing an existing purchase
  const editingOrig = editingId ? ledger.purchases.find((p) => p.id === editingId) : undefined;
  const baseQty =
    editingOrig && editingOrig.productId === productId
      ? Math.max(0, currentStock.quantity - editingOrig.quantity)
      : currentStock.quantity;
  const baseVal =
    editingOrig && editingOrig.productId === productId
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
    if (!productId || !selectedProduct) {
      setError(lang === 'bn' ? 'একটি পণ্য নির্বাচন করুন।' : 'Please select a product.');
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
      productId,
      quantity: qtyNum,
      totalPrice: round2(totalNum),
      payments,
      expectedPaymentDate: payments.credit > 0 && expectedPaymentDate ? expectedPaymentDate : undefined,
      createdAt: editingOrig?.createdAt || now,
      updatedAt: now,
    };

    onSavePurchase(record, !!editingId);
    resetForm();
  };

  const monthSnap = ledgerState.months[selectedMonth];
  const monthPurchases = monthSnap?.purchases || [];
  const summaryProd = ledger.products.find((p) => p.id === productId) || ledger.products[0];
  const summaryStock = summaryProd ? ledgerState.currentStockByProduct[summaryProd.id] : undefined;

  return (
    <div className="space-y-6">
      {ledger.products.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center space-y-3">
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            {lang === 'bn' ? 'প্রথমে পণ্যের তালিকা তৈরি করুন' : 'Add a product to Fixed Goods first'}
          </h2>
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

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-5">
                <label htmlFor="pur-product" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('goodsName', lang)} *
                </label>
                <select
                  id="pur-product"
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
                <label htmlFor="pur-qty" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {t('quantity', lang)} *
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
              <div className="sm:col-span-3">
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
      )}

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
