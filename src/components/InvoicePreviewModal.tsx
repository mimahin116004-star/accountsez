import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Edit2,
  FileDown,
  Image as ImageIcon,
  Plus,
  Printer,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  BusinessProfile,
  ExtraSignatureBlank,
  Language,
  PartyAddressType,
  PaymentAllocation,
  PdfPlacedImage,
} from '../types/ledger';
import { emptyPaymentAllocation, round2, sumPaymentAllocation } from '../utils/accounting';
import { toAsciiDigits, toBanglaDigits } from '../utils/banglaInput';
import {
  resolveBusinessEntityInfo,
  resolveLocalizedRecordField,
} from '../utils/bilingualEngine';
import { formatDateDDMMYYYY } from '../utils/dateDhaka';
import { formatBDT, formatNumber, getAccountDisplayName } from '../utils/i18n';
import {
  clampAttachmentScale,
  clampImageScale,
  clampPdfZoom,
  DEFAULT_ATTACHMENT_SCALE,
  DEFAULT_IMAGE_SCALE,
  DEFAULT_PDF_ZOOM,
  getScaledLogoDimensions,
  getSignatureRowLayout,
  MAX_IMAGE_SCALE,
  MAX_PDF_ZOOM,
  MIN_IMAGE_SCALE,
  MIN_PDF_ZOOM,
  PDF_ZOOM_STEP,
  processImageUpload,
  validateImageFileForUpload,
} from '../utils/imageAssets';
import type { ConsolidatedInvoice } from '../utils/invoice';
import {
  A4_SHEET_HEIGHT_PX,
  A4_SHEET_WIDTH_PX,
  computeDefaultNewImagePosition,
  computeRequiredA4PageCount,
  getPdfImageBoxDimensions,
  MAX_PDF_PLACED_IMAGES,
  normalizePdfImagesWithLegacyFallback,
  sanitizePdfPlacedImages,
} from '../utils/pdfPageLayout';
import { resolvePdfThemePalette } from '../utils/themeStudio';
import { getFontStyleStack, normalizeFontStyle } from '../utils/typography';
import { getUnitDisplayLabel } from '../utils/units';
import { AccountsEZPdfWordmark, renderTextWithAccountsEZWordmark } from './AccountsEZBrand';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { DismissibleOverlay } from './DismissibleOverlay';
import { ImageCropModal } from './ImageCropModal';
import { PdfFloatingImageOverlay } from './PdfFloatingImageOverlay';

export interface InlineInvoiceItemPatch {
  transactionId: string;
  productId: string;
  productName: string;
  productUnit: string;
  quantity: number;
  totalPrice: number;
}

export interface InlineInvoiceEditPayload {
  date?: string;
  party?: {
    name: string;
    entityName?: string;
    phone?: string;
    email?: string;
    address?: string;
    addressType?: PartyAddressType;
  };
  items?: InlineInvoiceItemPatch[];
  payments?: {
    allocation: PaymentAllocation;
    expectedDate?: string;
  };
}

type EditSection =
  | 'business'
  | 'meta'
  | 'party'
  | 'items'
  | 'payments'
  | 'customNote'
  | 'counterpartySig'
  | 'authorizedSig'
  | 'extraSig'
  | 'footer'
  | null;

