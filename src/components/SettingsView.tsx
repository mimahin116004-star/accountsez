import React, { useEffect, useState } from 'react';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { Check, Download, Plus, RotateCcw, Trash2, Type, Upload } from 'lucide-react';
import { auth } from '../firebase';
import type {
  BusinessProfile,
  FontSizeId,
  FontStyleId,
  Language,
  LedgerData,
  MfsAccount,
  ThemeId,
  UserAccount,
} from '../types/ledger';
import { formatFirebaseAuthError } from '../utils/cloudLedger';
import { LOCAL_OFFLINE_TOKEN, localChangePassword } from '../utils/localAuthFallback';
import { t } from '../utils/i18n';
import {
  FONT_SIZE_OPTIONS,
  FONT_STYLE_OPTIONS,
  getFontSizeBasePx,
  getFontStyleStack,
  normalizeFontSize,
  normalizeFontStyle,
} from '../utils/typography';
import { THEME_PALETTES } from './BusinessSetupWizard';
import { PWAInstallButton } from './PWAInstallButton';

interface Props {
  token: string;
  user: UserAccount;
  ledger: LedgerData;
  lang: Language;
  onUpdateProfile: (profile: BusinessProfile) => void;
  onImportBackup: (imported: LedgerData) => void;
  onPreviewTypography?: (fontSize: FontSizeId | null, fontStyle: FontStyleId | null) => void;
}

