import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Edit2, FileDown, Plus, Trash2, X } from 'lucide-react';
import type {
  Language,
  LedgerData,
  PartyAddressType,
  PaymentAllocation,
  Product,
  PurchaseTransaction,
  SavedParty,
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
import { formatDateDDMMYYYY, getDhakaToday } from '../utils/dateDhaka';
import { formatBDT, formatDeficitSummary, formatNumber, t } from '../utils/i18n';
import {
  buildConsolidatedInvoices,
  ConsolidatedInvoice,
  findConsolidatedInvoiceForRow,
} from '../utils/invoice';
import { downloadConsolidatedInvoicePdf } from '../utils/invoicePdf';
import { DateInput } from './DateInput';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { InvoiceSelectorModal } from './InvoiceSelectorModal';
import { PartyProfileModal } from './PartyProfileModal';
import { PaymentAllocationInputs } from './PaymentAllocationInputs';
import { UnitSelector } from './UnitSelector';

interface PurchaseLineDraft {
  key: string;
  isNewProduct: boolean;
  productId: string;
  newGoodName: string;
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
      entityName?: string;
      phone?: string;
      email?: string;
      address?: string;
      addressType?: PartyAddressType;
    }
  ) => void;
  onDeletePurchase: (purchaseId: string) => void;
  onGoToInventory: () => void;
  onDismissOutOfStockReminder?: (productId: string) => void;
  onEnsureInvoiceNumber: (kind: 'sale' | 'purchase', groupKey: string) => string;
}

