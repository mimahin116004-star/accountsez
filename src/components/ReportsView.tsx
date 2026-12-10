import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Download, Eye, FileDown, Printer, X } from 'lucide-react';
import type { Language, LedgerData } from '../types/ledger';
import {
  ComputedLedgerState,
  getAccountBalance,
  round2,
  sumAllAccountBalances,
} from '../utils/accounting';
import { toBanglaDigits } from '../utils/banglaInput';
import {
  localizeLedgerText,
  resolveBusinessEntityInfo,
  resolveLocalizedRecordField,
} from '../utils/bilingualEngine';
import { formatDateDDMMYYYY, formatMonthLabel } from '../utils/dateDhaka';
import {
  formatBDT,
  formatNumber,
  getMovementTypeLabel,
  getPartyDisplayLabel,
  getSettlementStatusLabel,
  t,
} from '../utils/i18n';
import { getUnitDisplayLabel } from '../utils/units';
import { AccountsEZWordmarkLogo } from './AccountsEZBrand';
import { AccountsEZLoader } from './AccountsEZLoader';
import { BrandBrushstroke, CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { DateInput } from './DateInput';
import { DismissibleOverlay } from './DismissibleOverlay';

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  selectedMonth: string;
  lang: Language;
}

type ReportMode = 'individual' | 'multi' | 'full12' | 'custom';