interface Props {
  invoice: ConsolidatedInvoice;
  invoiceNumber: string;
  revisionCount: number;
  businessProfile: BusinessProfile;
  lang: Language;
  downloading?: boolean;
  onEditOrder: (invoice: ConsolidatedInvoice) => void;
  onDownloadPdf: (options?: {
    logoScale: number;
    signatureScale: number;
  }) => void;
  onChangeLogoScale?: (scale: number) => void;
  onChangeSignatureScale?: (scale: number) => void;
  onUploadSignaturePng?: (dataUrl: string) => void;
  onUpdateBusinessProfile?: (patch: Partial<BusinessProfile>) => void;
  onUpdateInvoiceNumber?: (groupKey: string, nextInvoiceNumber: string) => void;
  onUpdateInvoiceNote?: (groupKey: string, customNote: string) => void;
  onUpdateInvoiceImage?: (
    groupKey: string,
    customImageDataUrl: string | undefined,
    customImageScale?: number
  ) => void;
  onUpdateInvoiceImageScale?: (groupKey: string, customImageScale: number) => void;
  onUpdateInvoiceImages?: (groupKey: string, images: PdfPlacedImage[]) => void;
  onSaveInlineInvoiceEdit?: (
    payload: InlineInvoiceEditPayload
  ) => { ok: boolean; error?: string };
  onClose: () => void;
}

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
  onChangeLogoScale,
  onChangeSignatureScale,
  onUploadSignaturePng,
  onUpdateBusinessProfile,
  onUpdateInvoiceNumber,
  onUpdateInvoiceNote,
  onUpdateInvoiceImage,
  onUpdateInvoiceImageScale,
  onUpdateInvoiceImages,
  onSaveInlineInvoiceEdit,
  onClose,
}) => {
  const isBn = lang === 'bn';
  const isSale = invoice.kind === 'sale';
  const isRevised = revisionCount > 0;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const flowCreditRef = useRef<HTMLDivElement | null>(null);
  const flowTopRef = useRef<HTMLDivElement | null>(null);
  const flowBottomRef = useRef<HTMLDivElement | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(DEFAULT_PDF_ZOOM);

  const [fitScale, setFitScale] = useState(1);
  const [zoomFactor, setZoomFactor] = useState(DEFAULT_PDF_ZOOM);
  const [naturalFlowHeight, setNaturalFlowHeight] = useState(860);
  const [logoScale, setLogoScale] = useState<number>(() =>
    clampImageScale(businessProfile.logoScale)
  );
  const [signatureScale, setSignatureScale] = useState<number>(() =>
    clampImageScale(businessProfile.signatureScale)
  );
  const [uploadErr, setUploadErr] = useState('');
  const [inlineErr, setInlineErr] = useState('');
  const [activeEdit, setActiveEdit] = useState<EditSection>(null);
  const [showActionsSegment, setShowActionsSegment] = useState(false);
  const [showMediaSegment, setShowMediaSegment] = useState(false);

  // Draft states for inline editing any PDF component
  const [bizDraft, setBizDraft] = useState({
    name: '',
    address: '',
    phone: '',
    email: '',
  });
  const [metaDraft, setMetaDraft] = useState({
    invoiceNumber: '',
    date: '',
  });
  const [partyDraft, setPartyDraft] = useState({
    name: '',
    entityName: '',
    phone: '',
    email: '',
    address: '',
    addressType: 'entity' as PartyAddressType,
  });
  const [itemsDraft, setItemsDraft] = useState<
    Array<{
      transactionId: string;
      productId: string;
      productName: string;
      productUnit: string;
      quantity: string;
      totalPrice: string;
    }>
  >([]);
  const [payDraft, setPayDraft] = useState<{
    cash: string;
    bank: string;
    bkash: string;
    otherMfs: Record<string, string>;
    credit: string;
    expectedDate: string;
  }>({
    cash: '0',
    bank: '0',
    bkash: '0',
    otherMfs: {},
    credit: '0',
    expectedDate: '',
  });
  const [sigCaptionDraft, setSigCaptionDraft] = useState('');
  const [editingExtraSigId, setEditingExtraSigId] = useState<string | null>(null);
  const [footerDraft, setFooterDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [confirmRemoveAsset, setConfirmRemoveAsset] = useState<
    | 'logo'
    | 'signature'
    | { kind: 'placedImage'; id: string }
    | { kind: 'extraSig'; id: string; label: string }
    | null
  >(null);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [liveImagesOverride, setLiveImagesOverride] = useState<PdfPlacedImage[] | null>(null);
  const [cropPrompt, setCropPrompt] = useState<{
    mode: 'add' | 'replace' | 'recrop';
    targetId?: string;
    source: File | string;
  } | null>(null);

  const placedImages = normalizePdfImagesWithLegacyFallback(
    invoice.customImages,
    invoice.customImageDataUrl,
    invoice.customImageScale
  );
  const effectivePlacedImages = liveImagesOverride ?? placedImages;
  const pageCount = computeRequiredA4PageCount(naturalFlowHeight, effectivePlacedImages);
  const sheetHeight = pageCount * A4_SHEET_HEIGHT_PX;
  const canEditImages = Boolean(onUpdateInvoiceImages || onUpdateInvoiceImage);

  const commitPlacedImages = (nextImages: PdfPlacedImage[]) => {
    const clean = sanitizePdfPlacedImages(nextImages);
    if (onUpdateInvoiceImages) {
      onUpdateInvoiceImages(invoice.groupKey, clean);
      return;
    }
    if (clean.length === 0) {
      onUpdateInvoiceImage?.(invoice.groupKey, undefined);
    } else {
      onUpdateInvoiceImage?.(invoice.groupKey, clean[0].dataUrl, clean[0].scale);
    }
  };

  useEffect(() => {
    setLogoScale(clampImageScale(businessProfile.logoScale));
  }, [businessProfile.logoScale]);

  useEffect(() => {
    setSignatureScale(clampImageScale(businessProfile.signatureScale));
  }, [businessProfile.signatureScale]);

  useEffect(() => {
    const updateMetrics = () => {
      const vp = viewportRef.current;
      if (vp) {
        const cs = window.getComputedStyle(vp);
        const padX =
          parseFloat(cs.paddingLeft || '0') + parseFloat(cs.paddingRight || '0');
        const availWidth = Math.max(240, vp.clientWidth - padX - 4);
        const nextScale = Math.min(1, Math.max(0.28, availWidth / A4_SHEET_WIDTH_PX));
        setFitScale(nextScale);
      }
      const creditH = flowCreditRef.current?.offsetHeight || 0;
      const topH = flowTopRef.current?.offsetHeight || 0;
      const bottomH = flowBottomRef.current?.offsetHeight || 0;
      if (topH > 0 || bottomH > 0) {
        // Measure only unconstrained flow parts + vertical sheet padding (pt-9 pb-10 = 76px + margins)
        setNaturalFlowHeight(Math.max(400, creditH + topH + bottomH + 92));
      }
    };

    updateMetrics();
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => updateMetrics())
        : null;
    if (ro && viewportRef.current) ro.observe(viewportRef.current);
    if (ro && flowTopRef.current) ro.observe(flowTopRef.current);
    if (ro && flowBottomRef.current) ro.observe(flowBottomRef.current);
    window.addEventListener('resize', updateMetrics);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateMetrics);
    };
  }, [
    invoice,
    lang,
    logoScale,
    signatureScale,
    businessProfile.logoPngDataUrl,
    businessProfile.extraSignatureBlanks?.length,
    activeEdit,
  ]);

  // Scoped PDF-only wheel & two-finger pinch zoom inside viewportRef
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;

    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      setZoomFactor((prev) => clampPdfZoom(prev + delta));
    };

    const getTouchDist = (touches: TouchList) => {
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;
      return Math.hypot(dx, dy);
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchStartDistRef.current = getTouchDist(e.touches);
        pinchStartZoomRef.current = zoomFactor;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartDistRef.current) {
        e.preventDefault();
        const curDist = getTouchDist(e.touches);
        if (curDist > 0) {
          const ratio = curDist / pinchStartDistRef.current;
          setZoomFactor(clampPdfZoom(pinchStartZoomRef.current * ratio));
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStartDistRef.current = null;
      }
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
  }, [zoomFactor]);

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
    setSelectedImageId(null);
    setActiveEdit(null);
    document.body.classList.add('aez-printing-invoice');
    window.print();
    window.setTimeout(() => {
      document.body.classList.remove('aez-printing-invoice');
    }, 800);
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

  const handleQuickLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUpdateBusinessProfile) return;
    setUploadErr('');
    const res = await processImageUpload(file, { maxWidth: 420, maxHeight: 180 });
    if (!res.ok) {
      setUploadErr(isBn ? res.errorBn : res.errorEn);
      return;
    }
    onUpdateBusinessProfile({ logoPngDataUrl: res.dataUrl });
  };

  const openCropForNewImageFile = (file: File) => {
    if (!canEditImages) return;
    setUploadErr('');
    if (placedImages.length >= MAX_PDF_PLACED_IMAGES) {
      setUploadErr(
        isBn
          ? `একটি পিডিএফে সর্বোচ্চ ${formatNumber(MAX_PDF_PLACED_IMAGES, lang)}টি ছবি যোগ করা যায়।`
          : `You can add up to ${MAX_PDF_PLACED_IMAGES} images on a single PDF.`
      );
      return;
    }
    const validation = validateImageFileForUpload(file);
    if (!validation.ok) {
      setUploadErr(isBn ? validation.errorBn : validation.errorEn);
      return;
    }
    setCropPrompt({ mode: 'add', source: file });
  };

  const openCropToReplaceImageFile = (targetId: string, file: File) => {
    if (!canEditImages) return;
    setUploadErr('');
    const validation = validateImageFileForUpload(file);
    if (!validation.ok) {
      setUploadErr(isBn ? validation.errorBn : validation.errorEn);
      return;
    }
    setCropPrompt({ mode: 'replace', targetId, source: file });
  };

  const handleCustomImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    openCropForNewImageFile(file);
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

  const extraSignatureBlanks: ExtraSignatureBlank[] =
    businessProfile.extraSignatureBlanks || [];
  const activeFontFamily = getFontStyleStack(normalizeFontStyle(businessProfile.fontStyle));

  const effectiveScale = Math.round(fitScale * zoomFactor * 1000) / 1000;
  const logoDims = getScaledLogoDimensions(logoScale);
  const unifiedSigDims = getSignatureRowLayout(
    signatureScale,
    2 + extraSignatureBlanks.length
  );

  const handleAddSignatureBlank = () => {
    if (!onUpdateBusinessProfile || extraSignatureBlanks.length >= 3) return;
    const nextIdx = extraSignatureBlanks.length + 1;
    const newBlank: ExtraSignatureBlank = {
      id: `sig-${Date.now().toString(36)}-${nextIdx}`,
      label: `Checked / Witness ${nextIdx}`,
      labelBn: `যাচাইকারীর স্বাক্ষর ${toBanglaDigits(String(nextIdx))}`,
    };
    onUpdateBusinessProfile({
      extraSignatureBlanks: [...extraSignatureBlanks, newBlank],
    });
  };

  const saveExtraSigLabelEdit = (blankId: string) => {
    if (!onUpdateBusinessProfile) {
      setActiveEdit(null);
      setEditingExtraSigId(null);
      return;
    }
    const trimmed = sigCaptionDraft.trim();
    const updated = extraSignatureBlanks.map((slot) => {
      if (slot.id !== blankId) return slot;
      if (isBn) {
        return {
          ...slot,
          labelBn: trimmed || undefined,
          label: slot.label || trimmed || 'Witness Signature',
        };
      }
      return {
        ...slot,
        label: trimmed || slot.label || 'Witness Signature',
      };
    });
    onUpdateBusinessProfile({ extraSignatureBlanks: updated });
    setActiveEdit(null);
    setEditingExtraSigId(null);
  };

  const pdfPalette = resolvePdfThemePalette(businessProfile);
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
  const displayInvoiceNumber = isBn ? toBanglaDigits(invoiceNumber) : toAsciiDigits(invoiceNumber);
  const displayBusinessPhone = businessPhone
    ? isBn
      ? toBanglaDigits(businessPhone)
      : toAsciiDigits(businessPhone)
    : '';
  const displayPartyPhone = invoice.partyPhone
    ? isBn
      ? toBanglaDigits(invoice.partyPhone)
      : toAsciiDigits(invoice.partyPhone)
    : '';

  const defaultCounterpartyLabel = isBn
    ? isSale
      ? 'ক্রেতার স্বাক্ষর'
      : 'সরবরাহকারীর স্বাক্ষর'
    : isSale
    ? 'Customer Signature'
    : 'Supplier Signature';
  const counterpartySigLabel =
    (isBn
      ? businessProfile.counterpartySignatureLabelBn
      : businessProfile.counterpartySignatureLabel)?.trim() || defaultCounterpartyLabel;

  const defaultAuthorizedLabel = isBn ? 'অনুমোদিত স্বাক্ষর' : 'Authorized Signature';
  const authorizedSigLabel =
    (isBn
      ? businessProfile.authorizedSignatureLabelBn
      : businessProfile.authorizedSignatureLabel)?.trim() || defaultAuthorizedLabel;

  const defaultFooterNote = isBn ? 'কম্পিউটার জেনারেটেড ইনভয়েস' : 'Generated with Accounts EZ';
  const footerNoteText =
    (isBn ? businessProfile.invoiceFooterNoteBn : businessProfile.invoiceFooterNote)?.trim() ||
    defaultFooterNote;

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
  const enabledOtherMfs = mfsAccounts.filter((m) => m.enabled && m.id !== 'bkash');
  const otherMfsIds = enabledOtherMfs.map((m) => m.id);
  const paymentRows: Array<{
    label: string;
    value: string;
    tone?: 'green' | 'amber' | 'strong';
  }> = [];

  const isFactoryPurchase = !isSale && invoice.supplySourceType === 'factory';
  const unallocatedFactoryAmount = isFactoryPurchase
    ? round2(Math.max(0, invoice.grandTotal - round2(ps.immediateTotal + ps.credit)))
    : 0;
  const isFactoryNoPayableInvoice = isFactoryPurchase && unallocatedFactoryAmount > 0.01;

  if (isFactoryNoPayableInvoice && ps.immediateTotal <= 0.005 && ps.credit <= 0.005) {
    paymentRows.push({
      label: isBn ? 'পেমেন্ট ও বকেয়া' : 'Payment / Payable',
      value: isBn ? 'ঐচ্ছিক (রেকর্ড করা হয়নি)' : 'Optional (Not Recorded)',
    });
    paymentRows.push({
      label: isBn ? 'বকেয়া দেনা' : 'Accounts Payable',
      value: formatBDT(0, lang),
    });
  } else {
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
    if (isFactoryNoPayableInvoice) {
      paymentRows.push({
        label: isBn ? 'বকেয়াবিহীন কারখানা সরবরাহ' : 'Factory Supply (No Payable)',
        value: formatBDT(unallocatedFactoryAmount, lang),
      });
    }
    if (ps.credit > 0 && ps.expectedDates.length > 0) {
      paymentRows.push({
        label: isBn ? 'পরিশোধের সম্ভাব্য তারিখ' : 'Expected Date to Pay',
        value: ps.expectedDates.map((d) => formatDateDDMMYYYY(d, lang)).join(', '),
        tone: 'strong',
      });
    }
  }

  // Inline section launchers
  const openSectionEditor = (section: EditSection) => {
    setInlineErr('');
    if (section === 'business') {
      setBizDraft({
        name: businessName,
        address: businessAddress || '',
        phone: businessPhone || '',
        email: businessEmail || '',
      });
    } else if (section === 'meta') {
      setMetaDraft({
        invoiceNumber,
        date: invoice.date,
      });
    } else if (section === 'party') {
      setPartyDraft({
        name: displayPartyName,
        entityName: displayPartyEntity,
        phone: invoice.partyPhone || '',
        email: invoice.partyEmail || '',
        address: displayPartyAddress,
        addressType: invoice.partyAddressType || 'entity',
      });
    } else if (section === 'items') {
      setItemsDraft(
        invoice.items.map((item) => ({
          transactionId: item.transactionId,
          productId: item.productId,
          productName:
            item.productName === 'Item'
              ? isBn
                ? 'পণ্য'
                : 'Item'
              : resolveLocalizedRecordField(
                  item.productName,
                  item.productNameBn,
                  lang,
                  'product'
                ),
          productUnit: item.unit,
          quantity: String(item.quantity),
          totalPrice: String(item.totalPrice),
        }))
      );
    } else if (section === 'payments') {
      const mfsStr: Record<string, string> = {};
      for (const m of enabledOtherMfs) {
        mfsStr[m.id] = String(ps.otherMfs[m.id] || 0);
      }
      setPayDraft({
        cash: String(ps.cash || 0),
        bank: String(ps.bank || 0),
        bkash: String(ps.bkash || 0),
        otherMfs: mfsStr,
        credit: String(ps.credit || 0),
        expectedDate: ps.expectedDates[0] || '',
      });
    } else if (section === 'customNote') {
      setNoteDraft(invoice.customNote || '');
    } else if (section === 'counterpartySig') {
      setSigCaptionDraft(counterpartySigLabel);
    } else if (section === 'authorizedSig') {
      setSigCaptionDraft(authorizedSigLabel);
    } else if (section === 'footer') {
      setFooterDraft(footerNoteText);
    }
    setActiveEdit(section);
  };

  const saveBusinessEdit = () => {
    if (!onUpdateBusinessProfile) {
      setActiveEdit(null);
      return;
    }
    const cleanName = bizDraft.name.trim();
    if (!cleanName) {
      setInlineErr(isBn ? 'প্রতিষ্ঠানের নাম খালি রাখা যাবে না।' : 'Business name cannot be empty.');
      return;
    }
    const patch: Partial<BusinessProfile> = {
      phone: bizDraft.phone.trim(),
      email: bizDraft.email.trim() || undefined,
    };
    if (isBn) {
      patch.businessNameBn = cleanName;
      patch.addressBn = bizDraft.address.trim() || undefined;
    } else {
      patch.businessName = cleanName;
      patch.address = bizDraft.address.trim() || undefined;
    }
    onUpdateBusinessProfile(patch);
    setActiveEdit(null);
    setInlineErr('');
  };

  const saveMetaEdit = () => {
    const cleanNo = metaDraft.invoiceNumber.trim();
    if (!cleanNo) {
      setInlineErr(isBn ? 'ইনভয়েস নম্বর খালি রাখা যাবে না।' : 'Invoice number cannot be empty.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(metaDraft.date)) {
      setInlineErr(isBn ? 'সঠিক তারিখ নির্বাচন করুন।' : 'Please enter a valid date.');
      return;
    }
    if (cleanNo !== invoiceNumber) {
      onUpdateInvoiceNumber?.(invoice.groupKey, cleanNo);
    }
    if (metaDraft.date !== invoice.date && onSaveInlineInvoiceEdit) {
      const res = onSaveInlineInvoiceEdit({ date: metaDraft.date });
      if (!res.ok) {
        setInlineErr(res.error || (isBn ? 'সংরক্ষণ ব্যর্থ হয়েছে।' : 'Failed to update date.'));
        return;
      }
    }
    setActiveEdit(null);
    setInlineErr('');
  };

  const savePartyEdit = () => {
    if (!onSaveInlineInvoiceEdit) {
      setActiveEdit(null);
      return;
    }
    const cleanName = partyDraft.name.trim();
    if (!cleanName) {
      setInlineErr(
        isBn
          ? isSale
            ? 'ক্রেতার নাম দিন।'
            : 'সরবরাহকারীর নাম দিন।'
          : isSale
          ? 'Customer name is required.'
          : 'Supplier name is required.'
      );
      return;
    }
    const res = onSaveInlineInvoiceEdit({
      party: {
        name: cleanName,
        entityName: partyDraft.entityName.trim() || undefined,
        phone: partyDraft.phone.trim() || undefined,
        email: partyDraft.email.trim() || undefined,
        address: partyDraft.address.trim() || undefined,
        addressType: partyDraft.address.trim() ? partyDraft.addressType : undefined,
      },
    });
    if (!res.ok) {
      setInlineErr(res.error || (isBn ? 'সংরক্ষণ ব্যর্থ হয়েছে।' : 'Failed to save party details.'));
      return;
    }
    setActiveEdit(null);
    setInlineErr('');
  };

  const saveItemsEdit = () => {
    if (!onSaveInlineInvoiceEdit) {
      setActiveEdit(null);
      return;
    }
    const patches: InlineInvoiceItemPatch[] = [];
    for (const row of itemsDraft) {
      const qty = Number(row.quantity);
      const total = Number(row.totalPrice);
      const name = row.productName.trim();
      if (!name) {
        setInlineErr(isBn ? 'পণ্যের নাম লিখুন।' : 'Product name cannot be empty.');
        return;
      }
      if (!Number.isFinite(qty) || qty <= 0) {
        setInlineErr(isBn ? 'পরিমাণ ০-এর বেশি হতে হবে।' : 'Quantity must be greater than zero.');
        return;
      }
      if (!Number.isFinite(total) || total <= 0) {
        setInlineErr(isBn ? 'মোট মূল্য ০-এর বেশি হতে হবে।' : 'Total price must be greater than zero.');
        return;
      }
      patches.push({
        transactionId: row.transactionId,
        productId: row.productId,
        productName: name,
        productUnit: row.productUnit,
        quantity: round2(qty),
        totalPrice: round2(total),
      });
    }
    const res = onSaveInlineInvoiceEdit({ items: patches });
    if (!res.ok) {
      setInlineErr(res.error || (isBn ? 'সংরক্ষণ ব্যর্থ হয়েছে।' : 'Failed to update items.'));
      return;
    }
    setActiveEdit(null);
    setInlineErr('');
  };

  const payDraftNumeric = (() => {
    const alloc: PaymentAllocation = emptyPaymentAllocation(mfsAccounts);
    alloc.cash = Math.max(0, round2(Number(payDraft.cash) || 0));
    alloc.bank = Math.max(0, round2(Number(payDraft.bank) || 0));
    alloc.bkash = Math.max(0, round2(Number(payDraft.bkash) || 0));
    for (const m of enabledOtherMfs) {
      alloc.otherMfs[m.id] = Math.max(0, round2(Number(payDraft.otherMfs[m.id]) || 0));
    }
    const immediate = round2(
      alloc.cash +
        alloc.bank +
        alloc.bkash +
        Object.values(alloc.otherMfs).reduce((s, v) => s + v, 0)
    );
    alloc.credit = isFactoryPurchase
      ? Math.max(0, round2(Number(payDraft.credit) || 0))
      : Math.max(0, round2(invoice.grandTotal - immediate));
    return { alloc, immediate };
  })();

  const savePaymentsEdit = () => {
    if (!onSaveInlineInvoiceEdit) {
      setActiveEdit(null);
      return;
    }
    if (payDraftNumeric.immediate > invoice.grandTotal + 0.01) {
      setInlineErr(
        isBn
          ? 'তাৎক্ষণিক পেমেন্টের যোগফল সর্বমোট বিলের বেশি হতে পারবে না।'
          : 'Total paid channels cannot exceed the Grand Total.'
      );
      return;
    }
    const totalAlloc = sumPaymentAllocation(payDraftNumeric.alloc, otherMfsIds);
    if (isFactoryPurchase) {
      if (totalAlloc > invoice.grandTotal + 0.02) {
        setInlineErr(
          isBn
            ? 'পেমেন্ট ও বকেয়ার যোগফল সর্বমোট বিলের বেশি হতে পারবে না।'
            : 'Payment and payable cannot exceed the Grand Total.'
        );
        return;
      }
    } else if (Math.abs(totalAlloc - invoice.grandTotal) > 0.02) {
      setInlineErr(
        isBn ? 'পেমেন্ট বিভাজন সর্বমোট বিলের সমান হতে হবে।' : 'Payment allocation must match Grand Total.'
      );
      return;
    }
    const res = onSaveInlineInvoiceEdit({
      payments: {
        allocation: payDraftNumeric.alloc,
        expectedDate:
          payDraftNumeric.alloc.credit > 0 && payDraft.expectedDate
            ? payDraft.expectedDate
            : undefined,
      },
    });
    if (!res.ok) {
      setInlineErr(res.error || (isBn ? 'পেমেন্ট সংরক্ষণ ব্যর্থ হয়েছে।' : 'Failed to update payment.'));
      return;
    }
    setActiveEdit(null);
    setInlineErr('');
  };

  const saveSigCaptionEdit = (which: 'counterpartySig' | 'authorizedSig') => {
    if (!onUpdateBusinessProfile) {
      setActiveEdit(null);
      return;
    }
    const trimmed = sigCaptionDraft.trim();
    if (which === 'counterpartySig') {
      onUpdateBusinessProfile(
        isBn
          ? { counterpartySignatureLabelBn: trimmed || undefined }
          : { counterpartySignatureLabel: trimmed || undefined }
      );
    } else {
      onUpdateBusinessProfile(
        isBn
          ? { authorizedSignatureLabelBn: trimmed || undefined }
          : { authorizedSignatureLabel: trimmed || undefined }
      );
    }
    setActiveEdit(null);
  };

  const saveFooterEdit = () => {
    if (!onUpdateBusinessProfile) {
      setActiveEdit(null);
      return;
    }
    const trimmed = footerDraft.trim();
    onUpdateBusinessProfile(
      isBn
        ? { invoiceFooterNoteBn: trimmed || undefined }
        : { invoiceFooterNote: trimmed || undefined }
    );
    setActiveEdit(null);
  };

  const saveCustomNoteEdit = () => {
    onUpdateInvoiceNote?.(invoice.groupKey, noteDraft.trim());
    setActiveEdit(null);
  };

  const sectionInteractiveClass = (section: Exclude<EditSection, null>) =>
    activeEdit === section
      ? 'ring-2 ring-[var(--accent)] rounded-lg'
      : 'cursor-pointer rounded-lg transition-shadow hover:ring-2 hover:ring-[var(--accent)]/40';

  const inlineBar = (onSave: () => void, extraAction?: React.ReactNode) => (
    <div
      className="no-print mt-2 flex flex-wrap items-center justify-end gap-1.5"
      onClick={(e) => e.stopPropagation()}
    >
      {extraAction}
      <button
        type="button"
        onClick={() => {
          setActiveEdit(null);
          setInlineErr('');
        }}
        className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-600 cursor-pointer"
      >
        {isBn ? 'বাতিল' : 'Cancel'}
      </button>
      <button
        type="button"
        data-testid="invoice-inline-save-btn"
        onClick={onSave}
        className="px-2.5 py-1 rounded text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
        style={{ backgroundColor: pdfPalette.accent }}
      >
        <Check className="w-3 h-3" />
        <span>{isBn ? 'সংরক্ষণ' : 'Save'}</span>
      </button>
    </div>
  );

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
        {/* Modal Header + 2 Collapsible Toolbar Segment Toggles */}
        <div
          data-testid="invoice-preview-header"
          className="aez-invoice-toolbar px-4 sm:px-5 py-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-2 shrink-0"
        >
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

          <div className="w-full sm:w-auto flex flex-nowrap items-center justify-between sm:justify-end gap-1.5">
            <div className="flex flex-nowrap items-center gap-1.5 min-w-0">
              <button
                type="button"
                data-testid="invoice-segment-actions-toggle"
                aria-expanded={showActionsSegment}
                onClick={() => setShowActionsSegment((prev) => !prev)}
                className={`min-h-[32px] px-2 sm:px-2.5 rounded-lg border text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  showActionsSegment
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <span>{isBn ? 'জুম ও অ্যাকশন' : 'Zoom & Actions'}</span>
                {showActionsSegment ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                data-testid="invoice-segment-media-toggle"
                aria-expanded={showMediaSegment}
                onClick={() => setShowMediaSegment((prev) => !prev)}
                className={`min-h-[32px] px-2 sm:px-2.5 rounded-lg border text-[11px] sm:text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  showMediaSegment
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <span>{isBn ? 'সাইজ ও ছবি' : 'Sizes & Add Image'}</span>
                {showMediaSegment ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <button
              type="button"
              data-testid="invoice-preview-close-btn"
              onClick={onClose}
              aria-label={isBn ? 'প্রিভিউ বন্ধ করুন' : 'Close invoice preview'}
              className="min-w-[32px] min-h-[32px] sm:min-w-[34px] sm:min-h-[34px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Segment 1 (Collapsible): Zoom 100% through Edit, Signature, Print & Download PDF */}
        {showActionsSegment && (
          <div
            data-testid="invoice-preview-toolbar"
            className="aez-invoice-toolbar px-4 sm:px-5 py-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-2 shrink-0"
          >
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {/* PDF-Only Zoom Controls */}
              <div
                data-testid="pdf-zoom-controls"
                className="inline-flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 p-0.5"
              >
                <button
                  type="button"
                  data-testid="pdf-zoom-out"
                  onClick={() => setZoomFactor((z) => clampPdfZoom(z - PDF_ZOOM_STEP))}
                  disabled={zoomFactor <= MIN_PDF_ZOOM}
                  title={isBn ? 'পিডিএফ জুম আউট' : 'Zoom Out PDF'}
                  aria-label={isBn ? 'পিডিএফ জুম আউট' : 'Zoom Out PDF'}
                  className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded hover:bg-[var(--bg-surface)] text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="pdf-zoom-reset"
                  onClick={() => setZoomFactor(DEFAULT_PDF_ZOOM)}
                  title={isBn ? 'স্ক্রিনে ফিট করুন (১০০%)' : 'Reset PDF zoom to Fit (100%)'}
                  className="px-2 min-h-[30px] text-[11px] font-mono-num font-bold text-[var(--text-primary)] hover:bg-[var(--bg-surface)] rounded cursor-pointer"
                >
                  {formatNumber(Math.round(zoomFactor * 100), lang)}%
                </button>
                <button
                  type="button"
                  data-testid="pdf-zoom-in"
                  onClick={() => setZoomFactor((z) => clampPdfZoom(z + PDF_ZOOM_STEP))}
                  disabled={zoomFactor >= MAX_PDF_ZOOM}
                  title={isBn ? 'পিডিএফ জুম ইন' : 'Zoom In PDF'}
                  aria-label={isBn ? 'পিডিএফ জুম ইন' : 'Zoom In PDF'}
                  className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded hover:bg-[var(--bg-surface)] text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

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
                onClick={() => {
                  setSelectedImageId(null);
                  onDownloadPdf({
                    logoScale,
                    signatureScale,
                  });
                }}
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
            </div>
          </div>
        )}

        {/* Segment 2 (Collapsible): Logo Size, Signature Size, Signature Blank & Add Image */}
        {showMediaSegment && (
          <div
            data-testid="invoice-size-controls"
            className="aez-invoice-toolbar px-4 sm:px-5 py-2 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0"
          >
            <div className="flex flex-wrap items-center gap-4">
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

              <div className="flex items-center gap-2">
                <label
                  htmlFor="invoice-signature-size-slider"
                  className="font-semibold text-[var(--text-secondary)] whitespace-nowrap"
                >
                  {isBn ? 'উভয় স্বাক্ষরের আকার' : 'Both Signatures Size'}
                </label>
                <button
                  type="button"
                  data-testid="invoice-signature-size-dec"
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
                  data-testid="invoice-signature-size-inc"
                  onClick={() => commitSignatureScale(signatureScale + 10)}
                  aria-label={isBn ? 'স্বাক্ষর বড় করুন' : 'Increase signature size'}
                  className="w-6 h-6 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] font-bold cursor-pointer"
                >
                  +
                </button>
                <span
                  data-testid="invoice-signature-size-value"
                  className="font-mono-num font-semibold text-[var(--text-primary)] w-10"
                >
                  {formatNumber(signatureScale, lang)}%
                </span>
              </div>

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

              {onUpdateBusinessProfile && (
                <button
                  type="button"
                  data-testid="invoice-add-signature-blank-btn"
                  onClick={handleAddSignatureBlank}
                  disabled={extraSignatureBlanks.length >= 3}
                  title={
                    extraSignatureBlanks.length >= 3
                      ? isBn
                        ? 'সর্বোচ্চ ৩টি অতিরিক্ত স্বাক্ষর স্থান যোগ করা যায়'
                        : 'Maximum 3 extra signature blanks can fit on one row'
                      : isBn
                      ? 'একই লাইনে আরেকটি ফাঁকা স্বাক্ষর স্থান যোগ করুন'
                      : 'Add another blank signature slot on the same row'
                  }
                  className="px-2.5 py-1 rounded border border-[var(--accent-border)] bg-[var(--accent-soft)] hover:opacity-90 text-[11px] font-semibold text-[var(--accent-ink)] inline-flex items-center gap-1 disabled:opacity-45 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{isBn ? 'স্বাক্ষর স্থান' : 'Signature Blank'}</span>
                </button>
              )}

              {canEditImages && (
                <label
                  data-testid="invoice-toolbar-add-image-label"
                  title={
                    isBn
                      ? 'পিডিএফে এক বা একাধিক ছবি যোগ করুন এবং যেকোনো স্থানে টেনে বসান'
                      : 'Add one or more images and drag them anywhere on the PDF'
                  }
                  className="px-2.5 py-1 rounded border border-[var(--accent-border)] bg-[var(--accent-soft)] hover:opacity-90 text-[11px] font-semibold text-[var(--accent-ink)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <ImageIcon className="w-3 h-3" />
                  <span>
                    {isBn
                      ? placedImages.length > 0
                        ? `ছবি যোগ (${formatNumber(placedImages.length, lang)})`
                        : 'ছবি যোগ'
                      : placedImages.length > 0
                      ? `Add Image (${placedImages.length})`
                      : 'Add Image'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    data-testid="invoice-toolbar-add-image-input"
                    onChange={handleCustomImageUpload}
                    className="sr-only"
                  />
                </label>
              )}
            </div>

            <span className="text-[11px] text-[var(--text-muted)]">
              {isBn
                ? 'যেকোনো অংশে ক্লিক করে সম্পাদনা করুন · ছবি টেনে যেকোনো স্থানে বসান'
                : 'Click any section to edit · Drag images anywhere on PDF'}
            </span>
          </div>
        )}

        {(uploadErr || inlineErr) && (
          <div className="aez-invoice-toolbar px-5 py-2 bg-red-50 border-b border-red-200 text-xs font-medium text-red-800 shrink-0">
            {uploadErr || inlineErr}
          </div>
        )}

        {/* Scrollable Paper Viewport (Zooms ONLY the PDF Sheet inside the window) */}
        <div
          ref={viewportRef}
          data-testid="invoice-preview-viewport"
          style={{ touchAction: 'pan-x pan-y' }}
          className="flex-1 overflow-auto bg-slate-100/90 p-2 sm:p-6"
        >
          <div
            data-testid="invoice-preview-scale-box"
            className="aez-invoice-scale-box shrink-0 mx-auto"
            style={{
              width: `${Math.round(A4_SHEET_WIDTH_PX * effectiveScale)}px`,
              height: `${Math.round(sheetHeight * effectiveScale)}px`,
            }}
          >
            <div
              ref={sheetRef}
              data-testid="invoice-preview-sheet"
              data-page-count={pageCount}
              onClick={() => setSelectedImageId(null)}
              className="aez-invoice-print-sheet relative w-[794px] bg-white text-slate-900 border border-slate-200 shadow-lg px-11 pt-9 pb-10 select-text overflow-visible"
              style={{
                minHeight: `${sheetHeight}px`,
                fontFamily: activeFontFamily,
                transform: `scale(${effectiveScale})`,
                transformOrigin: 'top left',
              }}
            >
              {/* A4 Page Break Visual Guides (Screen-Only when overflowing to Page 2+) */}
              {pageCount > 1 &&
                Array.from({ length: pageCount - 1 }).map((_, idx) => {
                  const yBreak = (idx + 1) * A4_SHEET_HEIGHT_PX;
                  return (
                    <div
                      key={`a4-break-${idx + 1}`}
                      data-testid={`invoice-page-break-${idx + 2}`}
                      style={{ top: `${yBreak}px` }}
                      className="no-print pointer-events-none absolute left-0 right-0 z-10 border-t-2 border-dashed border-[var(--accent)]/60 flex justify-end pr-4"
                    >
                      <span className="-mt-3 px-2 py-0.5 rounded bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[10px] font-bold text-[var(--accent-ink)]">
                        {isBn
                          ? `পৃষ্ঠা ${formatNumber(idx + 2, lang)} শুরু`
                          : `Page ${idx + 2} Starts`}
                      </span>
                    </div>
                  );
                })}

              <div className="min-h-[1047px] flex flex-col justify-between">
                <div>
              {/* Top-Right Understated Brand Credit (Clickable -> edits footer/brand) */}
              <div
                ref={flowCreditRef}
                data-testid="invoice-top-right-credit"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedImageId(null);
                  openSectionEditor('footer');
                }}
                className="flex justify-end mb-3 cursor-pointer"
                title={isBn ? 'ফুটার নোট সম্পাদনা করতে ক্লিক করুন' : 'Click to edit invoice footer note'}
              >
                <div className="text-[11.5px] text-slate-500 font-medium tracking-tight inline-flex items-baseline gap-1.5">
                  <span>{isBn ? 'প্রস্তুতকারক' : 'Prepared by'}</span>
                  <AccountsEZPdfWordmark size="credit" />
                </div>
              </div>

              <div ref={flowTopRef}>
                {/* Business Header + Invoice Meta Row */}
                <div
                  className="flex flex-nowrap justify-between items-start gap-4 pb-4 border-b-2 mb-5"
                  style={{ borderColor: pdfPalette.accent }}
                >
                  {/* 1. Business Header (Clickable -> Inline Business Info + Logo) */}
                  <div
                    data-testid="invoice-section-business"
                    onClick={() => {
                      if (activeEdit !== 'business') openSectionEditor('business');
                    }}
                    title={isBn ? 'প্রতিষ্ঠানের তথ্য সম্পাদনা করতে ক্লিক করুন' : 'Click to edit business header'}
                    className={`flex items-start gap-3.5 max-w-[62%] p-1.5 -m-1.5 ${sectionInteractiveClass('business')}`}
                  >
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
                    {activeEdit === 'business' ? (
                      <div
                        className="min-w-[280px] space-y-1.5 text-xs"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          data-testid="invoice-inline-biz-name"
                          value={bizDraft.name}
                          onChange={(e) => setBizDraft((p) => ({ ...p, name: e.target.value }))}
                          placeholder={isBn ? 'প্রতিষ্ঠানের নাম' : 'Business Name'}
                          className="w-full px-2 py-1 rounded border border-slate-300 font-bold text-sm text-slate-900"
                        />
                        <input
                          type="text"
                          data-testid="invoice-inline-biz-address"
                          value={bizDraft.address}
                          onChange={(e) => setBizDraft((p) => ({ ...p, address: e.target.value }))}
                          placeholder={isBn ? 'ঠিকানা' : 'Address'}
                          className="w-full px-2 py-1 rounded border border-slate-300 text-xs text-slate-700"
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            data-testid="invoice-inline-biz-phone"
                            value={bizDraft.phone}
                            onChange={(e) => setBizDraft((p) => ({ ...p, phone: e.target.value }))}
                            placeholder={isBn ? 'মোবাইল' : 'Phone'}
                            className="w-full px-2 py-1 rounded border border-slate-300 text-xs text-slate-700"
                          />
                          <input
                            type="email"
                            data-testid="invoice-inline-biz-email"
                            value={bizDraft.email}
                            onChange={(e) => setBizDraft((p) => ({ ...p, email: e.target.value }))}
                            placeholder={isBn ? 'ইমেইল' : 'Email'}
                            className="w-full px-2 py-1 rounded border border-slate-300 text-xs text-slate-700"
                          />
                        </div>
                        {onUpdateBusinessProfile && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <label className="px-2 py-1 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer">
                              <Upload className="w-3 h-3" />
                              <span>
                                {businessProfile.logoPngDataUrl
                                  ? isBn
                                    ? 'লোগো বদলান'
                                    : 'Change Logo'
                                  : isBn
                                  ? 'লোগো আপলোড'
                                  : 'Upload Logo'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleQuickLogoUpload}
                                className="sr-only"
                              />
                            </label>
                            {businessProfile.logoPngDataUrl && (
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveAsset('logo')}
                                className="px-2 py-1 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] font-semibold text-red-700 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{isBn ? 'লোগো সরান' : 'Remove Logo'}</span>
                              </button>
                            )}
                          </div>
                        )}
                        {inlineBar(saveBusinessEdit)}
                      </div>
                    ) : (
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
                    )}
                  </div>

                  {/* 2. Top-Right Document Badge + Invoice No & Date (Clickable -> Inline Meta) */}
                  <div
                    data-testid="invoice-section-meta"
                    onClick={() => {
                      if (activeEdit !== 'meta') openSectionEditor('meta');
                    }}
                    title={isBn ? 'ইনভয়েস নম্বর ও তারিখ সম্পাদনা করতে ক্লিক করুন' : 'Click to edit invoice number & date'}
                    className={`text-right shrink-0 ml-auto p-1.5 -m-1.5 ${sectionInteractiveClass('meta')}`}
                  >
                    <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                      {isRevised && (
                        <span
                          data-testid="invoice-revised-badge"
                          className="inline-block px-2 py-1 rounded bg-amber-50 border border-amber-300 text-amber-800 text-[11px] font-bold uppercase tracking-wide"
                        >
                          {isBn ? 'সংশোধিত' : 'Revised'}
                        </span>
                      )}
                      <span
                        className="inline-block px-3 py-1 rounded border text-xs font-extrabold tracking-wider"
                        style={{
                          backgroundColor: pdfPalette.accentSoft,
                          borderColor: pdfPalette.accentBorder,
                          color: pdfPalette.accentInk,
                        }}
                      >
                        {docTitle}
                      </span>
                    </div>
                    {activeEdit === 'meta' ? (
                      <div
                        className="mt-2 space-y-1.5 text-left bg-white p-2 rounded border border-slate-200 shadow-sm w-48 ml-auto"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500">
                            {isBn ? 'ইনভয়েস নং' : 'Invoice No'}
                          </label>
                          <input
                            type="text"
                            data-testid="invoice-inline-number"
                            value={metaDraft.invoiceNumber}
                            onChange={(e) =>
                              setMetaDraft((p) => ({ ...p, invoiceNumber: e.target.value }))
                            }
                            className="w-full px-2 py-1 rounded border border-slate-300 text-xs font-bold tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500">
                            {isBn ? 'তারিখ' : 'Date'}
                          </label>
                          <input
                            type="date"
                            data-testid="invoice-inline-date"
                            value={metaDraft.date}
                            onChange={(e) =>
                              setMetaDraft((p) => ({ ...p, date: e.target.value }))
                            }
                            className="w-full px-2 py-1 rounded border border-slate-300 text-xs tabular-nums"
                          />
                        </div>
                        {inlineBar(saveMetaEdit)}
                      </div>
                    ) : (
                      <>
                        <div className="mt-2 text-sm font-bold text-slate-900 tabular-nums">
                          {displayInvoiceNumber}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-600 tabular-nums">
                          {isBn ? 'তারিখ:' : 'Date:'} {formattedDate}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Party + Invoice Info Cards */}
                <div className="grid grid-cols-12 gap-3.5 mb-5">
                  {/* 3. Party Details Card (Clickable -> Inline Party Edit) */}
                  <div
                    data-testid="invoice-section-party"
                    onClick={() => {
                      if (activeEdit !== 'party') openSectionEditor('party');
                    }}
                    title={isBn ? 'ক্রেতা/সরবরাহকারীর তথ্য সম্পাদনা করতে ক্লিক করুন' : 'Click to edit party details'}
                    className={`col-span-7 border rounded-lg p-3.5 ${sectionInteractiveClass('party')}`}
                    style={{
                      backgroundColor: pdfPalette.subtleBg,
                      borderColor: pdfPalette.border,
                    }}
                  >
                    <div
                      className="text-[10px] font-bold tracking-wider uppercase mb-1.5"
                      style={{ color: pdfPalette.accentInk }}
                    >
                      {partyRoleTitle}
                    </div>
                    {activeEdit === 'party' ? (
                      <div
                        className="space-y-1.5 text-xs bg-white p-2 rounded border border-slate-200"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          data-testid="invoice-inline-party-name"
                          value={partyDraft.name}
                          onChange={(e) =>
                            setPartyDraft((p) => ({ ...p, name: e.target.value }))
                          }
                          placeholder={partyNameLabel}
                          className="w-full px-2 py-1 rounded border border-slate-300 font-semibold text-xs"
                        />
                        <input
                          type="text"
                          data-testid="invoice-inline-party-entity"
                          value={partyDraft.entityName}
                          onChange={(e) =>
                            setPartyDraft((p) => ({ ...p, entityName: e.target.value }))
                          }
                          placeholder={isBn ? 'প্রতিষ্ঠানের নাম' : 'Entity / Business'}
                          className="w-full px-2 py-1 rounded border border-slate-300 text-xs"
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            data-testid="invoice-inline-party-phone"
                            value={partyDraft.phone}
                            onChange={(e) =>
                              setPartyDraft((p) => ({ ...p, phone: e.target.value }))
                            }
                            placeholder={isBn ? 'মোবাইল' : 'Phone'}
                            className="w-full px-2 py-1 rounded border border-slate-300 text-xs"
                          />
                          <input
                            type="email"
                            data-testid="invoice-inline-party-email"
                            value={partyDraft.email}
                            onChange={(e) =>
                              setPartyDraft((p) => ({ ...p, email: e.target.value }))
                            }
                            placeholder={isBn ? 'ইমেইল' : 'Email'}
                            className="w-full px-2 py-1 rounded border border-slate-300 text-xs"
                          />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            data-testid="invoice-inline-party-address"
                            value={partyDraft.address}
                            onChange={(e) =>
                              setPartyDraft((p) => ({ ...p, address: e.target.value }))
                            }
                            placeholder={isBn ? 'ঠিকানা' : 'Address'}
                            className="flex-1 px-2 py-1 rounded border border-slate-300 text-xs"
                          />
                          <select
                            value={partyDraft.addressType}
                            onChange={(e) =>
                              setPartyDraft((p) => ({
                                ...p,
                                addressType: e.target.value as PartyAddressType,
                              }))
                            }
                            className="px-2 py-1 rounded border border-slate-300 text-xs bg-white"
                          >
                            <option value="entity">{isBn ? 'প্রতিষ্ঠান' : 'Entity'}</option>
                            <option value="home">{isBn ? 'বাসা' : 'Home'}</option>
                          </select>
                        </div>
                        {inlineBar(savePartyEdit)}
                      </div>
                    ) : (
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
                    )}
                  </div>

                  {/* 4. Invoice Details Card (Clickable -> Inline Meta Edit) */}
                  <div
                    data-testid="invoice-section-details"
                    onClick={() => openSectionEditor('meta')}
                    title={isBn ? 'ইনভয়েসের তথ্য সম্পাদনা করতে ক্লিক করুন' : 'Click to edit invoice details'}
                    className={`col-span-5 border rounded-lg p-3.5 ${sectionInteractiveClass('meta')}`}
                    style={{
                      backgroundColor: pdfPalette.subtleBg,
                      borderColor: pdfPalette.border,
                    }}
                  >
                    <div
                      className="text-[10px] font-bold tracking-wider uppercase mb-1.5"
                      style={{ color: pdfPalette.accentInk }}
                    >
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

                {/* 5. 5-Column Items Table (Clickable -> Inline Items Editor) */}
                <div
                  data-testid="invoice-section-items"
                  onClick={() => {
                    if (activeEdit !== 'items') openSectionEditor('items');
                  }}
                  title={isBn ? 'পণ্যের বিবরণ, পরিমাণ বা মূল্য সম্পাদনা করতে ক্লিক করুন' : 'Click to edit item names, quantities, or totals'}
                  className={sectionInteractiveClass('items')}
                >
                  <table
                    className="w-full border-collapse border text-xs"
                    style={{ borderColor: pdfPalette.border }}
                  >
                    <thead>
                      <tr
                        data-testid="invoice-preview-table-header"
                        className="text-white"
                        style={{
                          backgroundColor: pdfPalette.accent,
                          ...(pdfPalette.headerGradient
                            ? { backgroundImage: pdfPalette.headerGradient }
                            : {}),
                          color: '#FFFFFF',
                        }}
                      >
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
                      {activeEdit === 'items'
                        ? itemsDraft.map((row, idx) => {
                            const qtyNum = Math.max(0, Number(row.quantity) || 0);
                            const totNum = Math.max(0, Number(row.totalPrice) || 0);
                            const unitPrice = qtyNum > 0 ? totNum / qtyNum : 0;
                            const displayUnit = getUnitDisplayLabel(row.productUnit, lang);
                            return (
                              <tr
                                key={row.transactionId}
                                className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <td className="py-2 px-2 border-b border-slate-200 text-slate-600 text-center tabular-nums">
                                  {formatNumber(idx + 1, lang)}
                                </td>
                                <td className="py-1.5 px-2 border-b border-slate-200">
                                  {isSale ? (
                                    <div
                                      data-testid={`invoice-inline-item-name-locked-${idx}`}
                                      className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1 rounded bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700"
                                      title={
                                        isBn
                                          ? 'পণ্যের নাম পরিবর্তন করতে মজুদ পণ্য অংশে যান'
                                          : 'To rename this product, go to Inventory'
                                      }
                                    >
                                      <span>{row.productName}</span>
                                      <span className="text-[10px] font-normal text-slate-500">
                                        {isBn ? 'মজুদ পণ্যে পরিবর্তনযোগ্য' : 'Edit in Inventory'}
                                      </span>
                                    </div>
                                  ) : (
                                    <input
                                      type="text"
                                      data-testid={`invoice-inline-item-name-${idx}`}
                                      value={row.productName}
                                      onChange={(e) =>
                                        setItemsDraft((prev) =>
                                          prev.map((it, i) =>
                                            i === idx ? { ...it, productName: e.target.value } : it
                                          )
                                        )
                                      }
                                      className="w-full px-2 py-1 rounded border border-slate-300 text-xs font-semibold text-slate-900"
                                    />
                                  )}
                                </td>
                                <td className="py-1.5 px-2 border-b border-slate-200 text-right">
                                  <div className="inline-flex items-center justify-end gap-1">
                                    <input
                                      type="number"
                                      step="any"
                                      min="0.01"
                                      data-testid={`invoice-inline-item-qty-${idx}`}
                                      value={row.quantity}
                                      onChange={(e) =>
                                        setItemsDraft((prev) =>
                                          prev.map((it, i) =>
                                            i === idx ? { ...it, quantity: e.target.value } : it
                                          )
                                        )
                                      }
                                      className="w-20 px-2 py-1 rounded border border-slate-300 text-xs text-right tabular-nums"
                                    />
                                    {displayUnit && (
                                      <span className="text-[11px] text-slate-500">
                                        {displayUnit}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2 px-2 border-b border-slate-200 text-slate-600 text-right whitespace-nowrap tabular-nums">
                                  {formatBDT(unitPrice, lang)}
                                </td>
                                <td className="py-1.5 px-2 border-b border-slate-200 text-right">
                                  <input
                                    type="number"
                                    step="any"
                                    min="0.01"
                                    data-testid={`invoice-inline-item-total-${idx}`}
                                    value={row.totalPrice}
                                    onChange={(e) =>
                                      setItemsDraft((prev) =>
                                        prev.map((it, i) =>
                                          i === idx ? { ...it, totalPrice: e.target.value } : it
                                        )
                                      )
                                    }
                                    className="w-24 px-2 py-1 rounded border border-slate-300 text-xs text-right font-bold tabular-nums"
                                  />
                                </td>
                              </tr>
                            );
                          })
                        : invoice.items.map((item, idx) => {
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
                  {activeEdit === 'items' && (
                    <div className="p-2 bg-slate-50 border border-t-0 border-slate-200 rounded-b-lg">
                      {inlineBar(
                        saveItemsEdit,
                        <button
                          type="button"
                          onClick={() => onEditOrder(invoice)}
                          className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                        >
                          {isBn ? 'সম্পূর্ণ অর্ডার ফর্ম খুলুন' : 'Full Order Form'}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* 6 & 7. Payment Summary + Subtotal & Grand Total */}
                <div className="grid grid-cols-12 gap-4 items-start mt-5">
                  <div
                    data-testid="invoice-section-payments"
                    onClick={() => {
                      if (activeEdit !== 'payments') openSectionEditor('payments');
                    }}
                    title={isBn ? 'পেমেন্ট বিভাজন সম্পাদনা করতে ক্লিক করুন' : 'Click to edit payment summary'}
                    className={`col-span-7 border rounded-lg overflow-hidden bg-white ${sectionInteractiveClass('payments')}`}
                    style={{ borderColor: pdfPalette.border }}
                  >
                    <div
                      className="px-3 py-2 text-[10px] font-bold uppercase tracking-wider border-b"
                      style={{
                        color: pdfPalette.accentInk,
                        backgroundColor: pdfPalette.subtleBg,
                        borderColor: pdfPalette.border,
                      }}
                    >
                      {isBn ? 'পেমেন্ট সারসংক্ষেপ' : 'PAYMENT SUMMARY'}
                    </div>
                    {activeEdit === 'payments' ? (
                      <div
                        className="p-3 space-y-2 text-xs"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="grid grid-cols-2 gap-2">
                          <label className="space-y-0.5">
                            <span className="text-[10px] font-semibold text-slate-500">
                              {isBn ? `নগদ ${verb}` : `Cash ${verb}`}
                            </span>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              data-testid="invoice-inline-pay-cash"
                              value={payDraft.cash}
                              onChange={(e) =>
                                setPayDraft((p) => ({ ...p, cash: e.target.value }))
                              }
                              className="w-full px-2 py-1 rounded border border-slate-300 text-xs tabular-nums"
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[10px] font-semibold text-slate-500">
                              {isBn ? `ব্যাংক ${verb}` : `Bank ${verb}`}
                            </span>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              data-testid="invoice-inline-pay-bank"
                              value={payDraft.bank}
                              onChange={(e) =>
                                setPayDraft((p) => ({ ...p, bank: e.target.value }))
                              }
                              className="w-full px-2 py-1 rounded border border-slate-300 text-xs tabular-nums"
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[10px] font-semibold text-slate-500">
                              {isBn ? `বিকাশ ${verb}` : `bKash ${verb}`}
                            </span>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              data-testid="invoice-inline-pay-bkash"
                              value={payDraft.bkash}
                              onChange={(e) =>
                                setPayDraft((p) => ({ ...p, bkash: e.target.value }))
                              }
                              className="w-full px-2 py-1 rounded border border-slate-300 text-xs tabular-nums"
                            />
                          </label>
                          {enabledOtherMfs.map((m) => (
                            <label key={m.id} className="space-y-0.5">
                              <span className="text-[10px] font-semibold text-slate-500">
                                {getAccountDisplayName(m.id, mfsAccounts, lang)} {verb}
                              </span>
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={payDraft.otherMfs[m.id] || '0'}
                                onChange={(e) =>
                                  setPayDraft((p) => ({
                                    ...p,
                                    otherMfs: { ...p.otherMfs, [m.id]: e.target.value },
                                  }))
                                }
                                className="w-full px-2 py-1 rounded border border-slate-300 text-xs tabular-nums"
                              />
                            </label>
                          ))}
                        </div>
                        {isFactoryPurchase ? (
                          <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                            <span>
                              {isBn ? 'বকেয়া দেনা (ঐচ্ছিক)' : 'Accounts Payable (Optional)'}
                            </span>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              data-testid="invoice-inline-pay-credit"
                              value={payDraft.credit}
                              onChange={(e) =>
                                setPayDraft((p) => ({ ...p, credit: e.target.value }))
                              }
                              className="w-28 px-2 py-1 rounded border border-amber-300 bg-white text-right text-xs tabular-nums font-bold text-amber-950"
                            />
                          </div>
                        ) : (
                          <div className="flex items-center justify-between px-2 py-1.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                            <span>
                              {isBn
                                ? isSale
                                  ? 'বকেয়া পাওনা'
                                  : 'বকেয়া দেনা'
                                : isSale
                                ? 'Payments Due'
                                : 'Accounts Payable'}
                            </span>
                            <span className="tabular-nums">
                              {formatBDT(payDraftNumeric.alloc.credit, lang)}
                            </span>
                          </div>
                        )}
                        {payDraftNumeric.alloc.credit > 0 && (
                          <label className="block space-y-0.5">
                            <span className="text-[10px] font-semibold text-slate-500">
                              {isBn ? 'পরিশোধের সম্ভাব্য তারিখ' : 'Expected Date to Pay'}
                            </span>
                            <input
                              type="date"
                              value={payDraft.expectedDate}
                              onChange={(e) =>
                                setPayDraft((p) => ({ ...p, expectedDate: e.target.value }))
                              }
                              className="w-full px-2 py-1 rounded border border-slate-300 text-xs tabular-nums"
                            />
                          </label>
                        )}
                        {inlineBar(
                          savePaymentsEdit,
                          <>
                            {isFactoryPurchase && (
                              <button
                                type="button"
                                data-testid="invoice-inline-pay-none"
                                onClick={() =>
                                  setPayDraft({
                                    cash: '0',
                                    bank: '0',
                                    bkash: '0',
                                    otherMfs: Object.fromEntries(
                                      enabledOtherMfs.map((m) => [m.id, '0'])
                                    ),
                                    credit: '0',
                                    expectedDate: '',
                                  })
                                }
                                className="px-2 py-1 rounded border border-purple-300 bg-purple-50 text-[10px] font-semibold text-purple-800 cursor-pointer"
                              >
                                {isBn ? 'পেমেন্ট/বকেয়া নেই' : 'No Payment / Due'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setPayDraft({
                                  cash: String(invoice.grandTotal),
                                  bank: '0',
                                  bkash: '0',
                                  otherMfs: Object.fromEntries(
                                    enabledOtherMfs.map((m) => [m.id, '0'])
                                  ),
                                  credit: '0',
                                  expectedDate: '',
                                })
                              }
                              className="px-2 py-1 rounded border border-slate-300 bg-white text-[10px] font-semibold text-slate-700 cursor-pointer"
                            >
                              {isBn ? 'সব নগদ' : 'All Cash'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPayDraft((prev) => ({
                                  ...prev,
                                  cash: '0',
                                  bank: '0',
                                  bkash: '0',
                                  otherMfs: Object.fromEntries(
                                    enabledOtherMfs.map((m) => [m.id, '0'])
                                  ),
                                  credit: String(invoice.grandTotal),
                                }))
                              }
                              className="px-2 py-1 rounded border border-slate-300 bg-white text-[10px] font-semibold text-slate-700 cursor-pointer"
                            >
                              {isBn ? 'সব বকেয়া' : 'All Due'}
                            </button>
                          </>
                        )}
                      </div>
                    ) : (
                      <table className="w-full border-collapse text-xs">
                        <tbody>
                          {paymentRows.map((row, rIdx) => {
                            const rowBgStyle =
                              row.tone === 'amber'
                                ? { backgroundColor: '#FFFBEB' }
                                : row.tone === 'green'
                                ? { backgroundColor: pdfPalette.accentSoft }
                                : { backgroundColor: '#FFFFFF' };
                            const labelColorStyle =
                              row.tone === 'amber'
                                ? { color: '#78350F' }
                                : row.tone === 'green'
                                ? { color: pdfPalette.accentInk }
                                : { color: '#475569' };
                            const valColorStyle =
                              row.tone === 'amber'
                                ? { color: '#B45309' }
                                : row.tone === 'green'
                                ? { color: pdfPalette.accentInk }
                                : { color: '#0F172A' };
                            return (
                              <tr
                                key={`${row.label}-${rIdx}`}
                                style={rowBgStyle}
                                className={
                                  rIdx === paymentRows.length - 1
                                    ? ''
                                    : 'border-b border-slate-100'
                                }
                              >
                                <td
                                  style={labelColorStyle}
                                  className={`px-3 py-1.5 ${row.tone ? 'font-bold' : 'font-medium'}`}
                                >
                                  {row.label}
                                </td>
                                <td
                                  style={valColorStyle}
                                  className={`px-3 py-1.5 text-right tabular-nums whitespace-nowrap ${row.tone ? 'font-bold' : 'font-semibold'}`}
                                >
                                  {row.value}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>

                  <div
                    data-testid="invoice-section-totals"
                    onClick={() => openSectionEditor('items')}
                    title={isBn ? 'পণ্যের মূল্য সম্পাদনা করতে ক্লিক করুন' : 'Click to edit item totals'}
                    className={`col-span-5 border rounded-lg overflow-hidden bg-white ${sectionInteractiveClass('items')}`}
                    style={{ borderColor: pdfPalette.border }}
                  >
                    <div
                      className="flex justify-between px-3 py-2 text-xs border-b"
                      style={{
                        backgroundColor: pdfPalette.subtleBg,
                        borderColor: pdfPalette.border,
                      }}
                    >
                      <span className="text-slate-600 font-medium">
                        {isBn ? 'উপ-মোট' : 'Subtotal'}
                      </span>
                      <span className="text-slate-900 font-semibold tabular-nums">
                        {formatBDT(invoice.subtotal, lang)}
                      </span>
                    </div>
                    {(invoice.totalDiscount || 0) > 0.005 && (
                      <div
                        data-testid="invoice-preview-discount-row"
                        className="flex justify-between px-3 py-1.5 text-xs border-b bg-amber-50/90"
                        style={{ borderColor: pdfPalette.border }}
                      >
                        <span className="text-amber-900 font-semibold">
                          {isBn ? 'ছাড় (ডিসকাউন্ট)' : 'Discount'}
                        </span>
                        <span className="text-amber-800 font-bold tabular-nums">
                          -{formatBDT(invoice.totalDiscount || 0, lang)}
                        </span>
                      </div>
                    )}
                    <div
                      data-testid="invoice-preview-grand-total"
                      className="flex justify-between px-3 py-2.5 text-sm"
                      style={{ backgroundColor: pdfPalette.accentSoft }}
                    >
                      <span className="font-extrabold" style={{ color: pdfPalette.accentInk }}>
                        {isBn ? 'সর্বমোট' : 'Grand Total'}
                      </span>
                      <span
                        className="font-extrabold tabular-nums"
                        style={{ color: pdfPalette.accentInk }}
                      >
                        {formatBDT(invoice.grandTotal, lang)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 8. Blank-Space Custom Notes & Image Upload Trigger */}
                <div
                  data-testid="invoice-section-custom-note"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedImageId(null);
                    if (activeEdit !== 'customNote') openSectionEditor('customNote');
                  }}
                  title={
                    isBn
                      ? 'এই ফাঁকা স্থানে অতিরিক্ত নোট লিখতে বা ছবি যোগ করতে ক্লিক করুন'
                      : 'Click to write notes or add draggable images to the PDF'
                  }
                  className={`mt-5 ${
                    !invoice.customNote?.trim() && activeEdit !== 'customNote'
                      ? 'no-print print:hidden'
                      : ''
                  } ${sectionInteractiveClass('customNote')}`}
                >
                  {activeEdit === 'customNote' ? (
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
                          {isBn ? 'অতিরিক্ত নোট / মন্তব্য' : 'NOTES / REMARKS'}
                        </div>
                        {canEditImages && (
                          <div className="no-print flex items-center gap-1.5">
                            <label className="px-2 py-0.5 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer">
                              <ImageIcon className="w-3 h-3" />
                              <span>
                                {placedImages.length > 0
                                  ? isBn
                                    ? 'আরেকটি ছবি যোগ করুন'
                                    : 'Add Another Image'
                                  : isBn
                                  ? 'ছবি যোগ করুন'
                                  : 'Upload Image'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                data-testid="invoice-blank-image-input"
                                onChange={handleCustomImageUpload}
                                className="sr-only"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                      <textarea
                        rows={3}
                        data-testid="invoice-inline-custom-note"
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder={
                          isBn
                            ? 'শর্তাবলী, ডেলিভারি নির্দেশনা বা অতিরিক্ত মন্তব্য লিখুন...'
                            : 'Write delivery instructions, terms, or remarks...'
                        }
                        className="w-full px-2.5 py-2 rounded border border-slate-300 text-xs text-slate-800 resize-y"
                      />
                      {inlineBar(
                        saveCustomNoteEdit,
                        noteDraft.trim() ? (
                          <button
                            type="button"
                            onClick={() => setNoteDraft('')}
                            className="px-2 py-1 rounded border border-slate-300 bg-white text-[10px] font-semibold text-slate-600 cursor-pointer"
                          >
                            {isBn ? 'মুছুন' : 'Clear'}
                          </button>
                        ) : undefined
                      )}
                    </div>
                  ) : invoice.customNote?.trim() ? (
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
                        <span>{isBn ? 'অতিরিক্ত নোট / মন্তব্য' : 'NOTES / REMARKS'}</span>
                        {canEditImages && (
                          <span
                            className="no-print flex items-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <label className="px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[10px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer normal-case tracking-normal">
                              <ImageIcon className="w-2.5 h-2.5" />
                              <span>
                                {placedImages.length > 0
                                  ? isBn
                                    ? 'আরেকটি ছবি যোগ'
                                    : 'Add Another Image'
                                  : isBn
                                  ? 'ছবি যোগ করুন'
                                  : 'Add Image'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                data-testid="invoice-blank-image-input"
                                onChange={handleCustomImageUpload}
                                className="sr-only"
                              />
                            </label>
                          </span>
                        )}
                      </div>
                      <div className="px-3 py-2.5 text-xs text-slate-800">
                        <div className="whitespace-pre-wrap leading-relaxed min-h-[32px]">
                          {invoice.customNote.trim()}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      className="border border-dashed rounded-lg px-3 py-3 text-xs text-slate-400 hover:text-slate-600 transition-colors flex flex-wrap items-center justify-between gap-2"
                      style={{ borderColor: pdfPalette.border, backgroundColor: '#FAFCFF' }}
                    >
                      <div>
                        <div
                          className="text-[10px] font-bold uppercase tracking-wider mb-0.5"
                          style={{ color: pdfPalette.accentInk }}
                        >
                          {isBn ? 'অতিরিক্ত নোট / মন্তব্য' : 'NOTES / REMARKS'}
                        </div>
                        <div>
                          {isBn
                            ? 'এই ফাঁকা স্থানে নোট লিখতে ক্লিক করুন বা পিডিএফে টানার যোগ্য ছবি যোগ করুন...'
                            : 'Click to write notes or add draggable images anywhere on this PDF...'}
                        </div>
                      </div>
                      {canEditImages && (
                        <label
                          onClick={(e) => e.stopPropagation()}
                          className="no-print px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>
                            {placedImages.length > 0
                              ? isBn
                                ? 'আরেকটি ছবি যোগ'
                                : 'Add Another Image'
                              : isBn
                              ? 'ছবি আপলোড'
                              : 'Upload Image'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            data-testid="invoice-blank-image-input"
                            onChange={handleCustomImageUpload}
                            className="sr-only"
                          />
                        </label>
                      )}
                    </div>
                  )}
                </div>
              </div>
                </div>

              {/* Signatures Raised One Line Above Footer Border (All Slots Fixed Same Horizontal Row) */}
              <div ref={flowBottomRef} className="mt-6">
                <div
                  data-testid="invoice-signature-row"
                  style={{ gap: `${unifiedSigDims.gapPx}px` }}
                  className="flex flex-nowrap justify-between items-end mb-9"
                >
                  {/* Counterparty Signature Slot (Left, Fixed Same Row, Unified Scale) */}
                  <div
                    data-testid="invoice-counterparty-signature"
                    onClick={() => {
                      if (activeEdit !== 'counterpartySig') openSectionEditor('counterpartySig');
                    }}
                    title={
                      isBn
                        ? 'স্বাক্ষরের শিরোনাম সম্পাদনা করতে ক্লিক করুন'
                        : 'Click to edit signature label'
                    }
                    style={{ width: `${unifiedSigDims.slotWidthPx}px` }}
                    className={`text-center shrink-0 p-1 -m-1 ${sectionInteractiveClass('counterpartySig')}`}
                  >
                    {activeEdit === 'counterpartySig' ? (
                      <div
                        className="space-y-1.5 text-left bg-white p-1.5 rounded border border-slate-200"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          data-testid="invoice-inline-counterparty-label"
                          value={sigCaptionDraft}
                          onChange={(e) => setSigCaptionDraft(e.target.value)}
                          placeholder={defaultCounterpartyLabel}
                          className="w-full px-1.5 py-1 rounded border border-slate-300 text-xs font-semibold text-center"
                        />
                        {inlineBar(() => saveSigCaptionEdit('counterpartySig'))}
                      </div>
                    ) : (
                      <>
                        <div style={{ height: `${unifiedSigDims.slotHeightPx}px` }} />
                        <div
                          className="pt-1 border-t border-slate-400 font-semibold text-slate-700 whitespace-nowrap truncate"
                          style={{ fontSize: `${unifiedSigDims.labelFontSizePx}px` }}
                        >
                          {counterpartySigLabel}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Optional Extra Signature Blank Slots on the Exact Same Row */}
                  {extraSignatureBlanks.map((slot) => {
                    const slotLabel = isBn
                      ? slot.labelBn?.trim() || slot.label
                      : slot.label;
                    const isEditingThis =
                      activeEdit === 'extraSig' && editingExtraSigId === slot.id;
                    return (
                      <div
                        key={slot.id}
                        data-testid={`invoice-extra-signature-${slot.id}`}
                        onClick={() => {
                          if (!isEditingThis) {
                            setSigCaptionDraft(slotLabel);
                            setEditingExtraSigId(slot.id);
                            setActiveEdit('extraSig');
                            setInlineErr('');
                          }
                        }}
                        title={
                          isBn
                            ? 'স্বাক্ষরের শিরোনাম সম্পাদনা বা সরাতে ক্লিক করুন'
                            : 'Click to edit or remove this signature blank'
                        }
                        style={{ width: `${unifiedSigDims.slotWidthPx}px` }}
                        className={`group relative text-center shrink-0 p-1 -m-1 ${
                          isEditingThis
                            ? 'ring-2 ring-[var(--accent)] rounded-lg'
                            : 'cursor-pointer rounded-lg transition-shadow hover:ring-2 hover:ring-[var(--accent)]/40'
                        }`}
                      >
                        {isEditingThis ? (
                          <div
                            className="space-y-1.5 text-left bg-white p-1.5 rounded border border-slate-200"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="text"
                              data-testid="invoice-inline-extra-sig-label"
                              value={sigCaptionDraft}
                              onChange={(e) => setSigCaptionDraft(e.target.value)}
                              className="w-full px-1.5 py-1 rounded border border-slate-300 text-xs font-semibold text-center"
                            />
                            {inlineBar(
                              () => saveExtraSigLabelEdit(slot.id),
                              onUpdateBusinessProfile ? (
                                <button
                                  type="button"
                                  data-testid="invoice-extra-sig-remove-btn"
                                  onClick={() =>
                                    setConfirmRemoveAsset({
                                      kind: 'extraSig',
                                      id: slot.id,
                                      label: slotLabel,
                                    })
                                  }
                                  className="px-2 py-1 rounded border border-red-200 bg-red-50 text-[10px] font-semibold text-red-700 cursor-pointer"
                                >
                                  {isBn ? 'সরান' : 'Remove'}
                                </button>
                              ) : undefined
                            )}
                          </div>
                        ) : (
                          <>
                            {onUpdateBusinessProfile && (
                              <button
                                type="button"
                                data-testid={`invoice-extra-sig-quick-remove-${slot.id}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmRemoveAsset({
                                    kind: 'extraSig',
                                    id: slot.id,
                                    label: slotLabel,
                                  });
                                }}
                                aria-label={isBn ? 'স্বাক্ষর স্থান সরান' : 'Remove signature blank'}
                                className="no-print opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-red-50 border border-red-200 text-red-700 flex items-center justify-center cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                            <div style={{ height: `${unifiedSigDims.slotHeightPx}px` }} />
                            <div
                              className="pt-1 border-t border-slate-400 font-semibold text-slate-700 whitespace-nowrap truncate"
                              style={{ fontSize: `${unifiedSigDims.labelFontSizePx}px` }}
                            >
                              {slotLabel}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}

                  {/* Authorized Signature Slot (Right, Fixed Same Row, Unified Scale) */}
                  <div
                    data-testid="invoice-authorized-signature"
                    onClick={() => {
                      if (activeEdit !== 'authorizedSig') openSectionEditor('authorizedSig');
                    }}
                    title={
                      isBn
                        ? 'স্বাক্ষরের ছবি বা শিরোনাম পরিবর্তন করতে ক্লিক করুন'
                        : 'Click to upload/change signature image or label'
                    }
                    style={{ width: `${unifiedSigDims.slotWidthPx}px` }}
                    className={`text-center shrink-0 p-1 -m-1 ${sectionInteractiveClass('authorizedSig')}`}
                  >
                    {activeEdit === 'authorizedSig' ? (
                      <div
                        className="space-y-1.5 text-left bg-white p-1.5 rounded border border-slate-200"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {onUploadSignaturePng && (
                          <div className="flex flex-wrap gap-1 justify-center">
                            <label className="px-2 py-0.5 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer">
                              <Upload className="w-2.5 h-2.5" />
                              <span>
                                {businessProfile.signaturePngDataUrl
                                  ? isBn
                                    ? 'স্বাক্ষর বদলান'
                                    : 'Change PNG'
                                  : isBn
                                  ? 'স্বাক্ষর যোগ'
                                  : 'Upload PNG'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleQuickSigUpload}
                                className="sr-only"
                              />
                            </label>
                            {businessProfile.signaturePngDataUrl && onUpdateBusinessProfile && (
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveAsset('signature')}
                                className="px-1.5 py-0.5 rounded border border-red-200 bg-red-50 text-[10px] font-semibold text-red-700 cursor-pointer"
                              >
                                {isBn ? 'সরান' : 'Remove'}
                              </button>
                            )}
                          </div>
                        )}
                        <input
                          type="text"
                          data-testid="invoice-inline-authorized-label"
                          value={sigCaptionDraft}
                          onChange={(e) => setSigCaptionDraft(e.target.value)}
                          placeholder={defaultAuthorizedLabel}
                          className="w-full px-1.5 py-1 rounded border border-slate-300 text-xs font-semibold text-center"
                        />
                        {inlineBar(() => saveSigCaptionEdit('authorizedSig'))}
                      </div>
                    ) : (
                      <>
                        <div
                          className="flex items-end justify-center pb-1"
                          style={{ height: `${unifiedSigDims.slotHeightPx}px` }}
                        >
                          {businessProfile.signaturePngDataUrl && (
                            <img
                              src={businessProfile.signaturePngDataUrl}
                              alt={authorizedSigLabel}
                              data-testid="invoice-preview-signature-img"
                              draggable={false}
                              style={{
                                maxWidth: `${unifiedSigDims.imgMaxWidthPx}px`,
                                maxHeight: `${unifiedSigDims.imgMaxHeightPx}px`,
                              }}
                              className="object-contain pointer-events-none mx-auto"
                            />
                          )}
                        </div>
                        <div
                          className="pt-1 border-t border-slate-400 font-semibold text-slate-700 whitespace-nowrap truncate"
                          style={{ fontSize: `${unifiedSigDims.labelFontSizePx}px` }}
                        >
                          {authorizedSigLabel}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Clickable Bottom Footer Row */}
                <div
                  data-testid="invoice-section-footer"
                  onClick={() => {
                    if (activeEdit !== 'footer') openSectionEditor('footer');
                  }}
                  title={isBn ? 'ফুটার নোট সম্পাদনা করতে ক্লিক করুন' : 'Click to edit footer text'}
                  className={`pt-3 border-t border-slate-200 flex justify-between items-center text-[11px] text-slate-500 p-1 -m-1 ${sectionInteractiveClass('footer')}`}
                >
                  {activeEdit === 'footer' ? (
                    <div
                      className="flex-1 flex items-center gap-2 pr-3"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        data-testid="invoice-inline-footer-note"
                        value={footerDraft}
                        onChange={(e) => setFooterDraft(e.target.value)}
                        placeholder={defaultFooterNote}
                        className="flex-1 px-2 py-1 rounded border border-slate-300 text-xs text-slate-800"
                      />
                      {inlineBar(saveFooterEdit)}
                    </div>
                  ) : (
                    <div className="inline-flex items-baseline gap-1">
                      {renderTextWithAccountsEZWordmark(footerNoteText, 'footer')}
                    </div>
                  )}
                  <div data-testid="invoice-page-count-label" className="tabular-nums shrink-0">
                    {isBn
                      ? `পৃষ্ঠা ${formatNumber(pageCount, lang)} / ${formatNumber(pageCount, lang)}`
                      : `Page ${pageCount} of ${pageCount}`}
                  </div>
                </div>
              </div>
              </div>

              {/* Freely Draggable & Resizable Multi-Image Overlay Across Entire A4 PDF */}
              <PdfFloatingImageOverlay
                images={placedImages}
                sheetScale={effectiveScale}
                accentColor={pdfPalette.accent}
                lang={lang}
                testIdPrefix="invoice"
                readOnly={!canEditImages}
                selectedImageId={selectedImageId}
                onSelectImageId={setSelectedImageId}
                onLivePreviewImagesChange={setLiveImagesOverride}
                onCommitPosition={(id, xPx, yPx) => {
                  commitPlacedImages(
                    placedImages.map((item) =>
                      item.id === id ? { ...item, xPx, yPx } : item
                    )
                  );
                }}
                onCommitScale={(id, scale) => {
                  commitPlacedImages(
                    placedImages.map((item) =>
                      item.id === id ? { ...item, scale } : item
                    )
                  );
                }}
                onBringToFront={(id) => {
                  const target = placedImages.find((item) => item.id === id);
                  if (!target) return;
                  commitPlacedImages([
                    ...placedImages.filter((item) => item.id !== id),
                    target,
                  ]);
                }}
                onReportNaturalSize={(id, naturalWidth, naturalHeight) => {
                  commitPlacedImages(
                    placedImages.map((item) =>
                      item.id === id
                        ? { ...item, naturalWidth, naturalHeight }
                        : item
                    )
                  );
                }}
                onSelectNewFile={openCropToReplaceImageFile}
                onRequestReCrop={(img) =>
                  setCropPrompt({ mode: 'recrop', targetId: img.id, source: img.dataUrl })
                }
                onRequestRemove={(id) => setConfirmRemoveAsset({ kind: 'placedImage', id })}
              />
            </div>
          </div>
        </div>
      </div>

      <ConfirmDeleteModal
        open={confirmRemoveAsset !== null}
        lang={lang}
        message={
          confirmRemoveAsset === 'logo'
            ? isBn
              ? 'আপনি কি আপনার প্রতিষ্ঠানের লোগো সরাতে চান?'
              : 'Are you sure you want to remove the business logo?'
            : confirmRemoveAsset === 'signature'
            ? isBn
              ? 'আপনি কি অনুমোদিত স্বাক্ষরের ছবি সরাতে চান?'
              : 'Are you sure you want to remove the authorized signature image?'
            : typeof confirmRemoveAsset === 'object' &&
              confirmRemoveAsset !== null &&
              confirmRemoveAsset.kind === 'placedImage'
            ? isBn
              ? 'আপনি কি এই পিডিএফ থেকে নির্বাচিত ছবিটি মুছে ফেলতে চান?'
              : 'Are you sure you want to remove this image from the PDF?'
            : typeof confirmRemoveAsset === 'object' && confirmRemoveAsset !== null
            ? isBn
              ? `আপনি কি "${confirmRemoveAsset.label}" স্বাক্ষর স্থানটি মুছে ফেলতে চান?`
              : `Are you sure you want to remove the "${confirmRemoveAsset.label}" signature blank?`
            : ''
        }
        onCancel={() => setConfirmRemoveAsset(null)}
        onConfirm={() => {
          if (confirmRemoveAsset === 'logo') {
            onUpdateBusinessProfile?.({ logoPngDataUrl: undefined });
          } else if (confirmRemoveAsset === 'signature') {
            onUpdateBusinessProfile?.({ signaturePngDataUrl: undefined });
          } else if (
            typeof confirmRemoveAsset === 'object' &&
            confirmRemoveAsset !== null &&
            confirmRemoveAsset.kind === 'placedImage'
          ) {
            const targetId = confirmRemoveAsset.id;
            commitPlacedImages(placedImages.filter((item) => item.id !== targetId));
            if (selectedImageId === targetId) setSelectedImageId(null);
          } else if (typeof confirmRemoveAsset === 'object' && confirmRemoveAsset !== null) {
            const targetId = confirmRemoveAsset.id;
            onUpdateBusinessProfile?.({
              extraSignatureBlanks: extraSignatureBlanks.filter((s) => s.id !== targetId),
            });
            if (editingExtraSigId === targetId) {
              setEditingExtraSigId(null);
              setActiveEdit(null);
            }
          }
          setConfirmRemoveAsset(null);
        }}
      />

      <ImageCropModal
        open={Boolean(cropPrompt)}
        source={cropPrompt?.source ?? null}
        lang={lang}
        maxWidth={680}
        maxHeight={380}
        onCancel={() => setCropPrompt(null)}
        onApply={(dataUrl) => {
          const promptSnapshot = cropPrompt;
          setCropPrompt(null);
          if (!promptSnapshot) return;

          const finalizeWithDims = (nw?: number, nh?: number) => {
            if (promptSnapshot.mode === 'add') {
              const id = `pdf-img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
              const scale = DEFAULT_ATTACHMENT_SCALE;
              const box = getPdfImageBoxDimensions({ scale, naturalWidth: nw, naturalHeight: nh });
              const preferredY = Math.max(
                180,
                Math.min(820, (flowTopRef.current?.offsetHeight || 660) - 70)
              );
              const pos = computeDefaultNewImagePosition(
                placedImages,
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
              commitPlacedImages([...placedImages, nextImg]);
              setSelectedImageId(id);
            } else if (promptSnapshot.targetId) {
              commitPlacedImages(
                placedImages.map((item) =>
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
    </DismissibleOverlay>
  );
};
