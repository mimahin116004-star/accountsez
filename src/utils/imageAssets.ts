import type { CustomBilingualPair, SignaturePosition } from '../types/ledger.ts';

export const DEFAULT_SIGNATURE_POSITION: SignaturePosition = {
  xPct: 74,
  yPct: 86,
};

export const DEFAULT_IMAGE_SCALE = 100;
export const MIN_IMAGE_SCALE = 50;
export const MAX_IMAGE_SCALE = 180;

export function clampImageScale(raw?: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    return DEFAULT_IMAGE_SCALE;
  }
  return Math.round(Math.min(MAX_IMAGE_SCALE, Math.max(MIN_IMAGE_SCALE, num)));
}

export function getScaledLogoDimensions(scale?: unknown): {
  maxWidthPx: number;
  maxHeightPx: number;
} {
  const pct = clampImageScale(scale) / 100;
  return {
    maxWidthPx: Math.round(140 * pct),
    maxHeightPx: Math.round(52 * pct),
  };
}

export function getScaledSignatureDimensions(scale?: unknown): {
  maxWidthPx: number;
  maxHeightPx: number;
} {
  const pct = clampImageScale(scale) / 100;
  return {
    maxWidthPx: Math.round(160 * pct),
    maxHeightPx: Math.round(56 * pct),
  };
}

export function getUnifiedSignatureSlotDimensions(scale?: unknown): {
  slotWidthPx: number;
  slotHeightPx: number;
  imgMaxWidthPx: number;
  imgMaxHeightPx: number;
  labelFontSizePx: number;
} {
  const pct = clampImageScale(scale) / 100;
  const slotWidthPx = Math.round(176 * pct);
  const slotHeightPx = Math.round(56 * pct);
  return {
    slotWidthPx,
    slotHeightPx,
    imgMaxWidthPx: Math.max(36, slotWidthPx - 12),
    imgMaxHeightPx: Math.max(20, slotHeightPx - 4),
    labelFontSizePx: Math.round(Math.max(8, Math.min(15.5, 10 * pct)) * 10) / 10,
  };
}

export function getSignatureRowLayout(
  scale?: unknown,
  totalSlots = 2
): {
  slotWidthPx: number;
  slotHeightPx: number;
  imgMaxWidthPx: number;
  imgMaxHeightPx: number;
  labelFontSizePx: number;
  gapPx: number;
} {
  const base = getUnifiedSignatureSlotDimensions(scale);
  const count = Math.max(2, Math.round(Number(totalSlots) || 2));
  const gapPx = count >= 4 ? 12 : count === 3 ? 16 : 24;
  // A4 width (794px) minus horizontal page padding (~96px) leaves ~686px usable width
  const maxPerSlot = Math.floor((686 - gapPx * (count - 1)) / count);
  const slotWidthPx = Math.max(88, Math.min(base.slotWidthPx, maxPerSlot));
  return {
    slotWidthPx,
    slotHeightPx: base.slotHeightPx,
    imgMaxWidthPx: Math.max(36, slotWidthPx - 12),
    imgMaxHeightPx: base.imgMaxHeightPx,
    labelFontSizePx: base.labelFontSizePx,
    gapPx,
  };
}

export const DEFAULT_ATTACHMENT_SCALE = 100;
export const MIN_ATTACHMENT_SCALE = 35;
export const MAX_ATTACHMENT_SCALE = 240;

export function clampAttachmentScale(raw?: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    return DEFAULT_ATTACHMENT_SCALE;
  }
  return Math.round(Math.min(MAX_ATTACHMENT_SCALE, Math.max(MIN_ATTACHMENT_SCALE, num)));
}

export function getScaledAttachmentDimensions(scale?: unknown): {
  boxWidthPx: number;
  maxHeightPx: number;
} {
  const pct = clampAttachmentScale(scale) / 100;
  return {
    boxWidthPx: Math.min(680, Math.max(84, Math.round(280 * pct))),
    maxHeightPx: Math.min(440, Math.max(60, Math.round(180 * pct))),
  };
}

export const DEFAULT_PDF_ZOOM = 1;
export const MIN_PDF_ZOOM = 0.5;
export const MAX_PDF_ZOOM = 2.25;
export const PDF_ZOOM_STEP = 0.15;

export function clampPdfZoom(raw?: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    return DEFAULT_PDF_ZOOM;
  }
  return Math.round(Math.min(MAX_PDF_ZOOM, Math.max(MIN_PDF_ZOOM, num)) * 100) / 100;
}

