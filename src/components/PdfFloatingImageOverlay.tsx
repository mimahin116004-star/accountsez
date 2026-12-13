import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Crop,
  Image as ImageIcon,
  Layers,
  Move,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { Language, PdfPlacedImage } from '../types/ledger';
import { formatNumber } from '../utils/i18n';
import {
  clampAttachmentScale,
  DEFAULT_ATTACHMENT_SCALE,
  MAX_ATTACHMENT_SCALE,
  MIN_ATTACHMENT_SCALE,
} from '../utils/imageAssets';
import {
  A4_SHEET_WIDTH_PX,
  clampPdfImagePosition,
  getPdfImageBoxDimensions,
} from '../utils/pdfPageLayout';

interface PdfFloatingImageOverlayProps {
  images: PdfPlacedImage[];
  sheetScale?: number;
  accentColor: string;
  lang: Language;
  testIdPrefix: 'invoice' | 'reports';
  readOnly?: boolean;
  selectedImageId: string | null;
  onSelectImageId: (id: string | null) => void;
  onLivePreviewImagesChange?: (liveImages: PdfPlacedImage[] | null) => void;
  onCommitPosition: (id: string, xPx: number, yPx: number) => void;
  onCommitScale: (id: string, scale: number) => void;
  onBringToFront?: (id: string) => void;
  onReportNaturalSize?: (id: string, naturalWidth: number, naturalHeight: number) => void;
  onSelectNewFile: (id: string, file: File) => void;
  onRequestReCrop: (img: PdfPlacedImage) => void;
  onRequestRemove: (id: string) => void;
}

