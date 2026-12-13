import type {
  CustomThemePalette,
  Language,
  ThemeGradientId,
  ThemeId,
} from '../types/ledger.ts';
import { PRESET_GRADIENT_OPTIONS, SOLID_THEME_OPTIONS } from './themeStudio.ts';

export type SettingsBoxId =
  | 'business'
  | 'dictionary'
  | 'typography'
  | 'theme'
  | 'credentials'
  | 'backup';

export interface SettingsBoxDescriptor {
  id: SettingsBoxId;
  titleEn: string;
  titleBn: string;
  descriptionEn: string;
  descriptionBn: string;
}

export const SETTINGS_BOX_DESCRIPTORS: SettingsBoxDescriptor[] = [
  {
    id: 'business',
    titleEn: 'Business Name & Language',
    titleBn: 'ব্যবসার নাম ও ভাষা',
    descriptionEn: 'Entity info, contact details, invoice logo & signature, MFS, and language.',
    descriptionBn: 'প্রতিষ্ঠানের নাম, ঠিকানা, ইনভয়েস লোগো ও স্বাক্ষর, এমএফএস এবং ভাষা।',
  },
  {
    id: 'dictionary',
    titleEn: 'Custom Dictionary',
    titleBn: 'কাস্টম শব্দকোষ',
    descriptionEn: 'Add and manage custom English ↔ বাংলা word pairs for entries and invoices.',
    descriptionBn: 'পণ্য, এলাকা বা নামের নিজস্ব ইংরেজি ↔ বাংলা অনুবাদ যোগ ও পরিচালনা করুন।',
  },
  {
    id: 'typography',
    titleEn: 'Font Size & Style',
    titleBn: 'ফন্টের আকার ও ধরন',
    descriptionEn: 'Adjust text size and dual-language font pairing across screens and PDFs.',
    descriptionBn: 'ইংরেজি ও বাংলা সব স্ক্রিন ও পিডিএফ-এর ফন্টের আকার এবং ধরন পরিবর্তন করুন।',
  },
  {
    id: 'theme',
    titleEn: 'Theme Color',
    titleBn: 'থিমের রঙ',
    descriptionEn: 'Choose solid presets, color gradients, or extract a palette from an image.',
    descriptionBn: 'একরঙা থিম, রঙের গ্রেডিয়েন্ট বা ছবি থেকে স্বয়ংক্রিয় রঙের থিম বেছে নিন।',
  },
  {
    id: 'credentials',
    titleEn: 'Email & Password Login',
    titleBn: 'ইমেইল ও পাসওয়ার্ড লগইন',
    descriptionEn: 'Update sign-in email, set a password without an old one, or link Google.',
    descriptionBn: 'লগইন ইমেইল আপডেট, নতুন পাসওয়ার্ড সেট বা গুগল অ্যাকাউন্ট যুক্ত করুন।',
  },
  {
    id: 'backup',
    titleEn: 'Data Backup & Offline',
    titleBn: 'তথ্য ব্যাকআপ ও অফলাইন',
    descriptionEn: 'Export or restore a full JSON ledger backup and install for offline use.',
    descriptionBn: 'সম্পূর্ণ হিসাব জেসন ফাইলে ব্যাকআপ, পুনরুদ্ধার এবং অফলাইন অ্যাপ ইনস্টল করুন।',
  },
];

export function isProfileSettingsBox(boxId: SettingsBoxId): boolean {
  return (
    boxId === 'business' ||
    boxId === 'dictionary' ||
    boxId === 'typography' ||
    boxId === 'theme'
  );
}

export function resolveSettingsBoxForFieldError(fieldId?: string): SettingsBoxId {
  switch (fieldId) {
    case 'settings-account-email':
    case 'settings-new-password':
      return 'credentials';
    case 'settings-biz-name':
    case 'settings-phone':
    case 'settings-biz-email':
    case 'settings-biz-address':
    case 'settings-new-mfs':
    default:
      return 'business';
  }
}

export function getThemeSummaryLabel(params: {
  themeMode: 'solid' | 'gradient' | 'none';
  theme: ThemeId;
  themeGradient: ThemeGradientId;
  customTheme?: CustomThemePalette;
  lang: Language;
}): string {
  const { themeMode, theme, themeGradient, customTheme, lang } = params;
  if (themeMode === 'none') {
    return lang === 'bn' ? 'কোনো রঙ নির্বাচিত নয়' : 'Default (No Color Selected)';
  }
  if (themeMode === 'gradient' && themeGradient !== 'none') {
    if (themeGradient === 'image-extracted') {
      return lang === 'bn' ? 'গ্রেডিয়েন্ট · ছবির থিম' : 'Gradient · Image Theme';
    }
    const grad = PRESET_GRADIENT_OPTIONS.find((g) => g.id === themeGradient);
    if (grad) {
      return lang === 'bn' ? `গ্রেডিয়েন্ট · ${grad.nameBn}` : `Gradient · ${grad.nameEn}`;
    }
  }
  if (theme === 'custom' && customTheme) {
    return customTheme.name
      ? lang === 'bn'
        ? `ছবির থিম · ${customTheme.name}`
        : `Image Theme · ${customTheme.name}`
      : lang === 'bn'
      ? 'কাস্টম ছবির থিম'
      : 'Custom Image Theme';
  }
  const solid = SOLID_THEME_OPTIONS.find((s) => s.id === theme);
  if (solid) {
    return lang === 'bn' ? solid.nameBn : solid.nameEn;
  }
  return lang === 'bn' ? 'একরঙা থিম' : 'Solid Theme';
}
