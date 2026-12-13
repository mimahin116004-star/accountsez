import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampAttachmentScale,
  DEFAULT_ATTACHMENT_SCALE,
  getScaledAttachmentDimensions,
  MAX_ATTACHMENT_SCALE,
  MIN_ATTACHMENT_SCALE,
} from './imageAssets';
import {
  clampCropRect,
  computePixelCropRegion,
  fitAspectCropRect,
  getRotatedDimensions,
  MIN_CROP_FRACTION,
  moveCropRect,
  normalizeRotationDeg,
  resizeCropRect,
} from './imageCrop';

test('clampCropRect and moveCropRect preserve size while keeping box strictly within image stage', () => {
  const clamped = clampCropRect({ x: -0.2, y: 0.9, width: 0.4, height: 0.3 });
  assert.ok(clamped.x >= 0);
  assert.ok(clamped.y >= 0);
  assert.ok(clamped.x + clamped.width <= 1 + 1e-9);
  assert.ok(clamped.y + clamped.height <= 1 + 1e-9);

  const start = { x: 0.2, y: 0.25, width: 0.5, height: 0.4 };
  const movedRight = moveCropRect(start, 0.8, 0.6);
  assert.ok(Math.abs(movedRight.width - 0.5) < 1e-4);
  assert.ok(Math.abs(movedRight.height - 0.4) < 1e-4);
  assert.ok(Math.abs(movedRight.x - 0.5) < 1e-4);
  assert.ok(Math.abs(movedRight.y - 0.6) < 1e-4);

  const movedTopLeft = moveCropRect(start, -0.5, -0.5);
  assert.equal(movedTopLeft.x, 0);
  assert.equal(movedTopLeft.y, 0);
  assert.ok(Math.abs(movedTopLeft.width - 0.5) < 1e-4);
  assert.ok(Math.abs(movedTopLeft.height - 0.4) < 1e-4);
});

test('fitAspectCropRect centers exact aspect ratio inside landscape and portrait images', () => {
  assert.deepEqual(fitAspectCropRect(800, 600, null), { x: 0, y: 0, width: 1, height: 1 });

  // 1:1 on 800x400 image (aspect 2.0) -> normalized width = 0.5, height = 1
  const squareOnWide = fitAspectCropRect(800, 400, 1);
  assert.ok(Math.abs(squareOnWide.width - 0.5) < 1e-4);
  assert.ok(Math.abs(squareOnWide.height - 1) < 1e-4);
  assert.ok(Math.abs(squareOnWide.x - 0.25) < 1e-4);
  assert.equal(squareOnWide.y, 0);

  // 16:9 on 400x800 portrait image (aspect 0.5) -> normalized width = 1, height = 0.5 / (16/9)
  const wideOnPortrait = fitAspectCropRect(400, 800, 16 / 9);
  assert.ok(Math.abs(wideOnPortrait.width - 1) < 1e-4);
  const expectedH = 0.5 / (16 / 9);
  assert.ok(Math.abs(wideOnPortrait.height - expectedH) < 1e-3);
  assert.ok(Math.abs(wideOnPortrait.y - (1 - expectedH) / 2) < 1e-3);
});

test('resizeCropRect handles all four corner handles freely and with locked aspect ratios', () => {
  const start = { x: 0.2, y: 0.2, width: 0.5, height: 0.5 };

  // Free SE shrink
  const se = resizeCropRect(start, 'se', -0.2, -0.1, null, 1);
  assert.equal(se.x, 0.2);
  assert.equal(se.y, 0.2);
  assert.ok(Math.abs(se.width - 0.3) < 1e-4);
  assert.ok(Math.abs(se.height - 0.4) < 1e-4);

  // Free NW expand past left/top edge clamps cleanly and never goes below MIN_CROP_FRACTION
  const nw = resizeCropRect(start, 'nw', -0.5, 0.48, null, 1);
  assert.equal(nw.x, 0);
  assert.ok(nw.height >= MIN_CROP_FRACTION);
  assert.ok(nw.x + nw.width <= 0.7 + 1e-4);

  // Locked 16:9 on 2:1 image via NE handle preserves locked ratio
  const imageAspect = 2;
  const targetRatio = 16 / 9;
  const neLocked = resizeCropRect(
    { x: 0.2, y: 0.2, width: 0.4, height: (0.4 * imageAspect) / targetRatio },
    'ne',
    0.1,
    -0.05,
    targetRatio,
    imageAspect
  );
  const actualRatio = (neLocked.width * imageAspect) / neLocked.height;
  assert.ok(Math.abs(actualRatio - targetRatio) < 0.02);

  // Locked 1:1 via SW handle stays anchored to NE corner
  const swStart = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
  const swLocked = resizeCropRect(swStart, 'sw', 0.1, -0.1, 1, 1);
  assert.ok(Math.abs(swLocked.width - swLocked.height) < 1e-3);
  assert.ok(Math.abs(swLocked.x + swLocked.width - 0.75) < 1e-3);
  assert.equal(swLocked.y, 0.25);
});

test('normalizeRotationDeg, getRotatedDimensions, and computePixelCropRegion compute accurate bounds', () => {
  assert.equal(normalizeRotationDeg(450), 90);
  assert.equal(normalizeRotationDeg(-90), 270);
  assert.deepEqual(getRotatedDimensions(1200, 800, 90), { width: 800, height: 1200 });
  assert.deepEqual(getRotatedDimensions(1200, 800, 180), { width: 1200, height: 800 });

  const region = computePixelCropRegion(
    1600,
    900,
    { x: 0.25, y: 0.1, width: 0.5, height: 0.5 },
    680,
    380
  );
  assert.equal(region.sx, 400);
  assert.equal(region.sy, 90);
  assert.equal(region.sw, 800);
  assert.equal(region.sh, 450);
  assert.ok(region.outW <= 680);
  assert.ok(region.outH <= 380);
  assert.ok(Math.abs(region.outW / region.outH - 800 / 450) < 0.03);
});

test('clampAttachmentScale and getScaledAttachmentDimensions scale blank-space PDF image predictably', () => {
  assert.equal(clampAttachmentScale(undefined), DEFAULT_ATTACHMENT_SCALE);
  assert.equal(clampAttachmentScale('bad'), DEFAULT_ATTACHMENT_SCALE);
  assert.equal(clampAttachmentScale(10), MIN_ATTACHMENT_SCALE);
  assert.equal(clampAttachmentScale(500), MAX_ATTACHMENT_SCALE);
  assert.equal(clampAttachmentScale(145), 145);

  const def = getScaledAttachmentDimensions(undefined);
  const big = getScaledAttachmentDimensions(200);
  const small = getScaledAttachmentDimensions(50);

  assert.equal(def.boxWidthPx, 280);
  assert.equal(def.maxHeightPx, 180);
  assert.equal(big.boxWidthPx, 560);
  assert.equal(big.maxHeightPx, 360);
  assert.equal(small.boxWidthPx, 140);
  assert.equal(small.maxHeightPx, 90);
});