export const PurchasesView: React.FC<Props> = ({
  ledger,
  ledgerState,
  activeBusinessId = 'biz_default',
  selectedMonth,
  lang,
  onSavePurchases,
  onDeletePurchase,
  onDismissOutOfStockReminder,
  onEnsureInvoiceNumber,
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

  const [editingId, setEditingId] = useState<string | null>(null);
  const [supplierName, setSupplierName] = useState('');
  const [supplierEntity, setSupplierEntity] = useState('');
  const [phone, setPhone] = useState('');
  const [supplierEmail, setSupplierEmail] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [supplierAddressType, setSupplierAddressType] = useState<PartyAddressType | undefined>(undefined);
  const [date, setDate] = useState(getDhakaToday());
  const [lines, setLines] = useState<PurchaseLineDraft[]>(() => [makeLine()]);
  const [expectedPaymentDate, setExpectedPaymentDate] = useState('');
  const [payments, setPayments] = useState<PaymentAllocation>(() => emptyPaymentAllocation(mfsAccounts));
  const [error, setError] = useState('');
  const [profileSupplierName, setProfileSupplierName] = useState<string | null>(null);
  const [showInvoiceSelector, setShowInvoiceSelector] = useState(false);
  const [generatingInvoiceKey, setGeneratingInvoiceKey] = useState<string | null>(null);
  const [invoiceFeedback, setInvoiceFeedback] = useState<string>('');

  // Saved suppliers combined with historical suppliers (saved directory takes priority)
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
          name: p.supplierName,
          entityName: p.supplierEntity || existing?.entityName,
          phone: p.phone || existing?.phone,
          email: p.supplierEmail || existing?.email,
          address: p.supplierAddress || existing?.address,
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

  const handleSupplierNameChange = (val: string) => {
    setSupplierName(val);
    const match = knownSuppliers.find((s) => s.name.trim().toLowerCase() === val.trim().toLowerCase());
    if (match) {
      setSupplierEntity(match.entityName || '');
      setPhone(match.phone || '');
      setSupplierEmail(match.email || '');
      setSupplierAddress(match.address || '');
      setSupplierAddressType(match.addressType);
    }
  };

  const consolidatedInvoices = useMemo(
    () => buildConsolidatedInvoices(ledger, 'purchase', activeBusinessId),
    [ledger, activeBusinessId]
  );

  const handleDownloadConsolidatedInvoice = async (invoice: ConsolidatedInvoice) => {
    setInvoiceFeedback('');
    setGeneratingInvoiceKey(invoice.groupKey);
    try {
      const invoiceNumber =
        invoice.invoiceNumber || onEnsureInvoiceNumber('purchase', invoice.groupKey);
      const fileName = await downloadConsolidatedInvoicePdf({
        invoice,
        invoiceNumber,
        businessProfile: ledger.profile,
        lang,
      });
      setShowInvoiceSelector(false);
      setInvoiceFeedback(
        lang === 'bn'
          ? `ইনভয়েস ${invoiceNumber} (${fileName}) ডাউনলোড হয়েছে।`
          : `Downloaded invoice ${invoiceNumber} (${fileName}).`
      );
    } catch {
      setError(
        lang === 'bn'
          ? 'ইনভয়েস পিডিএফ তৈরি করা যায়নি। আবার চেষ্টা করুন।'
          : 'Failed to generate PDF invoice. Please try again.'
      );
    } finally {
      setGeneratingInvoiceKey(null);
    }
  };

  const handleGenerateInvoiceClick = () => {
    setError('');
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
      void handleDownloadConsolidatedInvoice(consolidatedInvoices[0]);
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
      void handleDownloadConsolidatedInvoice(consolidated);
    }
  };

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

  const editingOrig = editingId ? ledger.purchases.find((p) => p.id === editingId) : undefined;

  const lineComputations = useMemo(() => {
    return lines.map((line) => {
      const matchedExisting =
        line.isNewProduct && line.newGoodName.trim()
          ? ledger.products.find(
              (p) => p.name.trim().toLowerCase() === line.newGoodName.trim().toLowerCase()
            )
          : undefined;
      const selectedProduct = line.isNewProduct
        ? matchedExisting || {
            id: 'preview-new',
            name: line.newGoodName.trim() || (lang === 'bn' ? 'নতুন পণ্য' : 'New Product'),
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

      const baseQty =
        editingOrig && editingOrig.productId === effectiveProductId
          ? Math.max(0, currentStock.quantity - editingOrig.quantity)
          : currentStock.quantity;
      const baseVal =
        editingOrig && editingOrig.productId === effectiveProductId
          ? Math.max(0, currentStock.totalValue - editingOrig.totalPrice)
          : currentStock.totalValue;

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
  }, [lines, ledger.products, ledgerState.currentStockByProduct, editingOrig, lang]);

  const grandTotal = useMemo(
    () => round2(lineComputations.reduce((sum, c) => sum + c.totalNum, 0)),
    [lineComputations]
  );

  const availableBalances = useMemo(() => {
    const base = getClosingBalancesAsOfDate(ledgerState, date);
    if (
      editingOrig &&
      editingOrig.date.slice(0, 7) <= (date.slice(0, 7) || ledgerState.currentMonthKey)
    ) {
      return addBackPaymentAllocation(base, editingOrig.payments, otherMfsIds);
    }
    return base;
  }, [ledgerState, date, editingOrig, otherMfsIds]);

  const resetForm = () => {
    setEditingId(null);
    setSupplierName('');
    setSupplierEntity('');
    setPhone('');
    setSupplierEmail('');
    setSupplierAddress('');
    setSupplierAddressType(undefined);
    setDate(getDhakaToday());
    setLines([makeLine(ledger.products.length === 0)]);
    setExpectedPaymentDate('');
    setPayments(emptyPaymentAllocation(mfsAccounts));
    setError('');
  };

  const handleEdit = (p: PurchaseTransaction) => {
    setEditingId(p.id);
    setSupplierName(p.supplierName);
    setSupplierEntity(p.supplierEntity || '');
    setPhone(p.phone || '');
    setSupplierEmail(p.supplierEmail || '');
    setSupplierAddress(p.supplierAddress || '');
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
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const updateLine = (key: string, patch: Partial<PurchaseLineDraft>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const handleAddProductLine = () => {
    setLines((prev) => [...prev, makeLine(ledger.products.length === 0)]);
  };

  const handleRemoveLine = (key: string) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!supplierName.trim()) {
      setError(lang === 'bn' ? 'সরবরাহকারীর নাম আবশ্যক।' : 'Supplier Name is required.');
      return;
    }

    const newlyCreatedProducts: Product[] = [];
    const resolvedProductIds: string[] = [];

    for (let i = 0; i < lineComputations.length; i++) {
      const comp = lineComputations[i];
      const { line, matchedExisting, qtyNum, totalNum } = comp;
      let resolvedId = line.productId;

      if (line.isNewProduct) {
        const trimmedName = line.newGoodName.trim();
        const trimmedUnit = line.newGoodUnit.trim();
        if (!trimmedName) {
          setError(lang === 'bn' ? `পণ্য #${i + 1}: নতুন পণ্যের নাম লিখুন।` : `Item #${i + 1}: Please enter the new goods name.`);
          return;
        }
        if (!trimmedUnit) {
          setError(lang === 'bn' ? `পণ্য #${i + 1}: একক লিখুন।` : `Item #${i + 1}: Please select or enter a unit.`);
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
          const newProd: Product = {
            id: `prod_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
            name: trimmedName,
            unit: trimmedUnit,
            createdAt: new Date().toISOString(),
          };
          newlyCreatedProducts.push(newProd);
          resolvedId = newProd.id;
        }
      } else if (!resolvedId || !ledger.products.some((p) => p.id === resolvedId)) {
        setError(
          lang === 'bn'
            ? `পণ্য #${i + 1}: একটি পণ্য নির্বাচন করুন অথবা নতুন পণ্য লিখুন।`
            : `Item #${i + 1}: Please select a product or add a new one.`
        );
        return;
      }

      if (qtyNum <= 0 || totalNum <= 0) {
        setError(
          lang === 'bn'
            ? `পণ্য #${i + 1}: পরিমাণ এবং মোট ক্রয় মূল্য ০-এর বেশি হতে হবে।`
            : `Item #${i + 1}: Quantity and Total Purchase Price must be greater than zero.`
        );
        return;
      }
      resolvedProductIds.push(resolvedId);
    }

    const deficits = findPaymentBalanceDeficits(payments, availableBalances, otherMfsIds);
    if (deficits.length > 0) {
      setError(formatDeficitSummary(deficits, mfsAccounts, lang));
      return;
    }

    const allocated = sumPaymentAllocation(payments, otherMfsIds);
    if (Math.abs(allocated - grandTotal) > 0.01) {
      setError(t('allocationMismatch', lang));
      return;
    }

    const now = new Date().toISOString();
    const perLinePayments = allocateInvoicePayments(
      lineComputations.map((c) => ({ totalPrice: c.totalNum })),
      payments,
      otherMfsIds
    );
    const groupId = !editingId && lineComputations.length > 1 ? `inv_p_${Date.now()}` : editingOrig?.invoiceGroupId;

    const records: PurchaseTransaction[] = lineComputations.map((c, idx) => {
      const lp = perLinePayments[idx];
      return {
        id: editingId || `pur_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        invoiceGroupId: groupId,
        supplierName: supplierName.trim(),
        supplierEntity: supplierEntity.trim() || undefined,
        phone: phone.trim() || undefined,
        supplierEmail: supplierEmail.trim() || undefined,
        supplierAddress: supplierAddress.trim() || undefined,
        supplierAddressType: supplierAddress.trim() ? supplierAddressType : undefined,
        date,
        productId: resolvedProductIds[idx],
        quantity: c.qtyNum,
        totalPrice: round2(c.totalNum),
        payments: lp,
        expectedPaymentDate: lp.credit > 0 && expectedPaymentDate ? expectedPaymentDate : undefined,
        createdAt: editingOrig?.createdAt || now,
        updatedAt: now,
      };
    });

    onSavePurchases(records, !!editingId, newlyCreatedProducts, {
      name: supplierName.trim(),
      entityName: supplierEntity.trim() || undefined,
      phone: phone.trim() || undefined,
      email: supplierEmail.trim() || undefined,
      address: supplierAddress.trim() || undefined,
      addressType: supplierAddress.trim() ? supplierAddressType : undefined,
    });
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                {lang === 'bn'
                  ? `স্টক শেষ রিমাইন্ডার (${formatNumber(outOfStockProducts.length, lang)}টি পণ্যের মজুদ ০)`
                  : `Out of Stock Reminder (${outOfStockProducts.length} item${outOfStockProducts.length === 1 ? '' : 's'} at 0 units)`}
              </span>
            </div>
            <span className="text-[11px] font-medium text-amber-800">
              {lang === 'bn'
                ? 'ক্রয় করতে পণ্যে ক্লিক করুন বা সরাতে × চাপুন'
                : 'Click an item to restock or × to dismiss'}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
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
                  <span>{p.name}</span>
                  <span className="font-mono-num text-[11px] text-red-700 font-bold">
                    0 {p.unit}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDismissOutOfStock(p.id)}
                  aria-label={
                    lang === 'bn'
                      ? `${p.name} রিমাইন্ডার সরান`
                      : `Dismiss ${p.name} out of stock reminder`
                  }
                  title={lang === 'bn' ? 'রিমাইন্ডার সরান' : 'Dismiss reminder'}
                  className="min-w-[34px] min-h-[36px] px-2 border-l border-amber-200 text-amber-700 hover:bg-red-50 hover:text-red-700 inline-flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="aez-card-decorated xl:col-span-8 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5"
        >
          <CardBrushAccents corners="tr" tone="subtle" />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                {editingId
                  ? lang === 'bn' ? 'ক্রয় সম্পাদনা' : 'Edit Purchase'
                  : t('purchases', lang)}
              </h2>
              <PageHeaderBrush />
            </div>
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
                list="saved-suppliers-list"
                required
                value={supplierName}
                onChange={(e) => handleSupplierNameChange(e.target.value)}
                placeholder={lang === 'bn' ? 'নাম লিখুন বা সেভ করা সরবরাহকারী বাছুন' : 'Type name or pick saved supplier'}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm"
              />
              <datalist id="saved-suppliers-list">
                {knownSuppliers.map((s) => (
                  <option key={s.id} value={s.name}>
                    {[s.entityName, s.phone].filter(Boolean).join(' · ')}
                  </option>
                ))}
              </datalist>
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
              <DateInput
                id="pur-date"
                required
                value={date}
                onChange={setDate}
              />
            </div>
            <div>
              <label htmlFor="pur-email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {t('supplierEmail', lang)}
              </label>
              <input
                id="pur-email"
                type="email"
                value={supplierEmail}
                onChange={(e) => setSupplierEmail(e.target.value)}
                placeholder="supplier@example.com"
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm"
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
              <input
                id="pur-address"
                type="text"
                value={supplierAddress}
                onChange={(e) => setSupplierAddress(e.target.value)}
                placeholder={
                  supplierAddressType === 'home'
                    ? lang === 'bn' ? 'বাসার ঠিকানা লিখুন' : 'Enter home address'
                    : supplierAddressType === 'entity'
                    ? lang === 'bn' ? 'প্রতিষ্ঠানের ঠিকানা লিখুন' : 'Enter entity / warehouse address'
                    : lang === 'bn' ? 'ঠিকানা লিখুন (ঐচ্ছিক)' : 'Enter address (optional)'
                }
                className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm"
              />
            </div>
          </div>

          {/* Multi-Product Lines */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wide">
                {lang === 'bn' ? 'পণ্য সমূহ' : 'Products'} ({lines.length})
              </span>
              {!editingId && (
                <button
                  type="button"
                  onClick={handleAddProductLine}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('addProductLine', lang)}</span>
                </button>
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
                      {lang === 'bn' ? `পণ্য #${idx + 1}` : `Item #${idx + 1}`} · {t('goodsName', lang)} &amp; {t('unit', lang)} *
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
                            className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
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
                            className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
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
                      {!editingId && lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(line.key)}
                          aria-label={`Remove purchase item ${idx + 1}`}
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
                        <input
                          id={`pur-new-good-${idx}`}
                          type="text"
                          required
                          value={line.newGoodName}
                          onChange={(e) => updateLine(line.key, { newGoodName: e.target.value })}
                          placeholder={lang === 'bn' ? 'যেমন: অলিভ অয়েল (৫০০ মিলি)' : 'e.g. Olive Oil (500ml Bottle)'}
                          className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm"
                        />
                        <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                          {matchedExisting
                            ? lang === 'bn'
                              ? `বিদ্যমান পণ্য "${matchedExisting.name}" (${matchedExisting.unit})-এর সাথে যুক্ত হবে।`
                              : `Matches existing inventory item "${matchedExisting.name}" (${matchedExisting.unit}).`
                            : lang === 'bn'
                            ? 'সংরক্ষণ করলে পণ্যটি স্বয়ংক্রিয়ভাবে মজুদ তালিকায় (Inventory) যুক্ত হবে।'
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
                            {matchedExisting.unit}
                          </div>
                        ) : (
                          <UnitSelector
                            id={`pur-new-unit-${idx}`}
                            value={line.newGoodUnit}
                            onChange={(val) => updateLine(line.key, { newGoodUnit: val })}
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
                        <select
                          id={`pur-product-${idx}`}
                          required
                          value={line.productId}
                          onChange={(e) => {
                            if (e.target.value === '__new__') {
                              updateLine(line.key, { isNewProduct: true });
                            } else {
                              updateLine(line.key, { productId: e.target.value });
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
                      <label
                        htmlFor={`pur-qty-${idx}`}
                        className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                      >
                        {t('quantity', lang)} ({selectedProduct?.unit || line.newGoodUnit}) *
                      </label>
                      <input
                        id={`pur-qty-${idx}`}
                        type="number"
                        min="0.01"
                        step="any"
                        required
                        value={line.quantity}
                        onChange={(e) => updateLine(line.key, { quantity: e.target.value })}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`pur-total-${idx}`}
                        className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
                      >
                        {t('totalPurchasePrice', lang)} *
                      </label>
                      <input
                        id={`pur-total-${idx}`}
                        type="number"
                        min="0.01"
                        step="any"
                        required
                        value={line.totalPrice}
                        onChange={(e) => updateLine(line.key, { totalPrice: e.target.value })}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <PaymentAllocationInputs
            totalAmount={grandTotal}
            value={payments}
            onChange={(next) => {
              setPayments(next);
              if (error) setError('');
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
          />

          {payments.credit > 0 && (
            <div className="max-w-xs">
              <label htmlFor="pur-due-date" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {t('expectedPaymentDate', lang)}
              </label>
              <DateInput
                id="pur-due-date"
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
              className="aez-btn-brush w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold cursor-pointer"
            >
              {editingId ? t('updatePurchase', lang) : t('recordPurchase', lang)}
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

        {/* Live Purchase Preview */}
        <div className="xl:col-span-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <h3 className="text-sm font-bold text-[var(--text-primary)] pb-2 border-b border-[var(--border-hairline)]">
            {lang === 'bn' ? 'স্বয়ংক্রিয় হিসাব (প্রিভিউ)' : 'Automatic Calculation Preview'}
          </h3>
          <dl className="space-y-2.5 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-[var(--text-secondary)]">
                {t('totalPurchasePrice', lang)} ({lines.length} {lang === 'bn' ? 'টি পণ্য' : 'items'})
              </dt>
              <dd className="font-mono-num font-bold text-[var(--text-primary)]">
                {formatBDT(grandTotal, lang)}
              </dd>
            </div>
            {lineComputations.map((c, idx) => (
              <div key={c.line.key} className="pt-2 border-t border-[var(--border-hairline)] space-y-1.5">
                {lines.length > 1 && (
                  <div className="font-semibold text-[var(--text-primary)] truncate">
                    #{idx + 1} · {c.selectedProduct?.name}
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
                    {formatNumber(c.newQty, lang)} {c.selectedProduct?.unit || ''}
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
                      <td className="py-2.5 px-4 font-mono-num whitespace-nowrap">{formatDateDDMMYYYY(p.date)}</td>
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => setProfileSupplierName(p.supplierName)}
                          className="text-left font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
                        >
                          {p.supplierName}
                        </button>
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
                          disabled={generatingInvoiceKey !== null}
                          onClick={() => handleDownloadRowPdf(p.id)}
                          aria-label={`Download PDF invoice for purchase from ${p.supplierName}`}
                          title={t('downloadPdf', lang)}
                          className="p-2 text-[var(--accent-ink)] hover:text-[var(--accent)] disabled:opacity-50 cursor-pointer"
                        >
                          <FileDown className="w-4 h-4" />
                        </button>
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
              <tfoot>
                <tr className="bg-[var(--accent-soft)]/50 border-t-2 border-[var(--border-hairline)] font-bold text-[var(--text-primary)]">
                  <td colSpan={3} className="py-3 px-4">
                    {t('totalRow', lang)} ({monthPurchases.length})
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
        )}
      </div>

      {profileSupplierName && (
        <PartyProfileModal
          ledger={ledger}
          ledgerState={ledgerState}
          role="supplier"
          partyName={profileSupplierName}
          lang={lang}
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
            void handleDownloadConsolidatedInvoice(inv);
          }}
          onClose={() => setShowInvoiceSelector(false)}
        />
      )}
    </div>
  );
};
