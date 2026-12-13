import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Check,
  Download,
  Eye,
  FileDown,
  Image as ImageIcon,
  Printer,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  BusinessProfile,
  Language,
  LedgerData,
  PdfPlacedImage,
} from '../types/ledger';
import {
  ComputedLedgerState,
  getAccountBalance,
  round2,
  sumAllAccountBalances,
} from '../utils/accounting';
import { toAsciiDigits, toBanglaDigits } from '../utils/banglaInput';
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
import {
  clampPdfZoom,
  DEFAULT_ATTACHMENT_SCALE,
  DEFAULT_PDF_ZOOM,
  MAX_PDF_ZOOM,
  MIN_PDF_ZOOM,
  PDF_ZOOM_STEP,
  processImageUpload,
  validateImageFileForUpload,
} from '../utils/imageAssets';
import {
  A4_SHEET_HEIGHT_PX,
  A4_SHEET_WIDTH_PX,
  computeDefaultNewImagePosition,
  computeRequiredA4PageCount,
  getPdfImageBoxDimensions,
  normalizePdfImagesWithLegacyFallback,
  sanitizePdfPlacedImages,
} from '../utils/pdfPageLayout';
import { resolvePdfThemePalette } from '../utils/themeStudio';
import { getFontStyleStack, normalizeFontStyle } from '../utils/typography';
import { getUnitDisplayLabel } from '../utils/units';
import {
  AccountsEZPdfWordmark,
  AccountsEZWordmarkLogo,
  renderTextWithAccountsEZWordmark,
} from './AccountsEZBrand';
import { AccountsEZLoader } from './AccountsEZLoader';
import { BrandBrushstroke, CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { DateInput } from './DateInput';
import { DismissibleOverlay } from './DismissibleOverlay';
import { ImageCropModal } from './ImageCropModal';
import { PdfFloatingImageOverlay } from './PdfFloatingImageOverlay';

interface Props {
  ledger: LedgerData;
  ledgerState: ComputedLedgerState;
  selectedMonth: string;
  lang: Language;
  onUpdateProfilePatch?: (patch: Partial<BusinessProfile>) => void;
  onQuickUpdateSale?: (
    saleId: string,
    patch: {
      customerName?: string;
      customerNameBn?: string;
      quantity?: number;
      totalPrice?: number;
    }
  ) => void;
  onQuickUpdatePurchase?: (
    purchaseId: string,
    patch: {
      supplierName?: string;
      supplierNameBn?: string;
      quantity?: number;
      totalPrice?: number;
    }
  ) => void;
}

type ReportMode = 'individual' | 'multi' | 'full12' | 'custom';
type ReportPreviewEditTarget =
  | { kind: 'business' }
  | { kind: 'period' }
  | { kind: 'customNote' }
  | { kind: 'footer' }
  | { kind: 'sale'; id: string }
  | { kind: 'purchase'; id: string }
  | null;

export const ReportsView: React.FC<Props> = ({
  ledger,
  ledgerState,
  selectedMonth,
  lang,
  onUpdateProfilePatch,
  onQuickUpdateSale,
  onQuickUpdatePurchase,
}) => {
  const ordered = ledgerState.orderedMonthKeys;
  const reportRef = useRef<HTMLDivElement | null>(null);
  const pdfViewportRef = useRef<HTMLDivElement | null>(null);
  const pdfSheetRef = useRef<HTMLDivElement | null>(null);
  const reportFlowRef = useRef<HTMLDivElement | null>(null);
  const pinchDistRef = useRef<number | null>(null);
  const pinchZoomRef = useRef<number>(DEFAULT_PDF_ZOOM);

  const [mode, setMode] = useState<ReportMode>('individual');
  const [startMonth, setStartMonth] = useState(ordered[0] || selectedMonth);
  const [endMonth, setEndMonth] = useState(selectedMonth);
  const [customStartDate, setCustomStartDate] = useState(`${selectedMonth}-01`);
  const [customEndDate, setCustomEndDate] = useState(ledgerState.asOfDate);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfMessage, setPdfMessage] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewScale, setPreviewScale] = useState(1);
  const [pdfZoomFactor, setPdfZoomFactor] = useState(DEFAULT_PDF_ZOOM);
  const [reportNaturalFlowHeight, setReportNaturalFlowHeight] = useState(920);
  const [previewEdit, setPreviewEdit] = useState<ReportPreviewEditTarget>(null);
  const [bizDraft, setBizDraft] = useState({ name: '', phone: '', address: '' });
  const [rowDraft, setRowDraft] = useState({ party: '', quantity: '', totalPrice: '' });
  const [footerDraft, setFooterDraft] = useState('');
  const [customNoteDraft, setCustomNoteDraft] = useState('');
  const [confirmRemoveLogo, setConfirmRemoveLogo] = useState(false);
  const [confirmRemoveReportImageId, setConfirmRemoveReportImageId] = useState<string | null>(null);
  const [selectedReportImageId, setSelectedReportImageId] = useState<string | null>(null);
  const [liveReportImagesOverride, setLiveReportImagesOverride] = useState<PdfPlacedImage[] | null>(
    null
  );
  const [reportCropPrompt, setReportCropPrompt] = useState<{
    mode: 'add' | 'replace' | 'recrop';
    targetId?: string;
    source: File | string;
  } | null>(null);
  const [previewUploadErr, setPreviewUploadErr] = useState('');
  const secNum = (n: string) => (lang === 'bn' ? toBanglaDigits(n) : n);
  const activeReportCustomNote =
    (lang === 'bn' ? ledger.profile.reportCustomNoteBn : ledger.profile.reportCustomNote)?.trim() ||
    '';
  const placedReportImages = useMemo(
    () =>
      normalizePdfImagesWithLegacyFallback(
        ledger.profile.reportCustomImages,
        ledger.profile.reportCustomImageDataUrl,
        ledger.profile.reportCustomImageScale
      ),
    [
      ledger.profile.reportCustomImages,
      ledger.profile.reportCustomImageDataUrl,
      ledger.profile.reportCustomImageScale,
    ]
  );
  const effectiveReportImages = liveReportImagesOverride ?? placedReportImages;
  const reportPageCount = computeRequiredA4PageCount(
    reportNaturalFlowHeight,
    effectiveReportImages
  );
  const previewHeight = reportPageCount * A4_SHEET_HEIGHT_PX;
  const maxReportImageBottomPx = placedReportImages.reduce(
    (max, img) => Math.max(max, img.yPx + getPdfImageBoxDimensions(img).heightPx),
    0
  );
  const commitReportImages = (nextImages: PdfPlacedImage[]) => {
    if (!onUpdateProfilePatch) return;
    const clean = sanitizePdfPlacedImages(nextImages);
    onUpdateProfilePatch({
      reportCustomImages: clean.length > 0 ? clean : undefined,
      reportCustomImageDataUrl: clean[0]?.dataUrl,
      reportCustomImageScale: clean[0]?.scale,
    });
  };
  const activeFontFamily = getFontStyleStack(normalizeFontStyle(ledger.profile.fontStyle));

  const entityInfo = resolveBusinessEntityInfo(ledger.profile, lang);
  const pdfPalette = useMemo(
    () => resolvePdfThemePalette(ledger.profile),
    [
      ledger.profile.theme,
      ledger.profile.themeMode,
      ledger.profile.themeGradient,
      ledger.profile.customTheme,
    ]
  );
  const theadRowStyle: React.CSSProperties = useMemo(
    () => ({
      backgroundColor: pdfPalette.accent,
      ...(pdfPalette.headerGradient ? { backgroundImage: pdfPalette.headerGradient } : {}),
      color: '#FFFFFF',
    }),
    [pdfPalette]
  );
  const tfootRowStyle: React.CSSProperties = useMemo(
    () => ({
      backgroundColor: pdfPalette.accentSoft,
      color: pdfPalette.accentInk,
      borderColor: pdfPalette.border,
    }),
    [pdfPalette]
  );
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
    if (!previewOpen) {
      setSelectedReportImageId(null);
      setLiveReportImagesOverride(null);
      return;
    }
    const updateMetrics = () => {
      const vp = pdfViewportRef.current;
      const flow = reportFlowRef.current;
      if (vp) {
        const cs = window.getComputedStyle(vp);
        const padX =
          parseFloat(cs.paddingLeft || '0') + parseFloat(cs.paddingRight || '0');
        const avail = Math.max(240, vp.clientWidth - padX - 4);
        setPreviewScale(Math.min(1, Math.max(0.28, avail / A4_SHEET_WIDTH_PX)));
      }
      if (flow) {
        const flowH = flow.offsetHeight;
        if (flowH > 0) {
          // Measure unconstrained flow wrapper + vertical sheet padding (p-10 = 80px) so Page 2 shrinks back to Page 1 cleanly
          setReportNaturalFlowHeight(Math.max(400, flowH + 80));
        }
      }
    };
    updateMetrics();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => updateMetrics())
        : null;
    if (ro && pdfViewportRef.current) ro.observe(pdfViewportRef.current);
    if (ro && reportFlowRef.current) ro.observe(reportFlowRef.current);
    window.addEventListener('resize', updateMetrics);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateMetrics);
    };
  }, [
    previewOpen,
    lang,
    mode,
    selectedMonth,
    startMonth,
    endMonth,
    customStartDate,
    customEndDate,
    previewEdit,
    ledger.profile.logoPngDataUrl,
    ledger.profile.reportCustomNote,
    ledger.profile.reportCustomNoteBn,
    placedReportImages.length,
  ]);

  // Scoped PDF-only wheel & pinch zoom inside Reports PDF Preview viewport
  useEffect(() => {
    if (!previewOpen) return;
    const vp = pdfViewportRef.current;
    if (!vp) return;

    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setPdfZoomFactor((prev) => clampPdfZoom(prev + delta));
    };

    const getTouchDist = (touches: TouchList) =>
      Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchDistRef.current = getTouchDist(e.touches);
        pinchZoomRef.current = pdfZoomFactor;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchDistRef.current) {
        e.preventDefault();
        const curDist = getTouchDist(e.touches);
        if (curDist > 0) {
          setPdfZoomFactor(clampPdfZoom(pinchZoomRef.current * (curDist / pinchDistRef.current)));
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinchDistRef.current = null;
    };

    vp.addEventListener('wheel', handleWheel, { passive: false });
    vp.addEventListener('touchstart', handleTouchStart, { passive: true });
    vp.addEventListener('touchmove', handleTouchMove, { passive: false });
    vp.addEventListener('touchend', handleTouchEnd);

    return () => {
      vp.removeEventListener('wheel', handleWheel);
      vp.removeEventListener('touchstart', handleTouchStart);
      vp.removeEventListener('touchmove', handleTouchMove);
      vp.removeEventListener('touchend', handleTouchEnd);
    };
  }, [previewOpen, pdfZoomFactor]);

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
      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready.catch(() => {});
      }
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
        className="print-container relative overflow-hidden rounded-2xl border bg-white text-slate-900 p-6 sm:p-8 space-y-6"
        style={{
          borderColor: pdfPalette.border,
          fontFamily: activeFontFamily,
          ...(maxReportImageBottomPx > 0
            ? { minHeight: `${Math.ceil(maxReportImageBottomPx + 40)}px` }
            : {}),
        }}
      >
        {/* Top-Right Brand Credit */}
        <div className="flex justify-end -mb-2">
          <div className="text-[11.5px] text-slate-500 font-medium tracking-tight inline-flex items-baseline gap-1.5">
            <span>{lang === 'bn' ? 'প্রস্তুতকারক' : 'Prepared by'}</span>
            <AccountsEZPdfWordmark size="credit" />
          </div>
        </div>

        {/* Report Header */}
        <div
          className="border-b-2 pb-4 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3"
          style={{ borderColor: pdfPalette.accent }}
        >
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
              <h1 className="text-2xl font-bold text-slate-900">
                {entityInfo.businessName || t('appName', lang)}
              </h1>
              <p className="text-xs text-slate-600">
                {entityInfo.phone
                  ? lang === 'bn'
                    ? toBanglaDigits(entityInfo.phone)
                    : toAsciiDigits(entityInfo.phone)
                  : ''}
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
            <div className="font-semibold" style={{ color: pdfPalette.accentInk }}>
              {reportData.periodLabel}
            </div>
            <div className="text-slate-500">
              {lang === 'bn' ? 'প্রস্তুতের তারিখ' : 'Generated'}: {formatDateDDMMYYYY(ledgerState.asOfDate, lang)}
            </div>
          </div>
        </div>

        {/* Sections 11, 12, 13: Executive Profit & Cash Summary */}
        <div
          className="print-section grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 rounded-xl border"
          style={{
            backgroundColor: pdfPalette.subtleBg,
            borderColor: pdfPalette.border,
          }}
        >
          <div>
            <div className="text-[11px] text-slate-500">{secNum('11')}. {t('totalGrossProfit', lang)}</div>
            <div className="text-base font-bold font-mono-num text-slate-900">{formatBDT(reportData.grossProfit, lang)}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">{secNum('10')}. {lang === 'bn' ? 'পরিচালন ব্যয়' : 'Operating Expenses'}</div>
            <div className="text-base font-bold font-mono-num text-slate-900">{formatBDT(reportData.operatingExpenses, lang)}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">{secNum('12')}. {t('accrualNetProfit', lang)}</div>
            <div
              className="text-base font-bold font-mono-num"
              style={{ color: reportData.netProfit >= 0 ? pdfPalette.accentInk : '#B91C1C' }}
            >
              {formatBDT(reportData.netProfit, lang)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">{secNum('13')}. {t('cashOperatingSurplus', lang)}</div>
            <div
              className="text-base font-bold font-mono-num"
              style={{ color: reportData.cashSurplus >= 0 ? pdfPalette.accentInk : '#B91C1C' }}
            >
              {formatBDT(reportData.cashSurplus, lang)}
            </div>
          </div>
        </div>

        {/* 1. Monthly Sales Report */}
        <section className="print-section space-y-2">
          <h3 className="text-sm font-bold" style={{ color: pdfPalette.accentInk }}>
            {secNum('01')}. {lang === 'bn' ? 'বিক্রয় প্রতিবেদন' : 'Sales Report'}
          </h3>
          <div className="overflow-x-auto">
            <table
              className="w-full text-left border-collapse text-xs border"
              style={{ borderColor: pdfPalette.border }}
            >
              <thead>
                <tr style={theadRowStyle}>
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
                <tr className="font-bold border-t" style={tfootRowStyle}>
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
          <h3 className="text-sm font-bold" style={{ color: pdfPalette.accentInk }}>
            {secNum('02')}. {lang === 'bn' ? 'ক্রয় প্রতিবেদন' : 'Purchase Report'}
          </h3>
          <div className="overflow-x-auto">
            <table
              className="w-full text-left border-collapse text-xs border"
              style={{ borderColor: pdfPalette.border }}
            >
              <thead>
                <tr style={theadRowStyle}>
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
                <tr className="font-bold border-t" style={tfootRowStyle}>
                  <td colSpan={5} className="py-1.5 px-2">{lang === 'bn' ? 'মোট ক্রয়' : 'Total Purchases'}</td>
                  <td className="py-1.5 px-2 text-right font-mono-num">{formatBDT(reportData.totalPurchases, lang)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* 3. Inventory Opening and Closing Report */}
        <section className="print-section space-y-2">
          <h3 className="text-sm font-bold" style={{ color: pdfPalette.accentInk }}>
            {secNum('03')}. {lang === 'bn' ? 'মজুদ পণ্যের প্রারম্ভিক ও সমাপনী প্রতিবেদন' : 'Inventory Opening and Closing Report'}
          </h3>
          <div className="overflow-x-auto">
            <table
              className="w-full text-left border-collapse text-xs border"
              style={{ borderColor: pdfPalette.border }}
            >
              <thead>
                <tr style={theadRowStyle}>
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
          <h3 className="text-sm font-bold" style={{ color: pdfPalette.accentInk }}>
            {secNum('04')}. {lang === 'bn' ? 'মজুদ পণ্য চলাচল প্রতিবেদন' : 'Inventory Movement Report'}
          </h3>
          <div className="overflow-x-auto">
            <table
              className="w-full text-left border-collapse text-xs border"
              style={{ borderColor: pdfPalette.border }}
            >
              <thead>
                <tr style={theadRowStyle}>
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
          <h3 className="text-sm font-bold" style={{ color: pdfPalette.accentInk }}>
            {secNum('05–07')}. {lang === 'bn' ? 'নগদ, ব্যাংক, বিকাশ ও অন্যান্য এমএফএস ব্যালেন্স প্রতিবেদন' : 'Cash, Bank, bKash & Other MFS Balance Reports'}
          </h3>
          {reportData.firstSnap && reportData.lastSnap && (
            <div className="overflow-x-auto">
              <table
                className="w-full text-left border-collapse text-xs border"
                style={{ borderColor: pdfPalette.border }}
              >
                <thead>
                  <tr style={theadRowStyle}>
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
                  <tr className="font-bold border-t" style={tfootRowStyle}>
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
            <h3 className="text-sm font-bold" style={{ color: pdfPalette.accentInk }}>
              {secNum('08')}. {t('payablesCard', lang)}
            </h3>
            <table
              className="w-full text-left border-collapse text-xs border"
              style={{ borderColor: pdfPalette.border }}
            >
              <thead>
                <tr style={theadRowStyle}>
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
                <tr className="font-bold border-t" style={tfootRowStyle}>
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
            <h3 className="text-sm font-bold" style={{ color: pdfPalette.accentInk }}>
              {secNum('09')}. {t('receivablesCard', lang)}
            </h3>
            <table
              className="w-full text-left border-collapse text-xs border"
              style={{ borderColor: pdfPalette.border }}
            >
              <thead>
                <tr style={theadRowStyle}>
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
                <tr className="font-bold border-t" style={tfootRowStyle}>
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
          <h3 className="text-sm font-bold" style={{ color: pdfPalette.accentInk }}>
            {secNum('10')}. {lang === 'bn' ? 'মাসিক পরিচালন ব্যয়' : 'Monthly Operating Expenses'}
          </h3>
          <table
            className="w-full text-left border-collapse text-xs border"
            style={{ borderColor: pdfPalette.border }}
          >
            <thead>
              <tr style={theadRowStyle}>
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
          <h3 className="text-sm font-bold" style={{ color: pdfPalette.accentInk }}>
            {secNum('14')}. {lang === 'bn' ? 'দৈনিক মুনাফার লক্ষ্য ও অর্জন সারসংক্ষেপ' : 'Daily Profit Target and Achievement Summary'}
          </h3>
          <table
            className="w-full text-left border-collapse text-xs border"
            style={{ borderColor: pdfPalette.border }}
          >
            <thead>
              <tr style={theadRowStyle}>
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

        {activeReportCustomNote && (
          <section
            className="print-section border rounded-lg overflow-hidden bg-white"
            style={{ borderColor: pdfPalette.border }}
          >
            <div
              className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider border-b"
              style={{
                color: pdfPalette.accentInk,
                backgroundColor: pdfPalette.subtleBg,
                borderColor: pdfPalette.border,
              }}
            >
              {lang === 'bn' ? 'অতিরিক্ত নোট / মন্তব্য' : 'NOTES / REMARKS'}
            </div>
            <div className="px-3 py-2.5 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed min-h-[32px]">
              {activeReportCustomNote}
            </div>
          </section>
        )}

        <footer
          className="pt-4 border-t flex justify-between text-[11px] text-slate-500"
          style={{ borderColor: pdfPalette.border }}
        >
          <span>
            {entityInfo.businessName || t('appName', lang)}
          </span>
          <span className="inline-flex items-baseline gap-1">
            {renderTextWithAccountsEZWordmark(
              lang === 'bn' ? 'একাউন্টস ইজি আর্থিক প্রতিবেদন' : 'Accounts EZ Financial Record',
              'footer'
            )}
          </span>
        </footer>

        {placedReportImages.length > 0 && (
          <div className="pointer-events-none absolute inset-0 z-20">
            {placedReportImages.map((img, idx) => {
              const box = getPdfImageBoxDimensions(img);
              return (
                <img
                  key={img.id}
                  src={img.dataUrl}
                  alt={
                    lang === 'bn'
                      ? `প্রতিবেদনের সংযুক্ত ছবি ${idx + 1}`
                      : `Report attachment ${idx + 1}`
                  }
                  style={{
                    position: 'absolute',
                    left: `${(img.xPx / A4_SHEET_WIDTH_PX) * 100}%`,
                    top: `${img.yPx}px`,
                    width: `${(box.widthPx / A4_SHEET_WIDTH_PX) * 100}%`,
                    height: 'auto',
                  }}
                  className="object-contain rounded"
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Fit-to-Screen A4 Report PDF Preview Modal (Mobile & Desktop) */}
      {previewOpen && (() => {
        const effectiveScale = Math.round(previewScale * pdfZoomFactor * 1000) / 1000;
        const defaultReportFooter =
          lang === 'bn' ? 'একাউন্টস ইজি · আর্থিক প্রতিবেদন' : 'Accounts EZ · Financial Statement';
        const reportFooterText =
          (lang === 'bn' ? ledger.profile.reportFooterNoteBn : ledger.profile.reportFooterNote)?.trim() ||
          defaultReportFooter;

        const handlePreviewLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file || !onUpdateProfilePatch) return;
          setPreviewUploadErr('');
          const res = await processImageUpload(file, { maxWidth: 420, maxHeight: 180 });
          if (!res.ok) {
            setPreviewUploadErr(lang === 'bn' ? res.errorBn : res.errorEn);
            return;
          }
          onUpdateProfilePatch({ logoPngDataUrl: res.dataUrl });
        };

        const openCropForReportCustomImageFile = (
          file: File,
          cropMode: 'add' | 'replace' = 'add',
          targetId?: string
        ) => {
          if (!onUpdateProfilePatch) return;
          setPreviewUploadErr('');
          const validation = validateImageFileForUpload(file);
          if (!validation.ok) {
            setPreviewUploadErr(lang === 'bn' ? validation.errorBn : validation.errorEn);
            return;
          }
          setReportCropPrompt({ mode: cropMode, targetId, source: file });
        };

        const handleReportCustomImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          openCropForReportCustomImageFile(file, 'add');
        };

        const openBizEdit = () => {
          setBizDraft({
            name: entityInfo.businessName || '',
            phone: entityInfo.phone || '',
            address: entityInfo.address || '',
          });
          setPreviewEdit({ kind: 'business' });
        };

        const saveBizEdit = () => {
          if (!onUpdateProfilePatch) {
            setPreviewEdit(null);
            return;
          }
          const cleanName = bizDraft.name.trim();
          if (!cleanName) return;
          onUpdateProfilePatch(
            lang === 'bn'
              ? {
                  businessNameBn: cleanName,
                  phone: bizDraft.phone.trim(),
                  addressBn: bizDraft.address.trim() || undefined,
                }
              : {
                  businessName: cleanName,
                  phone: bizDraft.phone.trim(),
                  address: bizDraft.address.trim() || undefined,
                }
          );
          setPreviewEdit(null);
        };

        const saveRowEdit = (kind: 'sale' | 'purchase', id: string) => {
          const qty = round2(Number(rowDraft.quantity) || 0);
          const total = round2(Number(rowDraft.totalPrice) || 0);
          const party = rowDraft.party.trim();
          if (!party || qty <= 0 || total <= 0) return;
          if (kind === 'sale' && onQuickUpdateSale) {
            onQuickUpdateSale(id, {
              ...(lang === 'bn' ? { customerNameBn: party } : { customerName: party }),
              quantity: qty,
              totalPrice: total,
            });
          } else if (kind === 'purchase' && onQuickUpdatePurchase) {
            onQuickUpdatePurchase(id, {
              ...(lang === 'bn' ? { supplierNameBn: party } : { supplierName: party }),
              quantity: qty,
              totalPrice: total,
            });
          }
          setPreviewEdit(null);
        };

        const saveFooterEdit = () => {
          if (onUpdateProfilePatch) {
            const clean = footerDraft.trim();
            onUpdateProfilePatch(
              lang === 'bn'
                ? { reportFooterNoteBn: clean || undefined }
                : { reportFooterNote: clean || undefined }
            );
          }
          setPreviewEdit(null);
        };

        const saveCustomNoteEdit = () => {
          if (onUpdateProfilePatch) {
            const clean = customNoteDraft.trim();
            onUpdateProfilePatch(
              lang === 'bn'
                ? { reportCustomNoteBn: clean || undefined }
                : { reportCustomNote: clean || undefined }
            );
          }
          setPreviewEdit(null);
        };

        return (
          <DismissibleOverlay
            onClose={() => {
              setPreviewEdit(null);
              setPreviewOpen(false);
            }}
            ariaLabelledBy="reports-pdf-preview-title"
            overlayClassName="!p-2 sm:!p-4"
          >
            <div
              data-testid="reports-pdf-preview-modal"
              className="w-full max-w-4xl rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden flex flex-col max-h-[94vh] sm:max-h-[92vh]"
            >
              <div
                data-testid="reports-pdf-preview-toolbar"
                className="px-4 sm:px-5 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-2 shrink-0"
              >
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
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  {/* PDF-Only Zoom Controls */}
                  <div
                    data-testid="reports-pdf-zoom-controls"
                    className="inline-flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 p-0.5"
                  >
                    <button
                      type="button"
                      data-testid="reports-pdf-zoom-out"
                      onClick={() => setPdfZoomFactor((z) => clampPdfZoom(z - PDF_ZOOM_STEP))}
                      disabled={pdfZoomFactor <= MIN_PDF_ZOOM}
                      aria-label={lang === 'bn' ? 'পিডিএফ জুম আউট' : 'Zoom Out PDF'}
                      className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded hover:bg-[var(--bg-surface)] text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid="reports-pdf-zoom-reset"
                      onClick={() => setPdfZoomFactor(DEFAULT_PDF_ZOOM)}
                      className="px-2 min-h-[30px] text-[11px] font-mono-num font-bold text-[var(--text-primary)] hover:bg-[var(--bg-surface)] rounded cursor-pointer"
                    >
                      {formatNumber(Math.round(pdfZoomFactor * 100), lang)}%
                    </button>
                    <button
                      type="button"
                      data-testid="reports-pdf-zoom-in"
                      onClick={() => setPdfZoomFactor((z) => clampPdfZoom(z + PDF_ZOOM_STEP))}
                      disabled={pdfZoomFactor >= MAX_PDF_ZOOM}
                      aria-label={lang === 'bn' ? 'পিডিএফ জুম ইন' : 'Zoom In PDF'}
                      className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded hover:bg-[var(--bg-surface)] text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {onUpdateProfilePatch && (
                    <label
                      data-testid="reports-toolbar-add-image-label"
                      title={
                        lang === 'bn'
                          ? 'পিডিএফে এক বা একাধিক ছবি যোগ করুন এবং যেকোনো স্থানে টেনে বসান'
                          : 'Add one or more images and drag them anywhere on the PDF'
                      }
                      className="min-h-[36px] px-2.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] hover:opacity-90 text-xs font-semibold text-[var(--accent-ink)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'bn'
                          ? placedReportImages.length > 0
                            ? `ছবি যোগ (${formatNumber(placedReportImages.length, lang)})`
                            : 'ছবি যোগ'
                          : placedReportImages.length > 0
                          ? `Add Image (${placedReportImages.length})`
                          : 'Add Image'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        data-testid="reports-toolbar-add-image-input"
                        onChange={handleReportCustomImageUpload}
                        className="sr-only"
                      />
                    </label>
                  )}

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
                    onClick={() => {
                      setPreviewEdit(null);
                      setPreviewOpen(false);
                    }}
                    aria-label={lang === 'bn' ? 'প্রিভিউ বন্ধ করুন' : 'Close report preview'}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="px-4 sm:px-5 py-1.5 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 flex items-center justify-between text-[11px] text-[var(--text-muted)] shrink-0">
                <span>
                  {lang === 'bn'
                    ? 'শিরোনাম, সময়কাল, লেনদেন সারি বা ফুটারে ক্লিক করে সম্পাদনা করুন · ছবি টেনে যেকোনো স্থানে বসান'
                    : 'Click header, period, any row, or footer to edit · Drag images anywhere on PDF'}
                </span>
                {previewUploadErr && <span className="text-red-700 font-medium">{previewUploadErr}</span>}
              </div>

              <div
                ref={pdfViewportRef}
                data-testid="reports-pdf-preview-viewport"
                style={{ touchAction: 'pan-x pan-y' }}
                className="flex-1 overflow-auto bg-slate-100/90 p-2 sm:p-6"
              >
                <div
                  data-testid="reports-pdf-scale-box"
                  className="aez-invoice-scale-box shrink-0 mx-auto"
                  style={{
                    width: `${Math.round(A4_SHEET_WIDTH_PX * effectiveScale)}px`,
                    height: `${Math.round(previewHeight * effectiveScale)}px`,
                  }}
                >
                  <div
                    ref={pdfSheetRef}
                    data-testid="reports-pdf-preview-sheet"
                    data-page-count={reportPageCount}
                    onClick={() => setSelectedReportImageId(null)}
                    className="aez-report-print-sheet relative w-[794px] bg-white text-slate-900 border shadow-lg p-10 overflow-visible"
                    style={{
                      minHeight: `${previewHeight}px`,
                      fontFamily: activeFontFamily,
                      borderColor: pdfPalette.border,
                      transform: `scale(${effectiveScale})`,
                      transformOrigin: 'top left',
                    }}
                  >
                    {/* A4 Page Break Visual Guides (Screen-Only when overflowing to Page 2+) */}
                    {reportPageCount > 1 &&
                      Array.from({ length: reportPageCount - 1 }).map((_, idx) => {
                        const yBreak = (idx + 1) * A4_SHEET_HEIGHT_PX;
                        return (
                          <div
                            key={`report-a4-break-${idx + 1}`}
                            data-testid={`reports-page-break-${idx + 2}`}
                            style={{ top: `${yBreak}px` }}
                            className="no-print pointer-events-none absolute left-0 right-0 z-10 border-t-2 border-dashed border-[var(--accent)]/60 flex justify-end pr-4"
                          >
                            <span className="-mt-3 px-2 py-0.5 rounded bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[10px] font-bold text-[var(--accent-ink)]">
                              {lang === 'bn'
                                ? `পৃষ্ঠা ${formatNumber(idx + 2, lang)} শুরু`
                                : `Page ${idx + 2} Starts`}
                            </span>
                          </div>
                        );
                      })}
                    <div ref={reportFlowRef} className="space-y-5">
                    {/* Top-Right Brand Credit */}
                    <div
                      data-testid="reports-top-right-credit"
                      className="flex justify-end -mb-2"
                    >
                      <div className="text-[11.5px] text-slate-500 font-medium tracking-tight inline-flex items-baseline gap-1.5">
                        <span>{lang === 'bn' ? 'প্রস্তুতকারক' : 'Prepared by'}</span>
                        <AccountsEZPdfWordmark size="credit" />
                      </div>
                    </div>

                    {/* Header: Business Info + Period Selector (Both Click-to-Edit) */}
                    <div
                      className="border-b-2 pb-4 flex justify-between items-end gap-4"
                      style={{ borderColor: pdfPalette.accent }}
                    >
                      <div
                        data-testid="reports-preview-section-business"
                        onClick={() => {
                          if (previewEdit?.kind !== 'business') openBizEdit();
                        }}
                        className="flex items-center gap-3 p-1.5 -m-1.5 rounded-lg cursor-pointer hover:ring-2 hover:ring-[var(--accent)]/40"
                      >
                        {entityInfo.logoPngDataUrl ? (
                          <img
                            src={entityInfo.logoPngDataUrl}
                            alt={entityInfo.businessName || t('appName', lang)}
                            className="h-11 max-w-[110px] object-contain shrink-0"
                          />
                        ) : (
                          <AccountsEZWordmarkLogo height={42} alt={t('appName', lang)} />
                        )}
                        {previewEdit?.kind === 'business' ? (
                          <div className="space-y-1.5 text-xs min-w-[260px]" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              data-testid="reports-inline-biz-name"
                              value={bizDraft.name}
                              onChange={(e) => setBizDraft((p) => ({ ...p, name: e.target.value }))}
                              className="w-full px-2 py-1 rounded border border-slate-300 font-bold text-sm"
                            />
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                value={bizDraft.phone}
                                onChange={(e) => setBizDraft((p) => ({ ...p, phone: e.target.value }))}
                                placeholder={lang === 'bn' ? 'মোবাইল' : 'Phone'}
                                className="w-full px-2 py-1 rounded border border-slate-300 text-xs"
                              />
                              <input
                                type="text"
                                value={bizDraft.address}
                                onChange={(e) => setBizDraft((p) => ({ ...p, address: e.target.value }))}
                                placeholder={lang === 'bn' ? 'ঠিকানা' : 'Address'}
                                className="w-full px-2 py-1 rounded border border-slate-300 text-xs"
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                              <div className="flex items-center gap-1">
                                <label className="px-2 py-0.5 rounded border border-slate-300 bg-slate-50 text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1">
                                  <Upload className="w-2.5 h-2.5" />
                                  <span>{lang === 'bn' ? 'লোগো' : 'Logo'}</span>
                                  <input type="file" accept="image/*" onChange={handlePreviewLogoUpload} className="sr-only" />
                                </label>
                                {entityInfo.logoPngDataUrl && onUpdateProfilePatch && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRemoveLogo(true)}
                                    className="px-1.5 py-0.5 rounded border border-red-200 bg-red-50 text-[10px] text-red-700 cursor-pointer"
                                  >
                                    <Trash2 className="w-2.5 h-2.5" />
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setPreviewEdit(null)}
                                  className="px-2 py-0.5 rounded border border-slate-300 text-[11px] font-semibold text-slate-600 cursor-pointer"
                                >
                                  {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                                </button>
                                <button
                                  type="button"
                                  data-testid="reports-inline-biz-save"
                                  onClick={saveBizEdit}
                                  className="px-2 py-0.5 rounded text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                                  style={{ backgroundColor: pdfPalette.accent }}
                                >
                                  <Check className="w-3 h-3" />
                                  <span>{lang === 'bn' ? 'সংরক্ষণ' : 'Save'}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="text-xl font-bold text-slate-900">
                              {entityInfo.businessName || t('appName', lang)}
                            </div>
                            <div className="text-xs text-slate-600">
                              {entityInfo.phone
                                ? lang === 'bn'
                                  ? toBanglaDigits(entityInfo.phone)
                                  : toAsciiDigits(entityInfo.phone)
                                : ''}
                              {entityInfo.address ? ` · ${entityInfo.address}` : ''} ·{' '}
                              {lang === 'bn' ? 'আর্থিক ও ব্যবসায়িক প্রতিবেদন' : 'Financial & Business Statement'}
                            </div>
                          </div>
                        )}
                      </div>

                      <div
                        data-testid="reports-preview-section-period"
                        onClick={() => {
                          if (previewEdit?.kind !== 'period') setPreviewEdit({ kind: 'period' });
                        }}
                        className="text-right text-xs shrink-0 p-1.5 -m-1.5 rounded-lg cursor-pointer hover:ring-2 hover:ring-[var(--accent)]/40"
                      >
                        {previewEdit?.kind === 'period' ? (
                          <div
                            className="space-y-1.5 bg-white p-2 rounded border border-slate-200 shadow-sm text-left min-w-[210px]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <select
                              data-testid="reports-inline-mode-select"
                              value={mode}
                              onChange={(e) => setMode(e.target.value as ReportMode)}
                              className="w-full px-2 py-1 rounded border border-slate-300 text-xs font-semibold bg-white"
                            >
                              <option value="individual">{t('individualMonth', lang)}</option>
                              <option value="multi">{t('multipleMonths', lang)}</option>
                              <option value="full12">{t('full12Months', lang)}</option>
                              <option value="custom">{t('customRange', lang)}</option>
                            </select>
                            {mode === 'multi' && (
                              <div className="grid grid-cols-2 gap-1">
                                <select
                                  value={startMonth}
                                  onChange={(e) => setStartMonth(e.target.value)}
                                  className="px-1.5 py-1 rounded border border-slate-300 text-[11px]"
                                >
                                  {ordered.map((mk) => (
                                    <option key={mk} value={mk}>
                                      {formatMonthLabel(mk, lang)}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={endMonth}
                                  onChange={(e) => setEndMonth(e.target.value)}
                                  className="px-1.5 py-1 rounded border border-slate-300 text-[11px]"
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
                              <div className="grid grid-cols-2 gap-1">
                                <input
                                  type="date"
                                  value={customStartDate}
                                  onChange={(e) => setCustomStartDate(e.target.value)}
                                  className="px-1.5 py-1 rounded border border-slate-300 text-[11px]"
                                />
                                <input
                                  type="date"
                                  value={customEndDate}
                                  onChange={(e) => setCustomEndDate(e.target.value)}
                                  className="px-1.5 py-1 rounded border border-slate-300 text-[11px]"
                                />
                              </div>
                            )}
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => setPreviewEdit(null)}
                                className="px-2 py-0.5 rounded text-[11px] font-semibold text-white cursor-pointer"
                                style={{ backgroundColor: pdfPalette.accent }}
                              >
                                {lang === 'bn' ? 'সম্পন্ন' : 'Done'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="font-semibold" style={{ color: pdfPalette.accentInk }}>
                              {reportData.periodLabel}
                            </div>
                            <div className="text-slate-500">
                              {lang === 'bn' ? 'প্রস্তুতের তারিখ' : 'Generated'}: {formatDateDDMMYYYY(ledgerState.asOfDate, lang)}
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    <div
                      className="grid grid-cols-4 gap-3 p-3.5 rounded-xl border text-xs"
                      style={{
                        backgroundColor: pdfPalette.subtleBg,
                        borderColor: pdfPalette.border,
                      }}
                    >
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
                        <div
                          className="text-sm font-bold font-mono-num"
                          style={{ color: reportData.netProfit >= 0 ? pdfPalette.accentInk : '#B91C1C' }}
                        >
                          {formatBDT(reportData.netProfit, lang)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">{secNum('13')}. {t('cashOperatingSurplus', lang)}</div>
                        <div
                          className="text-sm font-bold font-mono-num"
                          style={{ color: reportData.cashSurplus >= 0 ? pdfPalette.accentInk : '#B91C1C' }}
                        >
                          {formatBDT(reportData.cashSurplus, lang)}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <h4 className="text-xs font-bold" style={{ color: pdfPalette.accentInk }}>
                        {secNum('01')}. {lang === 'bn' ? 'বিক্রয় প্রতিবেদন' : 'Sales Report'}
                      </h4>
                      <table
                        className="w-full text-left border-collapse text-[11px] border"
                        style={{ borderColor: pdfPalette.border }}
                      >
                        <thead>
                          <tr data-testid="reports-preview-table-header" style={theadRowStyle}>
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
                              const displayCust = resolveLocalizedRecordField(
                                s.customerName,
                                custBn,
                                lang,
                                'person'
                              );
                              const editingThisSale =
                                previewEdit?.kind === 'sale' && previewEdit.id === s.id;
                              return (
                                <tr
                                  key={s.id}
                                  onClick={() => {
                                    if (!editingThisSale && onQuickUpdateSale) {
                                      setRowDraft({
                                        party: displayCust,
                                        quantity: String(s.quantity),
                                        totalPrice: String(s.totalPrice),
                                      });
                                      setPreviewEdit({ kind: 'sale', id: s.id });
                                    }
                                  }}
                                  className={onQuickUpdateSale ? 'cursor-pointer hover:bg-slate-50' : ''}
                                >
                                  <td className="py-1 px-2 font-mono-num whitespace-nowrap">
                                    {formatDateDDMMYYYY(s.date, lang)}
                                  </td>
                                  {editingThisSale ? (
                                    <>
                                      <td className="py-1 px-1.5" onClick={(e) => e.stopPropagation()}>
                                        <input
                                          type="text"
                                          value={rowDraft.party}
                                          onChange={(e) =>
                                            setRowDraft((d) => ({ ...d, party: e.target.value }))
                                          }
                                          className="w-full px-1.5 py-0.5 rounded border border-slate-300 text-[11px]"
                                        />
                                      </td>
                                      <td className="py-1 px-2">
                                        {p ? resolveLocalizedRecordField(p.name, p.nameBn, lang, 'product') : '—'}
                                      </td>
                                      <td className="py-1 px-1.5 text-right" onClick={(e) => e.stopPropagation()}>
                                        <input
                                          type="number"
                                          step="any"
                                          min="0.01"
                                          value={rowDraft.quantity}
                                          onChange={(e) =>
                                            setRowDraft((d) => ({ ...d, quantity: e.target.value }))
                                          }
                                          className="w-16 px-1.5 py-0.5 rounded border border-slate-300 text-[11px] text-right"
                                        />
                                      </td>
                                      <td className="py-1 px-1.5 text-right" onClick={(e) => e.stopPropagation()}>
                                        <input
                                          type="number"
                                          step="any"
                                          min="0.01"
                                          value={rowDraft.totalPrice}
                                          onChange={(e) =>
                                            setRowDraft((d) => ({ ...d, totalPrice: e.target.value }))
                                          }
                                          className="w-20 px-1.5 py-0.5 rounded border border-slate-300 text-[11px] text-right font-bold"
                                        />
                                      </td>
                                      <td className="py-1 px-1.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                                        <button
                                          type="button"
                                          onClick={() => saveRowEdit('sale', s.id)}
                                          className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white mr-1 cursor-pointer"
                                          style={{ backgroundColor: pdfPalette.accent }}
                                        >
                                          ✓
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setPreviewEdit(null)}
                                          className="px-1.5 py-0.5 rounded border border-slate-300 text-[10px] text-slate-600 cursor-pointer"
                                        >
                                          ✕
                                        </button>
                                      </td>
                                    </>
                                  ) : (
                                    <>
                                      <td className="py-1 px-2">{displayCust}</td>
                                      <td className="py-1 px-2">
                                        {p ? resolveLocalizedRecordField(p.name, p.nameBn, lang, 'product') : '—'}
                                      </td>
                                      <td className="py-1 px-2 text-right font-mono-num">
                                        {formatNumber(s.quantity, lang)} {getUnitDisplayLabel(p?.unit || '', lang)}
                                      </td>
                                      <td className="py-1 px-2 text-right font-mono-num">{formatBDT(s.totalPrice, lang)}</td>
                                      <td className="py-1 px-2 text-right font-mono-num">{formatBDT(s.grossProfit, lang)}</td>
                                    </>
                                  )}
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>

                    <div className="space-y-1.5">
                      <h4 className="text-xs font-bold" style={{ color: pdfPalette.accentInk }}>
                        {secNum('02')}. {lang === 'bn' ? 'ক্রয় প্রতিবেদন' : 'Purchase Report'}
                      </h4>
                      <table
                        className="w-full text-left border-collapse text-[11px] border"
                        style={{ borderColor: pdfPalette.border }}
                      >
                        <thead>
                          <tr style={theadRowStyle}>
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
                              const displaySup = resolveLocalizedRecordField(
                                p.supplierName,
                                supBn,
                                lang,
                                'person'
                              );
                              const editingThisPur =
                                previewEdit?.kind === 'purchase' && previewEdit.id === p.id;
                              return (
                                <tr
                                  key={p.id}
                                  onClick={() => {
                                    if (!editingThisPur && onQuickUpdatePurchase) {
                                      setRowDraft({
                                        party: displaySup,
                                        quantity: String(p.quantity),
                                        totalPrice: String(p.totalPrice),
                                      });
                                      setPreviewEdit({ kind: 'purchase', id: p.id });
                                    }
                                  }}
                                  className={onQuickUpdatePurchase ? 'cursor-pointer hover:bg-slate-50' : ''}
                                >
                                  <td className="py-1 px-2 font-mono-num whitespace-nowrap">
                                    {formatDateDDMMYYYY(p.date, lang)}
                                  </td>
                                  {editingThisPur ? (
                                    <>
                                      <td className="py-1 px-1.5" onClick={(e) => e.stopPropagation()}>
                                        <input
                                          type="text"
                                          value={rowDraft.party}
                                          onChange={(e) =>
                                            setRowDraft((d) => ({ ...d, party: e.target.value }))
                                          }
                                          className="w-full px-1.5 py-0.5 rounded border border-slate-300 text-[11px]"
                                        />
                                      </td>
                                      <td className="py-1 px-2">
                                        {pr ? resolveLocalizedRecordField(pr.name, pr.nameBn, lang, 'product') : '—'}
                                      </td>
                                      <td className="py-1 px-1.5 text-right" onClick={(e) => e.stopPropagation()}>
                                        <input
                                          type="number"
                                          step="any"
                                          min="0.01"
                                          value={rowDraft.quantity}
                                          onChange={(e) =>
                                            setRowDraft((d) => ({ ...d, quantity: e.target.value }))
                                          }
                                          className="w-16 px-1.5 py-0.5 rounded border border-slate-300 text-[11px] text-right"
                                        />
                                      </td>
                                      <td className="py-1 px-1.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                                        <input
                                          type="number"
                                          step="any"
                                          min="0.01"
                                          value={rowDraft.totalPrice}
                                          onChange={(e) =>
                                            setRowDraft((d) => ({ ...d, totalPrice: e.target.value }))
                                          }
                                          className="w-20 px-1.5 py-0.5 rounded border border-slate-300 text-[11px] text-right font-bold mr-1"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => saveRowEdit('purchase', p.id)}
                                          className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white mr-1 cursor-pointer"
                                          style={{ backgroundColor: pdfPalette.accent }}
                                        >
                                          ✓
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setPreviewEdit(null)}
                                          className="px-1.5 py-0.5 rounded border border-slate-300 text-[10px] text-slate-600 cursor-pointer"
                                        >
                                          ✕
                                        </button>
                                      </td>
                                    </>
                                  ) : (
                                    <>
                                      <td className="py-1 px-2">{displaySup}</td>
                                      <td className="py-1 px-2">
                                        {pr ? resolveLocalizedRecordField(pr.name, pr.nameBn, lang, 'product') : '—'}
                                      </td>
                                      <td className="py-1 px-2 text-right font-mono-num">
                                        {formatNumber(p.quantity, lang)} {getUnitDisplayLabel(pr?.unit || '', lang)}
                                      </td>
                                      <td className="py-1 px-2 text-right font-mono-num">{formatBDT(p.totalPrice, lang)}</td>
                                    </>
                                  )}
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <h4 className="text-xs font-bold" style={{ color: pdfPalette.accentInk }}>
                          {secNum('08')}. {t('payablesCard', lang)}
                        </h4>
                        <table
                          className="w-full text-left border-collapse text-[11px] border"
                          style={{ borderColor: pdfPalette.border }}
                        >
                          <thead>
                            <tr style={theadRowStyle}>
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
                            <tr className="font-bold border-t" style={tfootRowStyle}>
                              <td className="py-1 px-2">{lang === 'bn' ? 'মোট দেনা' : 'Total Outstanding'}</td>
                              <td className="py-1 px-2 text-right font-mono-num">{formatBDT(ledgerState.payablesSummary.totalOutstanding, lang)}</td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>

                      <div className="space-y-1.5">
                        <h4 className="text-xs font-bold" style={{ color: pdfPalette.accentInk }}>
                          {secNum('09')}. {t('receivablesCard', lang)}
                        </h4>
                        <table
                          className="w-full text-left border-collapse text-[11px] border"
                          style={{ borderColor: pdfPalette.border }}
                        >
                          <thead>
                            <tr style={theadRowStyle}>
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
                            <tr className="font-bold border-t" style={tfootRowStyle}>
                              <td className="py-1 px-2">{lang === 'bn' ? 'মোট পাওনা' : 'Total Outstanding'}</td>
                              <td className="py-1 px-2 text-right font-mono-num">{formatBDT(ledgerState.receivablesSummary.totalOutstanding, lang)}</td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>

                    {/* Blank-Space Custom Notes & Image Box */}
                    <div
                      data-testid="reports-preview-section-custom-note"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedReportImageId(null);
                        if (previewEdit?.kind !== 'customNote') {
                          setCustomNoteDraft(activeReportCustomNote);
                          setPreviewEdit({ kind: 'customNote' });
                        }
                      }}
                      title={
                        lang === 'bn'
                          ? 'এই ফাঁকা স্থানে অতিরিক্ত নোট লিখতে বা ছবি যোগ করতে ক্লিক করুন'
                          : 'Click to write notes or add draggable images to the PDF'
                      }
                      className={`rounded-lg cursor-pointer transition-shadow ${
                        previewEdit?.kind === 'customNote'
                          ? 'ring-2 ring-[var(--accent)]'
                          : 'hover:ring-2 hover:ring-[var(--accent)]/40'
                      }`}
                    >
                      {previewEdit?.kind === 'customNote' ? (
                        <div
                          className="border rounded-lg p-3 bg-white space-y-2.5"
                          style={{ borderColor: pdfPalette.border }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div
                              className="text-[10px] font-bold uppercase tracking-wider"
                              style={{ color: pdfPalette.accentInk }}
                            >
                              {lang === 'bn' ? 'অতিরিক্ত নোট / মন্তব্য' : 'NOTES / REMARKS'}
                            </div>
                            {onUpdateProfilePatch && (
                              <label className="px-2 py-0.5 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer">
                                <ImageIcon className="w-3 h-3" />
                                <span>
                                  {lang === 'bn' ? 'ছবি যোগ করুন' : 'Add Image'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  data-testid="reports-blank-image-input"
                                  onChange={handleReportCustomImageUpload}
                                  className="sr-only"
                                />
                              </label>
                            )}
                          </div>
                          <textarea
                            rows={3}
                            data-testid="reports-inline-custom-note"
                            value={customNoteDraft}
                            onChange={(e) => setCustomNoteDraft(e.target.value)}
                            placeholder={
                              lang === 'bn'
                                ? 'প্রতিবেদনের অতিরিক্ত মন্তব্য, সারসংক্ষেপ বা নির্দেশনা লিখুন...'
                                : 'Write report notes, audit remarks, or observations...'
                            }
                            className="w-full px-2.5 py-2 rounded border border-slate-300 text-xs text-slate-800 resize-y"
                          />
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {customNoteDraft.trim() && (
                              <button
                                type="button"
                                onClick={() => setCustomNoteDraft('')}
                                className="px-2 py-0.5 rounded border border-slate-300 bg-white text-[11px] font-semibold text-slate-600 cursor-pointer"
                              >
                                {lang === 'bn' ? 'মুছুন' : 'Clear'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setPreviewEdit(null)}
                              className="px-2 py-0.5 rounded border border-slate-300 text-[11px] text-slate-600 cursor-pointer"
                            >
                              {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                            </button>
                            <button
                              type="button"
                              data-testid="reports-inline-custom-note-save"
                              onClick={saveCustomNoteEdit}
                              className="px-2.5 py-0.5 rounded text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
                              style={{ backgroundColor: pdfPalette.accent }}
                            >
                              <Check className="w-3 h-3" />
                              <span>{lang === 'bn' ? 'সংরক্ষণ' : 'Save'}</span>
                            </button>
                          </div>
                        </div>
                      ) : activeReportCustomNote ? (
                        <div
                          className="border rounded-lg overflow-hidden bg-white"
                          style={{ borderColor: pdfPalette.border }}
                        >
                          <div
                            className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider border-b flex items-center justify-between gap-2"
                            style={{
                              color: pdfPalette.accentInk,
                              backgroundColor: pdfPalette.subtleBg,
                              borderColor: pdfPalette.border,
                            }}
                          >
                            <span>{lang === 'bn' ? 'অতিরিক্ত নোট / মন্তব্য' : 'NOTES / REMARKS'}</span>
                            {onUpdateProfilePatch && (
                              <span
                                className="flex items-center gap-1.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <label className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[10px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer normal-case tracking-normal">
                                  <ImageIcon className="w-2.5 h-2.5" />
                                  <span>{lang === 'bn' ? 'ছবি যোগ করুন' : 'Add Image'}</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    data-testid="reports-blank-image-input"
                                    onChange={handleReportCustomImageUpload}
                                    className="sr-only"
                                  />
                                </label>
                              </span>
                            )}
                          </div>
                          <div className="px-3 py-2.5 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed min-h-[32px]">
                            {activeReportCustomNote}
                          </div>
                        </div>
                      ) : (
                        <div
                          className="border border-dashed rounded-lg px-3 py-2.5 text-xs text-slate-400 hover:text-slate-600 transition-colors flex flex-wrap items-center justify-between gap-2"
                          style={{ borderColor: pdfPalette.border, backgroundColor: '#FAFCFF' }}
                        >
                          <div>
                            <div
                              className="text-[10px] font-bold uppercase tracking-wider mb-0.5"
                              style={{ color: pdfPalette.accentInk }}
                            >
                              {lang === 'bn' ? 'অতিরিক্ত নোট / মন্তব্য' : 'NOTES / REMARKS'}
                            </div>
                            <div>
                              {lang === 'bn'
                                ? 'এই ফাঁকা স্থানে অতিরিক্ত মন্তব্য লিখতে ক্লিক করুন বা ছবি যোগ করুন (পিডিএফের যেকোনো স্থানে টেনে বসানো যাবে)...'
                                : 'Click to write notes or add images (drag placed images anywhere on the PDF)...'}
                            </div>
                          </div>
                          {onUpdateProfilePatch && (
                            <label
                              onClick={(e) => e.stopPropagation()}
                              className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              <span>
                                {lang === 'bn'
                                  ? placedReportImages.length > 0
                                    ? 'আরেকটি ছবি যোগ'
                                    : 'ছবি আপলোড'
                                  : placedReportImages.length > 0
                                  ? 'Add Another Image'
                                  : 'Upload Image'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                data-testid="reports-blank-image-input"
                                onChange={handleReportCustomImageUpload}
                                className="sr-only"
                              />
                            </label>
                          )}
                        </div>
                      )}
                    </div>

                    <footer
                      data-testid="reports-preview-section-footer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedReportImageId(null);
                        if (previewEdit?.kind !== 'footer') {
                          setFooterDraft(reportFooterText);
                          setPreviewEdit({ kind: 'footer' });
                        }
                      }}
                      className="pt-4 border-t flex justify-between items-center text-[11px] text-slate-500 p-1 -m-1 rounded-lg cursor-pointer hover:ring-2 hover:ring-[var(--accent)]/40"
                      style={{ borderColor: pdfPalette.border }}
                    >
                      <span>{entityInfo.businessName || t('appName', lang)}</span>
                      {previewEdit?.kind === 'footer' ? (
                        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            data-testid="reports-inline-footer-input"
                            value={footerDraft}
                            onChange={(e) => setFooterDraft(e.target.value)}
                            className="px-2 py-0.5 rounded border border-slate-300 text-xs text-slate-800 w-56"
                          />
                          <button
                            type="button"
                            onClick={saveFooterEdit}
                            className="px-2 py-0.5 rounded text-[11px] font-semibold text-white cursor-pointer"
                            style={{ backgroundColor: pdfPalette.accent }}
                          >
                            {lang === 'bn' ? 'সংরক্ষণ' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewEdit(null)}
                            className="px-2 py-0.5 rounded border border-slate-300 text-[11px] text-slate-600 cursor-pointer"
                          >
                            {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-baseline gap-1" style={{ color: pdfPalette.accentInk }}>
                            {renderTextWithAccountsEZWordmark(reportFooterText, 'footer')}
                          </span>
                          <span data-testid="reports-page-count-label" className="tabular-nums text-slate-400">
                            {lang === 'bn'
                              ? `· পৃষ্ঠা ${formatNumber(reportPageCount, lang)} / ${formatNumber(reportPageCount, lang)}`
                              : `· Page ${reportPageCount} of ${reportPageCount}`}
                          </span>
                        </div>
                      )}
                    </footer>
                    </div>

                    {/* Freely Draggable & Resizable Multi-Image Overlay Across Entire A4 Report PDF */}
                    <PdfFloatingImageOverlay
                      images={placedReportImages}
                      sheetScale={effectiveScale}
                      accentColor={pdfPalette.accent}
                      lang={lang}
                      testIdPrefix="reports"
                      readOnly={!onUpdateProfilePatch}
                      selectedImageId={selectedReportImageId}
                      onSelectImageId={setSelectedReportImageId}
                      onLivePreviewImagesChange={setLiveReportImagesOverride}
                      onCommitPosition={(id, xPx, yPx) => {
                        commitReportImages(
                          placedReportImages.map((item) =>
                            item.id === id ? { ...item, xPx, yPx } : item
                          )
                        );
                      }}
                      onCommitScale={(id, scale) => {
                        commitReportImages(
                          placedReportImages.map((item) =>
                            item.id === id ? { ...item, scale } : item
                          )
                        );
                      }}
                      onBringToFront={(id) => {
                        const target = placedReportImages.find((item) => item.id === id);
                        if (!target) return;
                        commitReportImages([
                          ...placedReportImages.filter((item) => item.id !== id),
                          target,
                        ]);
                      }}
                      onReportNaturalSize={(id, naturalWidth, naturalHeight) => {
                        commitReportImages(
                          placedReportImages.map((item) =>
                            item.id === id
                              ? { ...item, naturalWidth, naturalHeight }
                              : item
                          )
                        );
                      }}
                      onSelectNewFile={(id, file) =>
                        openCropForReportCustomImageFile(file, 'replace', id)
                      }
                      onRequestReCrop={(img) =>
                        setReportCropPrompt({
                          mode: 'recrop',
                          targetId: img.id,
                          source: img.dataUrl,
                        })
                      }
                      onRequestRemove={(id) => setConfirmRemoveReportImageId(id)}
                    />
                  </div>
                </div>
              </div>
            </div>
          </DismissibleOverlay>
        );
      })()}

      <ConfirmDeleteModal
        open={confirmRemoveLogo}
        lang={lang}
        message={
          lang === 'bn'
            ? 'আপনি কি আপনার প্রতিষ্ঠানের লোগো সরাতে চান?'
            : 'Are you sure you want to remove the business logo?'
        }
        onCancel={() => setConfirmRemoveLogo(false)}
        onConfirm={() => {
          onUpdateProfilePatch?.({ logoPngDataUrl: undefined });
          setConfirmRemoveLogo(false);
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(confirmRemoveReportImageId)}
        lang={lang}
        message={
          lang === 'bn'
            ? 'আপনি কি প্রতিবেদনের পিডিএফ থেকে নির্বাচিত ছবিটি মুছে ফেলতে চান?'
            : 'Are you sure you want to remove this image from the report PDF?'
        }
        onCancel={() => setConfirmRemoveReportImageId(null)}
        onConfirm={() => {
          if (confirmRemoveReportImageId) {
            commitReportImages(
              placedReportImages.filter((item) => item.id !== confirmRemoveReportImageId)
            );
            if (selectedReportImageId === confirmRemoveReportImageId) {
              setSelectedReportImageId(null);
            }
          }
          setConfirmRemoveReportImageId(null);
        }}
      />

      <ImageCropModal
        open={Boolean(reportCropPrompt)}
        source={reportCropPrompt?.source ?? null}
        lang={lang}
        maxWidth={680}
        maxHeight={380}
        onCancel={() => setReportCropPrompt(null)}
        onApply={(dataUrl) => {
          const promptSnapshot = reportCropPrompt;
          setReportCropPrompt(null);
          if (!promptSnapshot) return;

          const finalizeWithDims = (nw?: number, nh?: number) => {
            if (promptSnapshot.mode === 'add') {
              const id = `rpt-img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
              const scale = DEFAULT_ATTACHMENT_SCALE;
              const box = getPdfImageBoxDimensions({
                scale,
                naturalWidth: nw,
                naturalHeight: nh,
              });
              const preferredY = Math.max(
                180,
                Math.min(820, (reportFlowRef.current?.offsetHeight || 680) - 90)
              );
              const pos = computeDefaultNewImagePosition(
                placedReportImages,
                preferredY,
                box.widthPx,
                box.heightPx
              );
              const nextImg: PdfPlacedImage = {
                id,
                dataUrl,
                xPx: pos.xPx,
                yPx: pos.yPx,
                scale,
                ...(nw ? { naturalWidth: nw } : {}),
                ...(nh ? { naturalHeight: nh } : {}),
              };
              commitReportImages([...placedReportImages, nextImg]);
              setSelectedReportImageId(id);
            } else if (promptSnapshot.targetId) {
              commitReportImages(
                placedReportImages.map((item) =>
                  item.id === promptSnapshot.targetId
                    ? {
                        ...item,
                        dataUrl,
                        ...(nw ? { naturalWidth: nw } : {}),
                        ...(nh ? { naturalHeight: nh } : {}),
                      }
                    : item
                )
              );
            }
          };

          if (typeof Image !== 'undefined') {
            const probe = new Image();
            probe.onload = () =>
              finalizeWithDims(
                probe.naturalWidth > 0 ? probe.naturalWidth : undefined,
                probe.naturalHeight > 0 ? probe.naturalHeight : undefined
              );
            probe.onerror = () => finalizeWithDims();
            probe.src = dataUrl;
          } else {
            finalizeWithDims();
          }
        }}
      />
    </div>
  );
};
