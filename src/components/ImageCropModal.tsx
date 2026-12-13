import React, { useEffect, useRef, useState } from 'react';
import { Check, Crop, RotateCw, RotateCcw, X } from 'lucide-react';
import type { Language } from '../types/ledger';
import { encodeCanvasWithinBudget } from '../utils/imageAssets';
import {
  computePixelCropRegion,
  CROP_ASPECT_RATIOS,
  CropAspectPreset,
  CropHandle,
  CropRect,
  fitAspectCropRect,
  getRotatedDimensions,
  moveCropRect,
  normalizeRotationDeg,
  resizeCropRect,
} from '../utils/imageCrop';
import { DismissibleOverlay } from './DismissibleOverlay';

interface ImageCropModalProps {
  open: boolean;
  source: File | string | null;
  lang: Language;
  maxWidth?: number;
  maxHeight?: number;
  titleEn?: string;
  titleBn?: string;
  onApply: (dataUrl: string) => void;
  onCancel: () => void;
}

const ASPECT_OPTIONS: Array<{ id: CropAspectPreset; labelEn: string; labelBn: string }> = [
  { id: 'free', labelEn: 'Free', labelBn: 'মুক্ত' },
  { id: '16:9', labelEn: '16:9', labelBn: '১৬:৯' },
  { id: '4:3', labelEn: '4:3', labelBn: '৪:৩' },
  { id: '3:2', labelEn: '3:2', labelBn: '৩:২' },
  { id: '1:1', labelEn: '1:1', labelBn: '১:১' },
];

