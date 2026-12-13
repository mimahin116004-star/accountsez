import type { PdfPlacedImage } from '../types/ledger.ts';
import {
  clampAttachmentScale,
  DEFAULT_ATTACHMENT_SCALE,
  getScaledAttachmentDimensions,
  sanitizeImageDataUrl,
} from './imageAssets.ts';

export const A4_SHEET_WIDTH_PX = 794;
export const A4_SHEET_HEIGHT_PX = 1123;
export const MAX_PDF_PLACED_IMAGES = 8;
export const MAX_PDF_PAGES = 12;

export const DEFAULT_PDF_IMAGE_X_PX = 257;
export const DEFAULT_PDF_IMAGE_Y_PX = 720;

export function getPdfImageBoxDimensions(
  img: Pick<PdfPlacedImage, 'scale' | 'naturalWidth' | 'naturalHeight'>
): {
  widthPx: number;
  heightPx: number;
  maxHeightPx: number;
} {
  const dims = getScaledAttachmentDimensions(img.scale);
  const nw = Number(img.naturalWidth);
  const nh = Number(img.naturalHeight);
  if (Number.isFinite(nw) && nw > 0 && Number.isFinite(nh) && nh > 0) {
    const factor = Math.min(dims.boxWidthPx / nw, dims.maxHeightPx / nh);
    return {
      widthPx: Math.max(48, Math.round(nw * factor)),
      heightPx: Math.max(32, Math.round(nh * factor)),
      maxHeightPx: dims.maxHeightPx,
    };
  }
  return {
    widthPx: dims.boxWidthPx,
    heightPx: Math.min(dims.maxHeightPx, Math.max(48, Math.round(dims.boxWidthPx * 0.625))),
    maxHeightPx: dims.maxHeightPx,
  };
}

export function clampPdfImagePosition(
  xPx: number,
  yPx: number,
  widthPx: number,
  heightPx: number
): { xPx: number; yPx: number } {
  const maxX = Math.max(0, A4_SHEET_WIDTH_PX - Math.max(24, widthPx));
  const maxY = MAX_PDF_PAGES * A4_SHEET_HEIGHT_PX - Math.min(Math.max(24, heightPx), 96);
  const safeX = Number.isFinite(xPx) ? xPx : DEFAULT_PDF_IMAGE_X_PX;
  const safeY = Number.isFinite(yPx) ? yPx : DEFAULT_PDF_IMAGE_Y_PX;
  return {
    xPx: Math.round(Math.min(maxX, Math.max(0, safeX))),
    yPx: Math.round(Math.min(maxY, Math.max(0, safeY))),
  };
}

export function sanitizePdfPlacedImages(raw: unknown): PdfPlacedImage[] {
  if (!Array.isArray(raw)) return [];
  const out: PdfPlacedImage[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const safeUrl = sanitizeImageDataUrl(obj.dataUrl);
    if (!safeUrl) continue;

    const rawId =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim().slice(0, 64)
        : `pdf-img-${i + 1}`;
    if (seen.has(rawId)) continue;
    seen.add(rawId);

    const scale = clampAttachmentScale(obj.scale);
    const nw =
      typeof obj.naturalWidth === 'number' && Number.isFinite(obj.naturalWidth) && obj.naturalWidth > 0
        ? Math.min(8000, Math.round(obj.naturalWidth))
        : undefined;
    const nh =
      typeof obj.naturalHeight === 'number' && Number.isFinite(obj.naturalHeight) && obj.naturalHeight > 0
        ? Math.min(8000, Math.round(obj.naturalHeight))
        : undefined;

    const box = getPdfImageBoxDimensions({ scale, naturalWidth: nw, naturalHeight: nh });
    const pos = clampPdfImagePosition(
      Number(obj.xPx),
      Number(obj.yPx),
      box.widthPx,
      box.heightPx
    );

    out.push({
      id: rawId,
      dataUrl: safeUrl,
      xPx: pos.xPx,
      yPx: pos.yPx,
      scale,
      ...(nw !== undefined ? { naturalWidth: nw } : {}),
      ...(nh !== undefined ? { naturalHeight: nh } : {}),
    });

    if (out.length >= MAX_PDF_PLACED_IMAGES) break;
  }

  return out;
}

