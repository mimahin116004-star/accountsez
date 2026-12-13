import React, { useEffect, useRef, useState } from 'react';
import { Crop, Image as ImageIcon, RotateCcw, Trash2, Check } from 'lucide-react';
import type { Language } from '../types/ledger';
import { formatNumber } from '../utils/i18n';
import {
  clampAttachmentScale,
  DEFAULT_ATTACHMENT_SCALE,
  getScaledAttachmentDimensions,
  MAX_ATTACHMENT_SCALE,
  MIN_ATTACHMENT_SCALE,
} from '../utils/imageAssets';

interface PdfAttachmentImageBoxProps {
  imageDataUrl: string;
  imageScale?: number;
  sheetScale?: number;
  accentColor: string;
  lang: Language;
  alt: string;
  testIdPrefix: 'invoice' | 'reports';
  readOnly?: boolean;
  onChangeScale: (nextScale: number) => void;
  onSelectNewFile: (file: File) => void;
  onRequestReCrop: () => void;
  onRequestRemove: () => void;
}

export const PdfAttachmentImageBox: React.FC<PdfAttachmentImageBoxProps> = ({
  imageDataUrl,
  imageScale,
  sheetScale = 1,
  accentColor,
  lang,
  alt,
  testIdPrefix,
  readOnly = false,
  onChangeScale,
  onSelectNewFile,
  onRequestReCrop,
  onRequestRemove,
}) => {
  const isBn = lang === 'bn';
  const [selected, setSelected] = useState(false);
  const [liveScale, setLiveScale] = useState<number>(() => clampAttachmentScale(imageScale));
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const liveScaleRef = useRef(liveScale);
  liveScaleRef.current = liveScale;

  useEffect(() => {
    setLiveScale(clampAttachmentScale(imageScale));
  }, [imageScale]);

  useEffect(() => {
    setNaturalSize(null);
  }, [imageDataUrl]);

  const resizeDragRef = useRef<{
    startClientX: number;
    startClientY: number;
    startScale: number;
  } | null>(null);

  const dims = getScaledAttachmentDimensions(liveScale);
  const snugDims = naturalSize
    ? (() => {
        const factor = Math.min(
          dims.boxWidthPx / Math.max(1, naturalSize.w),
          dims.maxHeightPx / Math.max(1, naturalSize.h)
        );
        return {
          widthPx: Math.max(48, Math.round(naturalSize.w * factor)),
          heightPx: Math.max(32, Math.round(naturalSize.h * factor)),
        };
      })()
    : null;
  const compactSheet = (sheetScale || 1) < 0.75;

  const commitScale = (next: number) => {
    const clamped = clampAttachmentScale(next);
    setLiveScale(clamped);
    onChangeScale(clamped);
  };

  const handleResizePointerDown = (e: React.PointerEvent) => {
    if (readOnly) return;
    e.preventDefault();
    e.stopPropagation();
    setSelected(true);
    resizeDragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startScale: liveScaleRef.current,
    };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
  };

  const handleResizePointerMove = (e: React.PointerEvent) => {
    const drag = resizeDragRef.current;
    if (!drag) return;
    const effective = Math.max(0.25, sheetScale || 1);
    const dx = (e.clientX - drag.startClientX) / effective;
    const dy = (e.clientY - drag.startClientY) / effective;
    const deltaPx = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
    const scaleDelta = (deltaPx / 280) * 100;
    const next = clampAttachmentScale(drag.startScale + scaleDelta);
    setLiveScale(next);
    liveScaleRef.current = next;
  };

  const handleResizePointerUp = () => {
    if (!resizeDragRef.current) return;
    resizeDragRef.current = null;
    onChangeScale(clampAttachmentScale(liveScaleRef.current));
  };

  return (
    <div
      className="flex flex-col items-center gap-2"
      onClick={(e) => {
        if (!readOnly) {
          e.stopPropagation();
        }
      }}
    >
      {/* Image Frame with In-Place Click-to-Select & Drag-to-Resize Handle */}
      <div
        data-testid={`${testIdPrefix}-attachment-frame`}
        onClick={(e) => {
          if (readOnly) return;
          e.stopPropagation();
          setSelected((prev) => !prev);
        }}
        title={
          readOnly
            ? undefined
            : isBn
            ? 'ছবির আকার পরিবর্তন, ক্রপ বা বদলাতে ক্লিক করুন'
            : 'Click image to resize, crop, or change in place'
        }
        className={`relative inline-flex items-center justify-center rounded transition-all max-w-full ${
          !readOnly
            ? selected
              ? 'ring-2 ring-[var(--accent)] ring-offset-2 p-0.5 bg-slate-50/40'
              : 'cursor-pointer hover:ring-2 hover:ring-[var(--accent)]/40 hover:ring-offset-1'
            : ''
        }`}
      >
        <img
          src={imageDataUrl}
          alt={alt}
          data-testid={`${testIdPrefix}-blank-space-image`}
          draggable={false}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
            }
          }}
          style={
            snugDims
              ? {
                  width: `${snugDims.widthPx}px`,
                  maxWidth: '100%',
                  maxHeight: `${dims.maxHeightPx}px`,
                  height: 'auto',
                }
              : {
                  width: `${dims.boxWidthPx}px`,
                  maxWidth: '100%',
                  maxHeight: `${dims.maxHeightPx}px`,
                  height: 'auto',
                }
          }
          className="object-contain rounded select-none block"
        />

        {/* Bottom-Right In-Place Drag-to-Resize Handle (screen-only) */}
        {!readOnly && selected && (
          <button
            type="button"
            data-testid={`${testIdPrefix}-image-resize-handle`}
            aria-label={isBn ? 'ছবির আকার পরিবর্তন করতে টানুন' : 'Drag to resize image'}
            title={isBn ? 'টেনে আকার বদলান' : 'Drag corner to resize'}
            onPointerDown={handleResizePointerDown}
            onPointerMove={handleResizePointerMove}
            onPointerUp={handleResizePointerUp}
            onPointerCancel={handleResizePointerUp}
            onClick={(e) => e.stopPropagation()}
            style={{ touchAction: 'none', borderColor: accentColor }}
            className={`no-print absolute rounded-full bg-white border-2 shadow-md flex items-center justify-center cursor-nwse-resize z-10 ${
              compactSheet
                ? '-bottom-3.5 -right-3.5 w-10 h-10'
                : '-bottom-2.5 -right-2.5 w-6 h-6'
            }`}
          >
            <span
              className={compactSheet ? 'w-3.5 h-3.5 rounded-xs' : 'w-2 h-2 rounded-xs'}
              style={{ backgroundColor: accentColor }}
            />
          </button>
        )}
      </div>

      {/* In-Place Image Controls Bar (Resize, Change, Re-Crop, Remove — Hidden on Print/PDF) */}
      {!readOnly && selected && (
        <div
          data-testid={`${testIdPrefix}-image-inplace-controls`}
          onClick={(e) => e.stopPropagation()}
          className={`no-print w-full rounded-lg border border-slate-200 bg-slate-50/95 flex flex-wrap items-center justify-between shadow-xs ${
            compactSheet
              ? 'max-w-[660px] px-4 py-3 gap-3 text-[19px]'
              : 'max-w-[540px] px-2.5 py-2 gap-2 text-[11px]'
          }`}
        >
          <div className={`flex flex-wrap items-center ${compactSheet ? 'gap-2.5' : 'gap-1.5'}`}>
            <span className="font-semibold text-slate-600">
              {isBn ? 'ছবির আকার' : 'Size'}
            </span>
            <button
              type="button"
              data-testid={`${testIdPrefix}-image-size-dec`}
              onClick={() => commitScale(liveScale - 15)}
              aria-label={isBn ? 'ছবি ছোট করুন' : 'Decrease image size'}
              className={`rounded border border-slate-300 bg-white hover:bg-slate-100 font-bold text-slate-700 cursor-pointer ${
                compactSheet ? 'w-11 h-11 text-xl' : 'w-6 h-6'
              }`}
            >
              −
            </button>
            <input
              type="range"
              data-testid={`${testIdPrefix}-image-size-slider`}
              aria-label={isBn ? 'ছবির আকার স্লাইডার' : 'Attachment image size slider'}
              min={MIN_ATTACHMENT_SCALE}
              max={MAX_ATTACHMENT_SCALE}
              step={5}
              value={liveScale}
              onChange={(e) => setLiveScale(clampAttachmentScale(e.target.value))}
              onPointerUp={() => onChangeScale(clampAttachmentScale(liveScaleRef.current))}
              onKeyUp={() => onChangeScale(clampAttachmentScale(liveScaleRef.current))}
              onBlur={() => onChangeScale(clampAttachmentScale(liveScaleRef.current))}
              className={`accent-[var(--accent)] cursor-pointer ${
                compactSheet ? 'w-44 h-6' : 'w-24 sm:w-28'
              }`}
            />
            <button
              type="button"
              data-testid={`${testIdPrefix}-image-size-inc`}
              onClick={() => commitScale(liveScale + 15)}
              aria-label={isBn ? 'ছবি বড় করুন' : 'Increase image size'}
              className={`rounded border border-slate-300 bg-white hover:bg-slate-100 font-bold text-slate-700 cursor-pointer ${
                compactSheet ? 'w-11 h-11 text-xl' : 'w-6 h-6'
              }`}
            >
              +
            </button>
            <span
              data-testid={`${testIdPrefix}-image-size-value`}
              className={`font-mono-num font-bold text-slate-800 text-center ${
                compactSheet ? 'w-16 text-[19px]' : 'w-10'
              }`}
            >
              {formatNumber(liveScale, lang)}%
            </span>
            {liveScale !== DEFAULT_ATTACHMENT_SCALE && (
              <button
                type="button"
                data-testid={`${testIdPrefix}-image-size-reset`}
                onClick={() => commitScale(DEFAULT_ATTACHMENT_SCALE)}
                title={isBn ? 'মূল আকারে ফেরান' : 'Reset size to 100%'}
                className={`rounded border border-slate-300 bg-white hover:bg-slate-100 font-semibold text-slate-600 inline-flex items-center cursor-pointer ${
                  compactSheet ? 'px-3 py-2 text-[17px] gap-1.5' : 'px-1.5 py-0.5 text-[10px] gap-0.5'
                }`}
              >
                <RotateCcw className={compactSheet ? 'w-4 h-4' : 'w-2.5 h-2.5'} />
                <span>{formatNumber(100, lang)}%</span>
              </button>
            )}
          </div>

          <div className={`flex flex-wrap items-center ${compactSheet ? 'gap-2.5' : 'gap-1.5'}`}>
            <label
              data-testid={`${testIdPrefix}-image-inplace-change-label`}
              className={`rounded border border-slate-300 bg-white hover:bg-slate-100 font-semibold text-slate-700 inline-flex items-center cursor-pointer ${
                compactSheet ? 'px-4 py-2.5 text-[18px] gap-2' : 'px-2 py-1 text-[11px] gap-1'
              }`}
            >
              <ImageIcon className={compactSheet ? 'w-5 h-5' : 'w-3 h-3'} />
              <span>{isBn ? 'বদলান' : 'Change'}</span>
              <input
                type="file"
                accept="image/*"
                data-testid={`${testIdPrefix}-image-inplace-change-input`}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) onSelectNewFile(file);
                }}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              data-testid={`${testIdPrefix}-image-inplace-crop-btn`}
              onClick={onRequestReCrop}
              className={`rounded border border-slate-300 bg-white hover:bg-slate-100 font-semibold text-slate-700 inline-flex items-center cursor-pointer ${
                compactSheet ? 'px-4 py-2.5 text-[18px] gap-2' : 'px-2 py-1 text-[11px] gap-1'
              }`}
            >
              <Crop className={compactSheet ? 'w-5 h-5' : 'w-3 h-3'} />
              <span>{isBn ? 'ক্রপ' : 'Crop'}</span>
            </button>

            <button
              type="button"
              data-testid={`${testIdPrefix}-image-inplace-remove-btn`}
              onClick={onRequestRemove}
              className={`rounded border border-red-200 bg-red-50 hover:bg-red-100 font-semibold text-red-700 inline-flex items-center cursor-pointer ${
                compactSheet ? 'px-4 py-2.5 text-[18px] gap-2' : 'px-2 py-1 text-[11px] gap-1'
              }`}
            >
              <Trash2 className={compactSheet ? 'w-5 h-5' : 'w-3 h-3'} />
              <span>{isBn ? 'সরান' : 'Remove'}</span>
            </button>

            <button
              type="button"
              data-testid={`${testIdPrefix}-image-inplace-done-btn`}
              onClick={() => setSelected(false)}
              style={{ backgroundColor: accentColor }}
              className={`rounded font-semibold text-white inline-flex items-center cursor-pointer ${
                compactSheet ? 'px-4 py-2.5 text-[18px] gap-2' : 'px-2 py-1 text-[11px] gap-1'
              }`}
            >
              <Check className={compactSheet ? 'w-5 h-5' : 'w-3 h-3'} />
              <span>{isBn ? 'সম্পন্ন' : 'Done'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
