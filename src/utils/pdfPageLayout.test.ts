import assert from 'node:assert/strict';
import test from 'node:test';
import {
  A4_SHEET_HEIGHT_PX,
  A4_SHEET_WIDTH_PX,
  clampPdfImagePosition,
  computeDefaultNewImagePosition,
  computeRequiredA4PageCount,
  getImagesIntersectingPage,
  getPdfImageBoxDimensions,
  normalizePdfImagesWithLegacyFallback,
  sanitizePdfPlacedImages,
} from './pdfPageLayout.ts';

const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

test('computeRequiredA4PageCount expands to page 2+ on overflow and reflows back to 1 page when shortened', () => {
  const shortFlowHeight = 820;

  // Fits on Page 1 cleanly
  assert.equal(computeRequiredA4PageCount(shortFlowHeight, []), 1);

  const imgOnPage1 = sanitizePdfPlacedImages([
    {
      id: 'img-1',
      dataUrl: SAMPLE_PNG_DATA_URL,
      xPx: 200,
      yPx: 640,
      scale: 100,
      naturalWidth: 280,
      naturalHeight: 160,
    },
  ]);
  assert.equal(computeRequiredA4PageCount(shortFlowHeight, imgOnPage1), 1);

  // Adding a second image dragged onto Page 2 expands to 2 pages
  const withOverflowImage = sanitizePdfPlacedImages([
    ...imgOnPage1,
    {
      id: 'img-2',
      dataUrl: SAMPLE_PNG_DATA_URL,
      xPx: 140,
      yPx: 1180,
      scale: 100,
      naturalWidth: 280,
      naturalHeight: 160,
    },
  ]);
  assert.equal(computeRequiredA4PageCount(shortFlowHeight, withOverflowImage), 2);

  // Dragging that image back up onto Page 1 immediately collapses back to 1 page
  const draggedBackToPage1 = sanitizePdfPlacedImages([
    imgOnPage1[0],
    {
      ...withOverflowImage[1],
      yPx: 880,
    },
  ]);
  assert.equal(computeRequiredA4PageCount(shortFlowHeight, draggedBackToPage1), 1);

  // Resizing an image on bottom of Page 1 past 1123px spills to Page 2, shrinking returns to 1 page
  const enlargedOverflow = sanitizePdfPlacedImages([
    {
      id: 'img-grow',
      dataUrl: SAMPLE_PNG_DATA_URL,
      xPx: 120,
      yPx: 920,
      scale: 200,
      naturalWidth: 280,
      naturalHeight: 200,
    },
  ]);
  assert.equal(computeRequiredA4PageCount(shortFlowHeight, enlargedOverflow), 2);

  const shrunkBack = sanitizePdfPlacedImages([
    {
      ...enlargedOverflow[0],
      scale: 60,
    },
  ]);
  assert.equal(computeRequiredA4PageCount(shortFlowHeight, shrunkBack), 1);
});

test('clampPdfImagePosition keeps dragged coordinates inside 794px A4 width and allows multi-page vertical placement', () => {
  const box = getPdfImageBoxDimensions({
    scale: 100,
    naturalWidth: 280,
    naturalHeight: 180,
  });

  const clampedNegative = clampPdfImagePosition(-50, -30, box.widthPx, box.heightPx);
  assert.equal(clampedNegative.xPx, 0);
  assert.equal(clampedNegative.yPx, 0);

  const clampedRight = clampPdfImagePosition(1000, 1400, box.widthPx, box.heightPx);
  assert.equal(clampedRight.xPx, A4_SHEET_WIDTH_PX - box.widthPx);
  assert.equal(clampedRight.yPx, 1400);
});

test('getImagesIntersectingPage maps page 2 and cross-page boundary slices cleanly', () => {
  const images = sanitizePdfPlacedImages([
    {
      id: 'page1-only',
      dataUrl: SAMPLE_PNG_DATA_URL,
      xPx: 40,
      yPx: 300,
      scale: 100,
      naturalWidth: 200,
      naturalHeight: 120,
    },
    {
      id: 'straddling',
      dataUrl: SAMPLE_PNG_DATA_URL,
      xPx: 120,
      yPx: A4_SHEET_HEIGHT_PX - 40,
      scale: 100,
      naturalWidth: 240,
      naturalHeight: 140,
    },
    {
      id: 'page2-only',
      dataUrl: SAMPLE_PNG_DATA_URL,
      xPx: 300,
      yPx: A4_SHEET_HEIGHT_PX + 120,
      scale: 100,
      naturalWidth: 220,
      naturalHeight: 120,
    },
  ]);

  const p0 = getImagesIntersectingPage(images, 0);
  assert.deepEqual(
    p0.map((s) => s.image.id),
    ['page1-only', 'straddling']
  );
  assert.equal(p0[1].topPx, A4_SHEET_HEIGHT_PX - 40);

  const p1 = getImagesIntersectingPage(images, 1);
  assert.deepEqual(
    p1.map((s) => s.image.id),
    ['straddling', 'page2-only']
  );
  assert.equal(p1[0].topPx, -40);
  assert.equal(p1[1].topPx, 120);
});

test('normalizePdfImagesWithLegacyFallback migrates legacy single image and avoids overlap on multiple additions', () => {
  const migrated = normalizePdfImagesWithLegacyFallback(undefined, SAMPLE_PNG_DATA_URL, 115);
  assert.equal(migrated.length, 1);
  assert.equal(migrated[0].scale, 115);

  const secondPos = computeDefaultNewImagePosition(migrated, migrated[0].yPx, 280, 175);
  assert.ok(
    Math.abs(secondPos.xPx - migrated[0].xPx) >= 42 ||
      Math.abs(secondPos.yPx - migrated[0].yPx) >= 42
  );
});