export const MAX_IMAGE_DATA_URL_LENGTH = 180_000;

const SUPPORTED_IMAGE_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'bmp',
  'svg',
  'avif',
  'heic',
  'heif',
  'ico',
  'tif',
  'tiff',
]);

export function clampSignaturePosition(
  pos?: Partial<SignaturePosition> | null
): SignaturePosition {
  if (!pos || typeof pos !== 'object') {
    return { ...DEFAULT_SIGNATURE_POSITION };
  }
  const rawX = Number(pos.xPct);
  const rawY = Number(pos.yPct);
  const xPct = Number.isFinite(rawX)
    ? Math.round(Math.min(88, Math.max(8, rawX)) * 10) / 10
    : DEFAULT_SIGNATURE_POSITION.xPct;
  const yPct = Number.isFinite(rawY)
    ? Math.round(Math.min(92, Math.max(12, rawY)) * 10) / 10
    : DEFAULT_SIGNATURE_POSITION.yPct;
  return { xPct, yPct };
}

function decodeBase64Safe(b64: string): string {
  try {
    if (typeof atob === 'function') {
      return atob(b64);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(b64, 'base64').toString('utf8');
    }
  } catch {
    return '';
  }
  return '';
}

export function sanitizeImageDataUrl(raw?: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > MAX_IMAGE_DATA_URL_LENGTH) return undefined;

  const match =
    /^data:image\/(png|webp|jpeg|jpg|gif|bmp|avif|x-icon|vnd\.microsoft\.icon|svg\+xml|heic|heif|tiff?);base64,([A-Za-z0-9+/=]+)$/i.exec(
      trimmed
    );
  if (!match) return undefined;

  const subtype = match[1].toLowerCase();
  if (subtype === 'svg+xml') {
    const decoded = decodeBase64Safe(match[2]);
    if (!decoded || /<script|foreignobject|on\w+\s*=|javascript:/i.test(decoded)) {
      return undefined;
    }
  }

  return trimmed;
}

export function sanitizeCustomBilingualPairs(
  raw?: unknown
): CustomBilingualPair[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CustomBilingualPair[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const en = String((item as CustomBilingualPair).en || '').trim().slice(0, 120);
    const bn = String((item as CustomBilingualPair).bn || '').trim().slice(0, 120);
    if (!en || !bn) continue;
    const key = en.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ en, bn });
    if (out.length >= 200) break;
  }
  return out;
}

export function isSupportedImageFile(file: Pick<File, 'type' | 'name'>): boolean {
  const mime = (file.type || '').toLowerCase().trim();
  if (mime.startsWith('image/')) return true;
  const ext = (file.name.split('.').pop() || '').toLowerCase().trim();
  return SUPPORTED_IMAGE_EXTENSIONS.has(ext);
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode image'));
    };
    img.src = objectUrl;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

function renderScaledImage(
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  mimeType: 'image/png' | 'image/webp' | 'image/jpeg',
  quality?: number,
  opaqueBackground = false
): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(targetW));
  canvas.height = Math.max(1, Math.round(targetH));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (opaqueBackground) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return quality !== undefined
    ? canvas.toDataURL(mimeType, quality)
    : canvas.toDataURL(mimeType);
}

/**
 * Validates and safely downscales any browser-supported image file (PNG, JPG/JPEG,
 * WEBP, GIF, BMP, SVG, AVIF, HEIC/HEIF, ICO, TIFF) while preserving transparency
 * wherever possible and keeping the encoded Data URL within Firestore's document budget.
 */
export async function processImageUpload(
  file: File,
  options?: {
    maxWidth?: number;
    maxHeight?: number;
    maxDataUrlLen?: number;
  }
): Promise<
  | { ok: true; dataUrl: string }
  | { ok: false; errorEn: string; errorBn: string }
