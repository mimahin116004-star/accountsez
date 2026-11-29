import React, { useState } from 'react';
import { Check, Download, Plus, Trash2, Upload } from 'lucide-react';
import type { BusinessProfile, Language, LedgerData, MfsAccount, ThemeId, UserAccount } from '../types/ledger';
import { safeFetchJson } from '../utils/api';
import { LOCAL_OFFLINE_TOKEN, localChangePassword } from '../utils/localAuthFallback';
import { t } from '../utils/i18n';
import { THEME_PALETTES } from './BusinessSetupWizard';
import { PWAInstallButton } from './PWAInstallButton';

interface Props {
  token: string;
  user: UserAccount;
  ledger: LedgerData;
  lang: Language;
  onUpdateProfile: (profile: BusinessProfile) => void;
  onImportBackup: (imported: LedgerData) => void;
}

export const SettingsView: React.FC<Props> = ({
  token,
  user,
  ledger,
  lang,
  onUpdateProfile,
  onImportBackup,
}) => {
  const [businessName, setBusinessName] = useState(ledger.profile.businessName);
  const [phone, setPhone] = useState(ledger.profile.phone);
  const [language, setLanguage] = useState<Language>(ledger.profile.language);
  const [theme, setTheme] = useState<ThemeId>(ledger.profile.theme);
  const [mfsAccounts, setMfsAccounts] = useState<MfsAccount[]>(ledger.profile.mfsAccounts);
  const [newMfs, setNewMfs] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  // Change password state
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [passMsg, setPassMsg] = useState('');

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile({
      ...ledger.profile,
      businessName: businessName.trim(),
      phone: phone.trim(),
      language,
      theme,
      mfsAccounts,
    });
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

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'AccountsEZ',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await safeFetchJson<{ ok?: boolean; error?: string }>('/api/auth/change-password', {
      method: 'POST',
      headers,
      body: JSON.stringify({ currentPassword: currPass, newPassword: newPass }),
    });
    if (res.apiUnavailable) {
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
    if (!res.ok) {
      setPassMsg(res.error || 'Unable to change password.');
      return;
    }
    setPassMsg(lang === 'bn' ? 'পাসওয়ার্ড পরিবর্তন হয়েছে।' : 'Password changed successfully.');
    setCurrPass('');
    setNewPass('');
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

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-[var(--text-primary)]">{t('settings', lang)}</h2>
        <p className="text-xs text-[var(--text-muted)]">
          {user.fullName} · {user.email}
        </p>
      </div>

      {savedNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {savedNotice}
        </div>
      )}

      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5"
      >
        <h3 className="text-base font-bold text-[var(--text-primary)]">
          {lang === 'bn' ? 'ব্যবসা ও পছন্দসমূহ' : 'Business & Preferences'}
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              {lang === 'bn' ? 'ব্যবসা / প্রতিষ্ঠানের নাম *' : 'Business / Entity Name *'}
            </label>
            <input
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              {t('phone', lang)} *
            </label>
            <input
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
            {lang === 'bn' ? 'মোবাইল ফিন্যান্সিয়াল সার্ভিস (MFS)' : 'Mobile Financial Services (MFS)'}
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
              type="text"
              value={newMfs}
              onChange={(e) => setNewMfs(e.target.value)}
              placeholder={lang === 'bn' ? 'নতুন MFS যোগ করুন (যেমন: উপায়)' : 'Add MFS (e.g. Upay)'}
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
                  onClick={() => setTheme(p.id)}
                  className={`min-h-[40px] px-2.5 rounded-lg border text-xs font-medium flex items-center gap-2 cursor-pointer ${
                    theme === p.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-hairline)]'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: p.swatch }} />
                  <span className="truncate">{lang === 'bn' ? p.nameBn : p.nameEn}</span>
                </button>
              ))}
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
          <h3 className="text-sm font-bold">{lang === 'bn' ? 'পাসওয়ার্ড পরিবর্তন' : 'Change Password'}</h3>
          {passMsg && <p className="text-xs text-[var(--accent-ink)]">{passMsg}</p>}
          <input
            type="password"
            required
            value={currPass}
            onChange={(e) => setCurrPass(e.target.value)}
            placeholder={lang === 'bn' ? 'বর্তমান পাসওয়ার্ড' : 'Current password'}
            className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] text-sm"
          />
          <input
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
          <h3 className="text-sm font-bold">{lang === 'bn' ? 'তথ্য ব্যাকআপ ও অ্যাপ ইনস্টল' : 'Data Backup & Offline App'}</h3>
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
              <input type="file" accept="application/json" onChange={handleImportFile} className="sr-only" />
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