export function normalizePdfImagesWithLegacyFallback(
  rawImages: unknown,
  legacyDataUrl: unknown,
  legacyScale?: unknown
): PdfPlacedImage[] {
  const cleanList = sanitizePdfPlacedImages(rawImages);
  if (cleanList.length > 0) {
    return cleanList;
  }
  const safeLegacyUrl = sanitizeImageDataUrl(legacyDataUrl);
  if (!safeLegacyUrl) return [];

  const scale = clampAttachmentScale(legacyScale ?? DEFAULT_ATTACHMENT_SCALE);
  const box = getPdfImageBoxDimensions({ scale });
  const pos = clampPdfImagePosition(
    Math.round((A4_SHEET_WIDTH_PX - box.widthPx) / 2),
    DEFAULT_PDF_IMAGE_Y_PX,
    box.widthPx,
    box.heightPx
  );

  return [
    {
      id: 'legacy-attachment-1',
      dataUrl: safeLegacyUrl,
      xPx: pos.xPx,
      yPx: pos.yPx,
      scale,
    },
  ];
}

export function computeDefaultNewImagePosition(
  existingImages: PdfPlacedImage[],
  preferredYPx: number,
  widthPx: number,
  heightPx: number
): { xPx: number; yPx: number } {
  const centeredX = Math.round((A4_SHEET_WIDTH_PX - widthPx) / 2);
  let candidateX = centeredX;
  let candidateY = Math.max(36, Math.round(preferredYPx));

  for (let attempt = 0; attempt < 10; attempt++) {
    const clamped = clampPdfImagePosition(candidateX, candidateY, widthPx, heightPx);
    const overlapsExisting = existingImages.some(
      (img) => Math.abs(img.xPx - clamped.xPx) < 42 && Math.abs(img.yPx - clamped.yPx) < 42
    );
    if (!overlapsExisting) {
      return clamped;
    }
    candidateX = centeredX + ((attempt % 2 === 0 ? 1 : -1) * Math.ceil((attempt + 1) / 2) * 44);
    candidateY += 36;
  }

  return clampPdfImagePosition(centeredX, candidateY, widthPx, heightPx);
}

/**
 * Computes exact A4 page count required to fit both the natural document flow
 * height and all freely placed PDF images. Because `naturalFlowHeightPx` is
 * measured from an unconstrained inner flow container (and not a padded sheet),
 * dragging overflow images back above y=1123px, shrinking, or removing them
 * automatically shrinks the required page count back down to 1.
 */
export function computeRequiredA4PageCount(
  naturalFlowHeightPx: number,
  images: PdfPlacedImage[]
): number {
  let maxBottom = Number.isFinite(naturalFlowHeightPx) ? Math.max(0, naturalFlowHeightPx) : 0;

  for (const img of images) {
    const box = getPdfImageBoxDimensions(img);
    const bottom = Math.max(0, img.yPx) + box.heightPx + 18;
    if (bottom > maxBottom) {
      maxBottom = bottom;
    }
  }

  if (maxBottom <= A4_SHEET_HEIGHT_PX) {
    return 1;
  }

  return Math.max(
    1,
    Math.min(MAX_PDF_PAGES, Math.ceil(maxBottom / A4_SHEET_HEIGHT_PX))
  );
}

export interface PageImageSlice {
  image: PdfPlacedImage;
  leftPx: number;
  topPx: number;
  widthPx: number;
  heightPx: number;
}

export function getImagesIntersectingPage(
  images: PdfPlacedImage[],
  pageIndex: number
): PageImageSlice[] {
  const pageTop = Math.max(0, pageIndex) * A4_SHEET_HEIGHT_PX;
  const pageBottom = pageTop + A4_SHEET_HEIGHT_PX;
  const slices: PageImageSlice[] = [];

  for (const image of images) {
    const box = getPdfImageBoxDimensions(image);
    const imgTop = image.yPx;
    const imgBottom = imgTop + box.heightPx;
    if (imgTop < pageBottom && imgBottom > pageTop) {
      slices.push({
        image,
        leftPx: image.xPx,
        topPx: Math.round(imgTop - pageTop),
        widthPx: box.widthPx,
        heightPx: box.heightPx,
      });
    }
  }

  return slices;
}
