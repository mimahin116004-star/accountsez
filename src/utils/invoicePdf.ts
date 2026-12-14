import type { BusinessProfile, Language, SignaturePosition } from '../types/ledger';
import { round2 } from './accounting';
import { toAsciiDigits, toBanglaDigits } from './banglaInput';
import { resolveBusinessEntityInfo, resolveLocalizedRecordField } from './bilingualEngine';
import { formatDateDDMMYYYY } from './dateDhaka';
import { formatBDT, formatNumber, getAccountDisplayName } from './i18n';
import {
  getScaledLogoDimensions,
  getSignatureRowLayout,
  sanitizeImageDataUrl,
} from './imageAssets';
import {
  buildInvoicePdfFileName,
  ConsolidatedInvoice,
  paginateInvoiceItems,
} from './invoice';
import {
  A4_SHEET_HEIGHT_PX,
  A4_SHEET_WIDTH_PX,
  computeRequiredA4PageCount,
  getImagesIntersectingPage,
  normalizePdfImagesWithLegacyFallback,
} from './pdfPageLayout';
import { resolvePdfThemePalette } from './themeStudio';
import { getFontStyleStack, normalizeFontStyle } from './typography';
import { getUnitDisplayLabel } from './units';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

/**
 * Generates and downloads an A4 (210 × 297 mm) PDF invoice with crisp vector-like
 * rasterized rendering via html2canvas-pro + jsPDF, supporting:
 *   - Bangla + BDT (৳) glyphs reliably
 *   - Full Bangla localization when lang === 'bn'
 *   - Clean white background and accounting layout
 *   - Strict 5-column item table: SL | Product Name | Quantity | Unit Price | Total
 *   - Multi-page overflow with repeated table headings on page 2+
 *   - Footer attribution on every page
 */