> {
  if (!isSupportedImageFile(file)) {
    return {
      ok: false,
      errorEn:
        'Please upload a valid image file (PNG, JPG, JPEG, WEBP, GIF, BMP, SVG, etc.).',
      errorBn:
        'অনুগ্রহ করে একটি সঠিক ইমেজ ফাইল (PNG, JPG, JPEG, WEBP, GIF, SVG ইত্যাদি) আপলোড করুন।',
    };
  }

  if (file.size > 10 * 1024 * 1024) {
    return {
      ok: false,
      errorEn: 'Image file is too large (max 10 MB).',
      errorBn: 'ইমেজ ফাইলটি অনেক বড় (সর্বোচ্চ ১০ মেগাবাইট)।',
    };
  }

  const maxW = options?.maxWidth ?? 420;
  const maxH = options?.maxHeight ?? 180;
  const maxLen = options?.maxDataUrlLen ?? MAX_IMAGE_DATA_URL_LENGTH;
  const isSvg =
    file.type.toLowerCase() === 'image/svg+xml' ||
    file.name.toLowerCase().endsWith('.svg');

  try {
    const img = await loadImageFromFile(file);
    const naturalW = img.naturalWidth || img.width || (isSvg ? maxW : 0);
    const naturalH = img.naturalHeight || img.height || (isSvg ? maxH : 0);
    if (!naturalW || !naturalH) {
      if (isSvg) {
        const rawSvgUrl = await readFileAsDataUrl(file);
        const safeSvg = sanitizeImageDataUrl(rawSvgUrl);
        if (safeSvg && safeSvg.length <= maxLen) {
          return { ok: true, dataUrl: safeSvg };
        }
      }
      return {
        ok: false,
        errorEn: 'Could not read image dimensions. Please choose another image.',
        errorBn: 'ছবির মাপ পড়া যায়নি। অনুগ্রহ করে অন্য একটি ইমেজ ফাইল বেছে নিন।',
      };
    }

    const baseScale = Math.min(1, maxW / naturalW, maxH / naturalH);

    // 1. Prefer PNG first to preserve lossless edges and alpha transparency cleanly
    for (const factor of [1, 0.78, 0.6, 0.45]) {
      const w = Math.max(24, Math.round(naturalW * baseScale * factor));
      const h = Math.max(16, Math.round(naturalH * baseScale * factor));
      const pngUrl = renderScaledImage(img, w, h, 'image/png');
      if (pngUrl.length <= maxLen) {
        return { ok: true, dataUrl: pngUrl };
      }
    }

    // 2. Fall back to WebP (preserves transparency) for detailed raster photos
    for (const [factor, quality] of [
      [1, 0.86],
      [0.82, 0.76],
      [0.65, 0.68],
      [0.48, 0.6],
    ] as const) {
      const w = Math.max(24, Math.round(naturalW * baseScale * factor));
      const h = Math.max(16, Math.round(naturalH * baseScale * factor));
      const webpUrl = renderScaledImage(img, w, h, 'image/webp', quality);
      if (webpUrl.startsWith('data:image/webp;') && webpUrl.length <= maxLen) {
        return { ok: true, dataUrl: webpUrl };
      }
    }

    // 3. Final JPEG fallback on clean white backdrop for high-entropy photos
    for (const [factor, quality] of [
      [1, 0.84],
      [0.8, 0.72],
      [0.6, 0.62],
    ] as const) {
      const w = Math.max(24, Math.round(naturalW * baseScale * factor));
      const h = Math.max(16, Math.round(naturalH * baseScale * factor));
      const jpegUrl = renderScaledImage(img, w, h, 'image/jpeg', quality, true);
      if (jpegUrl.length <= maxLen) {
        return { ok: true, dataUrl: jpegUrl };
      }
    }

    // 4. Compact safe SVG fallback if SVG raster exceeded threshold
    if (isSvg) {
      const rawSvgUrl = await readFileAsDataUrl(file);
      const safeSvg = sanitizeImageDataUrl(rawSvgUrl);
      if (safeSvg && safeSvg.length <= maxLen) {
        return { ok: true, dataUrl: safeSvg };
      }
    }

    return {
      ok: false,
      errorEn:
        'Image could not be compressed small enough for cloud storage. Please use a lighter image.',
      errorBn:
        'ছবিটি ক্লাউড স্টোরেজের জন্য যথেষ্ট ছোট করা যায়নি। অনুগ্রহ করে তুলনামূলক হালকা ইমেজ ব্যবহার করুন।',
    };
  } catch {
    if (isSvg) {
      try {
        const rawSvgUrl = await readFileAsDataUrl(file);
        const safeSvg = sanitizeImageDataUrl(rawSvgUrl);
        if (safeSvg && safeSvg.length <= maxLen) {
          return { ok: true, dataUrl: safeSvg };
        }
      } catch {
        // fall through to standard error
      }
    }
    return {
      ok: false,
      errorEn:
        'Unable to read this image format in your browser. Please try PNG, JPG, WEBP, or SVG.',
      errorBn:
        'আপনার ব্রাউজারে এই ইমেজ ফাইলটি পড়া যায়নি। অনুগ্রহ করে PNG, JPG, WEBP বা SVG ব্যবহার করুন।',
    };
  }
}

