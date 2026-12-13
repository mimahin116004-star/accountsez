import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCustomThemeFromSwatches } from './themeStudio.ts';
import {
  SETTINGS_BOX_DESCRIPTORS,
  getThemeSummaryLabel,
  isProfileSettingsBox,
  resolveSettingsBoxForFieldError,
} from './settingsSections.ts';

test('SETTINGS_BOX_DESCRIPTORS defines all 6 required User & Settings sections in order', () => {
  assert.equal(SETTINGS_BOX_DESCRIPTORS.length, 6);
  assert.deepEqual(
    SETTINGS_BOX_DESCRIPTORS.map((b) => b.id),
    ['business', 'dictionary', 'typography', 'theme', 'credentials', 'backup']
  );
  for (const box of SETTINGS_BOX_DESCRIPTORS) {
    assert.ok(box.titleEn.trim().length > 0);
    assert.ok(box.titleBn.trim().length > 0);
    assert.ok(box.descriptionEn.trim().length > 0);
    assert.ok(box.descriptionBn.trim().length > 0);
  }
});

test('isProfileSettingsBox distinguishes profile-backed boxes from credentials and backup', () => {
  assert.equal(isProfileSettingsBox('business'), true);
  assert.equal(isProfileSettingsBox('dictionary'), true);
  assert.equal(isProfileSettingsBox('typography'), true);
  assert.equal(isProfileSettingsBox('theme'), true);
  assert.equal(isProfileSettingsBox('credentials'), false);
  assert.equal(isProfileSettingsBox('backup'), false);
});

test('resolveSettingsBoxForFieldError routes validation errors to the owning box', () => {
  assert.equal(resolveSettingsBoxForFieldError('settings-biz-name'), 'business');
  assert.equal(resolveSettingsBoxForFieldError('settings-phone'), 'business');
  assert.equal(resolveSettingsBoxForFieldError('settings-biz-email'), 'business');
  assert.equal(resolveSettingsBoxForFieldError('settings-biz-address'), 'business');
  assert.equal(resolveSettingsBoxForFieldError('settings-new-mfs'), 'business');
  assert.equal(resolveSettingsBoxForFieldError('settings-account-email'), 'credentials');
  assert.equal(resolveSettingsBoxForFieldError('settings-new-password'), 'credentials');
  assert.equal(resolveSettingsBoxForFieldError(undefined), 'business');
});

test('getThemeSummaryLabel formats solid, gradient, image, and unselected states cleanly', () => {
  assert.equal(
    getThemeSummaryLabel({
      themeMode: 'solid',
      theme: 'emerald',
      themeGradient: 'none',
      lang: 'en',
    }),
    'Emerald Ledger'
  );
  assert.equal(
    getThemeSummaryLabel({
      themeMode: 'gradient',
      theme: 'cobalt',
      themeGradient: 'ocean-breeze',
      lang: 'en',
    }),
    'Gradient · Ocean Breeze'
  );
  assert.equal(
    getThemeSummaryLabel({
      themeMode: 'none',
      theme: 'emerald',
      themeGradient: 'none',
      lang: 'bn',
    }),
    'কোনো রঙ নির্বাচিত নয়'
  );
  const customTheme = buildCustomThemeFromSwatches({
    dominantHex: '#123456',
    vibrantHex: '#234567',
    mutedHex: '#345678',
    name: 'Teak Leaf',
  });
  assert.equal(
    getThemeSummaryLabel({
      themeMode: 'solid',
      theme: 'custom',
      themeGradient: 'none',
      customTheme,
      lang: 'en',
    }),
    'Image Theme · Teak Leaf'
  );
});
