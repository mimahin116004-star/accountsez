import React, { useEffect, useRef, useState } from 'react';
import { Edit2, FileDown, Move, Printer, RotateCcw, Upload, X } from 'lucide-react';
import type { BusinessProfile, Language, SignaturePosition } from '../types/ledger';
import { toBanglaDigits } from '../utils/banglaInput';
import {
  resolveBusinessEntityInfo,
  resolveLocalizedRecordField,
} from '../utils/bilingualEngine';
import { formatDateDDMMYYYY } from '../utils/dateDhaka';
import { formatBDT, formatNumber, getAccountDisplayName } from '../utils/i18n';
import {
  clampImageScale,
  clampSignaturePosition,
  DEFAULT_IMAGE_SCALE,
  DEFAULT_SIGNATURE_POSITION,
  getScaledLogoDimensions,
  getScaledSignatureDimensions,
  MAX_IMAGE_SCALE,
  MIN_IMAGE_SCALE,
  processImageUpload,
} from '../utils/imageAssets';
import type { ConsolidatedInvoice } from '../utils/invoice';
import { getUnitDisplayLabel } from '../utils/units';
import { DismissibleOverlay } from './DismissibleOverlay';

interface Props {
  invoice: ConsolidatedInvoice;
  invoiceNumber: string;
  revisionCount: number;
  businessProfile: BusinessProfile;
  lang: Language;
  downloading?: boolean;
  onEditOrder: (invoice: ConsolidatedInvoice) => void;
  onDownloadPdf: (options?: {
    signaturePosition: SignaturePosition;
    logoScale: number;
    signatureScale: number;
  }) => void;
  onChangeSignaturePosition: (pos: SignaturePosition) => void;
  onChangeLogoScale?: (scale: number) => void;
  onChangeSignatureScale?: (scale: number) => void;
  onUploadSignaturePng?: (dataUrl: string) => void;
  onClose: () => void;
}

const A4_SHEET_WIDTH_PX = 794;
const A4_SHEET_MIN_HEIGHT_PX = 1060;

function getAddressLabel(
  addressType: ConsolidatedInvoice['partyAddressType'],
  kind: ConsolidatedInvoice['kind'],
  lang: Language
): string {
  if (lang === 'bn') {
    if (addressType === 'entity') {
      return kind === 'sale' ? 'ক্রেতার প্রতিষ্ঠানের ঠিকানা' : 'সরবরাহকারীর প্রতিষ্ঠানের ঠিকানা';
    }
    if (addressType === 'home') {
      return kind === 'sale' ? 'ক্রেতার বাসার ঠিকানা' : 'সরবরাহকারীর বাসার ঠিকানা';
    }
    return kind === 'sale' ? 'ক্রেতার ঠিকানা' : 'সরবরাহকারীর ঠিকানা';
  }
  if (addressType === 'entity') {
    return kind === 'sale' ? 'Customer Entity Address' : 'Supplier Entity Address';
  }
  if (addressType === 'home') {
    return kind === 'sale' ? 'Customer Home Address' : 'Supplier Home Address';
  }
  return kind === 'sale' ? 'Customer Address' : 'Supplier Address';
}