export async function downloadConsolidatedInvoicePdf(params: {
  invoice: ConsolidatedInvoice;
  invoiceNumber: string;
  businessProfile: BusinessProfile;
  lang: Language;
  revisionCount?: number;
  signaturePosition?: SignaturePosition;
  logoScale?: number;
  signatureScale?: number;
}): Promise<string> {
  const { invoice, invoiceNumber, businessProfile, lang } = params;
  const isBn = lang === 'bn';
  const effectiveRevCount = params.revisionCount ?? invoice.revisionCount ?? 0;
  const isRevised = effectiveRevCount > 0;
  const logoPngDataUrl = sanitizeImageDataUrl(businessProfile.logoPngDataUrl);
  const signaturePngDataUrl = sanitizeImageDataUrl(businessProfile.signaturePngDataUrl);
  const placedImages = normalizePdfImagesWithLegacyFallback(
    invoice.customImages,
    invoice.customImageDataUrl,
    invoice.customImageScale
  );
  const extraSignatureBlanks = businessProfile.extraSignatureBlanks || [];
  const activeFontFamily = getFontStyleStack(normalizeFontStyle(businessProfile.fontStyle));
  const logoDims = getScaledLogoDimensions(params.logoScale ?? businessProfile.logoScale);
  const unifiedSigDims = getSignatureRowLayout(
    params.signatureScale ?? businessProfile.signatureScale,
    2 + extraSignatureBlanks.length
  );
  const palette = resolvePdfThemePalette(businessProfile);
  const tableHeaderBgStyle = palette.headerGradient
    ? `background-color:${palette.accent};background-image:${palette.headerGradient};`
    : `background-color:${palette.accent};`;

  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas-pro'),
    import('jspdf'),
  ]);

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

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
  const isSale = invoice.kind === 'sale';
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

  const itemPages = paginateInvoiceItems(invoice.items, 11, 16);
  const imageRequiredPages = computeRequiredA4PageCount(0, placedImages);
  const totalPages = Math.max(itemPages.length, imageRequiredPages);

  const ps = invoice.paymentSummary;
  const verb = isBn ? (isSale ? 'গ্রহণ' : 'প্রদান') : isSale ? 'Received' : 'Paid';
  const mfsAccounts = businessProfile.mfsAccounts || [];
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

  const mount = document.createElement('div');
  mount.style.position = 'fixed';
  mount.style.left = '-12000px';
  mount.style.top = '0';
  mount.style.width = '794px';
  mount.style.zIndex = '-1';
  mount.style.pointerEvents = 'none';
  mount.style.background = '#ffffff';
  document.body.appendChild(mount);

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  try {
    for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
      const pageItems = itemPages[pageIdx] || [];
      const isFirstPage = pageIdx === 0;
      const isLastItemPage = pageIdx === itemPages.length - 1;
      const isLastPage = pageIdx === totalPages - 1;
      const pageImageSlices = getImagesIntersectingPage(placedImages, pageIdx);

      const renderAccountsEZPdfWordmarkHtml = (size: 'credit' | 'footer' = 'credit') => {
        const accountsFontPx = size === 'footer' ? 14 : 16;
        const ezFontPx = size === 'footer' ? 13 : 15;
        return `<span style="color:#096634;white-space:nowrap;display:inline-flex;align-items:baseline;gap:3px;line-height:1;"><span style="font-family:'Playfair Display',Georgia,serif;font-weight:700;font-size:${accountsFontPx}px;letter-spacing:-0.01em;">Accounts</span><span style="font-family:'Plus Jakarta Sans','DM Sans',system-ui,sans-serif;font-weight:700;font-size:${ezFontPx}px;letter-spacing:0;">EZ</span></span>`;
      };

      const formatPdfFooterTextHtml = (rawText: string) => {
        const parts = rawText.split(/(Accounts EZ)/g);
        if (parts.length === 1) return escapeHtml(rawText);
        return parts
          .map((part) =>
            part === 'Accounts EZ' ? renderAccountsEZPdfWordmarkHtml('footer') : escapeHtml(part)
          )
          .join('');
      };

      const topRightCreditHtml = `
        <div style="display:flex;justify-content:flex-end;margin-bottom:10px;">
          <div style="font-size:11.5px;color:#64748B;font-weight:500;display:inline-flex;align-items:baseline;gap:5px;">
            <span>${isBn ? 'প্রস্তুতকারক' : 'Prepared by'}</span>
            ${renderAccountsEZPdfWordmarkHtml('credit')}
          </div>
        </div>
      `;

      const revisedBadgeHtml = isRevised
        ? `<span style="display:inline-block;padding:4px 9px;border-radius:6px;background:#FFFBEB;border:1px solid #FCD34D;color:#92400E;font-size:11px;font-weight:800;letter-spacing:${isBn ? '0' : '0.06em'};margin-right:6px;">${isBn ? 'সংশোধিত' : 'REVISED'}</span>`
        : '';

      const headerHtml = isFirstPage
        ? `
          ${topRightCreditHtml}
          <div style="display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:16px;border-bottom:2px solid ${palette.accent};margin-bottom:18px;gap:14px;">
            <div style="display:flex;align-items:flex-start;gap:12px;max-width:60%;">
              ${
                logoPngDataUrl
                  ? `<img src="${escapeHtml(logoPngDataUrl)}" alt="${escapeHtml(businessName)}" style="max-height:${logoDims.maxHeightPx}px;max-width:${logoDims.maxWidthPx}px;object-fit:contain;flex-shrink:0;" />`
                  : ''
              }
              <div style="min-width:0;">
                <div style="font-size:21px;font-weight:800;color:#0F172A;line-height:1.2;letter-spacing:-0.02em;">
                  ${escapeHtml(businessName)}
                </div>
                ${
                  businessAddress
                    ? `<div style="margin-top:4px;font-size:11.5px;color:#475569;font-weight:500;line-height:1.35;">${isBn ? 'ঠিকানা:' : 'Address:'} ${escapeHtml(businessAddress)}</div>`
                    : ''
                }
                ${
                  displayBusinessPhone
                    ? `<div style="margin-top:3px;font-size:11.5px;color:#475569;font-weight:500;">${isBn ? 'মোবাইল:' : 'Phone:'} ${escapeHtml(displayBusinessPhone)}</div>`
                    : ''
                }
                ${
                  businessEmail
                    ? `<div style="margin-top:3px;font-size:11.5px;color:#475569;font-weight:500;">${isBn ? 'ইমেইল:' : 'Email:'} ${escapeHtml(businessEmail)}</div>`
                    : ''
                }
              </div>
            </div>
            <div style="text-align:right;flex-shrink:0;">
              <div>
                ${revisedBadgeHtml}
                <span style="display:inline-block;padding:5px 12px;border-radius:6px;background:${palette.accentSoft};border:1px solid ${palette.accentBorder};color:${palette.accentInk};font-size:12px;font-weight:800;letter-spacing:${isBn ? '0' : '0.08em'};">
                  ${docTitle}
                </span>
              </div>
              <div style="margin-top:8px;font-size:13px;font-weight:700;color:#0F172A;font-variant-numeric:tabular-nums;">
                ${escapeHtml(displayInvoiceNumber)}
              </div>
              <div style="margin-top:2px;font-size:11.5px;color:#475569;font-variant-numeric:tabular-nums;">
                ${isBn ? 'তারিখ:' : 'Date:'} ${escapeHtml(formattedDate)}
              </div>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1.35fr 0.9fr;gap:14px;margin-bottom:18px;">
            <div style="background:${palette.subtleBg};border:1px solid ${palette.border};border-radius:8px;padding:12px 14px;">
              <div style="font-size:10px;font-weight:700;color:${palette.accentInk};letter-spacing:${isBn ? '0' : '0.07em'};text-transform:${isBn ? 'none' : 'uppercase'};margin-bottom:7px;">
                ${partyRoleTitle}
              </div>
              <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
                ${partyRows
                  .map(
                    (row) => `
                  <tr>
                    <td style="padding:2px 8px 2px 0;color:#64748B;vertical-align:top;white-space:nowrap;width:132px;font-weight:500;">${escapeHtml(row.label)}:</td>
                    <td style="padding:2px 0;color:#0F172A;font-weight:600;word-break:break-word;">${escapeHtml(row.value)}</td>
                  </tr>`
                  )
                  .join('')}
              </table>
            </div>
            <div style="background:${palette.subtleBg};border:1px solid ${palette.border};border-radius:8px;padding:12px 14px;">
              <div style="font-size:10px;font-weight:700;color:${palette.accentInk};letter-spacing:${isBn ? '0' : '0.07em'};text-transform:${isBn ? 'none' : 'uppercase'};margin-bottom:7px;">
                ${isBn ? 'ইনভয়েসের তথ্য' : 'INVOICE DETAILS'}
              </div>
              <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
                <tr>
                  <td style="padding:2px 8px 2px 0;color:#64748B;font-weight:500;">${isBn ? 'ইনভয়েস নং:' : 'Invoice No:'}</td>
                  <td style="padding:2px 0;color:#0F172A;font-weight:700;text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(displayInvoiceNumber)}</td>
                </tr>
                <tr>
                  <td style="padding:2px 8px 2px 0;color:#64748B;font-weight:500;">${isBn ? 'ইনভয়েস তারিখ:' : 'Invoice Date:'}</td>
                  <td style="padding:2px 0;color:#0F172A;font-weight:600;text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(formattedDate)}</td>
                </tr>
                <tr>
                  <td style="padding:2px 8px 2px 0;color:#64748B;font-weight:500;">${isBn ? 'মোট পণ্য:' : 'Items Count:'}</td>
                  <td style="padding:2px 0;color:#0F172A;font-weight:600;text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(formatNumber(invoice.items.length, lang))}</td>
                </tr>
                <tr>
                  <td style="padding:2px 8px 2px 0;color:#64748B;font-weight:500;">${isBn ? 'মুদ্রা:' : 'Currency:'}</td>
                  <td style="padding:2px 0;color:#0F172A;font-weight:600;text-align:right;">${isBn ? 'টাকা (৳)' : 'BDT (৳)'}</td>
                </tr>
              </table>
            </div>
          </div>
        `
        : `
          ${topRightCreditHtml}
          <div style="display:flex;justify-content:space-between;align-items:center;padding-bottom:10px;border-bottom:2px solid ${palette.accent};margin-bottom:14px;">
            <div>
              <div style="font-size:15px;font-weight:800;color:#0F172A;">${escapeHtml(businessName)}</div>
              <div style="font-size:11px;color:#475569;margin-top:2px;">
                ${escapeHtml(partyNameLabel)}: <strong style="color:#0F172A;">${escapeHtml(displayPartyName)}</strong>
              </div>
            </div>
            <div style="text-align:right;">
              <div style="font-size:11px;font-weight:800;color:${palette.accentInk};letter-spacing:${isBn ? '0' : '0.06em'};">${revisedBadgeHtml}${docTitle} ${isBn ? '(চলমান)' : '(CONT.)'}</div>
              <div style="font-size:11px;color:#475569;margin-top:2px;font-variant-numeric:tabular-nums;">
                ${escapeHtml(displayInvoiceNumber)} · ${escapeHtml(formattedDate)}
              </div>
            </div>
          </div>
        `;

      const tableRowsHtml = pageItems
        .map((item, idx) => {
          const zebra = idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF';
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
          return `
            <tr style="background:${zebra};">
              <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;color:#475569;text-align:center;font-variant-numeric:tabular-nums;width:44px;">${escapeHtml(formatNumber(item.sl, lang))}</td>
              <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;color:#0F172A;font-weight:600;word-break:break-word;">${escapeHtml(displayProductName)}</td>
              <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;color:#0F172A;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;">${escapeHtml(qtyStr)}</td>
              <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;color:#0F172A;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;">${escapeHtml(formatBDT(item.unitPrice, lang))}</td>
              <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;color:#0F172A;text-align:right;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums;">${escapeHtml(formatBDT(item.totalPrice, lang))}</td>
            </tr>
          `;
        })
        .join('');

      const totalsHtml = isLastItemPage
        ? `
          <div style="display:grid;grid-template-columns:1fr 270px;gap:16px;align-items:start;margin-top:16px;">
            <div style="border:1px solid ${palette.border};border-radius:8px;overflow:hidden;background:#FFFFFF;">
              <div style="padding:7px 12px;font-size:10px;font-weight:700;color:${palette.accentInk};letter-spacing:${isBn ? '0' : '0.07em'};text-transform:${isBn ? 'none' : 'uppercase'};background:${palette.subtleBg};border-bottom:1px solid ${palette.border};">
                ${isBn ? 'পেমেন্ট সারসংক্ষেপ' : 'PAYMENT SUMMARY'}
              </div>
              <table style="width:100%;border-collapse:collapse;font-size:11.5px;">
                ${paymentRows
                  .map((row, rIdx) => {
                    const isLastRow = rIdx === paymentRows.length - 1;
                    const rowBg =
                      row.tone === 'amber'
                        ? '#FFFBEB'
                        : row.tone === 'green'
                        ? palette.accentSoft
                        : '#FFFFFF';
                    const labelColor =
                      row.tone === 'amber'
                        ? '#92400E'
                        : row.tone === 'green'
                        ? palette.accentInk
                        : '#475569';
                    const valColor =
                      row.tone === 'amber'
                        ? '#B45309'
                        : row.tone === 'green'
                        ? palette.accentInk
                        : '#0F172A';
                    const borderBottom = isLastRow ? 'none' : '1px solid #F1F5F9';
                    return `
                  <tr style="background:${rowBg};">
                    <td style="padding:6px 12px;color:${labelColor};font-weight:${row.tone ? '700' : '500'};border-bottom:${borderBottom};">${escapeHtml(row.label)}</td>
                    <td style="padding:6px 12px;color:${valColor};font-weight:${row.tone ? '700' : '600'};text-align:right;font-variant-numeric:tabular-nums;border-bottom:${borderBottom};white-space:nowrap;">${escapeHtml(row.value)}</td>
                  </tr>`;
                  })
                  .join('')}
              </table>
            </div>
            <div style="border:1px solid ${palette.border};border-radius:8px;overflow:hidden;background:#FFFFFF;">
              <div style="display:flex;justify-content:space-between;padding:8px 12px;font-size:12px;border-bottom:1px solid ${palette.border};background:${palette.subtleBg};">
                <span style="color:#475569;font-weight:500;">${isBn ? 'উপ-মোট' : 'Subtotal'}</span>
                <span style="color:#0F172A;font-weight:600;font-variant-numeric:tabular-nums;">${escapeHtml(formatBDT(invoice.subtotal, lang))}</span>
              </div>
              ${
                (invoice.totalDiscount || 0) > 0.005
                  ? `<div style="display:flex;justify-content:space-between;padding:7px 12px;font-size:12px;border-bottom:1px solid ${palette.border};background:#FFFBEB;">
                <span style="color:#92400E;font-weight:600;">${isBn ? 'ছাড় (ডিসকাউন্ট)' : 'Discount'}</span>
                <span style="color:#B45309;font-weight:700;font-variant-numeric:tabular-nums;">-${escapeHtml(formatBDT(invoice.totalDiscount || 0, lang))}</span>
              </div>`
                  : ''
              }
              <div style="display:flex;justify-content:space-between;padding:10px 12px;font-size:14px;background:${palette.accentSoft};">
                <span style="color:${palette.accentInk};font-weight:800;">${isBn ? 'সর্বমোট' : 'Grand Total'}</span>
                <span style="color:${palette.accentInk};font-weight:800;font-variant-numeric:tabular-nums;">${escapeHtml(formatBDT(invoice.grandTotal, lang))}</span>
              </div>
            </div>
          </div>
        `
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
      const authorizedSigLabel =
        (isBn
          ? businessProfile.authorizedSignatureLabelBn
          : businessProfile.authorizedSignatureLabel)?.trim() ||
        (isBn ? 'অনুমোদিত স্বাক্ষর' : 'Authorized Signature');
      const footerNoteText =
        (isBn ? businessProfile.invoiceFooterNoteBn : businessProfile.invoiceFooterNote)?.trim() ||
        (isBn ? 'কম্পিউটার জেনারেটেড ইনভয়েস' : 'Generated with Accounts EZ');

      const authorizedRowCellHtml = signaturePngDataUrl
        ? `
          <div style="width:${unifiedSigDims.slotWidthPx}px;text-align:center;flex-shrink:0;">
            <div style="height:${unifiedSigDims.slotHeightPx}px;display:flex;align-items:flex-end;justify-content:center;padding-bottom:4px;">
              <img src="${escapeHtml(signaturePngDataUrl)}" alt="${escapeHtml(authorizedSigLabel)}" style="max-height:${unifiedSigDims.imgMaxHeightPx}px;max-width:${unifiedSigDims.imgMaxWidthPx}px;object-fit:contain;display:block;margin:0 auto;" />
            </div>
            <div style="padding-top:4px;border-top:1px solid #94A3B8;font-size:${unifiedSigDims.labelFontSizePx}px;font-weight:600;color:#334155;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
              ${escapeHtml(authorizedSigLabel)}
            </div>
          </div>
        `
        : `
          <div style="width:${unifiedSigDims.slotWidthPx}px;text-align:center;flex-shrink:0;">
            <div style="height:${unifiedSigDims.slotHeightPx}px;"></div>
            <div style="padding-top:4px;border-top:1px solid #94A3B8;font-size:${unifiedSigDims.labelFontSizePx}px;font-weight:600;color:#334155;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
              ${escapeHtml(authorizedSigLabel)}
            </div>
          </div>
        `;

      const extraSignatureCellsHtml = extraSignatureBlanks
        .map((slot) => {
          const slotLabel =
            (isBn ? slot.labelBn?.trim() : slot.label?.trim()) ||
            slot.label ||
            (isBn ? 'স্বাক্ষর' : 'Signature');
          return `
            <div style="width:${unifiedSigDims.slotWidthPx}px;text-align:center;flex-shrink:0;">
              <div style="height:${unifiedSigDims.slotHeightPx}px;"></div>
              <div style="padding-top:4px;border-top:1px solid #94A3B8;font-size:${unifiedSigDims.labelFontSizePx}px;font-weight:600;color:#334155;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(slotLabel)}
              </div>
            </div>
          `;
        })
        .join('');

      const customNoteText = (invoice.customNote || '').trim();
      const customNoteHtml =
        isLastItemPage && customNoteText
          ? `
          <div style="margin-top:16px;border:1px solid ${palette.border};border-radius:8px;overflow:hidden;background:#FFFFFF;">
            <div style="padding:6px 12px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:${isBn ? '0' : '0.06em'};color:${palette.accentInk};background:${palette.subtleBg};border-bottom:1px solid ${palette.border};">
              ${isBn ? 'অতিরিক্ত নোট / মন্তব্য' : 'NOTES / REMARKS'}
            </div>
            <div style="padding:10px 12px;font-size:12px;color:#1E293B;">
              <div style="white-space:pre-wrap;line-height:1.5;min-height:32px;">${escapeHtml(customNoteText)}</div>
            </div>
          </div>
        `
          : '';

      const counterPartySignatureHtml = isLastPage
        ? `
          <div style="margin-top:14px;margin-bottom:20px;display:flex;flex-wrap:nowrap;justify-content:space-between;align-items:flex-end;gap:${unifiedSigDims.gapPx}px;">
            <div style="width:${unifiedSigDims.slotWidthPx}px;text-align:center;flex-shrink:0;">
              <div style="height:${unifiedSigDims.slotHeightPx}px;"></div>
              <div style="padding-top:4px;border-top:1px solid #94A3B8;font-size:${unifiedSigDims.labelFontSizePx}px;font-weight:600;color:#334155;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(counterpartySigLabel)}
              </div>
            </div>
            ${extraSignatureCellsHtml}
            ${authorizedRowCellHtml}
          </div>
        `
        : '';

      const tableSectionHtml =
        pageItems.length > 0 || isFirstPage
          ? `
          <table style="width:100%;border-collapse:collapse;border:1px solid ${palette.border};font-size:12px;">
            <thead>
              <tr style="${tableHeaderBgStyle}color:#FFFFFF;">
                <th style="padding:9px 10px;text-align:center;font-weight:700;font-size:11px;letter-spacing:${isBn ? '0' : '0.04em'};width:44px;">${isBn ? 'ক্রমিক' : 'SL'}</th>
                <th style="padding:9px 10px;text-align:left;font-weight:700;font-size:11px;letter-spacing:${isBn ? '0' : '0.04em'};">${isBn ? 'পণ্যের নাম' : 'Product Name'}</th>
                <th style="padding:9px 10px;text-align:right;font-weight:700;font-size:11px;letter-spacing:${isBn ? '0' : '0.04em'};">${isBn ? 'পরিমাণ' : 'Quantity'}</th>
                <th style="padding:9px 10px;text-align:right;font-weight:700;font-size:11px;letter-spacing:${isBn ? '0' : '0.04em'};">${isBn ? 'একক মূল্য' : 'Unit Price'}</th>
                <th style="padding:9px 10px;text-align:right;font-weight:700;font-size:11px;letter-spacing:${isBn ? '0' : '0.04em'};">${isBn ? 'মোট' : 'Total'}</th>
              </tr>
            </thead>
            <tbody>
              ${tableRowsHtml}
            </tbody>
          </table>
          `
          : '';

      const floatingImagesHtml =
        pageImageSlices.length > 0
          ? `<div style="position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:25;">
              ${pageImageSlices
                .map(
                  (slice) =>
                    `<img src="${escapeHtml(slice.image.dataUrl)}" alt="${isBn ? 'সংযুক্ত ছবি' : 'Attachment'}" style="position:absolute;left:${slice.leftPx}px;top:${slice.topPx}px;width:${slice.widthPx}px;height:${slice.heightPx}px;object-fit:contain;border-radius:4px;display:block;" />`
                )
                .join('')}
            </div>`
          : '';

      const pageEl = document.createElement('div');
      pageEl.style.position = 'relative';
      pageEl.style.width = `${A4_SHEET_WIDTH_PX}px`;
      pageEl.style.height = `${A4_SHEET_HEIGHT_PX}px`;
      pageEl.style.overflow = 'hidden';
      pageEl.style.boxSizing = 'border-box';
      pageEl.style.padding = '34px 48px 34px 48px';
      pageEl.style.background = '#FFFFFF';
      pageEl.style.color = '#0F172A';
      pageEl.style.fontFamily = activeFontFamily;
      pageEl.style.display = 'flex';
      pageEl.style.flexDirection = 'column';
      pageEl.style.justifyContent = 'space-between';

      pageEl.innerHTML = `
        <div>
          ${headerHtml}
          ${tableSectionHtml}
          ${totalsHtml}
          ${customNoteHtml}
        </div>
        <div>
          ${counterPartySignatureHtml}
          <div style="margin-top:14px;padding-top:12px;border-top:1px solid ${palette.border};display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#64748B;">
            <div style="display:inline-flex;align-items:baseline;gap:4px;">
              ${formatPdfFooterTextHtml(footerNoteText)}
            </div>
            <div style="font-variant-numeric:tabular-nums;">${
              isBn
                ? `পৃষ্ঠা ${formatNumber(pageIdx + 1, 'bn')} / ${formatNumber(totalPages, 'bn')}`
                : `Page ${pageIdx + 1} of ${totalPages}`
            }</div>
          </div>
        </div>
        ${floatingImagesHtml}
      `;

      mount.innerHTML = '';
      mount.appendChild(pageEl);

      const imgs = Array.from(pageEl.querySelectorAll('img'));
      if (imgs.length > 0) {
        await Promise.all(
          imgs.map((imgEl) =>
            typeof imgEl.decode === 'function' ? imgEl.decode().catch(() => {}) : Promise.resolve()
          )
        );
      }

      const canvas = await html2canvas(pageEl, {
        scale: 2,
        backgroundColor: '#FFFFFF',
        useCORS: true,
        logging: false,
      });
      const imgData = canvas.toDataURL('image/png');
      if (pageIdx > 0) {
        pdf.addPage('a4', 'portrait');
      }
      pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
    }

    const fileName = buildInvoicePdfFileName(
      invoiceNumber,
      invoice.partyName,
      invoice.date,
      lang
    );
    pdf.save(fileName);
    return fileName;
  } finally {
    mount.remove();
  }
}
