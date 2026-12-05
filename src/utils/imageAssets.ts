import type { CustomBilingualPair, SignaturePosition } from '../types/ledger.ts';

export const DEFAULT_SIGNATURE_POSITION: SignaturePosition = {
  xPct: 74,
  yPct: 86,
};

export const MAX_IMAGE_DATA_URL_LENGTH = 180_000;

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

export function sanitizeImageDataUrl(raw?: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > MAX_IMAGE_DATA_URL_LENGTH) return undefined;
  if (
    /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  ) {
    return trimmed;
  }
  return undefined;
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
      reject(new Error('Failed to decode PNG image'));
    };
    img.src = objectUrl;
  });
}

function renderScaledPng(
  img: HTMLImageElement,
  targetW: number,
  targetH: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(targetW));
  canvas.height = Math.max(1, Math.round(targetH));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

/**
 * Validates and downscales a user-uploaded PNG file on a transparent canvas,
 * preserving alpha transparency while keeping the base64 PNG under Firestore's
 * document budget (`<= 180 KB`).
 */
export async function processPngUpload(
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
  const isPngMime = file.type.toLowerCase() === 'image/png';
  const isPngExt = file.name.toLowerCase().endsWith('.png');
  if (!isPngMime && !isPngExt) {
    return {
      ok: false,
      errorEn: 'Please upload a valid PNG (.png) file with transparent or clean background.',
      errorBn: 'অনুগ্রহ করে একটি সঠিক পিএনজি (.png) ফাইল আপলোড করুন।',
    };
  }

  if (file.size > 8 * 1024 * 1024) {
    return {
      ok: false,
      errorEn: 'PNG file is too large (max 8 MB).',
      errorBn: 'পিএনজি ফাইলটি অনেক বড় (সর্বোচ্চ ৮ মেগাবাইট)।',
    };
  }

  const maxW = options?.maxWidth ?? 420;
  const maxH = options?.maxHeight ?? 180;
  const maxLen = options?.maxDataUrlLen ?? MAX_IMAGE_DATA_URL_LENGTH;

  try {
    const img = await loadImageFromFile(file);
    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) {
      return {
        ok: false,
        errorEn: 'Could not read image dimensions. Please choose another PNG.',
        errorBn: 'ছবির মাপ পড়া যায়নি। অন্য একটি পিএনজি ফাইল বেছে নিন।',
      };
    }

    const baseScale = Math.min(1, maxW / naturalW, maxH / naturalH);
    let dataUrl = '';
    for (const factor of [1, 0.78, 0.6, 0.45, 0.32]) {
      const w = Math.max(24, Math.round(naturalW * baseScale * factor));
      const h = Math.max(16, Math.round(naturalH * baseScale * factor));
      dataUrl = renderScaledPng(img, w, h);
      if (dataUrl.length <= maxLen) {
        return { ok: true, dataUrl };
      }
    }

    return {
      ok: false,
      errorEn: 'PNG image could not be compressed small enough for cloud storage. Use a simpler PNG.',
      errorBn: 'ছবিটি ক্লাউড স্টোরেজের জন্য যথেষ্ট ছোট করা যায়নি। অনুগ্রহ করে হালকা পিএনজি ব্যবহার করুন।',
    };
  } catch {
    return {
      ok: false,
      errorEn: 'Unable to read this PNG image. Please try another file.',
      errorBn: 'এই পিএনজি ছবিটি পড়া যায়নি। অনুগ্রহ করে অন্য একটি ফাইল ব্যবহার করুন।',
    };
  }
}
