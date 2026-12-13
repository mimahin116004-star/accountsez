export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CropHandle = 'nw' | 'ne' | 'sw' | 'se';
export type CropAspectPreset = 'free' | '16:9' | '4:3' | '1:1' | '3:2';

export const CROP_ASPECT_RATIOS: Record<CropAspectPreset, number | null> = {
  free: null,
  '16:9': 16 / 9,
  '4:3': 4 / 3,
  '1:1': 1,
  '3:2': 3 / 2,
};

export const MIN_CROP_FRACTION = 0.08;

export function clampCropRect(
  rect: CropRect,
  minSize: number = MIN_CROP_FRACTION
): CropRect {
  const safeMin = Math.min(0.5, Math.max(0.02, minSize));
  const width = Math.min(1, Math.max(safeMin, Number.isFinite(rect.width) ? rect.width : 1));
  const height = Math.min(1, Math.max(safeMin, Number.isFinite(rect.height) ? rect.height : 1));
  const x = Math.min(1 - width, Math.max(0, Number.isFinite(rect.x) ? rect.x : 0));
  const y = Math.min(1 - height, Math.max(0, Number.isFinite(rect.y) ? rect.y : 0));
  return {
    x: Math.round(x * 10000) / 10000,
    y: Math.round(y * 10000) / 10000,
    width: Math.round(width * 10000) / 10000,
    height: Math.round(height * 10000) / 10000,
  };
}

export function moveCropRect(rect: CropRect, dx: number, dy: number): CropRect {
  const clamped = clampCropRect(rect);
  const nextX = Math.min(1 - clamped.width, Math.max(0, clamped.x + dx));
  const nextY = Math.min(1 - clamped.height, Math.max(0, clamped.y + dy));
  return {
    ...clamped,
    x: Math.round(nextX * 10000) / 10000,
    y: Math.round(nextY * 10000) / 10000,
  };
}

export function fitAspectCropRect(
  imageWidth: number,
  imageHeight: number,
  aspectRatio: number | null
): CropRect {
  if (!aspectRatio || aspectRatio <= 0 || imageWidth <= 0 || imageHeight <= 0) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  const imageAspect = imageWidth / imageHeight;
  let width = 1;
  let height = 1;
  if (imageAspect > aspectRatio) {
    // Image is wider than target aspect -> height full, width narrower
    width = aspectRatio / imageAspect;
    height = 1;
  } else {
    // Image is taller than target aspect -> width full, height shorter
    width = 1;
    height = imageAspect / aspectRatio;
  }
  return clampCropRect({
    x: (1 - width) / 2,
    y: (1 - height) / 2,
    width,
    height,
  });
}

export function resizeCropRect(
  rect: CropRect,
  handle: CropHandle,
  dx: number,
  dy: number,
  aspectRatio: number | null,
  imageAspect: number = 1,
  minSize: number = MIN_CROP_FRACTION
): CropRect {
  const base = clampCropRect(rect, minSize);
  const right = base.x + base.width;
  const bottom = base.y + base.height;

  if (!aspectRatio || aspectRatio <= 0 || imageAspect <= 0) {
    let x = base.x;
    let y = base.y;
    let width = base.width;
    let height = base.height;

    if (handle === 'nw' || handle === 'sw') {
      const nextX = Math.min(right - minSize, Math.max(0, base.x + dx));
      width = right - nextX;
      x = nextX;
    } else {
      const nextRight = Math.max(base.x + minSize, Math.min(1, right + dx));
      width = nextRight - base.x;
    }

    if (handle === 'nw' || handle === 'ne') {
      const nextY = Math.min(bottom - minSize, Math.max(0, base.y + dy));
      height = bottom - nextY;
      y = nextY;
    } else {
      const nextBottom = Math.max(base.y + minSize, Math.min(1, bottom + dy));
      height = nextBottom - base.y;
    }

    return clampCropRect({ x, y, width, height }, minSize);
  }

  // Normalized ratio: width / height = aspectRatio / imageAspect
  const normRatio = aspectRatio / imageAspect;
  const anchorX = handle === 'nw' || handle === 'sw' ? right : base.x;
  const anchorY = handle === 'nw' || handle === 'ne' ? bottom : base.y;

  const maxAvailW = handle === 'nw' || handle === 'sw' ? anchorX : 1 - anchorX;
  const maxAvailH = handle === 'nw' || handle === 'ne' ? anchorY : 1 - anchorY;
  const maxWidthByBounds = Math.min(maxAvailW, maxAvailH * normRatio);
  const minW = Math.max(minSize, minSize * normRatio);

  const rawWidth =
    handle === 'nw' || handle === 'sw' ? base.width - dx : base.width + dx;
  const rawWidthFromY =
    (handle === 'nw' || handle === 'ne' ? base.height - dy : base.height + dy) * normRatio;
  const chosenRawW =
    Math.abs(dx) >= Math.abs(dy * normRatio) ? rawWidth : rawWidthFromY;

  const width = Math.min(maxWidthByBounds, Math.max(minW, chosenRawW));
  const height = width / normRatio;

  const x = handle === 'nw' || handle === 'sw' ? anchorX - width : anchorX;
  const y = handle === 'nw' || handle === 'ne' ? anchorY - height : anchorY;

  return clampCropRect({ x, y, width, height }, minSize);
}

export function normalizeRotationDeg(deg: number): 0 | 90 | 180 | 270 {
  const mod = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

export function getRotatedDimensions(
  naturalWidth: number,
  naturalHeight: number,
  rotationDeg: number
): { width: number; height: number } {
  const rot = normalizeRotationDeg(rotationDeg);
  if (rot === 90 || rot === 270) {
    return { width: naturalHeight, height: naturalWidth };
  }
  return { width: naturalWidth, height: naturalHeight };
}

export function computePixelCropRegion(
  rotatedWidth: number,
  rotatedHeight: number,
  rect: CropRect,
  maxOutputWidth = 720,
  maxOutputHeight = 420
): {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  outW: number;
  outH: number;
} {
  const safe = clampCropRect(rect);
  const sx = Math.max(0, Math.round(safe.x * rotatedWidth));
  const sy = Math.max(0, Math.round(safe.y * rotatedHeight));
  const sw = Math.max(1, Math.min(rotatedWidth - sx, Math.round(safe.width * rotatedWidth)));
  const sh = Math.max(1, Math.min(rotatedHeight - sy, Math.round(safe.height * rotatedHeight)));

  const scale = Math.min(1, maxOutputWidth / sw, maxOutputHeight / sh);
  const outW = Math.max(24, Math.round(sw * scale));
  const outH = Math.max(24, Math.round(sh * scale));

  return { sx, sy, sw, sh, outW, outH };
}
