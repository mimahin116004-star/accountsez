import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampImageScale,
  clampPdfZoom,
  DEFAULT_IMAGE_SCALE,
  DEFAULT_PDF_ZOOM,
  getScaledLogoDimensions,
  getScaledSignatureDimensions,
  getSignatureRowLayout,
  getUnifiedSignatureSlotDimensions,
  isSupportedImageFile,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_IMAGE_SCALE,
  MAX_PDF_ZOOM,
  MIN_IMAGE_SCALE,
  MIN_PDF_ZOOM,
  sanitizeImageDataUrl,
} from './imageAssets.ts';

test('sanitizeImageDataUrl accepts universal raster and safe SVG data URLs', () => {
  const sampleB64 = 'AAAA';
  for (const mime of [
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/webp',
    'image/gif',
    'image/bmp',
    'image/avif',
    'image/x-icon',
    'image/heic',
  ]) {
    const url = `data:${mime};base64,${sampleB64}`;
    assert.equal(sanitizeImageDataUrl(url), url);
  }

  const safeSvg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="16" fill="#0D6E30"/></svg>',
    'utf8'
  ).toString('base64');
  const safeSvgUrl = `data:image/svg+xml;base64,${safeSvg}`;
  assert.equal(sanitizeImageDataUrl(safeSvgUrl), safeSvgUrl);
});

test('sanitizeImageDataUrl rejects scripts inside SVG, non-image payloads, and oversized URLs', () => {
  const unsafeSvg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    'utf8'
  ).toString('base64');
  assert.equal(sanitizeImageDataUrl(`data:image/svg+xml;base64,${unsafeSvg}`), undefined);

  assert.equal(sanitizeImageDataUrl('data:text/html;base64,AAAA'), undefined);
  assert.equal(sanitizeImageDataUrl('https://example.com/logo.png'), undefined);
  assert.equal(
    sanitizeImageDataUrl(`data:image/png;base64,${'A'.repeat(MAX_IMAGE_DATA_URL_LENGTH + 50)}`),
    undefined
  );
});

test('isSupportedImageFile accepts image/* MIMEs and common image extensions', () => {
  assert.equal(isSupportedImageFile({ type: 'image/jpeg', name: 'logo.jpg' }), true);
  assert.equal(isSupportedImageFile({ type: 'image/webp', name: 'sig.webp' }), true);
  assert.equal(isSupportedImageFile({ type: 'image/svg+xml', name: 'brand.svg' }), true);
  assert.equal(isSupportedImageFile({ type: 'image/gif', name: 'stamp.gif' }), true);
  assert.equal(isSupportedImageFile({ type: 'image/bmp', name: 'scan.bmp' }), true);
  assert.equal(isSupportedImageFile({ type: '', name: 'photo.heic' }), true);
  assert.equal(isSupportedImageFile({ type: 'application/pdf', name: 'doc.pdf' }), false);
  assert.equal(isSupportedImageFile({ type: 'text/plain', name: 'notes.txt' }), false);
});

test('clampImageScale and scaled dimensions stay within valid invoice bounds', () => {
  assert.equal(clampImageScale(undefined), DEFAULT_IMAGE_SCALE);
  assert.equal(clampImageScale('invalid'), DEFAULT_IMAGE_SCALE);
  assert.equal(clampImageScale(10), MIN_IMAGE_SCALE);
  assert.equal(clampImageScale(300), MAX_IMAGE_SCALE);
  assert.equal(clampImageScale(135.4), 135);

  assert.deepEqual(getScaledLogoDimensions(100), { maxWidthPx: 140, maxHeightPx: 52 });
  assert.deepEqual(getScaledLogoDimensions(150), { maxWidthPx: 210, maxHeightPx: 78 });
  assert.deepEqual(getScaledSignatureDimensions(100), { maxWidthPx: 160, maxHeightPx: 56 });
  assert.deepEqual(getScaledSignatureDimensions(50), { maxWidthPx: 80, maxHeightPx: 28 });

  const s50 = getUnifiedSignatureSlotDimensions(50);
  const s100 = getUnifiedSignatureSlotDimensions(100);
  const s180 = getUnifiedSignatureSlotDimensions(180);
  assert.deepEqual(s100, {
    slotWidthPx: 176,
    slotHeightPx: 56,
    imgMaxWidthPx: 164,
    imgMaxHeightPx: 52,
    labelFontSizePx: 10,
  });
  assert.equal(s50.slotWidthPx, 88);
  assert.equal(s50.slotHeightPx, 28);
  assert.equal(s180.slotWidthPx, 317);
  assert.equal(s180.slotHeightPx, 101);
  assert.ok(s180.slotWidthPx * 2 < 700, 'Both slots fit side-by-side in A4 printable width');
});

test('clampPdfZoom enforces preview zoom bounds', () => {
  assert.equal(clampPdfZoom(undefined), DEFAULT_PDF_ZOOM);
  assert.equal(clampPdfZoom(-2), DEFAULT_PDF_ZOOM);
  assert.equal(clampPdfZoom(0.1), MIN_PDF_ZOOM);
  assert.equal(clampPdfZoom(5), MAX_PDF_ZOOM);
  assert.equal(clampPdfZoom(1.375), 1.38);
});

test('getSignatureRowLayout keeps 2 to 5 signature blanks on one A4 horizontal row', () => {
  for (const totalSlots of [2, 3, 4, 5]) {
    const layout = getSignatureRowLayout(160, totalSlots);
    const totalWidth =
      layout.slotWidthPx * totalSlots + layout.gapPx * (totalSlots - 1);
    assert.ok(
      totalWidth <= 700,
      `${totalSlots} signature slots (${totalWidth}px) must fit within single A4 printable row`
    );
  }
});
