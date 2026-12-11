import assert from 'node:assert/strict';
import test from 'node:test';
import {
  contrastRatio,
  extractThemeFromRgbaPixels,
  getCompanionThemeForGradient,
  PRESET_GRADIENT_OPTIONS,
  resolveGradientCss,
  resolvePdfThemePalette,
  SOLID_THEME_OPTIONS,
} from './themeStudio.ts';

test('SOLID_THEME_OPTIONS retains all 4 original themes and adds extra solid presets', () => {
  const ids = SOLID_THEME_OPTIONS.map((o) => o.id);
  for (const orig of ['emerald', 'indigo', 'amber', 'slate']) {
    assert.ok(ids.includes(orig as never), `Missing original preset: ${orig}`);
  }
  assert.ok(SOLID_THEME_OPTIONS.length >= 8);
  for (const preset of SOLID_THEME_OPTIONS) {
    assert.ok(
      contrastRatio(preset.tokens.accent, '#FFFFFF') >= 4.5,
      `Preset ${preset.id} accent contrast with white text must be >= 4.5`
    );
  }
});

test('extractThemeFromRgbaPixels extracts swatches and enforces WCAG AA contrast even for bright pastel images', () => {
  // Build an 8x8 RGBA buffer containing bright yellow-cyan brand banner pixels + muted slate
  const pixels: number[] = [];
  for (let i = 0; i < 40; i++) {
    pixels.push(240, 210, 40, 255); // bright yellow (low contrast if used raw)
  }
  for (let i = 0; i < 16; i++) {
    pixels.push(14, 165, 233, 255); // vibrant sky blue
  }
  for (let i = 0; i < 8; i++) {
    pixels.push(90, 110, 130, 255); // muted slate
  }

  const theme = extractThemeFromRgbaPixels(pixels, 'brand_banner');
  assert.match(theme.dominantHex, /^#[0-9A-F]{6}$/);
  assert.match(theme.vibrantHex, /^#[0-9A-F]{6}$/);
  assert.match(theme.mutedHex, /^#[0-9A-F]{6}$/);

  assert.ok(contrastRatio(theme.accentHex, '#FFFFFF') >= 4.5);
  assert.ok(contrastRatio(theme.accentInkHex, '#FFFFFF') >= 4.5);
  assert.ok(contrastRatio(theme.textPrimaryHex, '#FFFFFF') >= 7.0);
  assert.ok(contrastRatio(theme.textMutedHex, '#FFFFFF') >= 4.5);
});

test('resolveGradientCss and getCompanionThemeForGradient map presets cleanly', () => {
  assert.equal(resolveGradientCss('emerald', 'none'), null);
  const derived = resolveGradientCss('violet', 'theme-derived');
  assert.ok(derived && derived.startsWith('linear-gradient('));

  for (const grad of PRESET_GRADIENT_OPTIONS.filter((g) => g.id !== 'none' && !g.isDerived)) {
    const css = resolveGradientCss('emerald', grad.id);
    assert.ok(css && css.includes('linear-gradient('));
  }

  assert.equal(getCompanionThemeForGradient('royal-twilight', 'emerald'), 'violet');
  assert.equal(getCompanionThemeForGradient('berry-rose', 'emerald'), 'rose');
  assert.equal(getCompanionThemeForGradient('ocean-breeze', 'emerald'), 'cobalt');

  const customTheme = extractThemeFromRgbaPixels([180, 40, 80, 255, 60, 20, 120, 255]);
  const imgGrad = resolveGradientCss('custom', 'image-extracted', customTheme);
  assert.ok(imgGrad && imgGrad.includes('linear-gradient('));
});

test('resolvePdfThemePalette matches solid, gradient, custom image, and none themes with readable contrast', () => {
  const violetSolid = resolvePdfThemePalette({ theme: 'violet', themeMode: 'solid', themeGradient: 'none' });
  assert.equal(violetSolid.themeId, 'violet');
  assert.equal(violetSolid.accent, '#6D28D9');
  assert.equal(violetSolid.accentSoft, '#EDE9FE');
  assert.equal(violetSolid.headerGradient, null);

  const royalGradient = resolvePdfThemePalette({
    theme: 'violet',
    themeMode: 'gradient',
    themeGradient: 'royal-twilight',
  });
  assert.equal(royalGradient.themeId, 'violet');
  assert.ok(royalGradient.headerGradient && royalGradient.headerGradient.includes('#1E3A8A'));

  const roseSolidIgnoringStaleGrad = resolvePdfThemePalette({
    theme: 'rose',
    themeMode: 'solid',
    themeGradient: 'royal-twilight',
  });
  assert.equal(roseSolidIgnoringStaleGrad.accent, '#BE123C');
  assert.equal(roseSolidIgnoringStaleGrad.headerGradient, null);

  const customTheme = extractThemeFromRgbaPixels([25, 95, 190, 255, 18, 60, 140, 255]);
  const customPdf = resolvePdfThemePalette({
    theme: 'custom',
    themeMode: 'gradient',
    themeGradient: 'image-extracted',
    customTheme,
  });
  assert.equal(customPdf.themeId, 'custom');
  assert.equal(customPdf.accent, customTheme.accentHex);
  assert.ok(contrastRatio(customPdf.accent, '#FFFFFF') >= 4.5);
  assert.ok(customPdf.headerGradient && customPdf.headerGradient.startsWith('linear-gradient('));

  const fallback = resolvePdfThemePalette({ themeMode: 'none' });
  assert.equal(fallback.themeId, 'emerald');
  assert.equal(fallback.headerGradient, null);
});