export const SettingsView: React.FC<Props> = ({
  token,
  user,
  ledger,
  lang,
  onUpdateProfile,
  onImportBackup,
  onPreviewTypography,
}) => {
  const [businessName, setBusinessName] = useState(ledger.profile.businessName);
  const [phone, setPhone] = useState(ledger.profile.phone);
  const [language, setLanguage] = useState<Language>(ledger.profile.language);
  const [theme, setTheme] = useState<ThemeId>(ledger.profile.theme);
  const [fontSize, setFontSize] = useState<FontSizeId>(() =>
    normalizeFontSize(ledger.profile.fontSize)
  );
  const [fontStyle, setFontStyle] = useState<FontStyleId>(() =>
    normalizeFontStyle(ledger.profile.fontStyle)
  );
  const [previewLangMode, setPreviewLangMode] = useState<'both' | 'en' | 'bn'>('both');
  const [mfsAccounts, setMfsAccounts] = useState<MfsAccount[]>(ledger.profile.mfsAccounts);
  const [newMfs, setNewMfs] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  // Change password state
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [passMsg, setPassMsg] = useState('');

  // Sync language selection if toggled from the global header while Settings is open
  useEffect(() => {
    setLanguage(ledger.profile.language);
  }, [ledger.profile.language]);

  // Clear unsaved live typography preview if user navigates away without saving
  useEffect(() => {
    return () => {
      onPreviewTypography?.(null, null);
    };
  }, [onPreviewTypography]);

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

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile({
      ...ledger.profile,
      businessName: businessName.trim(),
      phone: phone.trim(),
      language,
      theme,
      fontSize,
      fontStyle,
      mfsAccounts,
    });
    onPreviewTypography?.(null, null);
    setSavedNotice(lang === 'bn' ? 'সেটিংস সংরক্ষিত হয়েছে।' : 'Settings saved.');
    setTimeout(() => setSavedNotice(''), 3000);
  };

  const toggleMfs = (id: string) => {
    if (id === 'bkash') return;
    setMfsAccounts((prev) =>
      prev.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m))
    );
  };

  const handleAddMfs = () => {
    const trimmed = newMfs.trim();
    if (!trimmed) return;
    const id = `mfs_${trimmed.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString().slice(-4)}`;
    setMfsAccounts((prev) => [...prev, { id, name: trimmed, enabled: true }]);
    setNewMfs('');
  };

  const handleRemoveMfs = (id: string) => {
    if (id === 'bkash') return;
    setMfsAccounts((prev) => prev.filter((m) => m.id !== id));
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg('');
    if (newPass.length < 8) {
      setPassMsg(
        lang === 'bn'
          ? 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।'
          : 'New password must be at least 8 characters.'
      );
      return;
    }

    if (token === LOCAL_OFFLINE_TOKEN) {
      const localRes = await localChangePassword({
        email: user.email,
        currentPassword: currPass,
        newPassword: newPass,
      });
      if (!localRes.ok) {
        setPassMsg(localRes.error);
        return;
      }
      setPassMsg(lang === 'bn' ? 'পাসওয়ার্ড পরিবর্তন হয়েছে।' : 'Password changed successfully.');
      setCurrPass('');
      setNewPass('');
      return;
    }

    const fbUser = auth.currentUser;
    if (!fbUser || !fbUser.email) {
      setPassMsg(
        lang === 'bn'
          ? 'পুনরায় লগইন করে চেষ্টা করুন।'
          : 'Please log in again before changing your password.'
      );
      return;
    }

    const usesPassword = fbUser.providerData.some((p) => p.providerId === 'password');
    if (!usesPassword) {
      setPassMsg(
        lang === 'bn'
          ? 'আপনি Google দিয়ে লগইন করেছেন। Google অ্যাকাউন্ট থেকে পাসওয়ার্ড পরিবর্তন করুন।'
          : 'This account signs in via Google. Manage your password from your Google Account.'
      );
      return;
    }

    try {
      const cred = EmailAuthProvider.credential(fbUser.email, currPass);
      await reauthenticateWithCredential(fbUser, cred);
      await updatePassword(fbUser, newPass);
      setPassMsg(lang === 'bn' ? 'পাসওয়ার্ড পরিবর্তন হয়েছে।' : 'Password changed successfully.');
      setCurrPass('');
      setNewPass('');
    } catch (err) {
      const formatted = formatFirebaseAuthError(err, lang);
      setPassMsg(formatted.message);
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
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as LedgerData;
        if (parsed && parsed.profile && Array.isArray(parsed.sales)) {
          onImportBackup(parsed);
          setSavedNotice(lang === 'bn' ? 'ব্যাকআপ পুনরুদ্ধার হয়েছে।' : 'Backup restored successfully.');
        }
      } catch {
        setSavedNotice(lang === 'bn' ? 'অবৈধ ব্যাকআপ ফাইল।' : 'Invalid backup file.');
      }
    };
    reader.readAsText(file);
  };

  const selectedStyleMeta =
    FONT_STYLE_OPTIONS.find((opt) => opt.id === fontStyle) ?? FONT_STYLE_OPTIONS[0];
  const previewBasePx = getFontSizeBasePx(fontSize);
  const previewScale = previewBasePx / 16;
  const previewFontStack = getFontStyleStack(fontStyle);
  const sampleBizNameEn = businessName.trim() || 'Accounts EZ Shop';
  const sampleBizNameBn = businessName.trim() || 'একাউন্টস ইজি শপ';

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-[var(--text-primary)]">{t('settings', lang)}</h2>
        <p className="text-xs text-[var(--text-muted)]">
          {user.fullName} · {user.email}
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

      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-6"
      >
        <h3 className="text-base font-bold text-[var(--text-primary)]">
          {lang === 'bn' ? 'ব্যবসা ও পছন্দসমূহ' : 'Business & Preferences'}
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="settings-biz-name"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              {lang === 'bn' ? 'ব্যবসা / প্রতিষ্ঠানের নাম *' : 'Business / Entity Name *'}
            </label>
            <input
              id="settings-biz-name"
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
            />
          </div>
          <div>
            <label
              htmlFor="settings-phone"
              className="block text-xs font-medium text-[var(--text-secondary)] mb-1"
            >
              {t('phone', lang)} *
            </label>
            <input
              id="settings-phone"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
            />
          </div>
        </div>

        {/* MFS Accounts */}
        <div className="space-y-2.5">
          <span className="block text-xs font-medium text-[var(--text-secondary)]">
            {lang === 'bn'
              ? 'মোবাইল ফিন্যান্সিয়াল সার্ভিস (MFS)'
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
                  <span>{lang === 'bn' && m.nameBn ? m.nameBn : m.name}</span>
                </button>
                {m.id !== 'bkash' && (
                  <button
                    type="button"
                    onClick={() => handleRemoveMfs(m.id)}
                    aria-label={`Remove ${m.name}`}
                    className="p-2 text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="flex gap-2 max-w-sm">
            <input
              id="settings-new-mfs"
              aria-label={
                lang === 'bn' ? 'নতুন MFS যোগ করুন' : 'Add new MFS account'
              }
              type="text"
              value={newMfs}
              onChange={(e) => setNewMfs(e.target.value)}
              placeholder={
                lang === 'bn' ? 'নতুন MFS যোগ করুন (যেমন: উপায়)' : 'Add MFS (e.g. Upay)'
              }
              className="flex-1 min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs"
            />
            <button
              type="button"
              onClick={handleAddMfs}
              className="min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'যোগ' : 'Add'}</span>
            </button>
          </div>
        </div>

        {/* Language & Theme */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <span className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
              {lang === 'bn' ? 'ভাষা' : 'Language'}
            </span>
            <div className="flex gap-2">
              {(['en', 'bn'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={language === code}
                  onClick={() => setLanguage(code)}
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

          <div>
            <span className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
              {lang === 'bn' ? 'থিম রঙ' : 'Theme Colour'}
            </span>
            <div className="grid grid-cols-2 gap-2">
              {THEME_PALETTES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={theme === p.id}
                  onClick={() => setTheme(p.id)}
                  className={`min-h-[40px] px-2.5 rounded-lg border text-xs font-medium flex items-center gap-2 cursor-pointer ${
                    theme === p.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-hairline)]'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0"
                    style={{ backgroundColor: p.swatch }}
                  />
                  <span className="truncate">{lang === 'bn' ? p.nameBn : p.nameEn}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Font Size & Font Style with Bilingual Live Preview */}
        <div className="pt-5 border-t border-[var(--border-hairline)] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-[var(--text-primary)] inline-flex items-center gap-2">
                <Type className="w-4 h-4 text-[var(--accent-ink)]" />
                <span>
                  {lang === 'bn' ? 'ফন্টের আকার ও ধরন' : 'Font Size & Style'}
                </span>
              </h4>
              <p className="text-xs text-[var(--text-muted)]">
                {lang === 'bn'
                  ? 'ইংরেজি ও বাংলা উভয় ভাষার জন্য পছন্দমতো ফন্ট এবং লেখা ছোট-বড় করুন'
                  : 'Adjust text size and typeface across both English and Bangla screens'}
              </p>
            </div>
            {(fontSize !== 'medium' || fontStyle !== 'modern') && (
              <button
                type="button"
                onClick={handleResetTypography}
                className="min-h-[36px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'ডিফল্ট রিসেট' : 'Reset to Default'}</span>
              </button>
            )}
          </div>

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
                      {opt.badge}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Font Style Options */}
          <div>
            <span className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
              {lang === 'bn' ? 'ফন্টের ধরন (English & বাংলা)' : 'Font Style (English & বাংলা)'}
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
                        Aa · অআ
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {opt.pairLabel}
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
                ? 'লাইভ ফন্ট প্রিভিউ (ইংরেজি ও বাংলা)'
                : 'Live Font Preview (English & বাংলা)'
            }
            className="rounded-xl bg-[var(--bg-subtle)]/60 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-hairline)]">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  {lang === 'bn'
                    ? 'লাইভ ফন্ট প্রিভিউ · English ও বাংলা'
                    : 'Live Font Preview · English & বাংলা'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  {previewBasePx}px · {selectedStyleMeta.pairLabel}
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
                    { id: 'en', labelEn: 'English', labelBn: 'English' },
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

        <button
          type="submit"
          className="min-h-[44px] px-6 rounded-lg bg-[var(--accent)] text-white text-sm font-semibold cursor-pointer"
        >
          {t('save', lang)}
        </button>
      </form>

      {/* Password Update & Data Backup */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <form
          onSubmit={handleChangePassword}
          className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3"
        >
          <h3 className="text-sm font-bold">
            {lang === 'bn' ? 'পাসওয়ার্ড পরিবর্তন' : 'Change Password'}
          </h3>
          {passMsg && <p className="text-xs text-[var(--accent-ink)]">{passMsg}</p>}
          <input
            id="settings-curr-password"
            aria-label={lang === 'bn' ? 'বর্তমান পাসওয়ার্ড' : 'Current password'}
            type="password"
            required
            value={currPass}
            onChange={(e) => setCurrPass(e.target.value)}
            placeholder={lang === 'bn' ? 'বর্তমান পাসওয়ার্ড' : 'Current password'}
            className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
          />
          <input
            id="settings-new-password"
            aria-label={lang === 'bn' ? 'নতুন পাসওয়ার্ড' : 'New password'}
            type="password"
            required
            minLength={8}
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
            placeholder={lang === 'bn' ? 'নতুন পাসওয়ার্ড (৮+ অক্ষর)' : 'New password (8+ chars)'}
            className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
          />
          <button
            type="submit"
            className="min-h-[42px] px-4 rounded-lg border border-[var(--border-hairline)] text-xs font-semibold hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            {lang === 'bn' ? 'পাসওয়ার্ড আপডেট' : 'Update Password'}
          </button>
        </form>

        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 space-y-3">
          <h3 className="text-sm font-bold">
            {lang === 'bn' ? 'তথ্য ব্যাকআপ ও অ্যাপ ইনস্টল' : 'Data Backup & Offline App'}
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            {lang === 'bn'
              ? 'আপনার সকল ব্যবসার তথ্য JSON ফাইল হিসেবে সংরক্ষণ বা পুনরুদ্ধার করুন।'
              : 'Export or restore your full business ledger as a JSON backup.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="min-h-[42px] px-3.5 rounded-lg border border-[var(--border-hairline)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{lang === 'bn' ? 'ব্যাকআপ ডাউনলোড' : 'Export Backup'}</span>
            </button>
            <label className="min-h-[42px] px-3.5 rounded-lg border border-[var(--border-hairline)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{lang === 'bn' ? 'ব্যাকআপ পুনরুদ্ধার' : 'Import Backup'}</span>
              <input
                type="file"
                accept="application/json"
                onChange={handleImportFile}
                className="sr-only"
              />
            </label>
          </div>
          <div className="pt-1">
            <PWAInstallButton lang={lang} />
          </div>
        </div>
      </div>
    </div>
  );
};