export function validateImageFileForUpload(
  file: Pick<File, 'type' | 'name' | 'size'>
): { ok: true } | { ok: false; errorEn: string; errorBn: string } {
  if (!isSupportedImageFile(file)) {
    return {
      ok: false,
      errorEn:
        'Please upload a valid image file (PNG, JPG, JPEG, WEBP, GIF, BMP, SVG, etc.).',
      errorBn:
        'অনুগ্রহ করে একটি সঠিক ইমেজ ফাইল (PNG, JPG, JPEG, WEBP, GIF, SVG ইত্যাদি) আপলোড করুন।',
    };
  }
  if (file.size > 10 * 1024 * 1024) {
    return {
      ok: false,
      errorEn: 'Image file is too large (max 10 MB).',
      errorBn: 'ইমেজ ফাইলটি অনেক বড় (সর্বোচ্চ ১০ মেগাবাইট)।',
    };
  }
  return { ok: true };
}

function renderCanvasScaled(
  sourceCanvas: HTMLCanvasElement,
  targetW: number,
  targetH: number,
  mimeType: 'image/png' | 'image/webp' | 'image/jpeg',
  quality?: number,
  opaqueBackground = false
): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(targetW));
  canvas.height = Math.max(1, Math.round(targetH));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (opaqueBackground) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, 0, 0, canvas.width, canvas.height);
  return quality !== undefined
    ? canvas.toDataURL(mimeType, quality)
    : canvas.toDataURL(mimeType);
}

/**
 * Compresses an already-cropped/rotated canvas into a sanitized Data URL within
 * Firestore's document size budget (PNG -> WebP -> JPEG).
 */
export function encodeCanvasWithinBudget(
  sourceCanvas: HTMLCanvasElement,
  options?: {
    maxWidth?: number;
    maxHeight?: number;
    maxDataUrlLen?: number;
  }
): { ok: true; dataUrl: string } | { ok: false; errorEn: string; errorBn: string } {
  const maxW = options?.maxWidth ?? 720;
  const maxH = options?.maxHeight ?? 420;
  const maxLen = options?.maxDataUrlLen ?? MAX_IMAGE_DATA_URL_LENGTH;
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  if (!srcW || !srcH) {
    return {
      ok: false,
      errorEn: 'Cropped image area is empty.',
      errorBn: 'ক্রপ করা ছবির অংশটি খালি।',
    };
  }

  const baseScale = Math.min(1, maxW / srcW, maxH / srcH);

  for (const factor of [1, 0.78, 0.6, 0.45]) {
    const w = Math.max(24, Math.round(srcW * baseScale * factor));
    const h = Math.max(24, Math.round(srcH * baseScale * factor));
    const pngUrl = renderCanvasScaled(sourceCanvas, w, h, 'image/png');
    if (pngUrl.length <= maxLen) {
      return { ok: true, dataUrl: pngUrl };
    }
  }

  for (const [factor, quality] of [
    [1, 0.86],
    [0.82, 0.76],
    [0.65, 0.68],
    [0.48, 0.6],
  ] as const) {
    const w = Math.max(24, Math.round(srcW * baseScale * factor));
    const h = Math.max(24, Math.round(srcH * baseScale * factor));
    const webpUrl = renderCanvasScaled(sourceCanvas, w, h, 'image/webp', quality);
    if (webpUrl.startsWith('data:image/webp;') && webpUrl.length <= maxLen) {
      return { ok: true, dataUrl: webpUrl };
    }
  }

  for (const [factor, quality] of [
    [1, 0.84],
    [0.8, 0.72],
    [0.6, 0.62],
  ] as const) {
    const w = Math.max(24, Math.round(srcW * baseScale * factor));
    const h = Math.max(24, Math.round(srcH * baseScale * factor));
    const jpegUrl = renderCanvasScaled(sourceCanvas, w, h, 'image/jpeg', quality, true);
    if (jpegUrl.length <= maxLen) {
      return { ok: true, dataUrl: jpegUrl };
    }
  }

  return {
    ok: false,
    errorEn:
      'Cropped image could not be compressed small enough for cloud storage. Please choose a smaller crop or lighter image.',
    errorBn:
      'ক্রপ করা ছবিটি ক্লাউড স্টোরেজের জন্য যথেষ্ট ছোট করা যায়নি। অনুগ্রহ করে ছোট অংশ ক্রপ করুন বা হালকা ছবি ব্যবহার করুন।',
  };
}

/**
 * Backward-compatible alias — now accepts any valid image format (`image/*`).
 */
export const processPngUpload = processImageUpload;