export const InvoicePreviewModal: React.FC<Props> = ({
  invoice,
  invoiceNumber,
  revisionCount,
  businessProfile,
  lang,
  downloading = false,
  onEditOrder,
  onDownloadPdf,
  onChangeSignaturePosition,
  onChangeLogoScale,
  onChangeSignatureScale,
  onUploadSignaturePng,
  onClose,
}) => {
  const isBn = lang === 'bn';
  const isSale = invoice.kind === 'sale';
  const isRevised = revisionCount > 0;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<{
    pointerId: number;
    offsetXPx: number;
    offsetYPx: number;
  } | null>(null);

  const [sheetScale, setSheetScale] = useState(1);
  const [sheetHeight, setSheetHeight] = useState(A4_SHEET_MIN_HEIGHT_PX);
  const [sigPos, setSigPos] = useState<SignaturePosition>(() =>
    clampSignaturePosition(businessProfile.signaturePosition)
  );
  const [logoScale, setLogoScale] = useState<number>(() =>
    clampImageScale(businessProfile.logoScale)
  );
  const [signatureScale, setSignatureScale] = useState<number>(() =>
    clampImageScale(businessProfile.signatureScale)
  );
  const [isDraggingSig, setIsDraggingSig] = useState(false);
  const [uploadErr, setUploadErr] = useState('');

  useEffect(() => {
    setSigPos(clampSignaturePosition(businessProfile.signaturePosition));
  }, [businessProfile.signaturePosition]);

  useEffect(() => {
    setLogoScale(clampImageScale(businessProfile.logoScale));
  }, [businessProfile.logoScale]);

  useEffect(() => {
    setSignatureScale(clampImageScale(businessProfile.signatureScale));
  }, [businessProfile.signatureScale]);

  useEffect(() => {
    const updateMetrics = () => {
      const vp = viewportRef.current;
      const sheet = sheetRef.current;
      if (vp) {
        const cs = window.getComputedStyle(vp);
        const padX =
          parseFloat(cs.paddingLeft || '0') + parseFloat(cs.paddingRight || '0');
        const availWidth = Math.max(240, vp.clientWidth - padX - 4);
        const nextScale = Math.min(1, Math.max(0.28, availWidth / A4_SHEET_WIDTH_PX));
        setSheetScale(nextScale);
      }
      if (sheet) {
        const measuredH = Math.max(A4_SHEET_MIN_HEIGHT_PX, sheet.scrollHeight);
        setSheetHeight(measuredH);
      }
    };

    updateMetrics();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => updateMetrics())
        : null;
    if (ro && viewportRef.current) ro.observe(viewportRef.current);
    if (ro && sheetRef.current) ro.observe(sheetRef.current);
    window.addEventListener('resize', updateMetrics);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateMetrics);
    };
  }, [invoice, lang, logoScale, signatureScale, businessProfile.logoPngDataUrl]);

  useEffect(() => {
    const cleanupPrint = () => {
      document.body.classList.remove('aez-printing-invoice');
    };
    window.addEventListener('afterprint', cleanupPrint);
    return () => {
      cleanupPrint();
      window.removeEventListener('afterprint', cleanupPrint);
    };
  }, []);

  const handlePrint = () => {
    document.body.classList.add('aez-printing-invoice');
    window.print();
    window.setTimeout(() => {
      document.body.classList.remove('aez-printing-invoice');
    }, 800);
  };

  const handleSigPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const sheet = sheetRef.current;
    if (!sheet) return;
    const rect = sheet.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const elRect = e.currentTarget.getBoundingClientRect();
    const curCenterX = elRect.left + elRect.width / 2;
    const curCenterY = elRect.top + elRect.height / 2;

    draggingRef.current = {
      pointerId: e.pointerId,
      offsetXPx: e.clientX - curCenterX,
      offsetYPx: e.clientY - curCenterY,
    };
    setIsDraggingSig(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore on synthetic events
    }
  };

  const handleSigPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    const sheet = sheetRef.current;
    if (!drag || !sheet) return;
    e.stopPropagation();
    const rect = sheet.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const targetCenterX = e.clientX - drag.offsetXPx;
    const targetCenterY = e.clientY - drag.offsetYPx;
    const nextPos = clampSignaturePosition({
      xPct: ((targetCenterX - rect.left) / rect.width) * 100,
      yPct: ((targetCenterY - rect.top) / rect.height) * 100,
    });
    setSigPos(nextPos);
  };

  const handleSigPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    if (!drag) return;
    e.stopPropagation();
    draggingRef.current = null;
    setIsDraggingSig(false);
    try {
      e.currentTarget.releasePointerCapture(drag.pointerId);
    } catch {
      // ignore
    }
    onChangeSignaturePosition(sigPos);
  };

  const handleQuickSigUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadSignaturePng) return;
    setUploadErr('');
    const res = await processImageUpload(file, { maxWidth: 380, maxHeight: 140 });
    if (!res.ok) {
      setUploadErr(isBn ? res.errorBn : res.errorEn);
      return;
    }
    onUploadSignaturePng(res.dataUrl);
  };

  const handleResetSigPosition = () => {
    const resetPos = { ...DEFAULT_SIGNATURE_POSITION };
    setSigPos(resetPos);
    onChangeSignaturePosition(resetPos);
  };

  const commitLogoScale = (next: number) => {
    const clamped = clampImageScale(next);
    setLogoScale(clamped);
    onChangeLogoScale?.(clamped);
  };

  const commitSignatureScale = (next: number) => {
    const clamped = clampImageScale(next);
    setSignatureScale(clamped);
    onChangeSignatureScale?.(clamped);
  };

  const logoDims = getScaledLogoDimensions(logoScale);
  const sigDims = getScaledSignatureDimensions(signatureScale);
  const isDockedSig =
    Math.abs(sigPos.xPct - DEFAULT_SIGNATURE_POSITION.xPct) < 1 &&
    Math.abs(sigPos.yPct - DEFAULT_SIGNATURE_POSITION.yPct) < 1;

  const entityInfo = resolveBusinessEntityInfo(businessProfile, lang);
  const businessName =
    entityInfo.businessName || (isBn ? 'ব্যবসায়িক হিসাব খাতা' : 'Business Ledger');
  const businessPhone = entityInfo.phone;
  const businessEmail = entityInfo.email;
  const businessAddress = entityInfo.address;

  const displayPartyName = resolveLocalizedRecordField(
    invoice.partyName,
    invoice.partyNameBn,
    lang,
    'person'
  );
  const displayPartyEntity = invoice.partyEntity
    ? resolveLocalizedRecordField(
        invoice.partyEntity,
        invoice.partyEntityBn,
        lang,
        'business'
      )
    : '';
  const displayPartyAddress = invoice.partyAddress
    ? resolveLocalizedRecordField(
        invoice.partyAddress,
        invoice.partyAddressBn,
        lang,
        'address'
      )
    : '';

  const docTitle = isBn
    ? isSale
      ? 'বিক্রয় ইনভয়েস'
      : 'ক্রয় ইনভয়েস'
    : isSale
    ? 'SALES INVOICE'
    : 'PURCHASE INVOICE';

  const partyRoleTitle = isBn
    ? isSale
      ? 'ক্রেতার বিবরণ'
      : 'সরবরাহকারীর বিবরণ'
    : isSale
    ? 'BILL TO (CUSTOMER)'
    : 'SUPPLIER DETAILS';

  const partyNameLabel = isBn
    ? isSale
      ? 'ক্রেতার নাম'
      : 'সরবরাহকারীর নাম'
    : isSale
    ? 'Customer Name'
    : 'Supplier Name';

  const formattedDate = formatDateDDMMYYYY(invoice.date, lang);
  const displayInvoiceNumber = isBn ? toBanglaDigits(invoiceNumber) : invoiceNumber;
  const displayBusinessPhone = isBn ? toBanglaDigits(businessPhone) : businessPhone;
  const displayPartyPhone = invoice.partyPhone
    ? isBn
      ? toBanglaDigits(invoice.partyPhone)
      : invoice.partyPhone
    : '';

  const partyRows: Array<{ label: string; value: string }> = [
    { label: partyNameLabel, value: displayPartyName },
  ];
  if (displayPartyEntity) {
    partyRows.push({
      label: isBn
        ? isSale
          ? 'প্রতিষ্ঠানের নাম'
          : 'সরবরাহকারীর প্রতিষ্ঠান'
        : isSale
        ? 'Entity / Business'
        : 'Supplier Business',
      value: displayPartyEntity,
    });
  }
  if (displayPartyPhone) {
    partyRows.push({
      label: isBn
        ? isSale
          ? 'ক্রেতার মোবাইল'
          : 'সরবরাহকারীর মোবাইল'
        : isSale
        ? 'Customer Phone'
        : 'Supplier Phone',
      value: displayPartyPhone,
    });
  }
  if (invoice.partyEmail) {
    partyRows.push({
      label: isBn
        ? isSale
          ? 'ক্রেতার ইমেইল'
          : 'সরবরাহকারীর ইমেইল'
        : isSale
        ? 'Customer Email'
        : 'Supplier Email',
      value: invoice.partyEmail,
    });
  }
  if (displayPartyAddress) {
    partyRows.push({
      label: getAddressLabel(invoice.partyAddressType, invoice.kind, lang),
      value: displayPartyAddress,
    });
  }
  if (!isSale && invoice.supplySourceType) {
    partyRows.push({
      label: isBn ? 'সরবরাহের উৎস' : 'Supply Source',
      value:
        invoice.supplySourceType === 'factory'
          ? isBn
            ? 'কারখানা থেকে সরবরাহ'
            : 'Supplied from Factory'
          : isBn
          ? 'ক্রেতা / ভেন্ডর'
          : 'Customer / Vendor Purchase',
    });
  }

  const ps = invoice.paymentSummary;
  const verb = isBn ? (isSale ? 'গ্রহণ' : 'প্রদান') : isSale ? 'Received' : 'Paid';
  const mfsAccounts = businessProfile.mfsAccounts || [];
  const paymentRows: Array<{
    label: string;
    value: string;
    tone?: 'green' | 'amber' | 'strong';
  }> = [];

  if (ps.cash > 0 || ps.immediateTotal === 0) {
    paymentRows.push({
      label: isBn ? `নগদ ${verb}` : `Cash ${verb}`,
      value: formatBDT(ps.cash, lang),
    });
  }
  if (ps.bank > 0) {
    paymentRows.push({
      label: isBn ? `ব্যাংক ${verb}` : `Bank ${verb}`,
      value: formatBDT(ps.bank, lang),
    });
  }
  if (ps.bkash > 0) {
    paymentRows.push({
      label: isBn ? `বিকাশ ${verb}` : `bKash ${verb}`,
      value: formatBDT(ps.bkash, lang),
    });
  }
  for (const [mfsId, amt] of Object.entries(ps.otherMfs)) {
    if (amt > 0) {
      const mfsLabel = getAccountDisplayName(mfsId, mfsAccounts, lang);
      paymentRows.push({ label: `${mfsLabel} ${verb}`, value: formatBDT(amt, lang) });
    }
  }
  const activeInstantChannels = [
    ps.cash,
    ps.bank,
    ps.bkash,
    ...Object.values(ps.otherMfs),
  ].filter((v) => v > 0).length;
  if (activeInstantChannels > 1) {
    paymentRows.push({
      label: isBn ? `মোট ${verb}` : `Total ${verb}`,
      value: formatBDT(ps.immediateTotal, lang),
      tone: 'green',
    });
  }
  paymentRows.push({
    label: isBn
      ? isSale
        ? 'বকেয়া পাওনা'
        : 'বকেয়া দেনা'
      : isSale
      ? 'Payments Due'
      : 'Accounts Payable',
    value: formatBDT(ps.credit, lang),
    tone: ps.credit > 0 ? 'amber' : undefined,
  });
  if (ps.credit > 0 && ps.expectedDates.length > 0) {
    paymentRows.push({
      label: isBn ? 'পরিশোধের সম্ভাব্য তারিখ' : 'Expected Date to Pay',
      value: ps.expectedDates.map((d) => formatDateDDMMYYYY(d, lang)).join(', '),
      tone: 'strong',
    });
  }

  return (
    <DismissibleOverlay
      onClose={onClose}
      ariaLabelledBy="invoice-preview-title"
      overlayClassName="aez-invoice-overlay !p-2 sm:!p-4"
    >
      <div
        data-testid="invoice-preview-modal"
        className="aez-invoice-modal-frame w-full max-w-4xl rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden flex flex-col max-h-[94vh] sm:max-h-[92vh]"
      >
        {/* Modal Action Toolbar */}
        <div className="aez-invoice-toolbar px-4 sm:px-5 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h3
              id="invoice-preview-title"
              className="text-sm sm:text-base font-bold text-[var(--text-primary)] truncate"
            >
              {isBn ? 'লাইভ ইনভয়েস প্রিভিউ' : 'Live Invoice Preview'}
            </h3>
            <span className="font-mono-num text-xs font-semibold px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-ink)]">
              {displayInvoiceNumber}
            </span>
            {isRevised && (
              <span
                data-testid="invoice-preview-revised-pill"
                className="text-xs font-bold px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900"
              >
                {isBn ? 'সংশোধিত' : 'Revised'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="invoice-preview-edit-btn"
              onClick={() => onEditOrder(invoice)}
              className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>{isBn ? 'অর্ডার সম্পাদনা' : 'Edit Order'}</span>
            </button>

            {onUploadSignaturePng && (
              <label className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {businessProfile.signaturePngDataUrl
                    ? isBn
                      ? 'স্বাক্ষর বদলান'
                      : 'Change Signature'
                    : isBn
                    ? 'স্বাক্ষর যোগ করুন'
                    : 'Add Signature'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  data-testid="invoice-preview-signature-input"
                  onChange={handleQuickSigUpload}
                  className="sr-only"
                />
              </label>
            )}

            {businessProfile.signaturePngDataUrl && (
              <button
                type="button"
                onClick={handleResetSigPosition}
                title={isBn ? 'স্বাক্ষরের অবস্থান রিসেট' : 'Reset signature position'}
                className="min-h-[36px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isBn ? 'অবস্থান রিসেট' : 'Reset Sig'}</span>
              </button>
            )}

            <button
              type="button"
              data-testid="invoice-preview-print-btn"
              onClick={handlePrint}
              className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isBn ? 'প্রিন্ট' : 'Print'}</span>
            </button>

            <button
              type="button"
              data-testid="invoice-preview-download-btn"
              disabled={downloading}
              onClick={() =>
                onDownloadPdf({
                  signaturePosition: sigPos,
                  logoScale,
                  signatureScale,
                })
              }
              className="min-h-[36px] px-3.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>
                {downloading
                  ? isBn
                    ? 'তৈরি হচ্ছে...'
                    : 'Generating...'
                  : isBn
                  ? 'পিডিএফ ডাউনলোড'
                  : 'Download PDF'}
              </span>
            </button>

            <button
              type="button"
              data-testid="invoice-preview-close-btn"
              onClick={onClose}
              aria-label={isBn ? 'প্রিভিউ বন্ধ করুন' : 'Close invoice preview'}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {(businessProfile.logoPngDataUrl || businessProfile.signaturePngDataUrl) && (
          <div
            data-testid="invoice-size-controls"
            className="aez-invoice-toolbar px-4 sm:px-5 py-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 flex flex-wrap items-center gap-4 text-xs"
          >
            {businessProfile.logoPngDataUrl && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="invoice-logo-size-slider"
                  className="font-semibold text-[var(--text-secondary)] whitespace-nowrap"
                >
                  {isBn ? 'লোগোর আকার' : 'Logo Size'}
                </label>
                <button
                  type="button"
                  onClick={() => commitLogoScale(logoScale - 10)}
                  aria-label={isBn ? 'লোগো ছোট করুন' : 'Decrease logo size'}
                  className="w-6 h-6 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] font-bold cursor-pointer"
                >
                  −
                </button>
                <input
                  id="invoice-logo-size-slider"
                  data-testid="invoice-logo-size-slider"
                  type="range"
                  min={MIN_IMAGE_SCALE}
                  max={MAX_IMAGE_SCALE}
                  step={5}
                  value={logoScale}
                  onChange={(e) => setLogoScale(clampImageScale(e.target.value))}
                  onPointerUp={() => onChangeLogoScale?.(logoScale)}
                  onKeyUp={() => onChangeLogoScale?.(logoScale)}
                  onBlur={() => onChangeLogoScale?.(logoScale)}
                  className="w-24 sm:w-28 accent-[var(--accent)] cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => commitLogoScale(logoScale + 10)}
                  aria-label={isBn ? 'লোগো বড় করুন' : 'Increase logo size'}
                  className="w-6 h-6 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] font-bold cursor-pointer"
                >
                  +
                </button>
                <span className="font-mono-num font-semibold text-[var(--text-primary)] w-10">
                  {formatNumber(logoScale, lang)}%
                </span>
              </div>
            )}

            {businessProfile.signaturePngDataUrl && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="invoice-signature-size-slider"
                  className="font-semibold text-[var(--text-secondary)] whitespace-nowrap"
                >
                  {isBn ? 'স্বাক্ষরের আকার' : 'Signature Size'}
                </label>
                <button
                  type="button"
                  onClick={() => commitSignatureScale(signatureScale - 10)}
                  aria-label={isBn ? 'স্বাক্ষর ছোট করুন' : 'Decrease signature size'}
                  className="w-6 h-6 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] font-bold cursor-pointer"
                >
                  −
                </button>
                <input
                  id="invoice-signature-size-slider"
                  data-testid="invoice-signature-size-slider"
                  type="range"
                  min={MIN_IMAGE_SCALE}
                  max={MAX_IMAGE_SCALE}
                  step={5}
                  value={signatureScale}
                  onChange={(e) => setSignatureScale(clampImageScale(e.target.value))}
                  onPointerUp={() => onChangeSignatureScale?.(signatureScale)}
                  onKeyUp={() => onChangeSignatureScale?.(signatureScale)}
                  onBlur={() => onChangeSignatureScale?.(signatureScale)}
                  className="w-24 sm:w-28 accent-[var(--accent)] cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => commitSignatureScale(signatureScale + 10)}
                  aria-label={isBn ? 'স্বাক্ষর বড় করুন' : 'Increase signature size'}
                  className="w-6 h-6 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] font-bold cursor-pointer"
                >
                  +
                </button>
                <span className="font-mono-num font-semibold text-[var(--text-primary)] w-10">
                  {formatNumber(signatureScale, lang)}%
                </span>
              </div>
            )}

            {(logoScale !== DEFAULT_IMAGE_SCALE || signatureScale !== DEFAULT_IMAGE_SCALE) && (
              <button
                type="button"
                data-testid="invoice-reset-sizes-btn"
                onClick={() => {
                  commitLogoScale(DEFAULT_IMAGE_SCALE);
                  commitSignatureScale(DEFAULT_IMAGE_SCALE);
                }}
                className="px-2.5 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[11px] font-semibold text-[var(--text-secondary)] cursor-pointer"
              >
                {isBn ? 'আকার রিসেট' : 'Reset Sizes'}
              </button>
            )}
          </div>
        )}

        {uploadErr && (
          <div className="aez-invoice-toolbar px-5 py-2 bg-red-50 border-b border-red-200 text-xs font-medium text-red-800">
            {uploadErr}
          </div>
        )}

        {/* Scrollable Paper Viewport (Full A4 Sheet Scaled to Fit Mobile & Desktop Screens) */}
        <div
          ref={viewportRef}
          data-testid="invoice-preview-viewport"
          className="flex-1 overflow-y-auto overflow-x-hidden bg-slate-100/90 p-2 sm:p-6 flex justify-center items-start"
        >
          <div
            className="aez-invoice-scale-box shrink-0"
            style={{
              width: `${Math.round(A4_SHEET_WIDTH_PX * sheetScale)}px`,
              height: `${Math.round(sheetHeight * sheetScale)}px`,
            }}
          >
            <div
              ref={sheetRef}
              data-testid="invoice-preview-sheet"
              className="aez-invoice-print-sheet relative w-[794px] min-h-[1060px] bg-white text-slate-900 border border-slate-200 shadow-lg px-11 pt-9 pb-12 flex flex-col justify-between select-text"
              style={{
                fontFamily: "'Plus Jakarta Sans', 'Hind Siliguri', system-ui, sans-serif",
                transform: `scale(${sheetScale})`,
                transformOrigin: 'top left',
              }}
            >
              {/* Top-Right Understated Brand Credit */}
              <div
                data-testid="invoice-top-right-credit"
                className="flex justify-end mb-3"
              >
                <div className="text-[11px] text-slate-500 font-medium tracking-tight inline-flex items-baseline gap-1">
                  <span>{isBn ? 'প্রস্তুতকারক' : 'Prepared by'}</span>
                  <span className="text-[#0D6E30] whitespace-nowrap">
                    <span className="aez-credit-accounts text-[12.5px]">Accounts</span>{' '}
                    <span className="aez-credit-ez text-[11.5px]">EZ</span>
                  </span>
                </div>
              </div>

              <div className="flex-1">
                {/* Business Header Row */}
                <div className="flex flex-nowrap justify-between items-start gap-4 pb-4 border-b-2 border-[#0D6E30] mb-5">
                  <div className="flex items-start gap-3.5 max-w-[62%]">
                    {businessProfile.logoPngDataUrl && (
                      <img
                        src={businessProfile.logoPngDataUrl}
                        alt={businessName}
                        data-testid="invoice-preview-logo"
                        style={{
                          maxWidth: `${logoDims.maxWidthPx}px`,
                          maxHeight: `${logoDims.maxHeightPx}px`,
                        }}
                        className="object-contain shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-[22px] font-extrabold text-slate-900 leading-tight tracking-tight">
                        {businessName}
                      </div>
                      {businessAddress && (
                        <div className="mt-1 text-xs text-slate-600 font-medium leading-snug">
                          {isBn ? 'ঠিকানা:' : 'Address:'} {businessAddress}
                        </div>
                      )}
                      {displayBusinessPhone && (
                        <div className="mt-0.5 text-xs text-slate-600 font-medium">
                          {isBn ? 'মোবাইল:' : 'Phone:'} {displayBusinessPhone}
                        </div>
                      )}
                      {businessEmail && (
                        <div className="mt-0.5 text-xs text-slate-600 font-medium">
                          {isBn ? 'ইমেইল:' : 'Email:'} {businessEmail}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 ml-auto">
                    <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                      {isRevised && (
                        <span
                          data-testid="invoice-revised-badge"
                          className="inline-block px-2 py-1 rounded bg-amber-50 border border-amber-300 text-amber-800 text-[11px] font-bold uppercase tracking-wide"
                        >
                          {isBn ? 'সংশোধিত' : 'Revised'}
                        </span>
                      )}
                      <span className="inline-block px-3 py-1 rounded bg-[#ECFDF3] border border-[#BBF7D0] text-[#0D6E30] text-xs font-extrabold tracking-wider">
                        {docTitle}
                      </span>
                    </div>
                    <div className="mt-2 text-sm font-bold text-slate-900 tabular-nums">
                      {displayInvoiceNumber}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-600 tabular-nums">
                      {isBn ? 'তারিখ:' : 'Date:'} {formattedDate}
                    </div>
                  </div>
                </div>

                {/* Party + Invoice Info Cards */}
                <div className="grid grid-cols-12 gap-3.5 mb-5">
                  <div className="col-span-7 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                    <div className="text-[10px] font-bold text-[#0D6E30] tracking-wider uppercase mb-1.5">
                      {partyRoleTitle}
                    </div>
                    <table className="w-full text-xs border-collapse">
                      <tbody>
                        {partyRows.map((row) => (
                          <tr key={row.label}>
                            <td className="py-0.5 pr-2 text-slate-500 align-top whitespace-nowrap w-32 font-medium">
                              {row.label}:
                            </td>
                            <td className="py-0.5 text-slate-900 font-semibold break-words">
                              {row.value}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="col-span-5 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                    <div className="text-[10px] font-bold text-[#0D6E30] tracking-wider uppercase mb-1.5">
                      {isBn ? 'ইনভয়েসের তথ্য' : 'INVOICE DETAILS'}
                    </div>
                    <table className="w-full text-xs border-collapse">
                      <tbody>
                        <tr>
                          <td className="py-0.5 pr-2 text-slate-500 font-medium">
                            {isBn ? 'ইনভয়েস নং:' : 'Invoice No:'}
                          </td>
                          <td className="py-0.5 text-slate-900 font-bold text-right tabular-nums">
                            {displayInvoiceNumber}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-0.5 pr-2 text-slate-500 font-medium">
                            {isBn ? 'ইনভয়েস তারিখ:' : 'Invoice Date:'}
                          </td>
                          <td className="py-0.5 text-slate-900 font-semibold text-right tabular-nums">
                            {formattedDate}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-0.5 pr-2 text-slate-500 font-medium">
                            {isBn ? 'মোট পণ্য:' : 'Items Count:'}
                          </td>
                          <td className="py-0.5 text-slate-900 font-semibold text-right tabular-nums">
                            {formatNumber(invoice.items.length, lang)}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-0.5 pr-2 text-slate-500 font-medium">
                            {isBn ? 'মুদ্রা:' : 'Currency:'}
                          </td>
                          <td className="py-0.5 text-slate-900 font-semibold text-right">
                            {isBn ? 'টাকা (৳)' : 'BDT (৳)'}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 5-Column Items Table */}
                <div>
                  <table className="w-full border-collapse border border-slate-300 text-xs">
                    <thead>
                      <tr className="bg-[#0D6E30] text-white">
                        <th className="py-2.5 px-2.5 text-center font-bold w-11">
                          {isBn ? 'ক্রমিক' : 'SL'}
                        </th>
                        <th className="py-2.5 px-2.5 text-left font-bold">
                          {isBn ? 'পণ্যের নাম' : 'Product Name'}
                        </th>
                        <th className="py-2.5 px-2.5 text-right font-bold">
                          {isBn ? 'পরিমাণ' : 'Quantity'}
                        </th>
                        <th className="py-2.5 px-2.5 text-right font-bold">
                          {isBn ? 'একক মূল্য' : 'Unit Price'}
                        </th>
                        <th className="py-2.5 px-2.5 text-right font-bold">
                          {isBn ? 'মোট' : 'Total'}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoice.items.map((item, idx) => {
                        const zebra = idx % 2 === 1 ? 'bg-slate-50' : 'bg-white';
                        const displayUnit = getUnitDisplayLabel(item.unit, lang);
                        const qtyStr = displayUnit
                          ? `${formatNumber(item.quantity, lang)} ${displayUnit}`
                          : formatNumber(item.quantity, lang);
                        const displayProductName =
                          item.productName === 'Item'
                            ? isBn
                              ? 'পণ্য'
                              : 'Item'
                            : resolveLocalizedRecordField(
                                item.productName,
                                item.productNameBn,
                                lang,
                                'product'
                              );
                        return (
                          <tr key={item.transactionId} className={zebra}>
                            <td className="py-2.5 px-2.5 border-b border-slate-200 text-slate-600 text-center tabular-nums">
                              {formatNumber(item.sl, lang)}
                            </td>
                            <td className="py-2.5 px-2.5 border-b border-slate-200 text-slate-900 font-semibold">
                              {displayProductName}
                            </td>
                            <td className="py-2.5 px-2.5 border-b border-slate-200 text-slate-900 text-right whitespace-nowrap tabular-nums">
                              {qtyStr}
                            </td>
                            <td className="py-2.5 px-2.5 border-b border-slate-200 text-slate-900 text-right whitespace-nowrap tabular-nums">
                              {formatBDT(item.unitPrice, lang)}
                            </td>
                            <td className="py-2.5 px-2.5 border-b border-slate-200 text-slate-900 text-right font-bold whitespace-nowrap tabular-nums">
                              {formatBDT(item.totalPrice, lang)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Payment Summary + Subtotal & Grand Total */}
                <div className="grid grid-cols-12 gap-4 items-start mt-5">
                  <div className="col-span-7 border border-slate-300 rounded-lg overflow-hidden bg-white">
                    <div className="px-3 py-2 text-[10px] font-bold text-[#0D6E30] uppercase tracking-wider bg-slate-50 border-b border-slate-200">
                      {isBn ? 'পেমেন্ট সারসংক্ষেপ' : 'PAYMENT SUMMARY'}
                    </div>
                    <table className="w-full border-collapse text-xs">
                      <tbody>
                        {paymentRows.map((row, rIdx) => {
                          const rowBg =
                            row.tone === 'amber'
                              ? 'bg-amber-50'
                              : row.tone === 'green'
                              ? 'bg-emerald-50/70'
                              : 'bg-white';
                          const labelColor =
                            row.tone === 'amber'
                              ? 'text-amber-900'
                              : row.tone === 'green'
                              ? 'text-[#0D6E30]'
                              : 'text-slate-600';
                          const valColor =
                            row.tone === 'amber'
                              ? 'text-amber-700'
                              : row.tone === 'green'
                              ? 'text-[#0D6E30]'
                              : 'text-slate-900';
                          return (
                            <tr
                              key={`${row.label}-${rIdx}`}
                              className={`${rowBg} ${rIdx === paymentRows.length - 1 ? '' : 'border-b border-slate-100'}`}
                            >
                              <td className={`px-3 py-1.5 ${labelColor} ${row.tone ? 'font-bold' : 'font-medium'}`}>
                                {row.label}
                              </td>
                              <td className={`px-3 py-1.5 text-right tabular-nums whitespace-nowrap ${valColor} ${row.tone ? 'font-bold' : 'font-semibold'}`}>
                                {row.value}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="col-span-5 border border-slate-300 rounded-lg overflow-hidden bg-white">
                    <div className="flex justify-between px-3 py-2 text-xs border-b border-slate-200 bg-slate-50">
                      <span className="text-slate-600 font-medium">{isBn ? 'উপ-মোট' : 'Subtotal'}</span>
                      <span className="text-slate-900 font-semibold tabular-nums">
                        {formatBDT(invoice.subtotal, lang)}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-2.5 text-sm bg-[#ECFDF3]">
                      <span className="text-[#0D6E30] font-extrabold">{isBn ? 'সর্বমোট' : 'Grand Total'}</span>
                      <span className="text-[#0D6E30] font-extrabold tabular-nums">
                        {formatBDT(invoice.grandTotal, lang)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Custom-Dragged Floating Authorized Signature Box (when moved away from default row) */}
              {businessProfile.signaturePngDataUrl && !isDockedSig && (
                <div
                  data-testid="invoice-signature-draggable"
                  onPointerDown={handleSigPointerDown}
                  onPointerMove={handleSigPointerMove}
                  onPointerUp={handleSigPointerEnd}
                  onPointerCancel={handleSigPointerEnd}
                  style={{
                    left: `${sigPos.xPct}%`,
                    top: `${sigPos.yPct}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  title={
                    isBn
                      ? 'স্বাক্ষরের অবস্থান পরিবর্তন করতে ড্র্যাগ করুন'
                      : 'Drag to reposition signature on invoice & PDF'
                  }
                  className={`absolute z-20 px-2.5 py-1.5 rounded-lg touch-none select-none cursor-grab active:cursor-grabbing transition-shadow ${
                    isDraggingSig
                      ? 'ring-2 ring-[#0D6E30] bg-emerald-50/40 shadow-md'
                      : 'hover:ring-1 hover:ring-slate-300 hover:bg-slate-50/40'
                  }`}
                >
                  <div className="no-print flex items-center justify-center gap-1 text-[9px] font-semibold text-slate-400 mb-0.5">
                    <Move className="w-2.5 h-2.5" />
                    <span>{isBn ? 'ড্র্যাগ করুন' : 'Drag'}</span>
                  </div>
                  <img
                    src={businessProfile.signaturePngDataUrl}
                    alt={isBn ? 'অনুমোদিত স্বাক্ষর' : 'Authorized Signature'}
                    data-testid="invoice-preview-signature-img"
                    draggable={false}
                    style={{
                      maxWidth: `${sigDims.maxWidthPx}px`,
                      maxHeight: `${sigDims.maxHeightPx}px`,
                    }}
                    className="object-contain pointer-events-none mx-auto"
                  />
                  <div className="mt-1 pt-1 border-t border-slate-400 text-[10px] font-semibold text-slate-700 text-center whitespace-nowrap">
                    {isBn ? 'অনুমোদিত স্বাক্ষর' : 'Authorized Signature'}
                  </div>
                </div>
              )}

              {/* Same-Row Counterparty Signature & Authorized Signature + Footer */}
              <div className="mt-10 space-y-6">
                <div
                  data-testid="invoice-signature-row"
                  className="flex justify-between items-end gap-6"
                >
                  <div
                    data-testid="invoice-counterparty-signature"
                    className="w-44 text-center shrink-0"
                  >
                    <div className="h-14" />
                    <div className="pt-1 border-t border-slate-400 text-[10px] font-semibold text-slate-700 whitespace-nowrap">
                      {isBn
                        ? isSale
                          ? 'ক্রেতার স্বাক্ষর'
                          : 'সরবরাহকারীর স্বাক্ষর'
                        : isSale
                        ? 'Customer Signature'
                        : 'Supplier Signature'}
                    </div>
                  </div>

                  {businessProfile.signaturePngDataUrl && isDockedSig ? (
                    <div
                      data-testid="invoice-signature-draggable"
                      onPointerDown={handleSigPointerDown}
                      onPointerMove={handleSigPointerMove}
                      onPointerUp={handleSigPointerEnd}
                      onPointerCancel={handleSigPointerEnd}
                      title={
                        isBn
                          ? 'স্বাক্ষরের অবস্থান পরিবর্তন করতে ড্র্যাগ করুন'
                          : 'Drag to reposition signature on invoice & PDF'
                      }
                      className={`w-44 text-center shrink-0 rounded-lg px-1.5 pt-1 touch-none select-none cursor-grab active:cursor-grabbing transition-shadow ${
                        isDraggingSig
                          ? 'ring-2 ring-[#0D6E30] bg-emerald-50/40 shadow-md'
                          : 'hover:ring-1 hover:ring-slate-300 hover:bg-slate-50/40'
                      }`}
                    >
                      <div className="h-14 flex flex-col items-center justify-end pb-1 relative">
                        <div className="no-print absolute top-0 right-0 flex items-center gap-0.5 text-[9px] font-semibold text-slate-400">
                          <Move className="w-2.5 h-2.5" />
                          <span>{isBn ? 'ড্র্যাগ' : 'Drag'}</span>
                        </div>
                        <img
                          src={businessProfile.signaturePngDataUrl}
                          alt={isBn ? 'অনুমোদিত স্বাক্ষর' : 'Authorized Signature'}
                          data-testid="invoice-preview-signature-img"
                          draggable={false}
                          style={{
                            maxWidth: `${sigDims.maxWidthPx}px`,
                            maxHeight: `${Math.min(52, sigDims.maxHeightPx)}px`,
                          }}
                          className="object-contain pointer-events-none mx-auto"
                        />
                      </div>
                      <div
                        data-testid="invoice-authorized-signature"
                        className="pt-1 border-t border-slate-400 text-[10px] font-semibold text-slate-700 whitespace-nowrap"
                      >
                        {isBn ? 'অনুমোদিত স্বাক্ষর' : 'Authorized Signature'}
                      </div>
                    </div>
                  ) : (
                    <div
                      data-testid="invoice-authorized-signature"
                      className={`w-44 text-center shrink-0 ${
                        businessProfile.signaturePngDataUrl && !isDockedSig ? 'opacity-0 pointer-events-none' : ''
                      }`}
                    >
                      <div className="h-14" />
                      <div className="pt-1 border-t border-slate-400 text-[10px] font-semibold text-slate-700 whitespace-nowrap">
                        {isBn ? 'অনুমোদিত স্বাক্ষর' : 'Authorized Signature'}
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200 flex justify-between items-center text-[11px] text-slate-500">
                  <div>
                    {isBn ? 'কম্পিউটার জেনারেটেড ইনভয়েস' : 'Generated with Accounts EZ'}
                  </div>
                  <div className="tabular-nums">
                    {isBn ? 'পৃষ্ঠা ১ / ১' : 'Page 1 of 1'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </DismissibleOverlay>
  );
};