export const PdfFloatingImageOverlay: React.FC<PdfFloatingImageOverlayProps> = ({
  images,
  sheetScale = 1,
  accentColor,
  lang,
  testIdPrefix,
  readOnly = false,
  selectedImageId,
  onSelectImageId,
  onLivePreviewImagesChange,
  onCommitPosition,
  onCommitScale,
  onBringToFront,
  onReportNaturalSize,
  onSelectNewFile,
  onRequestReCrop,
  onRequestRemove,
}) => {
  const isBn = lang === 'bn';
  const compactSheet = (sheetScale || 1) < 0.75;

  const [liveDrag, setLiveDrag] = useState<{
    id: string;
    xPx: number;
    yPx: number;
  } | null>(null);
  const [liveResize, setLiveResize] = useState<{
    id: string;
    scale: number;
  } | null>(null);

  const dragSessionRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    startXPx: number;
    startYPx: number;
    widthPx: number;
    heightPx: number;
    moved: boolean;
    curXPx: number;
    curYPx: number;
    scrollEl: HTMLElement | null;
    startScrollLeft: number;
    startScrollTop: number;
    lastClientX: number;
    lastClientY: number;
    edgePushY: number;
  } | null>(null);

  const resizeSessionRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    startScale: number;
    curScale: number;
  } | null>(null);

  const imagesRef = useRef(images);
  imagesRef.current = images;

  useEffect(() => {
    if (!onLivePreviewImagesChange) return;
    if (!liveDrag && !liveResize) {
      onLivePreviewImagesChange(null);
      return;
    }
    const patched = imagesRef.current.map((img) => {
      if (liveDrag && img.id === liveDrag.id) {
        return { ...img, xPx: liveDrag.xPx, yPx: liveDrag.yPx };
      }
      if (liveResize && img.id === liveResize.id) {
        return { ...img, scale: liveResize.scale };
      }
      return img;
    });
    onLivePreviewImagesChange(patched);
  }, [liveDrag, liveResize, onLivePreviewImagesChange]);

  // Smooth edge auto-scroll while dragging an image near top/bottom of preview viewport
  useEffect(() => {
    if (!liveDrag) return;
    let rafId = 0;
    const tick = () => {
      const session = dragSessionRef.current;
      const scrollEl = session?.scrollEl;
      if (!session || !scrollEl || session.id !== liveDrag.id) return;
      const rect = scrollEl.getBoundingClientRect();
      const edgeThreshold = 48;
      let scrollDeltaY = 0;
      if (session.lastClientY > rect.bottom - edgeThreshold) {
        scrollDeltaY = 14;
      } else if (session.lastClientY < rect.top + edgeThreshold) {
        scrollDeltaY = -14;
      }
      if (scrollDeltaY !== 0) {
        const beforeTop = scrollEl.scrollTop;
        scrollEl.scrollTop += scrollDeltaY;
        const actualDelta = scrollEl.scrollTop - beforeTop;
        let pushed = false;
        if (actualDelta === 0) {
          if (scrollDeltaY > 0 && session.curYPx + session.heightPx < 4500) {
            session.edgePushY += 14;
            pushed = true;
          } else if (scrollDeltaY < 0 && session.edgePushY > 0) {
            session.edgePushY = Math.max(0, session.edgePushY - 14);
            pushed = true;
          }
        }
        if (actualDelta !== 0 || pushed) {
          const effScale = Math.max(0.25, sheetScale || 1);
          const dx =
            (session.lastClientX -
              session.startClientX +
              (scrollEl.scrollLeft - session.startScrollLeft)) /
            effScale;
          const dy =
            (session.lastClientY -
              session.startClientY +
              (scrollEl.scrollTop - session.startScrollTop)) /
              effScale +
            session.edgePushY;
          const next = clampPdfImagePosition(
            session.startXPx + dx,
            session.startYPx + dy,
            session.widthPx,
            session.heightPx
          );
          session.curXPx = next.xPx;
          session.curYPx = next.yPx;
          setLiveDrag({ id: session.id, xPx: next.xPx, yPx: next.yPx });
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [liveDrag?.id, sheetScale]);

  if (images.length === 0) return null;

  const effectiveScale = Math.max(0.25, sheetScale || 1);

  return (
    <div
      data-testid={`${testIdPrefix}-floating-images-layer`}
      className="pointer-events-none absolute inset-0 z-25"
    >
      {images.map((img, idx) => {
        const isSelected = !readOnly && selectedImageId === img.id;
        const activeScale =
          liveResize && liveResize.id === img.id
            ? liveResize.scale
            : clampAttachmentScale(img.scale);
        const box = getPdfImageBoxDimensions({
          scale: activeScale,
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
        });
        const activeX =
          liveDrag && liveDrag.id === img.id ? liveDrag.xPx : img.xPx;
        const activeY =
          liveDrag && liveDrag.id === img.id ? liveDrag.yPx : img.yPx;
        const clampedPos = clampPdfImagePosition(
          activeX,
          activeY,
          box.widthPx,
          box.heightPx
        );

        const placeControlsBelow = clampedPos.yPx < 84;
        const horizontalAlignClass =
          clampedPos.xPx < 180
            ? 'left-0'
            : clampedPos.xPx + box.widthPx > A4_SHEET_WIDTH_PX - 180
            ? 'right-0'
            : 'left-1/2 -translate-x-1/2';

        return (
          <div
            key={img.id}
            data-testid={`${testIdPrefix}-placed-image-wrap-${idx}`}
            data-image-id={img.id}
            data-x={clampedPos.xPx}
            data-y={clampedPos.yPx}
            style={{
              left: `${clampedPos.xPx}px`,
              top: `${clampedPos.yPx}px`,
              width: `${box.widthPx}px`,
              zIndex: isSelected ? 40 : 26 + idx,
            }}
            onClick={(e) => {
              if (!readOnly) {
                e.stopPropagation();
              }
            }}
            className="pointer-events-auto absolute select-none"
          >
            {/* Draggable Image Frame */}
            <div
              data-testid={
                idx === 0
                  ? `${testIdPrefix}-attachment-frame`
                  : `${testIdPrefix}-attachment-frame-${idx}`
              }
              onPointerDown={(e) => {
                if (readOnly) return;
                if (e.button !== 0 && e.pointerType === 'mouse') return;
                e.preventDefault();
                e.stopPropagation();
                const scrollEl = (e.currentTarget as HTMLElement).closest(
                  '.overflow-auto'
                ) as HTMLElement | null;
                dragSessionRef.current = {
                  id: img.id,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  startXPx: clampedPos.xPx,
                  startYPx: clampedPos.yPx,
                  widthPx: box.widthPx,
                  heightPx: box.heightPx,
                  moved: false,
                  curXPx: clampedPos.xPx,
                  curYPx: clampedPos.yPx,
                  scrollEl,
                  startScrollLeft: scrollEl?.scrollLeft ?? 0,
                  startScrollTop: scrollEl?.scrollTop ?? 0,
                  lastClientX: e.clientX,
                  lastClientY: e.clientY,
                  edgePushY: 0,
                };
                try {
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                } catch {
                  // ignore synthetic events without active pointerId
                }
              }}
              onPointerMove={(e) => {
                const session = dragSessionRef.current;
                if (!session || session.id !== img.id) return;
                session.lastClientX = e.clientX;
                session.lastClientY = e.clientY;
                const scrollDx = session.scrollEl
                  ? session.scrollEl.scrollLeft - session.startScrollLeft
                  : 0;
                const scrollDy = session.scrollEl
                  ? session.scrollEl.scrollTop - session.startScrollTop
                  : 0;
                const dx = (e.clientX - session.startClientX + scrollDx) / effectiveScale;
                const dy =
                  (e.clientY - session.startClientY + scrollDy) / effectiveScale +
                  session.edgePushY;
                if (!session.moved && Math.hypot(dx, dy) > 3) {
                  session.moved = true;
                  onSelectImageId(img.id);
                }
                if (session.moved) {
                  const next = clampPdfImagePosition(
                    session.startXPx + dx,
                    session.startYPx + dy,
                    session.widthPx,
                    session.heightPx
                  );
                  session.curXPx = next.xPx;
                  session.curYPx = next.yPx;
                  setLiveDrag({ id: img.id, xPx: next.xPx, yPx: next.yPx });
                }
              }}
              onPointerUp={(e) => {
                const session = dragSessionRef.current;
                if (!session || session.id !== img.id) return;
                dragSessionRef.current = null;
                try {
                  if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
                    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
                  }
                } catch {
                  // ignore
                }
                if (session.moved) {
                  setLiveDrag(null);
                  onCommitPosition(img.id, session.curXPx, session.curYPx);
                } else {
                  onSelectImageId(selectedImageId === img.id ? null : img.id);
                }
              }}
              onPointerCancel={() => {
                if (dragSessionRef.current?.id === img.id) {
                  dragSessionRef.current = null;
                  setLiveDrag(null);
                }
              }}
              style={{ touchAction: 'none' }}
              title={
                readOnly
                  ? undefined
                  : isBn
                  ? 'যেকোনো স্থানে টেনে নিন বা আকার/ক্রপ বদলাতে ক্লিক করুন'
                  : 'Drag anywhere on PDF, or click to resize, crop, or change'
              }
              className={`group relative rounded transition-shadow ${
                !readOnly
                  ? isSelected
                    ? 'ring-2 ring-[var(--accent)] ring-offset-2 bg-white/30 cursor-grab active:cursor-grabbing'
                    : 'cursor-grab active:cursor-grabbing hover:ring-2 hover:ring-[var(--accent)]/45 hover:ring-offset-1'
                  : ''
              }`}
            >
              <img
                src={img.dataUrl}
                alt={
                  isBn
                    ? `পিডিএফ সংযুক্ত ছবি ${formatNumber(idx + 1, lang)}`
                    : `PDF attached image ${idx + 1}`
                }
                data-testid={
                  idx === 0
                    ? `${testIdPrefix}-blank-space-image`
                    : `${testIdPrefix}-blank-space-image-${idx}`
                }
                draggable={false}
                onLoad={(e) => {
                  const el = e.currentTarget;
                  if (
                    onReportNaturalSize &&
                    el.naturalWidth > 0 &&
                    el.naturalHeight > 0 &&
                    (!img.naturalWidth || !img.naturalHeight)
                  ) {
                    onReportNaturalSize(img.id, el.naturalWidth, el.naturalHeight);
                  }
                }}
                style={{
                  width: `${box.widthPx}px`,
                  height: `${box.heightPx}px`,
                }}
                className="object-contain rounded select-none block pointer-events-none"
              />

              {/* Subtle Drag Badge (Screen-Only on hover or selection) */}
              {!readOnly && (
                <div
                  className={`no-print pointer-events-none absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/75 text-white inline-flex items-center gap-1 transition-opacity ${
                    isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  } ${compactSheet ? 'text-[14px]' : 'text-[10px]'}`}
                >
                  <Move className={compactSheet ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5'} />
                  <span>{isBn ? 'টানুন' : 'Drag'}</span>
                </div>
              )}

              {/* Bottom-Right Drag-to-Resize Handle (Screen-Only when selected) */}
              {isSelected && (
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-image-resize-handle`}
                  aria-label={isBn ? 'ছবির আকার পরিবর্তন করতে টানুন' : 'Drag to resize image'}
                  title={isBn ? 'টেনে আকার বদলান' : 'Drag corner to resize'}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    resizeSessionRef.current = {
                      id: img.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      startScale: activeScale,
                      curScale: activeScale,
                    };
                    try {
                      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                  }}
                  onPointerMove={(e) => {
                    const session = resizeSessionRef.current;
                    if (!session || session.id !== img.id) return;
                    const dx = (e.clientX - session.startClientX) / effectiveScale;
                    const dy = (e.clientY - session.startClientY) / effectiveScale;
                    const deltaPx = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
                    const nextScale = clampAttachmentScale(
                      session.startScale + (deltaPx / 280) * 100
                    );
                    session.curScale = nextScale;
                    setLiveResize({ id: img.id, scale: nextScale });
                  }}
                  onPointerUp={() => {
                    const session = resizeSessionRef.current;
                    if (!session || session.id !== img.id) return;
                    resizeSessionRef.current = null;
                    setLiveResize(null);
                    onCommitScale(img.id, session.curScale);
                  }}
                  onPointerCancel={() => {
                    if (resizeSessionRef.current?.id === img.id) {
                      resizeSessionRef.current = null;
                      setLiveResize(null);
                    }
                  }}
                  onClick={(e) => e.stopPropagation()}
                  style={{ touchAction: 'none', borderColor: accentColor }}
                  className={`no-print absolute rounded-full bg-white border-2 shadow-md flex items-center justify-center cursor-nwse-resize z-20 ${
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

            {/* In-Place Floating Action Toolbar (Hidden in Print & PDF Export) */}
            {isSelected && (
              <div
                data-testid={`${testIdPrefix}-image-inplace-controls`}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                className={`no-print absolute ${
                  placeControlsBelow ? 'top-full mt-2' : 'bottom-full mb-2'
                } ${horizontalAlignClass} z-50 rounded-xl border border-slate-200 bg-white/98 shadow-xl flex flex-wrap items-center justify-between ${
                  compactSheet
                    ? 'w-[560px] max-w-[740px] px-4 py-3 gap-3 text-[18px]'
                    : 'w-[440px] max-w-[720px] px-2.5 py-2 gap-2 text-[11px]'
                }`}
              >
                <div className={`flex flex-wrap items-center ${compactSheet ? 'gap-2.5' : 'gap-1.5'}`}>
                  <span className="font-semibold text-slate-600">
                    {isBn ? 'আকার' : 'Size'}
                  </span>
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-image-size-dec`}
                    onClick={() => onCommitScale(img.id, activeScale - 15)}
                    aria-label={isBn ? 'ছবি ছোট করুন' : 'Decrease image size'}
                    className={`rounded border border-slate-300 bg-white hover:bg-slate-100 font-bold text-slate-700 cursor-pointer ${
                      compactSheet ? 'w-10 h-10 text-xl' : 'w-6 h-6'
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
                    value={activeScale}
                    onChange={(e) =>
                      setLiveResize({
                        id: img.id,
                        scale: clampAttachmentScale(e.target.value),
                      })
                    }
                    onPointerUp={() => {
                      const next = liveResize?.id === img.id ? liveResize.scale : activeScale;
                      setLiveResize(null);
                      onCommitScale(img.id, next);
                    }}
                    onKeyUp={() => {
                      const next = liveResize?.id === img.id ? liveResize.scale : activeScale;
                      setLiveResize(null);
                      onCommitScale(img.id, next);
                    }}
                    onBlur={() => {
                      if (liveResize?.id === img.id) {
                        const next = liveResize.scale;
                        setLiveResize(null);
                        onCommitScale(img.id, next);
                      }
                    }}
                    className={`accent-[var(--accent)] cursor-pointer ${
                      compactSheet ? 'w-36 h-6' : 'w-20 sm:w-24'
                    }`}
                  />
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-image-size-inc`}
                    onClick={() => onCommitScale(img.id, activeScale + 15)}
                    aria-label={isBn ? 'ছবি বড় করুন' : 'Increase image size'}
                    className={`rounded border border-slate-300 bg-white hover:bg-slate-100 font-bold text-slate-700 cursor-pointer ${
                      compactSheet ? 'w-10 h-10 text-xl' : 'w-6 h-6'
                    }`}
                  >
                    +
                  </button>
                  <span
                    data-testid={`${testIdPrefix}-image-size-value`}
                    className={`font-mono-num font-bold text-slate-800 text-center ${
                      compactSheet ? 'w-16 text-[18px]' : 'w-10'
                    }`}
                  >
                    {formatNumber(activeScale, lang)}%
                  </span>
                  {activeScale !== DEFAULT_ATTACHMENT_SCALE && (
                    <button
                      type="button"
                      data-testid={`${testIdPrefix}-image-size-reset`}
                      onClick={() => onCommitScale(img.id, DEFAULT_ATTACHMENT_SCALE)}
                      title={isBn ? 'মূল আকারে ফেরান' : 'Reset size to 100%'}
                      className={`rounded border border-slate-300 bg-white hover:bg-slate-100 font-semibold text-slate-600 inline-flex items-center cursor-pointer ${
                        compactSheet
                          ? 'px-3 py-2 text-[16px] gap-1.5'
                          : 'px-1.5 py-0.5 text-[10px] gap-0.5'
                      }`}
                    >
                      <RotateCcw className={compactSheet ? 'w-4 h-4' : 'w-2.5 h-2.5'} />
                      <span>{formatNumber(100, lang)}%</span>
                    </button>
                  )}
                </div>

                <div className={`flex flex-wrap items-center ${compactSheet ? 'gap-2' : 'gap-1.5'}`}>
                  <label
                    data-testid={`${testIdPrefix}-image-inplace-change-label`}
                    className={`rounded border border-slate-300 bg-white hover:bg-slate-100 font-semibold text-slate-700 inline-flex items-center cursor-pointer ${
                      compactSheet ? 'px-3.5 py-2 text-[16px] gap-1.5' : 'px-2 py-1 text-[11px] gap-1'
                    }`}
                  >
                    <ImageIcon className={compactSheet ? 'w-4 h-4' : 'w-3 h-3'} />
                    <span>{isBn ? 'বদলান' : 'Change'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      data-testid={`${testIdPrefix}-image-inplace-change-input`}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) onSelectNewFile(img.id, file);
                      }}
                      className="sr-only"
                    />
                  </label>

                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-image-inplace-crop-btn`}
                    onClick={() => onRequestReCrop(img)}
                    className={`rounded border border-slate-300 bg-white hover:bg-slate-100 font-semibold text-slate-700 inline-flex items-center cursor-pointer ${
                      compactSheet ? 'px-3.5 py-2 text-[16px] gap-1.5' : 'px-2 py-1 text-[11px] gap-1'
                    }`}
                  >
                    <Crop className={compactSheet ? 'w-4 h-4' : 'w-3 h-3'} />
                    <span>{isBn ? 'ক্রপ' : 'Crop'}</span>
                  </button>

                  {onBringToFront && images.length > 1 && idx < images.length - 1 && (
                    <button
                      type="button"
                      data-testid={`${testIdPrefix}-image-inplace-front-btn`}
                      onClick={() => onBringToFront(img.id)}
                      title={isBn ? 'সামনে আনুন' : 'Bring to front'}
                      className={`rounded border border-slate-300 bg-white hover:bg-slate-100 font-semibold text-slate-700 inline-flex items-center cursor-pointer ${
                        compactSheet
                          ? 'px-3.5 py-2 text-[16px] gap-1.5'
                          : 'px-2 py-1 text-[11px] gap-1'
                      }`}
                    >
                      <Layers className={compactSheet ? 'w-4 h-4' : 'w-3 h-3'} />
                      <span>{isBn ? 'সামনে' : 'Front'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-image-inplace-remove-btn`}
                    onClick={() => onRequestRemove(img.id)}
                    className={`rounded border border-red-200 bg-red-50 hover:bg-red-100 font-semibold text-red-700 inline-flex items-center cursor-pointer ${
                      compactSheet ? 'px-3.5 py-2 text-[16px] gap-1.5' : 'px-2 py-1 text-[11px] gap-1'
                    }`}
                  >
                    <Trash2 className={compactSheet ? 'w-4 h-4' : 'w-3 h-3'} />
                    <span>{isBn ? 'সরান' : 'Remove'}</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-image-inplace-done-btn`}
                    onClick={() => onSelectImageId(null)}
                    style={{ backgroundColor: accentColor }}
                    className={`rounded font-semibold text-white inline-flex items-center cursor-pointer ${
                      compactSheet ? 'px-3.5 py-2 text-[16px] gap-1.5' : 'px-2 py-1 text-[11px] gap-1'
                    }`}
                  >
                    <Check className={compactSheet ? 'w-4 h-4' : 'w-3 h-3'} />
                    <span>{isBn ? 'সম্পন্ন' : 'Done'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