export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  open,
  source,
  lang,
  maxWidth = 720,
  maxHeight = 420,
  titleEn = 'Crop Image Before Uploading',
  titleBn = 'আপলোডের আগে ছবি ক্রপ করুন',
  onApply,
  onCancel,
}) => {
  const isBn = lang === 'bn';
  const stageRef = useRef<HTMLDivElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [rotationDeg, setRotationDeg] = useState<0 | 90 | 180 | 270>(0);
  const [aspectPreset, setAspectPreset] = useState<CropAspectPreset>('free');
  const [cropRect, setCropRect] = useState<CropRect>({ x: 0, y: 0, width: 1, height: 1 });
  const [loadErr, setLoadErr] = useState('');
  const [applying, setApplying] = useState(false);

  const dragRef = useRef<{
    mode: 'move' | CropHandle;
    startClientX: number;
    startClientY: number;
    startRect: CropRect;
    stageW: number;
    stageH: number;
  } | null>(null);

  // Decode selected File or Data URL into an offscreen HTMLImageElement + display preview
  useEffect(() => {
    if (!open || !source) {
      setPreviewUrl('');
      setNaturalSize(null);
      setLoadErr('');
      loadedImgRef.current = null;
      return;
    }

    let cancelled = false;
    let objectUrlToRevoke: string | null = null;
    setLoadErr('');
    setNaturalSize(null);
    setRotationDeg(0);
    setAspectPreset('free');
    setCropRect({ x: 0, y: 0, width: 1, height: 1 });

    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const w = img.naturalWidth || img.width || 400;
      const h = img.naturalHeight || img.height || 300;
      loadedImgRef.current = img;
      setNaturalSize({ w, h });
    };
    img.onerror = () => {
      if (cancelled) return;
      setLoadErr(
        isBn
          ? 'ছবিটি লোড করা যায়নি। অনুগ্রহ করে অন্য একটি ইমেজ ফাইল বেছে নিন।'
          : 'Could not load this image for cropping. Please choose another file.'
      );
    };

    if (typeof source === 'string') {
      setPreviewUrl(source);
      img.src = source;
    } else {
      const objUrl = URL.createObjectURL(source);
      objectUrlToRevoke = objUrl;
      setPreviewUrl(objUrl);
      img.src = objUrl;
    }

    return () => {
      cancelled = true;
      if (objectUrlToRevoke) {
        URL.revokeObjectURL(objectUrlToRevoke);
      }
    };
  }, [open, source, isBn]);

  // Regenerate rotated preview URL whenever rotationDeg changes so crop coordinates match 1:1
  useEffect(() => {
    const img = loadedImgRef.current;
    if (!open || !img || !naturalSize) return;
    if (rotationDeg === 0) {
      if (typeof source === 'string') {
        setPreviewUrl(source);
      } else if (source) {
        const objUrl = URL.createObjectURL(source);
        setPreviewUrl(objUrl);
        return () => URL.revokeObjectURL(objUrl);
      }
      return;
    }

    const rotated = getRotatedDimensions(naturalSize.w, naturalSize.h, rotationDeg);
    const canvas = document.createElement('canvas');
    canvas.width = rotated.width;
    canvas.height = rotated.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotationDeg * Math.PI) / 180);
    ctx.drawImage(img, -naturalSize.w / 2, -naturalSize.h / 2, naturalSize.w, naturalSize.h);
    setPreviewUrl(canvas.toDataURL('image/png'));
  }, [open, source, naturalSize, rotationDeg]);

  const rotatedDims = naturalSize
    ? getRotatedDimensions(naturalSize.w, naturalSize.h, rotationDeg)
    : { width: 400, height: 300 };
  const imageAspect = rotatedDims.width / Math.max(1, rotatedDims.height);
  const pixelPreview = naturalSize
    ? computePixelCropRegion(
        rotatedDims.width,
        rotatedDims.height,
        cropRect,
        maxWidth,
        maxHeight
      )
    : null;

  const handleAspectSelect = (preset: CropAspectPreset) => {
    setAspectPreset(preset);
    const ratio = CROP_ASPECT_RATIOS[preset];
    setCropRect(fitAspectCropRect(rotatedDims.width, rotatedDims.height, ratio));
  };

  const handleRotate90 = () => {
    const nextRot = normalizeRotationDeg(rotationDeg + 90);
    setRotationDeg(nextRot);
    const nextDims = naturalSize
      ? getRotatedDimensions(naturalSize.w, naturalSize.h, nextRot)
      : rotatedDims;
    setCropRect(fitAspectCropRect(nextDims.width, nextDims.height, CROP_ASPECT_RATIOS[aspectPreset]));
  };

  const handleResetCrop = () => {
    setRotationDeg(0);
    setAspectPreset('free');
    setCropRect({ x: 0, y: 0, width: 1, height: 1 });
  };

  const startDrag = (mode: 'move' | CropHandle, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    dragRef.current = {
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startRect: cropRect,
      stageW: rect.width,
      stageH: rect.height,
    };

    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore on synthetic events
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = (e.clientX - drag.startClientX) / drag.stageW;
    const dy = (e.clientY - drag.startClientY) / drag.stageH;
    if (drag.mode === 'move') {
      setCropRect(moveCropRect(drag.startRect, dx, dy));
    } else {
      setCropRect(
        resizeCropRect(
          drag.startRect,
          drag.mode,
          dx,
          dy,
          CROP_ASPECT_RATIOS[aspectPreset],
          imageAspect
        )
      );
    }
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const handleApplyCrop = () => {
    const img = loadedImgRef.current;
    if (!img || !naturalSize) return;
    setApplying(true);
    setLoadErr('');
    try {
      // Build rotated source canvas first
      const rotated = getRotatedDimensions(naturalSize.w, naturalSize.h, rotationDeg);
      const rotCanvas = document.createElement('canvas');
      rotCanvas.width = rotated.width;
      rotCanvas.height = rotated.height;
      const rCtx = rotCanvas.getContext('2d');
      if (!rCtx) throw new Error('Canvas unavailable');
      rCtx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
      rCtx.rotate((rotationDeg * Math.PI) / 180);
      rCtx.drawImage(img, -naturalSize.w / 2, -naturalSize.h / 2, naturalSize.w, naturalSize.h);

      const region = computePixelCropRegion(
        rotated.width,
        rotated.height,
        cropRect,
        maxWidth,
        maxHeight
      );
      const outCanvas = document.createElement('canvas');
      outCanvas.width = region.outW;
      outCanvas.height = region.outH;
      const oCtx = outCanvas.getContext('2d');
      if (!oCtx) throw new Error('Output canvas unavailable');
      oCtx.imageSmoothingEnabled = true;
      oCtx.imageSmoothingQuality = 'high';
      oCtx.drawImage(
        rotCanvas,
        region.sx,
        region.sy,
        region.sw,
        region.sh,
        0,
        0,
        region.outW,
        region.outH
      );

      const encoded = encodeCanvasWithinBudget(outCanvas, { maxWidth, maxHeight });
      if (!encoded.ok) {
        setLoadErr(isBn ? encoded.errorBn : encoded.errorEn);
        setApplying(false);
        return;
      }
      setApplying(false);
      onApply(encoded.dataUrl);
    } catch {
      setApplying(false);
      setLoadErr(
        isBn
          ? 'ছবি ক্রপ করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
          : 'Unable to crop this image. Please try another image.'
      );
    }
  };

  if (!open) return null;

  return (
    <DismissibleOverlay
      isOpen={open}
      onClose={onCancel}
      ariaLabelledBy="image-crop-modal-title"
      overlayClassName="!z-[60] !p-2 sm:!p-4"
    >
      <div
        data-testid="image-crop-modal"
        className="w-full max-w-2xl rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Crop className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <h3
              id="image-crop-modal-title"
              className="text-sm sm:text-base font-bold text-[var(--text-primary)] truncate"
            >
              {isBn ? titleBn : titleEn}
            </h3>
          </div>
          <button
            type="button"
            data-testid="image-crop-close-btn"
            onClick={onCancel}
            aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Aspect Ratio + Rotate Controls */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label={isBn ? 'ক্রপ অনুপাত' : 'Crop aspect ratio'}>
            {ASPECT_OPTIONS.map((opt) => {
              const active = aspectPreset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`image-crop-aspect-${opt.id}`}
                  onClick={() => handleAspectSelect(opt.id)}
                  className={`min-h-[30px] px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--accent)] text-white'
                      : 'bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isBn ? opt.labelBn : opt.labelEn}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="image-crop-rotate-btn"
              onClick={handleRotate90}
              className="min-h-[30px] px-2.5 py-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>{isBn ? '৯০° ঘোরান' : 'Rotate 90°'}</span>
            </button>
            <button
              type="button"
              data-testid="image-crop-reset-btn"
              onClick={handleResetCrop}
              className="min-h-[30px] px-2.5 py-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] font-semibold text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isBn ? 'রিসেট' : 'Reset'}</span>
            </button>
          </div>
        </div>

        {/* Interactive Crop Stage */}
        <div className="flex-1 overflow-auto p-4 sm:p-6 bg-slate-900/95 flex flex-col items-center justify-center min-h-[260px]">
          {loadErr ? (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-800 max-w-md text-center">
              {loadErr}
            </div>
          ) : previewUrl && naturalSize ? (
            <div
              ref={stageRef}
              data-testid="image-crop-stage"
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              style={{
                aspectRatio: `${rotatedDims.width} / ${rotatedDims.height}`,
                touchAction: 'none',
              }}
              className="relative max-w-full max-h-[52vh] overflow-hidden select-none rounded shadow-xl bg-slate-800"
            >
              <img
                src={previewUrl}
                alt={isBn ? 'ক্রপ প্রিভিউ' : 'Crop preview'}
                draggable={false}
                className="w-full h-full object-contain block pointer-events-none select-none"
              />

              {/* Active Crop Frame with Outer Dimming Mask */}
              <div
                data-testid="image-crop-selection"
                onPointerDown={(e) => startDrag('move', e)}
                style={{
                  left: `${cropRect.x * 100}%`,
                  top: `${cropRect.y * 100}%`,
                  width: `${cropRect.width * 100}%`,
                  height: `${cropRect.height * 100}%`,
                  boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.62)',
                }}
                className="absolute border-2 border-white cursor-move"
              >
                {/* Rule of Thirds Gridlines */}
                <div className="pointer-events-none absolute inset-0">
                  <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/35" />
                  <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/35" />
                  <div className="absolute top-1/3 left-0 right-0 h-px bg-white/35" />
                  <div className="absolute top-2/3 left-0 right-0 h-px bg-white/35" />
                </div>

                {/* 4 Corner Drag Handles */}
                {(
                  [
                    { handle: 'nw', pos: '-top-2.5 -left-2.5 cursor-nwse-resize' },
                    { handle: 'ne', pos: '-top-2.5 -right-2.5 cursor-nesw-resize' },
                    { handle: 'sw', pos: '-bottom-2.5 -left-2.5 cursor-nesw-resize' },
                    { handle: 'se', pos: '-bottom-2.5 -right-2.5 cursor-nwse-resize' },
                  ] as const
                ).map(({ handle, pos }) => (
                  <button
                    key={handle}
                    type="button"
                    data-testid={`image-crop-handle-${handle}`}
                    aria-label={isBn ? `ক্রপ কোণ (${handle})` : `Resize crop (${handle})`}
                    onPointerDown={(e) => startDrag(handle, e)}
                    className={`absolute ${pos} w-5 h-5 flex items-center justify-center z-10`}
                  >
                    <span className="w-3.5 h-3.5 rounded-xs bg-white border-2 border-[var(--accent)] shadow" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-300">
              {isBn ? 'ছবি লোড হচ্ছে...' : 'Loading image...'}
            </div>
          )}
        </div>

        {/* Footer Info & Apply */}
        <div className="px-4 sm:px-5 py-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-[var(--text-secondary)]">
            {pixelPreview ? (
              <span className="font-mono-num">
                {isBn ? 'আউটপুট:' : 'Output:'} {pixelPreview.outW} × {pixelPreview.outH} px
              </span>
            ) : (
              <span>
                {isBn
                  ? 'কোণগুলো টেনে ছবির অংশ নির্বাচন করুন'
                  : 'Drag corners or box to select crop area'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[36px] px-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="button"
              data-testid="image-crop-apply-btn"
              disabled={!naturalSize || applying}
              onClick={handleApplyCrop}
              className="min-h-[36px] px-4 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                {applying
                  ? isBn
                    ? 'প্রক্রিয়াকরণ...'
                    : 'Applying...'
                  : isBn
                  ? 'ক্রপ ও সংযুক্ত করুন'
                  : 'Crop & Apply'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </DismissibleOverlay>
  );
};