export const ReportsView: React.FC<Props> = ({
  ledger,
  ledgerState,
  selectedMonth,
  lang,
}) => {
  const ordered = ledgerState.orderedMonthKeys;
  const reportRef = useRef<HTMLDivElement | null>(null);
  const pdfViewportRef = useRef<HTMLDivElement | null>(null);
  const pdfSheetRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<ReportMode>('individual');
  const [startMonth, setStartMonth] = useState(ordered[0] || selectedMonth);
  const [endMonth, setEndMonth] = useState(selectedMonth);
  const [customStartDate, setCustomStartDate] = useState(`${selectedMonth}-01`);
  const [customEndDate, setCustomEndDate] = useState(ledgerState.asOfDate);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfMessage, setPdfMessage] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewScale, setPreviewScale] = useState(1);
  const [previewHeight, setPreviewHeight] = useState(1123);
  const secNum = (n: string) => (lang === 'bn' ? toBanglaDigits(n) : n);

  const entityInfo = resolveBusinessEntityInfo(ledger.profile, lang);
  const productById = useMemo(
    () => new Map(ledger.products.map((p) => [p.id, p])),
    [ledger.products]
  );
  const savedCustomerBnMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of ledger.savedCustomers || []) {
      if (c.nameBn?.trim()) m.set(c.name.trim().toLowerCase(), c.nameBn.trim());
    }
    return m;
  }, [ledger.savedCustomers]);
  const savedSupplierBnMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of ledger.savedSuppliers || []) {
      if (s.nameBn?.trim()) m.set(s.name.trim().toLowerCase(), s.nameBn.trim());
    }
    return m;
  }, [ledger.savedSuppliers]);

  useEffect(() => {
    if (!previewOpen) return;
    const updateMetrics = () => {
      const vp = pdfViewportRef.current;
      const sheet = pdfSheetRef.current;
      if (vp) {
        const cs = window.getComputedStyle(vp);
        const padX =
          parseFloat(cs.paddingLeft || '0') + parseFloat(cs.paddingRight || '0');
        const avail = Math.max(240, vp.clientWidth - padX - 4);
        setPreviewScale(Math.min(1, Math.max(0.28, avail / 794)));
      }
      if (sheet) {
        setPreviewHeight(Math.max(1060, sheet.scrollHeight));
      }
    };
    updateMetrics();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => updateMetrics())
        : null;
    if (ro && pdfViewportRef.current) ro.observe(pdfViewportRef.current);
    if (ro && pdfSheetRef.current) ro.observe(pdfSheetRef.current);
    window.addEventListener('resize', updateMetrics);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateMetrics);
    };
  }, [previewOpen, lang, mode, selectedMonth, startMonth, endMonth, customStartDate, customEndDate]);

  const mfsAccounts = ledger.profile.mfsAccounts;
  const enabledOtherMfs = mfsAccounts.filter((m) => m.enabled && m.id !== 'bkash');
  const otherMfsIds = enabledOtherMfs.map((m) => m.id);
  const archivedMonths = ordered.filter((mk) => ledgerState.months[mk]?.isArchived);

  // Determine active months or date range covered by report
  const reportData = useMemo(() => {
    let targetMonths: string[] = [selectedMonth];
    let filterDateFrom = `${selectedMonth}-01`;
    let filterDateTo = `${selectedMonth}-31`;
    let periodLabel = formatMonthLabel(selectedMonth, lang);

    if (mode === 'multi') {
      const s = startMonth <= endMonth ? startMonth : endMonth;
      const e = startMonth <= endMonth ? endMonth : startMonth;
      targetMonths = ordered.filter((mk) => mk >= s && mk <= e);
      if (targetMonths.length === 0) targetMonths = [selectedMonth];
      filterDateFrom = `${targetMonths[0]}-01`;
      filterDateTo = `${targetMonths[targetMonths.length - 1]}-31`;
      periodLabel = `${formatMonthLabel(targetMonths[0], lang)} – ${formatMonthLabel(
        targetMonths[targetMonths.length - 1],
        lang
      )}`;
    } else if (mode === 'full12') {
      targetMonths = ordered.slice(-12);
      if (targetMonths.length === 0) targetMonths = [selectedMonth];
      filterDateFrom = `${targetMonths[0]}-01`;
      filterDateTo = `${targetMonths[targetMonths.length - 1]}-31`;
      periodLabel = `${lang === 'bn' ? '১২ মাসের রিপোর্ট' : '12-Month Report'} (${formatMonthLabel(
        targetMonths[0],
        lang
      )} – ${formatMonthLabel(targetMonths[targetMonths.length - 1], lang)})`;
    } else if (mode === 'custom') {
      const f = customStartDate <= customEndDate ? customStartDate : customEndDate;
      const tDate = customStartDate <= customEndDate ? customEndDate : customStartDate;
      filterDateFrom = f;
      filterDateTo = tDate;
      const fm = f.slice(0, 7);
      const tm = tDate.slice(0, 7);
      targetMonths = ordered.filter((mk) => mk >= fm && mk <= tm);
      if (targetMonths.length === 0) targetMonths = [selectedMonth];
      periodLabel = `${formatDateDDMMYYYY(f, lang)} – ${formatDateDDMMYYYY(tDate, lang)}`;
    }

    const firstSnap = ledgerState.months[targetMonths[0]];
    const lastSnap = ledgerState.months[targetMonths[targetMonths.length - 1]];

    const sales = Object.values(ledgerState.computedSalesById)
      .filter((s) => s.date >= filterDateFrom && s.date <= filterDateTo)
      .sort((a, b) => a.date.localeCompare(b.date));

    const purchases = Object.values(ledgerState.computedPurchasesById)
      .filter((p) => p.date >= filterDateFrom && p.date <= filterDateTo)
      .sort((a, b) => a.date.localeCompare(b.date));

    const movements = ledger.products.flatMap((prod) =>
      (ledgerState.productMovements[prod.id] || [])
        .filter((m) => m.date >= filterDateFrom && m.date <= filterDateTo)
        .map((m) => ({
          ...m,
          productName: prod.name,
          productNameBn: prod.nameBn,
          unit: prod.unit,
        }))
    );

    const totalSales = round2(sales.reduce((acc, s) => acc + s.totalPrice, 0));
    const totalPurchases = round2(purchases.reduce((acc, p) => acc + p.totalPrice, 0));
    const totalCOGS = round2(sales.reduce((acc, s) => acc + s.cogs, 0));
    const grossProfit = round2(totalSales - totalCOGS);

    const operatingExpenses =
      mode === 'custom'
        ? round2(
            ledger.expenses
              .filter((e) => e.date >= filterDateFrom && e.date <= filterDateTo)
              .reduce((acc, e) => acc + e.totalAmount, 0)
          )
        : round2(
            targetMonths.reduce(
              (acc, mk) => acc + (ledgerState.months[mk]?.recognizedOperatingExpenses || 0),
              0
            )
          );

    const netProfit = round2(grossProfit - operatingExpenses);
    const cashReceipts = round2(
      targetMonths.reduce((acc, mk) => acc + (ledgerState.months[mk]?.operatingCashReceipts || 0), 0)
    );
    const cashPayments = round2(
      targetMonths.reduce((acc, mk) => acc + (ledgerState.months[mk]?.operatingCashPayments || 0), 0)
    );
    const cashSurplus = round2(cashReceipts - cashPayments);

    const expenseRows = targetMonths.flatMap(
      (mk) =>
        ledgerState.months[mk]?.recognizedExpensesBreakdown.map((e) => ({
          ...e,
          monthKey: mk,
        })) || []
    );

    const dailyTargetSummaries = targetMonths.map((mk) => {
      const dt = ledgerState.months[mk]?.dailyTarget;
      const targetDays = dt?.dayRows.filter((r) => r.isWorkingDay) || [];
      const totalAchievedGP = round2(targetDays.reduce((a, r) => a + r.actualGrossProfit, 0));
      return {
        monthKey: mk,
        workingDays: dt?.totalWorkingDays || 0,
        baseDailyTarget: dt?.baseDailyTarget || 0,
        fixedCosts: dt?.monthlyFixedOperatingCosts || 0,
        achievedGP: totalAchievedGP,
        variance: round2(totalAchievedGP - (dt?.monthlyFixedOperatingCosts || 0)),
      };
    });

    return {
      periodLabel,
      firstSnap,
      lastSnap,
      sales,
      purchases,
      movements,
      totalSales,
      totalPurchases,
      totalCOGS,
      grossProfit,
      operatingExpenses,
      netProfit,
      cashReceipts,
      cashPayments,
      cashSurplus,
      expenseRows,
      dailyTargetSummaries,
    };
  }, [mode, selectedMonth, startMonth, endMonth, customStartDate, customEndDate, ordered, ledgerState, ledger]);

  const handleSavePdf = async () => {
    const el = reportRef.current;
    if (!el || exportingPdf) return;
    setExportingPdf(true);
    setPdfMessage('');
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas-pro'),
        import('jspdf'),
      ]);
      const canvas = await html2canvas(el, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        windowWidth: Math.max(el.scrollWidth, 960),
      });

      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth(); // 210mm
      const pageHeight = pdf.internal.pageSize.getHeight(); // 297mm
      const margin = 10;
      const contentWidth = pageWidth - margin * 2; // 190mm
      const contentHeight = pageHeight - margin * 2; // 277mm

      const pxPerMm = canvas.width / contentWidth;
      const sliceHeightPx = Math.floor(contentHeight * pxPerMm);

      let renderedPx = 0;
      let pageIndex = 0;

      while (renderedPx < canvas.height) {
        const remainingPx = canvas.height - renderedPx;
        const currentSlicePx = Math.min(sliceHeightPx, remainingPx);

        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = currentSlicePx;
        const ctx = sliceCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(
            canvas,
            0,
            renderedPx,
            canvas.width,
            currentSlicePx,
            0,
            0,
            canvas.width,
            currentSlicePx
          );
        }

        const imgData = sliceCanvas.toDataURL('image/png');
        const imgHeightMm = currentSlicePx / pxPerMm;
        if (pageIndex > 0) {
          pdf.addPage();
        }
        pdf.addImage(imgData, 'PNG', margin, margin, contentWidth, imgHeightMm);

        renderedPx += currentSlicePx;
        pageIndex += 1;
      }

      const safePeriod = selectedMonth.replace(/[^a-zA-Z0-9_-]/g, '-');
      pdf.save(`accounts-ez-report-${safePeriod}-${mode}.pdf`);
      setPdfMessage(
        lang === 'bn'
          ? 'পিডিএফ ফাইল সফলভাবে ডাউনলোড হয়েছে।'
          : 'PDF report downloaded successfully.'
      );
      setTimeout(() => setPdfMessage(''), 4000);
    } catch {
      setPdfMessage(
        lang === 'bn'
          ? 'পিডিএফ তৈরি করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
          : 'Could not generate PDF file. Please try again.'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrint = () => {
    setPdfMessage('');
    const before = Date.now();
    try {
      window.print();
      if (Date.now() - before < 120 && window.self !== window.top) {
        setPdfMessage(
          lang === 'bn'
            ? 'এমবেডেড ভিউতে ব্রাউজার প্রিন্ট ডায়ালগ সীমিত হতে পারে; সরাসরি পিডিএফ ডাউনলোড করতে "পিডিএফ ডাউনলোড করুন" বাটনে ক্লিক করুন।'
            : 'Direct print dialog may be restricted in this embedded view; please click "Save PDF" to download your report.'
        );
      }
    } catch {
      setPdfMessage(
        lang === 'bn'
          ? 'এই ব্রাউজারে সরাসরি প্রিন্ট সীমিত হতে পারে; পাশে থাকা পিডিএফ ডাউনলোড বাটনে ক্লিক করে পিডিএফ ডাউনলোড করুন।'
          : 'Direct print may be restricted in this embedded view; please use Save PDF to download the report.'
      );
    }
  };

  const handleDownloadJsonBackup = () => {
    const blob = new Blob([JSON.stringify(ledger, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `accounts-ez-backup-${ledgerState.asOfDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Controls (Hidden when printing) */}
      <div className="no-print aez-card-decorated rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-4">
        <CardBrushAccents corners="tr" tone="subtle" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[var(--text-primary)]">{t('reports', lang)}</h2>
            <PageHeaderBrush />
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {lang === 'bn'
                ? 'এ৪ প্রিন্ট ও পিডিএফ ডাউনলোডের জন্য উপযুক্ত সম্পূর্ণ ১৪-অংশের ব্যবসার রিপোর্ট'
                : 'Complete 14-section A4 printable financial report & PDF export'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="reports-preview-pdf-btn"
              onClick={() => setPreviewOpen(true)}
              className="min-h-[44px] px-4 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              <span>{lang === 'bn' ? 'পিডিএফ প্রিভিউ' : 'Preview PDF'}</span>
            </button>
            <button
              type="button"
              disabled={exportingPdf}
              onClick={handleSavePdf}
              className="aez-btn-brush min-h-[44px] px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-75"
            >
              {exportingPdf ? (
                <AccountsEZLoader
                  variant="button"
                  tone="on-accent"
                  label={lang === 'bn' ? 'পিডিএফ তৈরি হচ্ছে...' : 'Generating PDF...'}
                />
              ) : (
                <>
                  <FileDown className="w-4 h-4" />
                  <span>{lang === 'bn' ? 'পিডিএফ ডাউনলোড করুন' : 'Save PDF'}</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[44px] px-4 py-2 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{lang === 'bn' ? 'প্রিন্ট' : 'Print'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJsonBackup}
              className="min-h-[44px] px-4 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{lang === 'bn' ? 'ব্যাকআপ ফাইল' : 'Backup JSON'}</span>
            </button>
          </div>
        </div>
        {exportingPdf && (
          <AccountsEZLoader
            variant="report"
            label={
              lang === 'bn'
                ? 'আর্থিক প্রতিবেদন ও পিডিএফ তৈরি হচ্ছে...'
                : 'Generating financial report & PDF...'
            }
            sublabel={
              lang === 'bn'
                ? 'সমস্ত ১৪টি অংশ এ৪ পৃষ্ঠায় সাজানো হচ্ছে'
                : 'Rendering complete multi-section A4 statement'
            }
          />
        )}
        {pdfMessage && (
          <div className="rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2 text-xs font-medium text-[var(--accent-ink)]">
            {pdfMessage}
          </div>
        )}

        {/* Period Mode Selector */}
        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[var(--bg-subtle)] w-fit">
          {(
            [
              { id: 'individual', label: t('individualMonth', lang) },
              { id: 'multi', label: t('multipleMonths', lang) },
              { id: 'full12', label: t('full12Months', lang) },
              { id: 'custom', label: t('customRange', lang) },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap ${
                mode === m.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === 'multi' && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <select
              value={startMonth}
              onChange={(e) => setStartMonth(e.target.value)}
              className="min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)]"
            >
              {ordered.map((mk) => (
                <option key={mk} value={mk}>
                  {formatMonthLabel(mk, lang)}
                </option>
              ))}
            </select>
            <span>→</span>
            <select
              value={endMonth}
              onChange={(e) => setEndMonth(e.target.value)}
              className="min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)]"
            >
              {ordered.map((mk) => (
                <option key={mk} value={mk}>
                  {formatMonthLabel(mk, lang)}
                </option>
              ))}
            </select>
          </div>
        )}

        {mode === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <DateInput
              ariaLabel={lang === 'bn' ? 'শুরুর তারিখ' : 'Start Date'}
              value={customStartDate}
              onChange={setCustomStartDate}
              lang={lang}
              wrapperClassName="relative flex items-center w-44"
              className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-mono-num"
            />
            <span>→</span>
            <DateInput
              ariaLabel={lang === 'bn' ? 'শেষের তারিখ' : 'End Date'}
              value={customEndDate}
              onChange={setCustomEndDate}
              lang={lang}
              wrapperClassName="relative flex items-center w-44"
              className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-mono-num"
            />
          </div>
        )}

        {archivedMonths.length > 0 && (
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] pt-1">
            <Archive className="w-4 h-4" />
            <span>
              {t('archivedRecords', lang)}: {formatNumber(archivedMonths.length, lang)}{' '}
              {lang === 'bn' ? 'টি পুরোনো মাস সংরক্ষিত আছে (কখনো মুছে ফেলা হয় না)।' : 'older months archived safely (never deleted).'}
            </span>
          </div>
        )}
      </div>

      {/* Printable A4 Report Document */}
      <div
        ref={reportRef}
        className="print-container rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8 space-y-6"
      >
        {/* Report Header */}
        <div className="border-b-2 border-[var(--text-primary)] pb-4 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            {entityInfo.logoPngDataUrl ? (
              <img
                src={entityInfo.logoPngDataUrl}
                alt={entityInfo.businessName || t('appName', lang)}
                className="h-11 max-w-[110px] object-contain shrink-0"
              />
            ) : (
              <AccountsEZWordmarkLogo height={42} alt={t('appName', lang)} />
            )}
            <div>
              <h1 className="text-2xl font-bold text-[var(--text-primary)]">
                {entityInfo.businessName || t('appName', lang)}
              </h1>
              <p className="text-xs text-[var(--text-secondary)]">
                {lang === 'bn' ? toBanglaDigits(entityInfo.phone) : entityInfo.phone}
                {entityInfo.address ? ` · ${entityInfo.address}` : ''} ·{' '}
                {lang === 'bn' ? 'আর্থিক ও ব্যবসায়িক প্রতিবেদন' : 'Financial & Business Statement'}
              </p>
              <BrandBrushstroke
                variant="section-arc"
                className="w-32 h-2.5 text-[var(--accent)]/70 mt-1"
              />
            </div>
          </div>
          <div className="text-left sm:text-right text-xs">
            <div className="font-semibold text-[var(--text-primary)]">{reportData.periodLabel}</div>
            <div className="text-[var(--text-muted)]">
              {lang === 'bn' ? 'প্রস্তুতের তারিখ' : 'Generated'}: {formatDateDDMMYYYY(ledgerState.asOfDate, lang)}
            </div>
          </div>
        </div>

        {/* Sections 11, 12, 13: Executive Profit & Cash Summary */}
        <div className="print-section grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-[var(--bg-subtle)]/60 border border-[var(--border-hairline)]">
          <div>
            <div className="text-[11px] text-[var(--text-muted)]">{secNum('11')}. {t('totalGrossProfit', lang)}</div>
            <div className="text-base font-bold font-mono-num">{formatBDT(reportData.grossProfit, lang)}</div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--text-muted)]">{secNum('10')}. {lang === 'bn' ? 'পরিচালন ব্যয়' : 'Operating Expenses'}</div>
            <div className="text-base font-bold font-mono-num">{formatBDT(reportData.operatingExpenses, lang)}</div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--text-muted)]">{secNum('12')}. {t('accrualNetProfit', lang)}</div>
            <div
              className={`text-base font-bold font-mono-num ${
                reportData.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatBDT(reportData.netProfit, lang)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[var(--text-muted)]">{secNum('13')}. {t('cashOperatingSurplus', lang)}</div>
            <div
              className={`text-base font-bold font-mono-num ${
                reportData.cashSurplus >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatBDT(reportData.cashSurplus, lang)}
            </div>
          </div>
        </div>

        {/* 1. Monthly Sales Report */}
        <section className="print-section space-y-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            {secNum('01')}. {lang === 'bn' ? 'বিক্রয় প্রতিবেদন' : 'Sales Report'}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)]">
                  <th className="py-1.5 px-2">{t('date', lang)}</th>
                  <th className="py-1.5 px-2">{t('customerName', lang)}</th>
                  <th className="py-1.5 px-2">{t('goodsName', lang)}</th>
                  <th className="py-1.5 px-2 text-right">{t('quantity', lang)}</th>
                  <th className="py-1.5 px-2 text-right">{t('totalSellingPrice', lang)}</th>
                  <th className="py-1.5 px-2 text-right">{t('cogs', lang)}</th>
                  <th className="py-1.5 px-2 text-right">{t('totalGrossProfit', lang)}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {reportData.sales.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-3 px-2 text-center text-[var(--text-muted)]">
                      {lang === 'bn' ? 'কোনো বিক্রয় নেই' : 'No sales in this period'}
                    </td>
                  </tr>
                ) : (
                  reportData.sales.map((s) => {
                    const p = productById.get(s.productId);
                    const custBn =
                      s.customerNameBn ||
                      savedCustomerBnMap.get(s.customerName.trim().toLowerCase());
                    return (
                      <tr key={s.id}>
                        <td className="py-1.5 px-2 font-mono-num whitespace-nowrap">{formatDateDDMMYYYY(s.date, lang)}</td>
                        <td className="py-1.5 px-2">
                          {resolveLocalizedRecordField(s.customerName, custBn, lang, 'person')}
                        </td>
                        <td className="py-1.5 px-2">
                          {p
                            ? resolveLocalizedRecordField(p.name, p.nameBn, lang, 'product')
                            : '—'}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-num">
                          {formatNumber(s.quantity, lang)} {getUnitDisplayLabel(p?.unit || '', lang)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(s.totalPrice, lang)}</td>
                        <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(s.cogs, lang)}</td>
                        <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(s.grossProfit, lang)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot>
                <tr className="font-bold border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40">
                  <td colSpan={4} className="py-1.5 px-2">{lang === 'bn' ? 'মোট বিক্রয়' : 'Total Sales'}</td>
                  <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(reportData.totalSales, lang)}</td>
                  <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(reportData.totalCOGS, lang)}</td>
                  <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(reportData.grossProfit, lang)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* 2. Monthly Purchase Report */}
        <section className="print-section space-y-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            {secNum('02')}. {lang === 'bn' ? 'ক্রয় প্রতিবেদন' : 'Purchase Report'}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)]">
                  <th className="py-1.5 px-2">{t('date', lang)}</th>
                  <th className="py-1.5 px-2">{t('supplierName', lang)}</th>
                  <th className="py-1.5 px-2">{t('goodsName', lang)}</th>
                  <th className="py-1.5 px-2 text-right">{t('quantity', lang)}</th>
                  <th className="py-1.5 px-2 text-right">{t('purchasePricePerUnit', lang)}</th>
                  <th className="py-1.5 px-2 text-right">{t('totalPurchasePrice', lang)}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {reportData.purchases.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-3 px-2 text-center text-[var(--text-muted)]">
                      {lang === 'bn' ? 'কোনো ক্রয় নেই' : 'No purchases in this period'}
                    </td>
                  </tr>
                ) : (
                  reportData.purchases.map((p) => {
                    const pr = productById.get(p.productId);
                    const supBn =
                      p.supplierNameBn ||
                      savedSupplierBnMap.get(p.supplierName.trim().toLowerCase());
                    return (
                      <tr key={p.id}>
                        <td className="py-1.5 px-2 font-mono-num whitespace-nowrap">{formatDateDDMMYYYY(p.date, lang)}</td>
                        <td className="py-1.5 px-2">
                          {resolveLocalizedRecordField(p.supplierName, supBn, lang, 'person')}
                        </td>
                        <td className="py-1.5 px-2">
                          {pr
                            ? resolveLocalizedRecordField(pr.name, pr.nameBn, lang, 'product')
                            : '—'}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-num">
                          {formatNumber(p.quantity, lang)} {getUnitDisplayLabel(pr?.unit || '', lang)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(p.unitCost, lang)}</td>
                        <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(p.totalPrice, lang)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot>
                <tr className="font-bold border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40">
                  <td colSpan={5} className="py-1.5 px-2">{lang === 'bn' ? 'মোট ক্রয়' : 'Total Purchases'}</td>
                  <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(reportData.totalPurchases, lang)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* 3. Inventory Opening and Closing Report */}
        <section className="print-section space-y-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            {secNum('03')}. {lang === 'bn' ? 'মজুদ পণ্যের প্রারম্ভিক ও সমাপনী প্রতিবেদন' : 'Inventory Opening and Closing Report'}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)]">
                  <th className="py-1.5 px-2">{lang === 'bn' ? 'পণ্য' : 'Product'}</th>
                  <th className="py-1.5 px-2 text-right">{lang === 'bn' ? 'প্রারম্ভিক পরিমাণ' : 'Opening Qty'}</th>
                  <th className="py-1.5 px-2 text-right">{lang === 'bn' ? 'প্রারম্ভিক মূল্য' : 'Opening Value'}</th>
                  <th className="py-1.5 px-2 text-right">{lang === 'bn' ? 'সমাপনী পরিমাণ' : 'Closing Qty'}</th>
                  <th className="py-1.5 px-2 text-right">{t('avgCostPerUnit', lang)}</th>
                  <th className="py-1.5 px-2 text-right">{lang === 'bn' ? 'সমাপনী মূল্য' : 'Closing Value'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {ledger.products.map((prod) => {
                  const openSt = reportData.firstSnap?.openingInventoryByProduct[prod.id] || {
                    quantity: 0,
                    totalValue: 0,
                  };
                  const closeSt = reportData.lastSnap?.closingInventoryByProduct[prod.id] || {
                    quantity: 0,
                    avgCost: 0,
                    totalValue: 0,
                  };
                  return (
                    <tr key={prod.id}>
                      <td className="py-1.5 px-2 font-medium">
                        {resolveLocalizedRecordField(prod.name, prod.nameBn, lang, 'product')} ({getUnitDisplayLabel(prod.unit, lang)})
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono-num">{formatNumber(openSt.quantity, lang)}</td>
                      <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(openSt.totalValue, lang)}</td>
                      <td className="py-1.5 px-2 text-right font-mono-num">{formatNumber(closeSt.quantity, lang)}</td>
                      <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(closeSt.avgCost, lang)}</td>
                      <td className="py-1.5 px-2 text-right font-mono-num font-semibold">{formatBDT(closeSt.totalValue, lang)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 4. Inventory Movement Report */}
        <section className="print-section space-y-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            {secNum('04')}. {lang === 'bn' ? 'মজুদ পণ্য চলাচল প্রতিবেদন' : 'Inventory Movement Report'}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)]">
                  <th className="py-1.5 px-2">{t('date', lang)}</th>
                  <th className="py-1.5 px-2">{lang === 'bn' ? 'পণ্য' : 'Product'}</th>
                  <th className="py-1.5 px-2">{lang === 'bn' ? 'ধরন' : 'Type'}</th>
                  <th className="py-1.5 px-2 text-right">{lang === 'bn' ? 'যোগ' : 'In'}</th>
                  <th className="py-1.5 px-2 text-right">{lang === 'bn' ? 'বাদ' : 'Out'}</th>
                  <th className="py-1.5 px-2 text-right">{lang === 'bn' ? 'সমাপনী' : 'Closing Qty'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {reportData.movements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-3 px-2 text-center text-[var(--text-muted)]">
                      {lang === 'bn' ? 'কোনো চলাচল নেই' : 'No inventory movements'}
                    </td>
                  </tr>
                ) : (
                  reportData.movements.map((m) => (
                    <tr key={m.id}>
                      <td className="py-1.5 px-2 font-mono-num whitespace-nowrap">{formatDateDDMMYYYY(m.date, lang)}</td>
                      <td className="py-1.5 px-2">
                        {resolveLocalizedRecordField(m.productName, m.productNameBn, lang, 'product')}
                      </td>
                      <td className="py-1.5 px-2 capitalize">
                        {getMovementTypeLabel(m.type, lang)} ·{' '}
                        {m.partyName === 'Customer' || m.partyName === 'Supplier' || m.partyName === 'Opening Stock'
                          ? getPartyDisplayLabel(m.partyName, lang)
                          : resolveLocalizedRecordField(
                              m.partyName,
                              savedCustomerBnMap.get(m.partyName.trim().toLowerCase()) ||
                                savedSupplierBnMap.get(m.partyName.trim().toLowerCase()),
                              lang,
                              'person'
                            )}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono-num">{m.qtyAdded > 0 ? formatNumber(m.qtyAdded, lang) : '—'}</td>
                      <td className="py-1.5 px-2 text-right font-mono-num">{m.qtyDeducted > 0 ? formatNumber(m.qtyDeducted, lang) : '—'}</td>
                      <td className="py-1.5 px-2 text-right font-mono-num">{formatNumber(m.closingQty, lang)} {getUnitDisplayLabel(m.unit, lang)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* 5, 6, 7. Cash, Bank, bKash and Other MFS Balance Reports */}
        <section className="print-section space-y-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            {secNum('05–07')}. {lang === 'bn' ? 'নগদ, ব্যাংক, বিকাশ ও অন্যান্য এমএফএস ব্যালেন্স প্রতিবেদন' : 'Cash, Bank, bKash & Other MFS Balance Reports'}
          </h3>
          {reportData.firstSnap && reportData.lastSnap && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)]">
                    <th className="py-1.5 px-2">{lang === 'bn' ? 'অ্যাকাউন্ট' : 'Account'}</th>
                    <th className="py-1.5 px-2 text-right">{t('openingBalances', lang)}</th>
                    <th className="py-1.5 px-2 text-right">{t('closingBalances', lang)}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {[
                    { id: 'cash', label: `${secNum('05')}. ${t('cash', lang)}` },
                    { id: 'bank', label: `${secNum('06')}. ${t('bank', lang)}` },
                    { id: 'bkash', label: `${secNum('07')}. ${t('bkash', lang)}` },
                    ...enabledOtherMfs.map((m) => ({
                      id: m.id,
                      label: `${secNum('07')}. ${
                        lang === 'bn'
                          ? m.nameBn || localizeLedgerText(m.name, 'bn', 'business')
                          : localizeLedgerText(m.name, 'en', 'business')
                      }`,
                    })),
                  ].map((acc) => (
                    <tr key={acc.id}>
                      <td className="py-1.5 px-2 font-medium">{acc.label}</td>
                      <td className="py-1.5 px-2 text-right font-mono-num">
                        {formatBDT(getAccountBalance(reportData.firstSnap!.openingBalances, acc.id), lang)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono-num font-bold">
                        {formatBDT(getAccountBalance(reportData.lastSnap!.closingBalances, acc.id), lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-bold bg-[var(--bg-subtle)]/40 border-t border-[var(--border-hairline)]">
                    <td className="py-1.5 px-2">{lang === 'bn' ? 'সর্বমোট ব্যালেন্স' : 'Total Liquid Balance'}</td>
                    <td className="py-1.5 px-2 text-right font-mono-num">
                      {formatBDT(sumAllAccountBalances(reportData.firstSnap.openingBalances, otherMfsIds), lang)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono-num">
                      {formatBDT(sumAllAccountBalances(reportData.lastSnap.closingBalances, otherMfsIds), lang)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>

        {/* 8 & 9. Accounts Payable & Accounts Receivable Reports */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="print-section space-y-2">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {secNum('08')}. {t('payablesCard', lang)}
            </h3>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)]">
                  <th className="py-1.5 px-2">{t('supplierName', lang)}</th>
                  <th className="py-1.5 px-2 text-right">{t('outstanding', lang)}</th>
                  <th className="py-1.5 px-2">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {ledgerState.payables.map((p) => (
                  <tr key={p.purchaseId}>
                    <td className="py-1.5 px-2">
                      {resolveLocalizedRecordField(
                        p.supplierName,
                        savedSupplierBnMap.get(p.supplierName.trim().toLowerCase()),
                        lang,
                        'person'
                      )}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(p.outstandingAmount, lang)}</td>
                    <td className="py-1.5 px-2">{getSettlementStatusLabel(p.status, lang)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold border-t border-[var(--border-hairline)]">
                  <td className="py-1.5 px-2">{lang === 'bn' ? 'মোট দেনা' : 'Total Outstanding'}</td>
                  <td className="py-1.5 px-2 text-right font-mono-num">
                    {formatBDT(ledgerState.payablesSummary.totalOutstanding, lang)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </section>

          <section className="print-section space-y-2">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {secNum('09')}. {t('receivablesCard', lang)}
            </h3>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)]">
                  <th className="py-1.5 px-2">{t('customerName', lang)}</th>
                  <th className="py-1.5 px-2 text-right">{t('outstanding', lang)}</th>
                  <th className="py-1.5 px-2">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {ledgerState.receivables.map((r) => (
                  <tr key={r.saleId}>
                    <td className="py-1.5 px-2">
                      {resolveLocalizedRecordField(
                        r.customerName,
                        savedCustomerBnMap.get(r.customerName.trim().toLowerCase()),
                        lang,
                        'person'
                      )}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(r.outstandingAmount, lang)}</td>
                    <td className="py-1.5 px-2">{getSettlementStatusLabel(r.status, lang)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold border-t border-[var(--border-hairline)]">
                  <td className="py-1.5 px-2">{lang === 'bn' ? 'মোট পাওনা' : 'Total Outstanding'}</td>
                  <td className="py-1.5 px-2 text-right font-mono-num">
                    {formatBDT(ledgerState.receivablesSummary.totalOutstanding, lang)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </section>
        </div>

        {/* 10 & 14. Operating Expenses + Daily Profit Target Summary */}
        <section className="print-section space-y-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            {secNum('10')}. {lang === 'bn' ? 'মাসিক পরিচালন ব্যয়' : 'Monthly Operating Expenses'}
          </h3>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)]">
                <th className="py-1.5 px-2">{lang === 'bn' ? 'মাস' : 'Month'}</th>
                <th className="py-1.5 px-2">{lang === 'bn' ? 'খাত' : 'Category'}</th>
                <th className="py-1.5 px-2 text-right">{lang === 'bn' ? 'স্বীকৃত পরিমাণ' : 'Recognized Amount'}</th>
                <th className="py-1.5 px-2 text-right">{lang === 'bn' ? 'অপরিশোধিত' : 'Unpaid'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {reportData.expenseRows.map((e) => {
                const cat = ledger.profile.expenseCategories.find((c) => c.id === e.categoryId);
                const catLabel =
                  lang === 'bn'
                    ? cat?.nameBn || localizeLedgerText(e.categoryName, 'bn', 'note')
                    : cat?.name || localizeLedgerText(e.categoryName, 'en', 'note');
                return (
                  <tr key={`${e.expenseId}-${e.monthKey}`}>
                    <td className="py-1.5 px-2 font-mono-num">{formatMonthLabel(e.monthKey, lang)}</td>
                    <td className="py-1.5 px-2">{catLabel}</td>
                    <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(e.recognizedAmount, lang)}</td>
                    <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(e.unpaidAmount, lang)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section className="print-section space-y-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            {secNum('14')}. {lang === 'bn' ? 'দৈনিক মুনাফার লক্ষ্য ও অর্জন সারসংক্ষেপ' : 'Daily Profit Target and Achievement Summary'}
          </h3>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)]">
                <th className="py-1.5 px-2">{lang === 'bn' ? 'মাস' : 'Month'}</th>
                <th className="py-1.5 px-2 text-right">{lang === 'bn' ? 'কর্মদিবস' : 'Working Days'}</th>
                <th className="py-1.5 px-2 text-right">{t('monthlyBaseTarget', lang)}</th>
                <th className="py-1.5 px-2 text-right">{lang === 'bn' ? 'মাসিক স্থায়ী ব্যয়' : 'Fixed Costs'}</th>
                <th className="py-1.5 px-2 text-right">{lang === 'bn' ? 'অর্জিত মোট মুনাফা' : 'Achieved GP'}</th>
                <th className="py-1.5 px-2 text-right">{lang === 'bn' ? 'পার্থক্য' : 'Variance'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {reportData.dailyTargetSummaries.map((d) => (
                <tr key={d.monthKey}>
                  <td className="py-1.5 px-2 font-mono-num">{formatMonthLabel(d.monthKey, lang)}</td>
                  <td className="py-1.5 px-2 text-right font-mono-num">{formatNumber(d.workingDays, lang)}</td>
                  <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(d.baseDailyTarget, lang)}</td>
                  <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(d.fixedCosts, lang)}</td>
                  <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(d.achievedGP, lang)}</td>
                  <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(d.variance, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <footer className="pt-4 border-t border-[var(--border-hairline)] flex justify-between text-[11px] text-[var(--text-muted)]">
          <span>
            {entityInfo.businessName || t('appName', lang)}
          </span>
          <span>{lang === 'bn' ? 'পৃষ্ঠা ১ · একাউন্টস ইজি আর্থিক প্রতিবেদন' : 'Page 1 · Accounts EZ Financial Record'}</span>
        </footer>
      </div>

      {/* Fit-to-Screen A4 Report PDF Preview Modal (Mobile & Desktop) */}
      {previewOpen && (
        <DismissibleOverlay
          onClose={() => setPreviewOpen(false)}
          ariaLabelledBy="reports-pdf-preview-title"
          overlayClassName="!p-2 sm:!p-4"
        >
          <div
            data-testid="reports-pdf-preview-modal"
            className="w-full max-w-4xl rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden flex flex-col max-h-[94vh] sm:max-h-[92vh]"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h3
                  id="reports-pdf-preview-title"
                  className="text-sm sm:text-base font-bold text-[var(--text-primary)] truncate"
                >
                  {lang === 'bn' ? 'রিপোর্ট পিডিএফ প্রিভিউ' : 'Report PDF Preview'}
                </h3>
                <span className="text-xs px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold truncate">
                  {reportData.periodLabel}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={handleSavePdf}
                  className="min-h-[36px] px-3 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'পিডিএফ ডাউনলোড' : 'Save PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'প্রিন্ট' : 'Print'}</span>
                </button>
                <button
                  type="button"
                  data-testid="reports-pdf-preview-close-btn"
                  onClick={() => setPreviewOpen(false)}
                  aria-label={lang === 'bn' ? 'প্রিভিউ বন্ধ করুন' : 'Close report preview'}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div
              ref={pdfViewportRef}
              data-testid="reports-pdf-preview-viewport"
              className="flex-1 overflow-y-auto overflow-x-hidden bg-slate-100/90 p-2 sm:p-6 flex justify-center items-start"
            >
              <div
                className="aez-invoice-scale-box shrink-0"
                style={{
                  width: `${Math.round(794 * previewScale)}px`,
                  height: `${Math.round(previewHeight * previewScale)}px`,
                }}
              >
                <div
                  ref={pdfSheetRef}
                  data-testid="reports-pdf-preview-sheet"
                  className="w-[794px] min-h-[1060px] bg-white text-slate-900 border border-slate-200 shadow-lg p-10 space-y-5"
                  style={{
                    transform: `scale(${previewScale})`,
                    transformOrigin: 'top left',
                  }}
                >
                  <div className="border-b-2 border-slate-900 pb-4 flex justify-between items-end gap-4">
                    <div className="flex items-center gap-3">
                      {entityInfo.logoPngDataUrl ? (
                        <img
                          src={entityInfo.logoPngDataUrl}
                          alt={entityInfo.businessName || t('appName', lang)}
                          className="h-11 max-w-[110px] object-contain shrink-0"
                        />
                      ) : (
                        <AccountsEZWordmarkLogo height={42} alt={t('appName', lang)} />
                      )}
                      <div>
                        <div className="text-xl font-bold text-slate-900">
                          {entityInfo.businessName || t('appName', lang)}
                        </div>
                        <div className="text-xs text-slate-600">
                          {lang === 'bn' ? toBanglaDigits(entityInfo.phone) : entityInfo.phone}
                          {entityInfo.address ? ` · ${entityInfo.address}` : ''} ·{' '}
                          {lang === 'bn' ? 'আর্থিক ও ব্যবসায়িক প্রতিবেদন' : 'Financial & Business Statement'}
                        </div>
                      </div>
                    </div>
                    <div className="text-right text-xs shrink-0">
                      <div className="font-semibold text-slate-900">{reportData.periodLabel}</div>
                      <div className="text-slate-500">
                        {lang === 'bn' ? 'প্রস্তুতের তারিখ' : 'Generated'}: {formatDateDDMMYYYY(ledgerState.asOfDate, lang)}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <div>
                      <div className="text-[10px] text-slate-500">{secNum('11')}. {t('totalGrossProfit', lang)}</div>
                      <div className="text-sm font-bold font-mono-num">{formatBDT(reportData.grossProfit, lang)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">{secNum('10')}. {lang === 'bn' ? 'পরিচালন ব্যয়' : 'Operating Expenses'}</div>
                      <div className="text-sm font-bold font-mono-num">{formatBDT(reportData.operatingExpenses, lang)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">{secNum('12')}. {t('accrualNetProfit', lang)}</div>
                      <div className={`text-sm font-bold font-mono-num ${reportData.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {formatBDT(reportData.netProfit, lang)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">{secNum('13')}. {t('cashOperatingSurplus', lang)}</div>
                      <div className={`text-sm font-bold font-mono-num ${reportData.cashSurplus >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {formatBDT(reportData.cashSurplus, lang)}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <h4 className="text-xs font-bold text-slate-900">
                      {secNum('01')}. {lang === 'bn' ? 'বিক্রয় প্রতিবেদন' : 'Sales Report'}
                    </h4>
                    <table className="w-full text-left border-collapse text-[11px] border border-slate-200">
                      <thead>
                        <tr className="bg-slate-100 border-b border-slate-200">
                          <th className="py-1.5 px-2">{t('date', lang)}</th>
                          <th className="py-1.5 px-2">{t('customerName', lang)}</th>
                          <th className="py-1.5 px-2">{t('goodsName', lang)}</th>
                          <th className="py-1.5 px-2 text-right">{t('quantity', lang)}</th>
                          <th className="py-1.5 px-2 text-right">{t('totalSellingPrice', lang)}</th>
                          <th className="py-1.5 px-2 text-right">{t('totalGrossProfit', lang)}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {reportData.sales.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-2.5 px-2 text-center text-slate-500">
                              {lang === 'bn' ? 'কোনো বিক্রয় নেই' : 'No sales in this period'}
                            </td>
                          </tr>
                        ) : (
                          reportData.sales.slice(0, 15).map((s) => {
                            const p = productById.get(s.productId);
                            const custBn =
                              s.customerNameBn ||
                              savedCustomerBnMap.get(s.customerName.trim().toLowerCase());
                            return (
                              <tr key={s.id}>
                                <td className="py-1 px-2 font-mono-num whitespace-nowrap">{formatDateDDMMYYYY(s.date, lang)}</td>
                                <td className="py-1 px-2">{resolveLocalizedRecordField(s.customerName, custBn, lang, 'person')}</td>
                                <td className="py-1 px-2">{p ? resolveLocalizedRecordField(p.name, p.nameBn, lang, 'product') : '—'}</td>
                                <td className="py-1 px-2 text-right font-mono-num">
                                  {formatNumber(s.quantity, lang)} {getUnitDisplayLabel(p?.unit || '', lang)}
                                </td>
                                <td className="py-1 px-2 text-right font-mono-num">{formatBDT(s.totalPrice, lang)}</td>
                                <td className="py-1 px-2 text-right font-mono-num">{formatBDT(s.grossProfit, lang)}</td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="space-y-1.5">
                    <h4 className="text-xs font-bold text-slate-900">
                      {secNum('02')}. {lang === 'bn' ? 'ক্রয় প্রতিবেদন' : 'Purchase Report'}
                    </h4>
                    <table className="w-full text-left border-collapse text-[11px] border border-slate-200">
                      <thead>
                        <tr className="bg-slate-100 border-b border-slate-200">
                          <th className="py-1.5 px-2">{t('date', lang)}</th>
                          <th className="py-1.5 px-2">{t('supplierName', lang)}</th>
                          <th className="py-1.5 px-2">{t('goodsName', lang)}</th>
                          <th className="py-1.5 px-2 text-right">{t('quantity', lang)}</th>
                          <th className="py-1.5 px-2 text-right">{t('totalPurchasePrice', lang)}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {reportData.purchases.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-2.5 px-2 text-center text-slate-500">
                              {lang === 'bn' ? 'কোনো ক্রয় নেই' : 'No purchases in this period'}
                            </td>
                          </tr>
                        ) : (
                          reportData.purchases.slice(0, 15).map((p) => {
                            const pr = productById.get(p.productId);
                            const supBn =
                              p.supplierNameBn ||
                              savedSupplierBnMap.get(p.supplierName.trim().toLowerCase());
                            return (
                              <tr key={p.id}>
                                <td className="py-1 px-2 font-mono-num whitespace-nowrap">{formatDateDDMMYYYY(p.date, lang)}</td>
                                <td className="py-1 px-2">{resolveLocalizedRecordField(p.supplierName, supBn, lang, 'person')}</td>
                                <td className="py-1 px-2">{pr ? resolveLocalizedRecordField(pr.name, pr.nameBn, lang, 'product') : '—'}</td>
                                <td className="py-1 px-2 text-right font-mono-num">
                                  {formatNumber(p.quantity, lang)} {getUnitDisplayLabel(pr?.unit || '', lang)}
                                </td>
                                <td className="py-1 px-2 text-right font-mono-num">{formatBDT(p.totalPrice, lang)}</td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <h4 className="text-xs font-bold text-slate-900">
                        {secNum('08')}. {t('payablesCard', lang)}
                      </h4>
                      <table className="w-full text-left border-collapse text-[11px] border border-slate-200">
                        <thead>
                          <tr className="bg-slate-100 border-b border-slate-200">
                            <th className="py-1 px-2">{t('supplierName', lang)}</th>
                            <th className="py-1 px-2 text-right">{t('outstanding', lang)}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {ledgerState.payables.slice(0, 6).map((p) => (
                            <tr key={p.purchaseId}>
                              <td className="py-1 px-2">
                                {resolveLocalizedRecordField(
                                  p.supplierName,
                                  savedSupplierBnMap.get(p.supplierName.trim().toLowerCase()),
                                  lang,
                                  'person'
                                )}
                              </td>
                              <td className="py-1 px-2 text-right font-mono-num">{formatBDT(p.outstandingAmount, lang)}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="font-bold bg-slate-50 border-t border-slate-200">
                            <td className="py-1 px-2">{lang === 'bn' ? 'মোট দেনা' : 'Total Outstanding'}</td>
                            <td className="py-1 px-2 text-right font-mono-num">{formatBDT(ledgerState.payablesSummary.totalOutstanding, lang)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    <div className="space-y-1.5">
                      <h4 className="text-xs font-bold text-slate-900">
                        {secNum('09')}. {t('receivablesCard', lang)}
                      </h4>
                      <table className="w-full text-left border-collapse text-[11px] border border-slate-200">
                        <thead>
                          <tr className="bg-slate-100 border-b border-slate-200">
                            <th className="py-1 px-2">{t('customerName', lang)}</th>
                            <th className="py-1 px-2 text-right">{t('outstanding', lang)}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {ledgerState.receivables.slice(0, 6).map((r) => (
                            <tr key={r.saleId}>
                              <td className="py-1 px-2">
                                {resolveLocalizedRecordField(
                                  r.customerName,
                                  savedCustomerBnMap.get(r.customerName.trim().toLowerCase()),
                                  lang,
                                  'person'
                                )}
                              </td>
                              <td className="py-1 px-2 text-right font-mono-num">{formatBDT(r.outstandingAmount, lang)}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="font-bold bg-slate-50 border-t border-slate-200">
                            <td className="py-1 px-2">{lang === 'bn' ? 'মোট পাওনা' : 'Total Outstanding'}</td>
                            <td className="py-1 px-2 text-right font-mono-num">{formatBDT(ledgerState.receivablesSummary.totalOutstanding, lang)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  <footer className="pt-4 border-t border-slate-200 flex justify-between text-[11px] text-slate-500">
                    <span>{entityInfo.businessName || t('appName', lang)}</span>
                    <span>{lang === 'bn' ? 'একাউন্টস ইজি · আর্থিক প্রতিবেদন' : 'Accounts EZ · Financial Statement'}</span>
                  </footer>
                </div>
              </div>
            </div>
          </div>
        </DismissibleOverlay>
      )}
    </div>
  );
};
