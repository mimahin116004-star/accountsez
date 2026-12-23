import React, { useEffect, useRef, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import {
  BookOpen,
  Building2,
  Check,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  HardDriveDownload,
  ImagePlus,
  KeyRound,
  Palette,
  PenTool,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth } from '../firebase';
import type {
  BusinessProfile,
  CustomBilingualPair,
  CustomThemePalette,
  FontSizeId,
  FontStyleId,
  Language,
  LedgerData,
  MfsAccount,
  ThemeGradientId,
  ThemeId,
  UserAccount,
} from '../types/ledger';
import {
  BANGLA_ONLY_WARNING,
  containsEnglishLetters,
  isStrictBanglaTextValid,
  isValidFlexibleEmail,
  normalizeBanglaNFC,
  toAsciiDigits,
  toBanglaDigits,
} from '../utils/banglaInput';
import {
  formatFirebaseAuthError,
  linkGoogleToCurrentAccount,
  updateFirebaseAccountCredentials,
} from '../utils/cloudLedger';
import {
  FormFieldError,
  fieldHighlightClass,
  scrollAndFocusField,
} from '../utils/formErrorHelper';
import { LOCAL_OFFLINE_TOKEN, localUpdateCredentials } from '../utils/localAuthFallback';
import {
  containsBanglaChars,
  localizeLedgerText,
  registerBilingualPair,
  syncCustomDictionaryEntries,
} from '../utils/bilingualEngine';
import { t } from '../utils/i18n';
import { processImageUpload } from '../utils/imageAssets';
import {
  DEFAULT_BUSINESS_CLOSE_TIME,
  DEFAULT_BUSINESS_OPEN_TIME,
  formatTime12h,
  normalizeTimeHHMM,
} from '../utils/operationHours';
import {
  PRESET_GRADIENT_OPTIONS,
  SOLID_THEME_OPTIONS,
  buildCustomThemeFromSwatches,
  extractThemeFromImageFile,
  getCompanionThemeForGradient,
  resolveGradientCss,
} from '../utils/themeStudio';
import {
  FONT_SIZE_OPTIONS,
  FONT_STYLE_OPTIONS,
  getFontSizeBasePx,
  getFontStyleStack,
  normalizeFontSize,
  normalizeFontStyle,
} from '../utils/typography';
import {
  SETTINGS_BOX_DESCRIPTORS,
  type SettingsBoxId,
  getThemeSummaryLabel,
  isProfileSettingsBox,
  resolveSettingsBoxForFieldError,
} from '../utils/settingsSections';
import { AccountsEZLoader } from './AccountsEZLoader';
import { BanglaTextInput } from './BanglaInputs';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { FormErrorBanner } from './FormErrorBanner';
import { PWAInstallButton } from './PWAInstallButton';

interface Props {
  token: string;
  user: UserAccount;
  ledger: LedgerData;
  lang: Language;
  onUpdateProfile: (profile: BusinessProfile) => void;
  onImportBackup: (imported: LedgerData) => void;
  onPreviewTypography?: (fontSize: FontSizeId | null, fontStyle: FontStyleId | null) => void;
  onPreviewThemeConfig?: (
    config: {
      theme: ThemeId;
      themeGradient?: ThemeGradientId;
      customTheme?: CustomThemePalette;
    } | null
  ) => void;
  onUserEmailUpdated?: (nextEmail: string) => void;
}

export const SettingsView: React.FC<Props> = ({
  token,
  user,
  ledger,
  lang,
  onUpdateProfile,
  onImportBackup,
  onPreviewTypography,
  onPreviewThemeConfig,
  onUserEmailUpdated,
}) => {
  const [businessName, setBusinessName] = useState(() =>
    lang === 'bn' ? ledger.profile.businessNameBn || '' : ledger.profile.businessName || ''
  );
  const [phone, setPhone] = useState(() =>
    lang === 'bn' ? toBanglaDigits(ledger.profile.phone) : toAsciiDigits(ledger.profile.phone)
  );
  const [email, setEmail] = useState(ledger.profile.email || '');
  const [address, setAddress] = useState(() =>
    lang === 'bn' ? ledger.profile.addressBn || '' : ledger.profile.address || ''
  );
  const [businessOpenTime, setBusinessOpenTime] = useState(() =>
    normalizeTimeHHMM(ledger.profile.businessOpenTime, DEFAULT_BUSINESS_OPEN_TIME)
  );
  const [businessCloseTime, setBusinessCloseTime] = useState(() =>
    normalizeTimeHHMM(ledger.profile.businessCloseTime, DEFAULT_BUSINESS_CLOSE_TIME)
  );
  const [language, setLanguage] = useState<Language>(ledger.profile.language);
  const [theme, setTheme] = useState<ThemeId>(ledger.profile.theme);
  const [themeMode, setThemeMode] = useState<'solid' | 'gradient' | 'none'>(
    ledger.profile.themeMode ||
      (ledger.profile.themeGradient && ledger.profile.themeGradient !== 'none'
        ? 'gradient'
        : 'solid')
  );
  const [themeGradient, setThemeGradient] = useState<ThemeGradientId>(
    ledger.profile.themeGradient || 'none'
  );
  const [customTheme, setCustomTheme] = useState<CustomThemePalette | undefined>(
    ledger.profile.customTheme
  );
  const [themeImageExtracting, setThemeImageExtracting] = useState(false);
  const [themeImageError, setThemeImageError] = useState('');
  const [fontSize, setFontSize] = useState<FontSizeId>(() =>
    normalizeFontSize(ledger.profile.fontSize)
  );
  const [fontStyle, setFontStyle] = useState<FontStyleId>(() =>
    normalizeFontStyle(ledger.profile.fontStyle)
  );
  const [previewLangMode, setPreviewLangMode] = useState<'both' | 'en' | 'bn'>('both');
  const [mfsAccounts, setMfsAccounts] = useState<MfsAccount[]>(ledger.profile.mfsAccounts);
  const [newMfs, setNewMfs] = useState('');
  const [logoPngDataUrl, setLogoPngDataUrl] = useState<string | undefined>(
    ledger.profile.logoPngDataUrl
  );
  const [signaturePngDataUrl, setSignaturePngDataUrl] = useState<string | undefined>(
    ledger.profile.signaturePngDataUrl
  );
  const [logoUploading, setLogoUploading] = useState(false);
  const [signatureUploading, setSignatureUploading] = useState(false);
  const [assetError, setAssetError] = useState('');
  const [customPairs, setCustomPairs] = useState<CustomBilingualPair[]>(
    () => ledger.profile.customBilingualPairs || []
  );
  const [newDictEn, setNewDictEn] = useState('');
  const [newDictBn, setNewDictBn] = useState('');
  const [bizNameWarning, setBizNameWarning] = useState(false);
  const [phoneWarning, setPhoneWarning] = useState(false);
  const [addressWarning, setAddressWarning] = useState(false);
  const [newMfsWarning, setNewMfsWarning] = useState(false);
  const [profileError, setProfileError] = useState<FormFieldError | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [activeBox, setActiveBox] = useState<SettingsBoxId | null>(null);
  const activePanelRef = useRef<HTMLDivElement | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'logo' | 'signature' | 'mfs' | 'pair';
    id: string;
    label: string;
  } | null>(null);
  const profileSavedTimerRef = useRef<number | null>(null);

  // Account email & password setup state (no old password required)
  const [accountEmail, setAccountEmail] = useState(user.email);
  const [newPass, setNewPass] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [credSubmitting, setCredSubmitting] = useState(false);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [importingBackup, setImportingBackup] = useState(false);
  const [providerTick, setProviderTick] = useState(0);
  const [credFieldError, setCredFieldError] = useState<FormFieldError | null>(null);
  const [credSaved, setCredSaved] = useState(false);
  const credSavedTimerRef = useRef<number | null>(null);
  const [credNotice, setCredNotice] = useState<{
    ok: boolean;
    text: string;
    needsEmailProviderEnable?: boolean;
    requiresRecentLogin?: boolean;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (profileSavedTimerRef.current) window.clearTimeout(profileSavedTimerRef.current);
      if (credSavedTimerRef.current) window.clearTimeout(credSavedTimerRef.current);
    };
  }, []);

  const markProfileDirty = () => {
    if (profileSaved) setProfileSaved(false);
    if (profileError) setProfileError(null);
  };

  const handleSelectBox = (boxId: SettingsBoxId) => {
    setActiveBox((prev) => {
      const next = prev === boxId ? null : boxId;
      if (next !== null) {
        window.requestAnimationFrame(() => {
          if (typeof window !== 'undefined' && window.innerWidth < 1024) {
            activePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        });
      }
      return next;
    });
  };

  const reportProfileError = (err: FormFieldError) => {
    const targetBox = resolveSettingsBoxForFieldError(err.fieldId);
    setActiveBox(targetBox);
    setProfileError(err);
    setProfileSaved(false);
    window.requestAnimationFrame(() => scrollAndFocusField(err.fieldId));
  };

  const reportCredError = (
    err: FormFieldError,
    opts?: { needsEmailProviderEnable?: boolean; requiresRecentLogin?: boolean }
  ) => {
    setActiveBox('credentials');
    setCredFieldError(err);
    setCredSaved(false);
    setCredNotice({
      ok: false,
      text: err.message,
      needsEmailProviderEnable: opts?.needsEmailProviderEnable,
      requiresRecentLogin: opts?.requiresRecentLogin,
    });
    window.requestAnimationFrame(() => scrollAndFocusField(err.fieldId));
  };

  // Sync language selection if toggled from the global header while Settings is open
  useEffect(() => {
    setLanguage(ledger.profile.language);
  }, [ledger.profile.language]);

  // Keep business profile fields synchronized if language or saved profile reloads.
  // In Bangla mode, show previously saved Bangla name/address or keep blank for user entry.
  useEffect(() => {
    setBusinessName(
      lang === 'bn' ? ledger.profile.businessNameBn || '' : ledger.profile.businessName || ''
    );
    setPhone(
      lang === 'bn' ? toBanglaDigits(ledger.profile.phone) : toAsciiDigits(ledger.profile.phone)
    );
    setEmail(ledger.profile.email || '');
    setAddress(lang === 'bn' ? ledger.profile.addressBn || '' : ledger.profile.address || '');
    setBusinessOpenTime(
      normalizeTimeHHMM(ledger.profile.businessOpenTime, DEFAULT_BUSINESS_OPEN_TIME)
    );
    setBusinessCloseTime(
      normalizeTimeHHMM(ledger.profile.businessCloseTime, DEFAULT_BUSINESS_CLOSE_TIME)
    );
    setLogoPngDataUrl(ledger.profile.logoPngDataUrl);
    setSignaturePngDataUrl(ledger.profile.signaturePngDataUrl);
    setCustomPairs(ledger.profile.customBilingualPairs || []);
    setBizNameWarning(false);
    setPhoneWarning(false);
    setAddressWarning(false);
    setProfileError(null);
  }, [
    ledger.profile.businessName,
    ledger.profile.businessNameBn,
    ledger.profile.phone,
    ledger.profile.email,
    ledger.profile.address,
    ledger.profile.addressBn,
    ledger.profile.businessOpenTime,
    ledger.profile.businessCloseTime,
    ledger.profile.logoPngDataUrl,
    ledger.profile.signaturePngDataUrl,
    ledger.profile.customBilingualPairs,
    lang,
  ]);

  useEffect(() => {
    setSavedNotice('');
  }, [lang]);

  // Keep email field synchronized with signed-in user profile
  useEffect(() => {
    setAccountEmail(user.email);
  }, [user.email]);

  // Clear unsaved live typography and theme previews if user navigates away without saving
  useEffect(() => {
    return () => {
      onPreviewTypography?.(null, null);
      onPreviewThemeConfig?.(null);
    };
  }, [onPreviewTypography, onPreviewThemeConfig]);

  const emitThemePreview = (
    nextTheme: ThemeId,
    nextGradient: ThemeGradientId,
    nextCustom?: CustomThemePalette
  ) => {
    onPreviewThemeConfig?.({
      theme: nextTheme,
      themeGradient: nextGradient !== 'none' ? nextGradient : undefined,
      customTheme: nextCustom,
    });
  };

  const handleSelectSolidTheme = (nextTheme: ThemeId) => {
    setThemeImageError('');
    markProfileDirty();
    if (themeMode === 'solid' && theme === nextTheme) {
      // Clicking the already-selected solid color unselects it cleanly
      setThemeMode('none');
      setTheme('emerald');
      setThemeGradient('none');
      emitThemePreview('emerald', 'none', customTheme);
      return;
    }
    setThemeMode('solid');
    setTheme(nextTheme);
    setThemeGradient('none');
    emitThemePreview(nextTheme, 'none', customTheme);
  };

  const handleSelectGradient = (nextGradient: ThemeGradientId) => {
    markProfileDirty();
    if (themeMode === 'gradient' && themeGradient === nextGradient) {
      // Clicking the already-selected gradient unselects it cleanly
      setThemeMode('none');
      setThemeGradient('none');
      setTheme('emerald');
      emitThemePreview('emerald', 'none', customTheme);
      return;
    }
    const nextBaseTheme =
      nextGradient === 'image-extracted' && customTheme
        ? 'custom'
        : nextGradient === 'theme-derived'
        ? theme
        : getCompanionThemeForGradient(nextGradient, theme);
    setThemeMode('gradient');
    setThemeGradient(nextGradient);
    setTheme(nextBaseTheme);
    emitThemePreview(nextBaseTheme, nextGradient, customTheme);
  };

  const handleThemeImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type && !file.type.startsWith('image/')) {
      setThemeImageError(
        lang === 'bn'
          ? 'অনুগ্রহ করে একটি বৈধ ইমেজ ফাইল (PNG, JPG, WEBP, GIF ইত্যাদি) আপলোড করুন।'
          : 'Please upload a valid image file (PNG, JPG, WEBP, GIF, etc.).'
      );
      return;
    }
    setThemeImageError('');
    setThemeImageExtracting(true);
    try {
      const extracted = await extractThemeFromImageFile(file);
      setCustomTheme(extracted);
      setTheme('custom');
      setThemeMode('solid');
      setThemeGradient('none');
      markProfileDirty();
      emitThemePreview('custom', 'none', extracted);
    } catch {
      setThemeImageError(
        lang === 'bn'
          ? 'ইমেজ থেকে রঙ শনাক্ত করা যায়নি। অন্য ছবি চেষ্টা করুন।'
          : 'Could not extract colors from this image. Please try another image file.'
      );
    } finally {
      setThemeImageExtracting(false);
    }
  };

  const handleRepickExtractedSwatch = (seedHex: string) => {
    if (!customTheme) return;
    const rebuilt = buildCustomThemeFromSwatches({
      dominantHex: customTheme.dominantHex,
      vibrantHex: customTheme.vibrantHex,
      mutedHex: customTheme.mutedHex,
      primarySeedHex: seedHex,
      name: customTheme.name,
    });
    setCustomTheme(rebuilt);
    setTheme('custom');
    setThemeMode('solid');
    setThemeGradient('none');
    markProfileDirty();
    emitThemePreview('custom', 'none', rebuilt);
  };

  const handleResetThemeStudio = () => {
    setTheme('emerald');
    setThemeMode('solid');
    setThemeGradient('none');
    setCustomTheme(undefined);
    setThemeImageError('');
    markProfileDirty();
    emitThemePreview('emerald', 'none', undefined);
  };

  const handleSelectFontSize = (nextSize: FontSizeId) => {
    setFontSize(nextSize);
    onPreviewTypography?.(nextSize, fontStyle);
  };

  const handleSelectFontStyle = (nextStyle: FontStyleId) => {
    setFontStyle(nextStyle);
    onPreviewTypography?.(fontSize, nextStyle);
  };

  const handleResetTypography = () => {
    setFontSize('medium');
    setFontStyle('modern');
    onPreviewTypography?.('medium', 'modern');
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAssetError('');
    setLogoUploading(true);
    try {
      const res = await processImageUpload(file, { maxWidth: 420, maxHeight: 160 });
      if (!res.ok) {
        setAssetError(lang === 'bn' ? res.errorBn : res.errorEn);
        return;
      }
      setLogoPngDataUrl(res.dataUrl);
    } finally {
      setLogoUploading(false);
    }
  };

  const handleSignatureFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAssetError('');
    setSignatureUploading(true);
    try {
      const res = await processImageUpload(file, { maxWidth: 380, maxHeight: 140 });
      if (!res.ok) {
        setAssetError(lang === 'bn' ? res.errorBn : res.errorEn);
        return;
      }
      setSignaturePngDataUrl(res.dataUrl);
    } finally {
      setSignatureUploading(false);
    }
  };

  const handleAddCustomPair = () => {
    const cleanEn = newDictEn.trim();
    const cleanBn = normalizeBanglaNFC(newDictBn.trim());
    if (!cleanEn || !cleanBn) return;
    setCustomPairs((prev) => {
      const idx = prev.findIndex((p) => p.en.toLowerCase() === cleanEn.toLowerCase());
      const next =
        idx >= 0
          ? prev.map((p, i) => (i === idx ? { en: cleanEn, bn: cleanBn } : p))
          : [...prev, { en: cleanEn, bn: cleanBn }];
      syncCustomDictionaryEntries(next);
      return next;
    });
    setNewDictEn('');
    setNewDictBn('');
  };

  const handleRemoveCustomPair = (enWord: string) => {
    setCustomPairs((prev) => {
      const next = prev.filter((p) => p.en.toLowerCase() !== enWord.toLowerCase());
      syncCustomDictionaryEntries(next);
      return next;
    });
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    const cleanBiz = normalizeBanglaNFC(businessName.trim());
    const cleanPhone = normalizeBanglaNFC(phone.trim());
    const cleanEmail = normalizeBanglaNFC(email.trim());
    const cleanAddress = normalizeBanglaNFC(address.trim());

    const hasExistingEnglishBiz = Boolean(ledger.profile.businessName?.trim());
    if (!cleanBiz && (lang === 'en' || !hasExistingEnglishBiz)) {
      reportProfileError({
        fieldId: 'settings-biz-name',
        message: lang === 'bn' ? 'ব্যবসা বা প্রতিষ্ঠানের নাম লিখুন।' : 'Business / Entity Name is required.',
        suggestion:
          lang === 'bn'
            ? 'আপনার দোকানের বা প্রতিষ্ঠানের নাম লিখে আবার সংরক্ষণ করুন।'
            : 'Enter your shop or business name in the highlighted field.',
      });
      return;
    }

    if (lang === 'bn' && cleanBiz && (bizNameWarning || !isStrictBanglaTextValid(cleanBiz))) {
      reportProfileError({
        fieldId: 'settings-biz-name',
        message: BANGLA_ONLY_WARNING,
        suggestion:
          'বাংলা মোডে ব্যবসার নাম বাংলায় লিখুন (ইংরেজি অক্ষর বাদ দিন)।',
      });
      return;
    }

    if (!cleanPhone) {
      reportProfileError({
        fieldId: 'settings-phone',
        message: lang === 'bn' ? 'মোবাইল বা ফোন নম্বর লিখুন।' : 'Phone number is required.',
        suggestion:
          lang === 'bn'
            ? 'বৈধ যোগাযোগের ফোন নম্বর দিন (যেমন: ০১৭১২-৩৪৫৬৭৮)।'
            : 'Provide a valid contact phone number.',
      });
      return;
    }

    if (lang === 'bn' && (phoneWarning || !isStrictBanglaTextValid(cleanPhone))) {
      reportProfileError({
        fieldId: 'settings-phone',
        message: BANGLA_ONLY_WARNING,
        suggestion:
          'বাংলা মোডে ফোন নম্বর বাংলা সংখ্যায় (০-৯) লিখুন।',
      });
      return;
    }

    if (cleanEmail && !isValidFlexibleEmail(cleanEmail)) {
      reportProfileError({
        fieldId: 'settings-biz-email',
        message:
          lang === 'bn'
            ? 'অনুগ্রহ করে সঠিক ইমেইল ঠিকানা লিখুন।'
            : 'Please enter a valid email address.',
        suggestion:
          lang === 'bn'
            ? 'ইমেইল ঠিকানায় @ এবং ডোমেইন নাম থাকতে হবে (যেমন: shop@example.com অথবা বাংলা ইমেইল)।'
            : 'Include @ and a valid domain name (e.g. business@example.com).',
      });
      return;
    }

    if (lang === 'bn' && cleanAddress && (addressWarning || !isStrictBanglaTextValid(cleanAddress))) {
      reportProfileError({
        fieldId: 'settings-biz-address',
        message: BANGLA_ONLY_WARNING,
        suggestion:
          'বাংলা মোডে ব্যবসার ঠিকানা বাংলায় লিখুন।',
      });
      return;
    }

    if (!businessOpenTime || !businessCloseTime || businessOpenTime === businessCloseTime) {
      reportProfileError({
        fieldId: 'settings-close-time',
        message:
          lang === 'bn'
            ? 'ব্যবসা খোলা ও বন্ধের সময় আলাদা হতে হবে।'
            : 'Business opening and closing times must be different.',
        suggestion:
          lang === 'bn'
            ? 'দৈনিক কার্যসময় (যেমন: সকাল ৯:০০ থেকে রাত ১০:০০) নির্ধারণ করুন।'
            : 'Choose distinct open and close times (e.g. 9:00 AM to 10:00 PM).',
      });
      return;
    }

    const nextBizNameEn =
      lang === 'en' ? cleanBiz : ledger.profile.businessName.trim() || cleanBiz;
    const nextBizNameBn =
      lang === 'bn' ? cleanBiz || undefined : ledger.profile.businessNameBn?.trim() || undefined;
    const nextAddressEn =
      lang === 'en' ? cleanAddress || undefined : ledger.profile.address?.trim() || undefined;
    const nextAddressBn =
      lang === 'bn' ? cleanAddress || undefined : ledger.profile.addressBn?.trim() || undefined;

    if (
      nextBizNameEn &&
      nextBizNameBn &&
      containsEnglishLetters(nextBizNameEn) &&
      containsBanglaChars(nextBizNameBn)
    ) {
      registerBilingualPair(nextBizNameEn, nextBizNameBn);
    }
    if (
      nextAddressEn &&
      nextAddressBn &&
      containsEnglishLetters(nextAddressEn) &&
      containsBanglaChars(nextAddressBn)
    ) {
      registerBilingualPair(nextAddressEn, nextAddressBn);
    }

    syncCustomDictionaryEntries(customPairs);
    onUpdateProfile({
      ...ledger.profile,
      businessName: nextBizNameEn,
      businessNameBn: nextBizNameBn,
      phone: cleanPhone,
      email: cleanEmail || undefined,
      address: nextAddressEn,
      addressBn: nextAddressBn,
      businessOpenTime,
      businessCloseTime,
      logoPngDataUrl: logoPngDataUrl || undefined,
      signaturePngDataUrl: signaturePngDataUrl || undefined,
      customBilingualPairs: customPairs.length > 0 ? customPairs : undefined,
      language,
      theme,
      themeMode,
      themeGradient: themeMode === 'gradient' && themeGradient !== 'none' ? themeGradient : undefined,
      customTheme: customTheme || undefined,
      fontSize,
      fontStyle,
      mfsAccounts,
    });
    onPreviewTypography?.(null, null);
    onPreviewThemeConfig?.(null);
    setProfileSaved(true);
    if (profileSavedTimerRef.current) window.clearTimeout(profileSavedTimerRef.current);
    profileSavedTimerRef.current = window.setTimeout(() => setProfileSaved(false), 3500);
    setSavedNotice(lang === 'bn' ? 'সেটিংস সংরক্ষিত হয়েছে।' : 'Settings saved.');
    setTimeout(() => setSavedNotice(''), 3000);
  };

  const toggleMfs = (id: string) => {
    if (id === 'bkash') return;
    markProfileDirty();
    setMfsAccounts((prev) =>
      prev.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m))
    );
  };

  const handleAddMfs = () => {
    const trimmed = normalizeBanglaNFC(newMfs.trim());
    if (!trimmed) {
      reportProfileError({
        fieldId: 'settings-new-mfs',
        message:
          lang === 'bn'
            ? 'নতুন এমএফএস অ্যাকাউন্টের নাম লিখুন।'
            : 'Enter a name for the new MFS account.',
        suggestion:
          lang === 'bn'
            ? 'উপায় বা রকেট-এর মতো এমএফএস নাম লিখে যোগ বাটনে চাপুন।'
            : 'Type an MFS provider name such as Upay or Rocket before clicking Add.',
      });
      return;
    }
    if (lang === 'bn' && (newMfsWarning || !isStrictBanglaTextValid(trimmed))) {
      reportProfileError({
        fieldId: 'settings-new-mfs',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'বাংলা মোডে এমএফএস-এর নাম বাংলায় লিখুন।',
      });
      return;
    }
    markProfileDirty();
    const id = `mfs_${trimmed.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'bn'}_${Date.now().toString().slice(-4)}`;
    setMfsAccounts((prev) => [
      ...prev,
      { id, name: trimmed, ...(lang === 'bn' ? { nameBn: trimmed } : {}), enabled: true },
    ]);
    setNewMfs('');
    setNewMfsWarning(false);
  };

  const handleRemoveMfs = (id: string) => {
    if (id === 'bkash') return;
    setMfsAccounts((prev) => prev.filter((m) => m.id !== id));
  };

  const isLocalMode = token === LOCAL_OFFLINE_TOKEN;
  const firebaseProvidersUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;
  void providerTick;
  const activeFbUser = isLocalMode ? null : auth.currentUser;
  const hasPasswordProvider = isLocalMode
    ? true
    : Boolean(activeFbUser?.providerData.some((p) => p.providerId === 'password'));
  const hasGoogleProvider = isLocalMode
    ? false
    : Boolean(activeFbUser?.providerData.some((p) => p.providerId === 'google.com'));

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredNotice(null);
    setCredFieldError(null);
    const cleanEmail = normalizeBanglaNFC(accountEmail.trim()).toLowerCase();

    if (!cleanEmail || !isValidFlexibleEmail(cleanEmail)) {
      reportCredError({
        fieldId: 'settings-account-email',
        message:
          lang === 'bn' ? 'অনুগ্রহ করে সঠিক ইমেইল ঠিকানা লিখুন।' : 'Please enter a valid email address.',
        suggestion:
          lang === 'bn'
            ? 'একটি বৈধ ইমেইল ঠিকানা দিন (যেমন: name@business.com)।'
            : 'Enter a valid email address with @ and a domain (e.g. name@business.com).',
      });
      return;
    }

    if (newPass && newPass.length < 8) {
      reportCredError({
        fieldId: 'settings-new-password',
        message:
          lang === 'bn'
            ? 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।'
            : 'New password must be at least 8 characters.',
        suggestion:
          lang === 'bn'
            ? 'কমপক্ষে ৮টি অক্ষর বা সংখ্যা দিয়ে নতুন পাসওয়ার্ড লিখুন।'
            : 'Use at least 8 characters for the new password, or leave it blank if updating only email.',
      });
      return;
    }

    if (isLocalMode) {
      setCredSubmitting(true);
      try {
        const localRes = await localUpdateCredentials({
          currentEmail: user.email,
          newEmail: cleanEmail,
          newPassword: newPass,
        });
        if (!localRes.ok) {
          reportCredError({
            fieldId: 'settings-account-email',
            message: localRes.error,
            suggestion:
              lang === 'bn'
                ? 'লগইন ইমেইল ও পাসওয়ার্ড যাচাই করে আবার চেষ্টা করুন।'
                : 'Verify your login email and password fields, then try again.',
          });
          return;
        }
        const emailChanged = localRes.updatedEmail !== user.email.trim().toLowerCase();
        if (emailChanged) {
          onUserEmailUpdated?.(localRes.updatedEmail);
        }
        setNewPass('');
        setCredSaved(true);
        if (credSavedTimerRef.current) window.clearTimeout(credSavedTimerRef.current);
        credSavedTimerRef.current = window.setTimeout(() => setCredSaved(false), 3500);
        setCredNotice({
          ok: true,
          text:
            emailChanged && newPass
              ? lang === 'bn'
                ? `নতুন ইমেইল (${localRes.updatedEmail}) ও পাসওয়ার্ড সংরক্ষিত হয়েছে।`
                : `New email (${localRes.updatedEmail}) and password saved.`
              : emailChanged
              ? lang === 'bn'
                ? `লগইন ইমেইল ${localRes.updatedEmail}-এ আপডেট হয়েছে।`
                : `Login email updated to ${localRes.updatedEmail}.`
              : lang === 'bn'
              ? 'নতুন পাসওয়ার্ড সংরক্ষিত হয়েছে।'
              : 'New password saved successfully.',
        });
      } finally {
        setCredSubmitting(false);
      }
      return;
    }

    setCredSubmitting(true);
    try {
      const res = await updateFirebaseAccountCredentials({
        newEmail: cleanEmail,
        newPassword: newPass,
        lang,
      });
      setProviderTick((n) => n + 1);
      if (res.ok) {
        if (res.emailUpdatedImmediately && res.updatedEmail) {
          onUserEmailUpdated?.(res.updatedEmail);
        }
        setNewPass('');
        setCredSaved(true);
        if (credSavedTimerRef.current) window.clearTimeout(credSavedTimerRef.current);
        credSavedTimerRef.current = window.setTimeout(() => setCredSaved(false), 3500);
        setCredNotice({ ok: true, text: res.message });
      } else {
        const targetId =
          res.requiresRecentLogin || newPass
            ? 'settings-new-password'
            : 'settings-account-email';
        reportCredError(
          {
            fieldId: targetId,
            message: res.message,
            suggestion: res.requiresRecentLogin
              ? lang === 'bn'
                ? 'নিচের বাটনে ক্লিক করে ইমেইলে পাসওয়ার্ড সেট করার লিংক পাঠান অথবা আবার লগইন করুন।'
                : 'Send the password setup email link below, or sign out and sign in again before changing credentials.'
              : lang === 'bn'
              ? 'ইমেইল ও পাসওয়ার্ড তথ্য যাচাই করে আবার চেষ্টা করুন।'
              : 'Check your email and password fields and try again.',
          },
          {
            needsEmailProviderEnable: res.needsEmailProviderEnable,
            requiresRecentLogin: res.requiresRecentLogin,
          }
        );
      }
    } finally {
      setCredSubmitting(false);
    }
  };

  const handleLinkGoogle = async () => {
    setCredNotice(null);
    setLinkingGoogle(true);
    try {
      const res = await linkGoogleToCurrentAccount(lang);
      setProviderTick((n) => n + 1);
      setCredNotice({ ok: res.ok, text: res.message });
    } finally {
      setLinkingGoogle(false);
    }
  };

  const handleSendResetFallback = async () => {
    const targetEmail = (auth.currentUser?.email || user.email).trim();
    if (!targetEmail) return;
    setCredSubmitting(true);
    try {
      auth.languageCode = lang === 'bn' ? 'bn' : 'en';
      await sendPasswordResetEmail(auth, targetEmail);
      setCredNotice({
        ok: true,
        text:
          lang === 'bn'
            ? `${targetEmail} ঠিকানায় পাসওয়ার্ড সেট/রিসেট করার লিংক পাঠানো হয়েছে। ইনবক্স বা স্প্যাম ফোল্ডার দেখুন।`
            : `Password setup link sent to ${targetEmail}. Check your inbox or spam folder to set a new password directly.`,
      });
    } catch (err) {
      const formatted = formatFirebaseAuthError(err, lang, 'reset');
      setCredNotice({ ok: false, text: formatted.message });
    } finally {
      setCredSubmitting(false);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(ledger, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `accounts-ez-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportingBackup(true);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as LedgerData;
        if (parsed && parsed.profile && Array.isArray(parsed.sales)) {
          onImportBackup(parsed);
          setSavedNotice(lang === 'bn' ? 'ব্যাকআপ পুনরুদ্ধার হয়েছে।' : 'Backup restored successfully.');
        } else {
          setSavedNotice(lang === 'bn' ? 'অবৈধ ব্যাকআপ ফাইল।' : 'Invalid backup file.');
        }
      } catch {
        setSavedNotice(lang === 'bn' ? 'অবৈধ ব্যাকআপ ফাইল।' : 'Invalid backup file.');
      } finally {
        setImportingBackup(false);
      }
    };
    reader.onerror = () => {
      setSavedNotice(lang === 'bn' ? 'ফাইল পড়তে সমস্যা হয়েছে।' : 'Failed to read backup file.');
      setImportingBackup(false);
    };
    reader.readAsText(file);
  };

  const selectedStyleMeta =
    FONT_STYLE_OPTIONS.find((opt) => opt.id === fontStyle) ?? FONT_STYLE_OPTIONS[0];
  const previewBasePx = getFontSizeBasePx(fontSize);
  const previewScale = previewBasePx / 16;
  const previewFontStack = getFontStyleStack(fontStyle);
  const sampleBizNameEn =
    (lang === 'en' ? businessName.trim() : ledger.profile.businessName.trim()) || 'Accounts EZ Shop';
  const sampleBizNameBn =
    (lang === 'bn' ? businessName.trim() : (ledger.profile.businessNameBn || '').trim()) ||
    'একাউন্টস ইজি শপ';

  const activeBoxDescriptor = activeBox
    ? SETTINGS_BOX_DESCRIPTORS.find((b) => b.id === activeBox) ?? null
    : null;

  const themeSummary = getThemeSummaryLabel({
    themeMode,
    theme,
    themeGradient,
    customTheme,
    lang,
  });

  const activeThemeDotStyle: React.CSSProperties | undefined = (() => {
    if (themeMode === 'none') return undefined;
    if (themeMode === 'gradient' && themeGradient !== 'none') {
      const gradCss = resolveGradientCss(theme, themeGradient, customTheme);
      if (gradCss) return { background: gradCss };
    }
    if (theme === 'custom' && customTheme) {
      return { backgroundColor: customTheme.accentHex };
    }
    const solid = SOLID_THEME_OPTIONS.find((s) => s.id === theme);
    if (solid) return { backgroundColor: solid.swatch };
    return undefined;
  })();

  const getBoxIcon = (boxId: SettingsBoxId) => {
    switch (boxId) {
      case 'business':
        return <Building2 className="w-5 h-5" />;
      case 'dictionary':
        return <BookOpen className="w-5 h-5" />;
      case 'typography':
        return <Type className="w-5 h-5" />;
      case 'theme':
        return <Palette className="w-5 h-5" />;
      case 'credentials':
        return <KeyRound className="w-5 h-5" />;
      case 'backup':
        return <HardDriveDownload className="w-5 h-5" />;
    }
  };

  const getBoxSummary = (boxId: SettingsBoxId): React.ReactNode => {
    switch (boxId) {
      case 'business': {
        const displayBiz =
          lang === 'bn'
            ? businessName.trim() ||
              ledger.profile.businessNameBn?.trim() ||
              ledger.profile.businessName?.trim() ||
              'Accounts EZ Shop'
            : sampleBizNameEn;
        const langLabel = language === 'bn' ? 'বাংলা' : 'English';
        return `${displayBiz} · ${langLabel}`;
      }
      case 'dictionary':
        return customPairs.length > 0
          ? lang === 'bn'
            ? `${toBanglaDigits(customPairs.length)}টি শব্দজোড়া সংরক্ষিত`
            : `${customPairs.length} saved ${customPairs.length === 1 ? 'pair' : 'pairs'} · EN ↔ BN`
          : lang === 'bn'
          ? 'নিজস্ব ইংরেজি ↔ বাংলা শব্দ যোগ করুন'
          : 'Add EN ↔ BN word pairs';
      case 'typography':
        return lang === 'bn'
          ? `${toBanglaDigits(previewBasePx)} পিক্সেল · ${selectedStyleMeta.labelBn}`
          : `${previewBasePx}px · ${selectedStyleMeta.labelEn}`;
      case 'theme':
        return (
          <span className="inline-flex items-center gap-1.5 min-w-0">
            {activeThemeDotStyle && (
              <span
                className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                style={activeThemeDotStyle}
              />
            )}
            <span className="truncate">{themeSummary}</span>
          </span>
        );
      case 'credentials':
        return accountEmail || user.email;
      case 'backup':
        return lang === 'bn'
          ? 'জেসন ব্যাকআপ, পুনরুদ্ধার ও অফলাইন'
          : 'JSON Export, Restore & App Install';
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h2 className="text-xl font-bold text-[var(--text-primary)]">{t('settings', lang)}</h2>
        <PageHeaderBrush />
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          {localizeLedgerText(user.fullName, lang, 'person')} · {user.email}
        </p>
      </div>

      {savedNotice && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800"
        >
          {savedNotice}
        </div>
      )}

      {/* 6 Distinct Selectable Setting Boxes */}
      <div
        role="region"
        aria-label={lang === 'bn' ? 'সেটিংস বিভাগ সমূহ' : 'Settings Categories'}
        data-testid="settings-box-grid"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
      >
        {SETTINGS_BOX_DESCRIPTORS.map((box) => {
          const isActive = activeBox === box.id;
          return (
            <button
              key={box.id}
              type="button"
              data-testid={`settings-box-${box.id}`}
              aria-pressed={isActive}
              aria-expanded={isActive}
              onClick={() => handleSelectBox(box.id)}
              className={`min-h-[76px] p-3.5 rounded-xl border text-left cursor-pointer flex items-start gap-3 ${
                isActive
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]/70 ring-1 ring-[var(--accent)]/25'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent-border)] hover:bg-[var(--bg-subtle)]/50'
              }`}
            >
              <span
                className={`w-9 h-9 rounded-lg shrink-0 flex items-center justify-center ${
                  isActive
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--bg-subtle)] text-[var(--accent-ink)]'
                }`}
              >
                {getBoxIcon(box.id)}
              </span>

              <span className="min-w-0 flex-1 block">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--text-primary)] leading-snug truncate">
                    {lang === 'bn' ? box.titleBn : box.titleEn}
                  </span>
                  {isActive && (
                    <span className="text-[11px] font-semibold text-[var(--accent-ink)] inline-flex items-center gap-1 shrink-0">
                      <Check className="w-3.5 h-3.5" />
                      <span>{lang === 'bn' ? 'নির্বাচিত' : 'Open'}</span>
                    </span>
                  )}
                </span>
                <span className="block text-xs text-[var(--text-muted)] mt-1 truncate">
                  {getBoxSummary(box.id)}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Box Workspace */}
      <div ref={activePanelRef} data-testid="settings-active-panel">
        {activeBox && activeBoxDescriptor && isProfileSettingsBox(activeBox) && (
          <form
            noValidate
            onSubmit={handleSaveProfile}
            className="aez-card-decorated rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-6"
          >
            <CardBrushAccents corners="tr" tone="subtle" />

            <div className="relative z-10 flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
                  {getBoxIcon(activeBox)}
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    {lang === 'bn' ? activeBoxDescriptor.titleBn : activeBoxDescriptor.titleEn}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    {lang === 'bn'
                      ? activeBoxDescriptor.descriptionBn
                      : activeBoxDescriptor.descriptionEn}
                  </p>
                </div>
              </div>

              {activeBox === 'typography' && (fontSize !== 'medium' || fontStyle !== 'modern') && (
                <button
                  type="button"
                  onClick={handleResetTypography}
                  className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'ডিফল্ট রিসেট' : 'Reset to Default'}</span>
                </button>
              )}

              {activeBox === 'theme' &&
                (theme !== 'emerald' || themeGradient !== 'none' || Boolean(customTheme)) && (
                  <button
                    type="button"
                    data-testid="settings-theme-reset"
                    onClick={handleResetThemeStudio}
                    className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{lang === 'bn' ? 'ডিফল্ট থিম' : 'Reset Theme'}</span>
                  </button>
                )}
            </div>

            <FormErrorBanner error={profileError} lang={lang} />

            {activeBox === 'business' && (
              <div data-testid="settings-business-panel" className="space-y-6">

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="settings-biz-name"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              {lang === 'bn' ? 'ব্যবসা / প্রতিষ্ঠানের নাম *' : 'Business / Entity Name *'}
            </label>
            <BanglaTextInput
              id="settings-biz-name"
              data-testid="settings-biz-name"
              type="text"
              required={lang === 'en' || !ledger.profile.businessName?.trim()}
              lang={lang}
              domainHint="business"
              value={businessName}
              onChangeValue={(v) => {
                setBusinessName(v);
                markProfileDirty();
              }}
              onWarningChange={setBizNameWarning}
              placeholder={
                lang === 'bn'
                  ? 'বাংলায় আপনার প্রতিষ্ঠানের নাম লিখুন...'
                  : 'e.g. Bismillah Timber & Hardware'
              }
              className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('settings-biz-name', profileError?.fieldId)}`}
            />
            {lang === 'bn' && !businessName.trim() && ledger.profile.businessName?.trim() && (
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                ইংরেজি নাম: {ledger.profile.businessName} · বাংলা ইনভয়েসের জন্য আপনার পছন্দের বাংলা নাম লিখে সংরক্ষণ করুন।
              </p>
            )}
          </div>
          <div>
            <label
              htmlFor="settings-phone"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              {t('phone', lang)} *
            </label>
            <BanglaTextInput
              id="settings-phone"
              type="tel"
              required
              lang={lang}
              validationMode="phone"
              value={phone}
              onChangeValue={(v) => {
                setPhone(v);
                markProfileDirty();
              }}
              onWarningChange={setPhoneWarning}
              className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('settings-phone', profileError?.fieldId)}`}
            />
          </div>
          <div>
            <label
              htmlFor="settings-biz-email"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              {lang === 'bn'
                ? 'ইমেইল ঠিকানা (ইনভয়েসের জন্য)'
                : 'Email Address (for Invoices)'}
            </label>
            <input
              id="settings-biz-email"
              type="text"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                markProfileDirty();
              }}
              placeholder={lang === 'bn' ? 'business@example.com অথবা বাংলা ইমেইল' : 'business@example.com'}
              className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('settings-biz-email', profileError?.fieldId)}`}
            />
          </div>
          <div>
            <label
              htmlFor="settings-biz-address"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              {lang === 'bn'
                ? 'ব্যবসার ঠিকানা (ইনভয়েসের জন্য)'
                : 'Business Address (for Invoices)'}
            </label>
            <BanglaTextInput
              id="settings-biz-address"
              data-testid="settings-biz-address"
              type="text"
              lang={lang}
              domainHint="address"
              value={address}
              onChangeValue={(v) => {
                setAddress(v);
                markProfileDirty();
              }}
              onWarningChange={setAddressWarning}
              placeholder={
                lang === 'bn'
                  ? 'বাংলায় ঠিকানা লিখুন (যেমন: ৪২ চকবাজার রোড, ঢাকা)'
                  : 'e.g. 42 Chawk Bazaar Road, Dhaka'
              }
              className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('settings-biz-address', profileError?.fieldId)}`}
            />
          </div>
        </div>

        {/* Business Logo & Authorized Signature for Invoices */}
        <div className="pt-4 border-t border-[var(--border-hairline)] space-y-3">
          <div>
            <h4 className="text-sm font-bold text-[var(--text-primary)]">
              {lang === 'bn' ? 'ইনভয়েসের লোগো ও স্বাক্ষর' : 'Invoice Logo & Signature'}
            </h4>
            <p className="text-xs text-[var(--text-muted)]">
              {lang === 'bn'
                ? 'যেকোনো ইমেজ ফরম্যাট (PNG, JPG, WEBP, GIF, SVG ইত্যাদি) আপলোড করলে ইনভয়েস ও পিডিএফ-এ লোগো ও স্বাক্ষর সুন্দরভাবে প্রদর্শিত হবে।'
                : 'Upload any image format (PNG, JPG, WEBP, GIF, SVG, etc.) for your business logo and signature on invoices and PDFs.'}
            </p>
          </div>

          {assetError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
            >
              {assetError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Business Logo */}
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                  <ImagePlus className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                  <span>{lang === 'bn' ? 'ব্যবসার লোগো' : 'Business Logo'}</span>
                </span>
                {logoPngDataUrl && (
                  <button
                    type="button"
                    data-testid="settings-logo-remove"
                    onClick={() =>
                      setPendingDelete({
                        kind: 'logo',
                        id: 'logo',
                        label: lang === 'bn' ? 'ব্যবসার লোগো' : 'Business Logo',
                      })
                    }
                    className="text-[11px] font-semibold text-red-600 hover:underline cursor-pointer"
                  >
                    {lang === 'bn' ? 'সরান' : 'Remove'}
                  </button>
                )}
              </div>

              <div
                className="h-24 rounded-lg border border-dashed border-[var(--border-hairline)] flex items-center justify-center p-2 overflow-hidden"
                style={{
                  backgroundImage:
                    'linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)',
                  backgroundSize: '14px 14px',
                  backgroundPosition: '0 0, 0 7px, 7px -7px, -7px 0px',
                  backgroundColor: '#ffffff',
                }}
              >
                {logoPngDataUrl ? (
                  <img
                    src={logoPngDataUrl}
                    alt={lang === 'bn' ? 'ব্যবসার লোগো প্রিভিউ' : 'Business Logo Preview'}
                    data-testid="settings-logo-preview"
                    className="max-h-20 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-[var(--text-muted)] text-center">
                    {lang === 'bn' ? 'কোনো লোগো আপলোড করা হয়নি' : 'No logo image uploaded'}
                  </span>
                )}
              </div>

              <label className="min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] inline-flex items-center justify-center gap-1.5 cursor-pointer w-full">
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {logoUploading
                    ? lang === 'bn' ? 'প্রক্রিয়াকরণ হচ্ছে...' : 'Processing...'
                    : logoPngDataUrl
                    ? lang === 'bn' ? 'লোগো পরিবর্তন করুন' : 'Change Logo'
                    : lang === 'bn' ? 'লোগো আপলোড করুন' : 'Upload Logo'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  data-testid="settings-logo-input"
                  disabled={logoUploading}
                  onChange={handleLogoFileChange}
                  className="sr-only"
                />
              </label>
            </div>

            {/* Authorized Signature */}
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                  <PenTool className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                  <span>{lang === 'bn' ? 'অনুমোদিত স্বাক্ষর' : 'Authorized Signature'}</span>
                </span>
                {signaturePngDataUrl && (
                  <button
                    type="button"
                    data-testid="settings-signature-remove"
                    onClick={() =>
                      setPendingDelete({
                        kind: 'signature',
                        id: 'signature',
                        label: lang === 'bn' ? 'অনুমোদিত স্বাক্ষর' : 'Authorized Signature',
                      })
                    }
                    className="text-[11px] font-semibold text-red-600 hover:underline cursor-pointer"
                  >
                    {lang === 'bn' ? 'সরান' : 'Remove'}
                  </button>
                )}
              </div>

              <div
                className="h-24 rounded-lg border border-dashed border-[var(--border-hairline)] flex items-center justify-center p-2 overflow-hidden"
                style={{
                  backgroundImage:
                    'linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)',
                  backgroundSize: '14px 14px',
                  backgroundPosition: '0 0, 0 7px, 7px -7px, -7px 0px',
                  backgroundColor: '#ffffff',
                }}
              >
                {signaturePngDataUrl ? (
                  <img
                    src={signaturePngDataUrl}
                    alt={lang === 'bn' ? 'স্বাক্ষর প্রিভিউ' : 'Signature Preview'}
                    data-testid="settings-signature-preview"
                    className="max-h-20 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-[var(--text-muted)] text-center">
                    {lang === 'bn'
                      ? 'ইনভয়েস প্রিভিউতে ড্র্যাগ করে বসানো যাবে'
                      : 'Upload image — draggable on Invoice Preview'}
                  </span>
                )}
              </div>

              <label className="min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] inline-flex items-center justify-center gap-1.5 cursor-pointer w-full">
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {signatureUploading
                    ? lang === 'bn' ? 'প্রক্রিয়াকরণ হচ্ছে...' : 'Processing...'
                    : signaturePngDataUrl
                    ? lang === 'bn' ? 'স্বাক্ষর পরিবর্তন করুন' : 'Change Signature'
                    : lang === 'bn' ? 'স্বাক্ষর আপলোড করুন' : 'Upload Signature'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  data-testid="settings-signature-input"
                  disabled={signatureUploading}
                  onChange={handleSignatureFileChange}
                  className="sr-only"
                />
              </label>
            </div>
          </div>
        </div>

        {/* MFS Accounts */}
        <div className="space-y-2.5">
          <span className="block text-xs font-medium text-[var(--text-secondary)]">
            {lang === 'bn'
              ? 'মোবাইল ফিন্যান্সিয়াল সার্ভিস (এমএফএস)'
              : 'Mobile Financial Services (MFS)'}
          </span>
          <div className="flex flex-wrap gap-2">
            {mfsAccounts.map((m) => (
              <div key={m.id} className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => toggleMfs(m.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium border inline-flex items-center gap-1.5 cursor-pointer ${
                    m.enabled
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                  }`}
                >
                  {m.enabled && <Check className="w-3.5 h-3.5" />}
                  <span>
                    {lang === 'bn'
                      ? m.nameBn || localizeLedgerText(m.name, 'bn', 'business')
                      : localizeLedgerText(m.name, 'en', 'business')}
                  </span>
                </button>
                {m.id !== 'bkash' && (
                  <button
                    type="button"
                    onClick={() =>
                      setPendingDelete({
                        kind: 'mfs',
                        id: m.id,
                        label:
                          lang === 'bn'
                            ? m.nameBn || localizeLedgerText(m.name, 'bn', 'business')
                            : localizeLedgerText(m.name, 'en', 'business'),
                      })
                    }
                    aria-label={
                      lang === 'bn'
                        ? `${m.nameBn || localizeLedgerText(m.name, 'bn', 'business')} মুছুন`
                        : `Remove ${localizeLedgerText(m.name, 'en', 'business')}`
                    }
                    className="p-2 text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="flex gap-2 max-w-sm items-start">
            <div className="flex-1">
              <BanglaTextInput
                id="settings-new-mfs"
                aria-label={
                  lang === 'bn' ? 'নতুন এমএফএস যোগ করুন' : 'Add new MFS account'
                }
                type="text"
                lang={lang}
                domainHint="business"
                value={newMfs}
                onChangeValue={(v) => {
                  setNewMfs(v);
                  markProfileDirty();
                }}
                onWarningChange={setNewMfsWarning}
                placeholder={
                  lang === 'bn' ? 'নতুন এমএফএস যোগ করুন (যেমন: উপায়)' : 'Add MFS (e.g. Upay)'
                }
                className={`w-full min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs ${fieldHighlightClass('settings-new-mfs', profileError?.fieldId)}`}
              />
            </div>
            <button
              type="button"
              disabled={lang === 'bn' && newMfsWarning}
              onClick={handleAddMfs}
              className="min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs font-medium inline-flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'যোগ' : 'Add'}</span>
            </button>
          </div>
        </div>

        {/* Business Operation Hours */}
        <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="block text-xs font-medium text-[var(--text-secondary)]">
                {t('businessOperationHours', lang)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                {lang === 'bn'
                  ? 'বন্ধের শেষ ৩ ঘণ্টায় শীর্ষ বিজ্ঞপ্তিতে বাকি লক্ষ্য মুনাফা দেখাবে।'
                  : 'Used to trigger the last-3-hours remaining profit target notification.'}
              </span>
            </div>
            <span className="text-xs font-semibold text-[var(--accent-ink)]">
              {formatTime12h(businessOpenTime, lang)} – {formatTime12h(businessCloseTime, lang)}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
            <div>
              <label htmlFor="settings-open-time" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {t('openTime', lang)}
              </label>
              <input
                id="settings-open-time"
                data-testid="settings-open-time"
                type="time"
                value={businessOpenTime}
                onChange={(e) => {
                  setBusinessOpenTime(e.target.value);
                  markProfileDirty();
                }}
                className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num ${fieldHighlightClass('settings-open-time', profileError?.fieldId)}`}
              />
            </div>
            <div>
              <label htmlFor="settings-close-time" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                {t('closeTime', lang)}
              </label>
              <input
                id="settings-close-time"
                data-testid="settings-close-time"
                type="time"
                value={businessCloseTime}
                onChange={(e) => {
                  setBusinessCloseTime(e.target.value);
                  markProfileDirty();
                }}
                className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm font-mono-num ${fieldHighlightClass('settings-close-time', profileError?.fieldId)}`}
              />
            </div>
          </div>
        </div>

        {/* Language Selector */}
        <div className="pt-4 border-t border-[var(--border-hairline)]">
          <span className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
            {lang === 'bn' ? 'ভাষা' : 'Language'}
          </span>
          <div className="flex gap-2 max-w-sm">
            {(['en', 'bn'] as const).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={language === code}
                onClick={() => {
                  setLanguage(code);
                  markProfileDirty();
                }}
                className={`flex-1 min-h-[44px] rounded-lg border text-sm font-medium cursor-pointer ${
                  language === code
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                    : 'border-[var(--border-hairline)]'
                }`}
              >
                {code === 'en' ? 'English' : 'বাংলা'}
              </button>
            ))}
          </div>
        </div>
              </div>
            )}

        {/* Expanded Theme Color Studio */}
        {activeBox === 'theme' && (
          <div
            data-testid="settings-theme-studio"
            className="space-y-5"
          >

          {/* 1. Auto-Generate Theme from Uploaded Image */}
          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                  <span>
                    {lang === 'bn'
                      ? 'ছবি আপলোড করে স্বয়ংক্রিয় থিম তৈরি করুন'
                      : 'Auto-Generate Theme from Uploaded Image'}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  {lang === 'bn'
                    ? 'PNG, JPG, WEBP, GIF ইত্যাদি ছবি থেকে প্রধান, উজ্জ্বল ও সহায়ক রঙ নিয়ে পূর্ণ অ্যাপ থিম তৈরি হবে।'
                    : 'Upload any image (PNG, JPG, WEBP, GIF) to extract dominant, vibrant & muted tones with WCAG-readable contrast.'}
                </p>
              </div>

              <label className="min-h-[38px] px-3.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent-ink)] inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                <ImagePlus className="w-3.5 h-3.5" />
                <span>
                  {themeImageExtracting
                    ? lang === 'bn'
                      ? 'রঙ বিশ্লেষণ হচ্ছে...'
                      : 'Extracting colors...'
                    : lang === 'bn'
                    ? 'ছবি থেকে থিম তৈরি করুন'
                    : 'Upload Theme Image'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  data-testid="settings-theme-image-input"
                  disabled={themeImageExtracting}
                  onChange={handleThemeImageUpload}
                  className="sr-only"
                />
              </label>
            </div>

            {themeImageError && (
              <p role="alert" className="text-xs font-medium text-red-600">
                {themeImageError}
              </p>
            )}

            {customTheme && (
              <div
                data-testid="settings-theme-extracted-panel"
                className="pt-2.5 border-t border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    {lang === 'bn'
                      ? 'শনাক্তকৃত রঙ (প্রধান রঙ হিসেবে নির্বাচন করতে ক্লিক করুন):'
                      : 'Extracted Swatches (click any swatch to re-pick primary accent):'}
                    {customTheme.name ? ` · ${customTheme.name}` : ''}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        {
                          key: 'dominant',
                          hex: customTheme.dominantHex,
                          label: lang === 'bn' ? 'প্রধান' : 'Dominant',
                        },
                        {
                          key: 'vibrant',
                          hex: customTheme.vibrantHex,
                          label: lang === 'bn' ? 'উজ্জ্বল' : 'Vibrant',
                        },
                        {
                          key: 'muted',
                          hex: customTheme.mutedHex,
                          label: lang === 'bn' ? 'সহায়ক' : 'Muted',
                        },
                      ] as const
                    ).map((sw) => (
                      <button
                        key={sw.key}
                        type="button"
                        data-testid={`theme-swatch-${sw.key}`}
                        onClick={() => handleRepickExtractedSwatch(sw.hex)}
                        className="min-h-[32px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--accent)] text-[11px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-black/10 shrink-0"
                          style={{ backgroundColor: sw.hex }}
                        />
                        <span>{sw.label}</span>
                        <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
                          {sw.hex}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="theme-solid-custom"
                  aria-pressed={themeMode === 'solid' && theme === 'custom'}
                  onClick={() => handleSelectSolidTheme('custom')}
                  className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                    themeMode === 'solid' && theme === 'custom'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/10"
                    style={{ backgroundColor: customTheme.accentHex }}
                  />
                  <span>
                    {themeMode === 'solid' && theme === 'custom'
                      ? lang === 'bn'
                        ? 'সক্রিয় কাস্টম থিম'
                        : 'Custom Theme Active'
                      : lang === 'bn'
                      ? 'কাস্টম থিম ব্যবহার করুন'
                      : 'Apply Extracted Theme'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* 2. Solid Colour Options */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              {lang === 'bn' ? 'একরঙা রঙের অপশন' : 'Solid Colour Options'}
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {SOLID_THEME_OPTIONS.map((p) => {
                const selected = themeMode === 'solid' && theme === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-testid={`theme-solid-${p.id}`}
                    aria-pressed={selected}
                    onClick={() => handleSelectSolidTheme(p.id)}
                    className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/50'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full shrink-0 border border-black/10"
                      style={{
                        background: `linear-gradient(135deg, ${p.swatch} 55%, ${p.secondarySwatch} 55%)`,
                      }}
                    />
                    <span className="truncate">{lang === 'bn' ? p.nameBn : p.nameEn}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Colour Gradient Options */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              {lang === 'bn' ? 'রঙের গ্রেডিয়েন্ট অপশন' : 'Colour Gradient Options'}
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {PRESET_GRADIENT_OPTIONS.filter((g) => g.id !== 'none').map((g) => {
                const selected = themeMode === 'gradient' && themeGradient === g.id;
                const previewCss =
                  resolveGradientCss(theme, g.id, customTheme) || g.cssGradient;
                return (
                  <button
                    key={g.id}
                    type="button"
                    data-testid={`theme-gradient-${g.id}`}
                    aria-pressed={selected}
                    onClick={() => handleSelectGradient(g.id)}
                    className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-left text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/50'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-md shrink-0 border border-black/10"
                      style={{ background: previewCss }}
                    />
                    <span className="truncate">{lang === 'bn' ? g.nameBn : g.nameEn}</span>
                  </button>
                );
              })}

              {customTheme && (
                <button
                  type="button"
                  data-testid="theme-gradient-image-extracted"
                  aria-pressed={themeMode === 'gradient' && themeGradient === 'image-extracted'}
                  onClick={() => handleSelectGradient('image-extracted')}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-left text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                    themeMode === 'gradient' && themeGradient === 'image-extracted'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/50'
                  }`}
                >
                  <span
                    className="w-5 h-5 rounded-md shrink-0 border border-black/10"
                    style={{
                      background:
                        resolveGradientCss('custom', 'image-extracted', customTheme) ||
                        customTheme.accentHex,
                    }}
                  />
                  <span className="truncate">
                    {lang === 'bn' ? 'ছবির গ্রেডিয়েন্ট' : 'Image Gradient'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Live Theme & Gradient Preview Strip */}
          <div
            data-testid="settings-theme-live-preview"
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/55 p-3.5 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-[var(--text-primary)]">
                {lang === 'bn'
                  ? 'লাইভ থিম ও কনট্রাস্ট প্রিভিউ'
                  : 'Live Theme & Gradient Preview'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {lang === 'bn'
                  ? 'সব বাটন, কার্ড ও নেভিগেশনে তাৎক্ষণিকভাবে প্রয়োগ হচ্ছে'
                  : 'Applied live across primary buttons, active sidebar items, cards, and highlights.'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] text-xs font-semibold text-[var(--accent-ink)]">
                {lang === 'bn' ? 'নমুনা ট্যাগ' : 'Surface Tint'}
              </span>
              <span className="aez-btn-brush px-3.5 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold">
                {lang === 'bn' ? 'প্রাইমারি বাটন' : 'Primary Action'}
              </span>
            </div>
          </div>
          </div>
        )}

        {/* Custom EN <-> BN Dictionary Pairs */}
        {activeBox === 'dictionary' && (
          <div data-testid="settings-dictionary-panel" className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
            <input
              type="text"
              value={newDictEn}
              onChange={(e) => setNewDictEn(e.target.value)}
              placeholder={lang === 'bn' ? 'ইংরেজি শব্দ (যেমন: Teak)' : 'English term (e.g. Shagun)'}
              aria-label={lang === 'bn' ? 'ইংরেজি শব্দ' : 'English term'}
              className="sm:col-span-5 min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs"
            />
            <input
              type="text"
              value={newDictBn}
              onChange={(e) => setNewDictBn(e.target.value)}
              placeholder={lang === 'bn' ? 'বাংলা অনুবাদ (যেমন: সেগুন)' : 'Bangla term (e.g. সেগুন)'}
              aria-label={lang === 'bn' ? 'বাংলা অনুবাদ' : 'Bangla term'}
              className="sm:col-span-5 min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs"
            />
            <button
              type="button"
              onClick={handleAddCustomPair}
              disabled={!newDictEn.trim() || !newDictBn.trim()}
              className="sm:col-span-2 min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'যোগ' : 'Add'}</span>
            </button>
          </div>
          {customPairs.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {customPairs.map((pair) => (
                <span
                  key={pair.en}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/50 text-xs"
                >
                  <span className="font-medium text-[var(--text-primary)]">{pair.en}</span>
                  <span className="text-[var(--text-muted)]">↔</span>
                  <span className="font-medium text-[var(--accent-ink)]">{pair.bn}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingDelete({
                        kind: 'pair',
                        id: pair.en,
                        label: `${pair.en} ↔ ${pair.bn}`,
                      })
                    }
                    aria-label={`Remove ${pair.en}`}
                    className="ml-0.5 text-red-600 hover:text-red-800 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          {customPairs.length === 0 && (
            <p className="text-xs text-[var(--text-muted)]">
              {lang === 'bn'
                ? 'এখনো কোনো কাস্টম শব্দজোড়া যোগ করা হয়নি। উপরে ইংরেজি ও বাংলা শব্দ লিখে "যোগ" চাপুন।'
                : 'No custom pairs added yet. Enter an English term and its বাংলা translation above to add your first pair.'}
            </p>
          )}
        </div>
        )}

        {/* Font Size & Font Style with Bilingual Live Preview */}
        {activeBox === 'typography' && (
          <div data-testid="settings-typography-panel" className="space-y-5">

          {/* Font Size Options */}
          <div>
            <span className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
              {lang === 'bn' ? 'ফন্টের আকার' : 'Font Size'}
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {FONT_SIZE_OPTIONS.map((opt) => {
                const active = fontSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectFontSize(opt.id)}
                    className={`min-h-[48px] px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                        : 'border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/60'
                    }`}
                  >
                    <span className="text-xs font-semibold truncate">
                      {lang === 'bn' ? opt.labelBn : opt.labelEn}
                    </span>
                      <span className="font-mono-num text-[11px] text-[var(--text-muted)] shrink-0">
                        {lang === 'bn'
                          ? `${toBanglaDigits(opt.basePx)} পিক্সেল`
                          : opt.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Font Style Options */}
            <div>
              <span className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
                {lang === 'bn' ? 'ফন্টের ধরন' : 'Font Style (English & বাংলা)'}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {FONT_STYLE_OPTIONS.map((opt) => {
                  const active = fontStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectFontStyle(opt.id)}
                      style={{ fontFamily: opt.fontFamily }}
                      className={`min-h-[60px] px-3.5 py-2.5 rounded-lg border text-left transition-colors cursor-pointer flex flex-col justify-center gap-0.5 ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                          : 'border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">
                          {lang === 'bn' ? opt.labelBn : opt.labelEn}
                        </span>
                        <span className="text-xs text-[var(--text-muted)] shrink-0">
                          {lang === 'bn' ? 'অআ' : 'Aa · অআ'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {lang === 'bn' ? opt.descBn : opt.pairLabel}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Dual-Language Typography Preview */}
            <div
              data-testid="typography-preview"
              aria-label={
                lang === 'bn'
                  ? 'লাইভ ফন্ট প্রিভিউ'
                  : 'Live Font Preview (English & বাংলা)'
              }
              className="rounded-xl bg-[var(--bg-subtle)]/60 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-hairline)]">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    {lang === 'bn'
                      ? 'লাইভ ফন্ট প্রিভিউ'
                      : 'Live Font Preview · English & বাংলা'}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                    {lang === 'bn'
                      ? `${toBanglaDigits(previewBasePx)} পিক্সেল · ${selectedStyleMeta.labelBn}`
                      : `${previewBasePx}px · ${selectedStyleMeta.pairLabel}`}
                  </div>
                </div>

                <div
                  role="group"
                  aria-label={lang === 'bn' ? 'প্রিভিউ ভাষা নির্বাচন' : 'Preview language selector'}
                  className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)]"
                >
                  {(
                    [
                      { id: 'both', labelEn: 'Both', labelBn: 'উভয়' },
                      { id: 'en', labelEn: 'English', labelBn: 'ইংরেজি' },
                      { id: 'bn', labelEn: 'বাংলা', labelBn: 'বাংলা' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={previewLangMode === tab.id}
                      onClick={() => setPreviewLangMode(tab.id)}
                      className={`min-h-[32px] px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        previewLangMode === tab.id
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {lang === 'bn' ? tab.labelBn : tab.labelEn}
                    </button>
                  ))}
              </div>
            </div>

            <div
              className={`grid gap-3 ${
                previewLangMode === 'both' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
              }`}
            >
              {(previewLangMode === 'both' || previewLangMode === 'en') && (
                <div
                  lang="en"
                  data-testid="preview-en"
                  style={{ fontFamily: previewFontStack }}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5 space-y-2"
                >
                  <div
                    style={{ fontSize: `${Math.round(12 * previewScale)}px` }}
                    className="text-[var(--text-muted)] font-medium"
                  >
                    English Preview · {selectedStyleMeta.labelEn}
                  </div>
                  <div
                    style={{ fontSize: `${Math.round(17 * previewScale)}px` }}
                    className="font-bold text-[var(--text-primary)] leading-snug"
                  >
                    {sampleBizNameEn} · Daily Sales Ledger
                  </div>
                  <p
                    style={{ fontSize: `${Math.round(14 * previewScale)}px` }}
                    className="text-[var(--text-secondary)] leading-relaxed m-0"
                  >
                    Miniket Rice (50kg) · 12 KG sold to Hasan Store · Cash &amp; bKash settled
                  </p>
                  <div className="pt-2 border-t border-[var(--border-hairline)] flex items-baseline justify-between gap-2">
                    <span
                      style={{ fontSize: `${Math.round(12 * previewScale)}px` }}
                      className="text-[var(--text-muted)]"
                    >
                      Total Sales Today
                    </span>
                    <span
                      style={{ fontSize: `${Math.round(18 * previewScale)}px` }}
                      className="font-bold text-[var(--accent-ink)] tabular-nums"
                    >
                      ৳28,700.00
                    </span>
                  </div>
                </div>
              )}

              {(previewLangMode === 'both' || previewLangMode === 'bn') && (
                <div
                  lang="bn"
                  data-testid="preview-bn"
                  style={{ fontFamily: previewFontStack }}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3.5 space-y-2"
                >
                  <div
                    style={{ fontSize: `${Math.round(12 * previewScale)}px` }}
                    className="text-[var(--text-muted)] font-medium"
                  >
                    বাংলা প্রিভিউ · {selectedStyleMeta.labelBn}
                  </div>
                  <div
                    style={{ fontSize: `${Math.round(17 * previewScale)}px` }}
                    className="font-bold text-[var(--text-primary)] leading-snug"
                  >
                    {sampleBizNameBn} · দৈনিক বিক্রয় খাতা
                  </div>
                  <p
                    style={{ fontSize: `${Math.round(14 * previewScale)}px` }}
                    className="text-[var(--text-secondary)] leading-relaxed m-0"
                  >
                    মিনিকেট চাল (৫০ কেজি) · হাসান স্টোরে ১২ কেজি বিক্রয় · নগদ ও বিকাশে আদায়
                  </p>
                  <div className="pt-2 border-t border-[var(--border-hairline)] flex items-baseline justify-between gap-2">
                    <span
                      style={{ fontSize: `${Math.round(12 * previewScale)}px` }}
                      className="text-[var(--text-muted)]"
                    >
                      আজকের মোট বিক্রয়
                    </span>
                    <span
                      style={{ fontSize: `${Math.round(18 * previewScale)}px` }}
                      className="font-bold text-[var(--accent-ink)] tabular-nums"
                    >
                      ৳২৮,৭০০.০০
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
          </div>
        )}

            <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-[var(--text-muted)] m-0">
                {lang === 'bn'
                  ? 'পরিবর্তন স্থায়ী করতে সংরক্ষণ বোতামে ক্লিক করুন।'
                  : 'Click Save to apply changes permanently across your ledger.'}
              </p>
              <button
                type="submit"
                data-testid="settings-save-profile-btn"
                className={`min-h-[44px] px-6 rounded-lg text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  profileSaved
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'aez-btn-brush bg-[var(--accent)] hover:bg-[var(--accent-hover)]'
                }`}
              >
                {profileSaved && <Check className="w-4 h-4" />}
                <span>{profileSaved ? (lang === 'bn' ? 'সংরক্ষিত' : 'Saved') : t('save', lang)}</span>
              </button>
            </div>
          </form>
        )}

      {/* Account Email & Password Login */}
      {activeBox === 'credentials' && activeBoxDescriptor && (
        <form
          noValidate
          onSubmit={handleSaveCredentials}
          data-testid="settings-credentials-panel"
          className="aez-card-decorated rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4"
        >
          <CardBrushAccents corners="tr" tone="subtle" />
          <div className="relative z-10 flex items-start gap-3 pb-4 border-b border-[var(--border-hairline)]">
            <span className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
              {getBoxIcon('credentials')}
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {lang === 'bn' ? activeBoxDescriptor.titleBn : activeBoxDescriptor.titleEn}
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {lang === 'bn'
                  ? 'পুরোনো পাসওয়ার্ড ছাড়াই নতুন ইমেইল ও পাসওয়ার্ড সেট করুন—তারপর ইমেইল-পাসওয়ার্ড বা গুগল যেকোনোভাবে লগইন করুন।'
                  : 'Set or change your login email and password without an old password—sign in anytime with Email & Password or Google.'}
              </p>
              {!isLocalMode && (
                <p className="text-[11px] font-medium text-[var(--text-secondary)] mt-1.5">
                  {lang === 'bn' ? 'সক্রিয় লগইন পদ্ধতি: ' : 'Active sign-in: '}
                  {[
                    hasGoogleProvider ? (lang === 'bn' ? 'গুগল' : 'Google') : null,
                    hasPasswordProvider
                      ? lang === 'bn'
                        ? 'ইমেইল ও পাসওয়ার্ড'
                        : 'Email & Password'
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || (lang === 'bn' ? 'সক্রিয়' : 'Active')}
                </p>
              )}
            </div>
          </div>

          <FormErrorBanner error={credFieldError} lang={lang} testId="settings-cred-error-banner" />

          {credNotice && (credNotice.ok || credNotice.requiresRecentLogin || credNotice.needsEmailProviderEnable) && (
            <div
              role="status"
              className={`rounded-lg border px-3 py-2 text-xs space-y-2 ${
                credNotice.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-800'
              }`}
            >
              {credNotice.ok && <p className="m-0">{credNotice.text}</p>}
              {credNotice.requiresRecentLogin && (
                <button
                  type="button"
                  disabled={credSubmitting}
                  onClick={handleSendResetFallback}
                  className="min-h-[34px] px-3 rounded-md bg-white border border-red-200 text-red-900 font-semibold hover:bg-red-100/60 cursor-pointer"
                >
                  {lang === 'bn'
                    ? 'ইমেইলে পাসওয়ার্ড সেট লিংক পাঠান'
                    : 'Send Password Setup Link to Email'}
                </button>
              )}
              {credNotice.needsEmailProviderEnable && (
                <a
                  href={firebaseProvidersUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline text-red-900"
                >
                  <span>
                    {lang === 'bn'
                      ? 'ফায়ারবেস কনসোল থেকে ইমেইল ও পাসওয়ার্ড চালু করুন'
                      : 'Enable Email/Password in Firebase Console'}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="settings-account-email"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              {lang === 'bn' ? 'লগইন ইমেইল' : 'Login Email'}
            </label>
            <input
              id="settings-account-email"
              type="text"
              inputMode="email"
              required
              autoComplete="email"
              value={accountEmail}
              onChange={(e) => {
                setAccountEmail(e.target.value);
                if (credSaved) setCredSaved(false);
                if (credFieldError) setCredFieldError(null);
              }}
              placeholder={lang === 'bn' ? 'name@business.com অথবা বাংলা ইমেইল' : 'name@business.com'}
              className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('settings-account-email', credFieldError?.fieldId)}`}
            />
          </div>

          <div>
            <label
              htmlFor="settings-new-password"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              {hasPasswordProvider
                ? lang === 'bn'
                  ? 'নতুন পাসওয়ার্ড (ঐচ্ছিক, ৮+ অক্ষর)'
                  : 'New Password (optional if updating email, 8+ chars)'
                : lang === 'bn'
                ? 'নতুন পাসওয়ার্ড সেট করুন (৮+ অক্ষর)'
                : 'Set New Password (8+ characters)'}
            </label>
            <div className="relative">
              <input
                id="settings-new-password"
                type={showNewPass ? 'text' : 'password'}
                minLength={8}
                autoComplete="new-password"
                value={newPass}
                onChange={(e) => {
                  setNewPass(e.target.value);
                  if (credSaved) setCredSaved(false);
                  if (credFieldError) setCredFieldError(null);
                }}
                placeholder={
                  lang === 'bn' ? 'কমপক্ষে ৮ অক্ষরের পাসওয়ার্ড লিখুন' : 'Minimum 8 characters'
                }
                className={`w-full min-h-[42px] pl-3 pr-10 rounded-lg border border-[var(--border-hairline)] text-sm ${fieldHighlightClass('settings-new-password', credFieldError?.fieldId)}`}
              />
              <button
                type="button"
                onClick={() => setShowNewPass((v) => !v)}
                aria-label={
                  showNewPass
                    ? lang === 'bn'
                      ? 'পাসওয়ার্ড লুকান'
                      : 'Hide password'
                    : lang === 'bn'
                    ? 'পাসওয়ার্ড দেখান'
                    : 'Show password'
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              data-testid="settings-save-cred-btn"
              disabled={credSubmitting}
              className={`min-h-[42px] px-4 rounded-lg text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 cursor-pointer ${
                !credSubmitting && credSaved
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'aez-btn-brush bg-[var(--accent)] hover:opacity-95'
              }`}
            >
              {credSubmitting ? (
                <AccountsEZLoader
                  variant="button"
                  tone="on-accent"
                  label={lang === 'bn' ? 'সংরক্ষণ হচ্ছে...' : 'Saving...'}
                />
              ) : credSaved ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>{lang === 'bn' ? 'সংরক্ষিত' : 'Saved'}</span>
                </>
              ) : lang === 'bn' ? (
                'ইমেইল ও পাসওয়ার্ড সংরক্ষণ করুন'
              ) : (
                'Save Email & Password'
              )}
            </button>

            {!isLocalMode && !hasGoogleProvider && (
              <button
                type="button"
                disabled={linkingGoogle}
                onClick={handleLinkGoogle}
                className="min-h-[42px] px-3.5 rounded-lg border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center hover:bg-[var(--bg-subtle)] disabled:opacity-60 cursor-pointer"
              >
                {linkingGoogle ? (
                  <AccountsEZLoader
                    variant="button"
                    tone="brand"
                    label={lang === 'bn' ? 'যুক্ত হচ্ছে...' : 'Linking...'}
                  />
                ) : lang === 'bn' ? (
                  'গুগল অ্যাকাউন্ট যুক্ত করুন'
                ) : (
                  'Link Google Sign-In'
                )}
              </button>
            )}
          </div>
        </form>
      )}

      {activeBox === 'backup' && activeBoxDescriptor && (
        <div
          data-testid="settings-backup-panel"
          className="aez-card-decorated rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5"
        >
          <CardBrushAccents corners="tr" tone="subtle" />
          <div className="relative z-10 flex items-start gap-3 pb-4 border-b border-[var(--border-hairline)]">
            <span className="w-9 h-9 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-ink)] flex items-center justify-center shrink-0">
              {getBoxIcon('backup')}
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {lang === 'bn' ? activeBoxDescriptor.titleBn : activeBoxDescriptor.titleEn}
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {lang === 'bn'
                  ? 'আপনার সকল ব্যবসার তথ্য ব্যাকআপ ফাইল হিসেবে সংরক্ষণ বা পুনরুদ্ধার করুন এবং অফলাইন ব্যবহারের জন্য অ্যাপ ইনস্টল করুন।'
                  : 'Export or restore your full business ledger as a JSON backup and install for offline access.'}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              {lang === 'bn' ? 'জেসন ব্যাকআপ ও পুনরুদ্ধার' : 'JSON Ledger Backup & Restore'}
            </span>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                data-testid="settings-export-backup-btn"
                onClick={handleExportJson}
                className="min-h-[44px] px-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4 text-[var(--accent-ink)]" />
                <span>{lang === 'bn' ? 'ব্যাকআপ ডাউনলোড' : 'Export Backup'}</span>
              </button>
              <label className="min-h-[44px] px-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 cursor-pointer">
                {importingBackup ? (
                  <AccountsEZLoader
                    variant="button"
                    tone="brand"
                    label={lang === 'bn' ? 'পুনরুদ্ধার হচ্ছে...' : 'Importing...'}
                  />
                ) : (
                  <>
                    <Upload className="w-4 h-4 text-[var(--accent-ink)]" />
                    <span>{lang === 'bn' ? 'ব্যাকআপ পুনরুদ্ধার' : 'Import Backup'}</span>
                  </>
                )}
                <input
                  type="file"
                  accept="application/json"
                  data-testid="settings-import-backup-input"
                  disabled={importingBackup}
                  onChange={handleImportFile}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">
              {lang === 'bn' ? 'অফলাইন অ্যাপ ইনস্টল' : 'Offline App Installation'}
            </span>
            <div>
              <PWAInstallButton lang={lang} />
            </div>
          </div>
        </div>
      )}
      </div>

      <ConfirmDeleteModal
        open={pendingDelete !== null}
        lang={lang}
        message={
          pendingDelete
            ? lang === 'bn'
              ? `আপনি কি "${pendingDelete.label}" মুছে ফেলতে চান?`
              : `Are you sure you want to remove "${pendingDelete.label}"?`
            : ''
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          if (pendingDelete.kind === 'logo') setLogoPngDataUrl(undefined);
          else if (pendingDelete.kind === 'signature') setSignaturePngDataUrl(undefined);
          else if (pendingDelete.kind === 'mfs') handleRemoveMfs(pendingDelete.id);
          else if (pendingDelete.kind === 'pair') handleRemoveCustomPair(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </div>
  );
};
