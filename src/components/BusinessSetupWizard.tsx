import React, { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import type { BusinessProfile, Language, MfsAccount, ThemeId } from '../types/ledger';
import {
  BANGLA_ONLY_WARNING,
  isStrictBanglaTextValid,
  normalizeBanglaNFC,
  toAsciiDigits,
  toBanglaDigits,
} from '../utils/banglaInput';
import { DEFAULT_MFS_ACCOUNTS } from '../utils/demoSeed';
import {
  fieldHighlightClass,
  FormFieldError,
  scrollAndFocusField,
} from '../utils/formErrorHelper';
import { t } from '../utils/i18n';
import {
  DEFAULT_BUSINESS_CLOSE_TIME,
  DEFAULT_BUSINESS_OPEN_TIME,
  formatTime12h,
  normalizeTimeHHMM,
} from '../utils/operationHours';
import { AccountsEZSquareIcon } from './AccountsEZBrand';
import { AccountsEZLoader } from './AccountsEZLoader';
import { BanglaTextInput } from './BanglaInputs';
import { CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { FormErrorBanner } from './FormErrorBanner';

export const THEME_PALETTES: Array<{
  id: ThemeId;
  nameEn: string;
  nameBn: string;
  swatch: string;
}> = [
  { id: 'emerald', nameEn: 'Emerald Ledger', nameBn: 'পান্না সবুজ', swatch: '#01602E' },
  { id: 'indigo', nameEn: 'Royal Indigo', nameBn: 'রয়্যাল নীল', swatch: '#1E3A8A' },
  { id: 'amber', nameEn: 'Teak & Amber', nameBn: 'সোনালি অ্যাম্বার', swatch: '#9A3412' },
  { id: 'slate', nameEn: 'Ocean Slate', nameBn: 'স্লেট ব্লু', swatch: '#0369A1' },
];

interface Props {
  initialProfile: BusinessProfile;
  isAdditionalBusiness?: boolean;
  submitting?: boolean;
  onCancel?: () => void;
  onComplete: (profile: BusinessProfile) => void;
  onPreviewTheme: (theme: ThemeId) => void;
  onPreviewLang: (lang: Language) => void;
}

export const BusinessSetupWizard: React.FC<Props> = ({
  initialProfile,
  isAdditionalBusiness = false,
  submitting = false,
  onCancel,
  onComplete,
  onPreviewTheme,
  onPreviewLang,
}) => {
  const [businessName, setBusinessName] = useState(initialProfile.businessName || '');
  const [phone, setPhone] = useState(initialProfile.phone || '');
  const [language, setLanguage] = useState<Language>(initialProfile.language || 'en');
  const [theme, setTheme] = useState<ThemeId>(initialProfile.theme || 'emerald');
  const [businessOpenTime, setBusinessOpenTime] = useState(() =>
    normalizeTimeHHMM(initialProfile.businessOpenTime, DEFAULT_BUSINESS_OPEN_TIME)
  );
  const [businessCloseTime, setBusinessCloseTime] = useState(() =>
    normalizeTimeHHMM(initialProfile.businessCloseTime, DEFAULT_BUSINESS_CLOSE_TIME)
  );
  const [mfsAccounts, setMfsAccounts] = useState<MfsAccount[]>(
    initialProfile.mfsAccounts?.length ? initialProfile.mfsAccounts : DEFAULT_MFS_ACCOUNTS
  );
  const [customMfsName, setCustomMfsName] = useState('');
  const [bizNameWarning, setBizNameWarning] = useState(false);
  const [phoneWarning, setPhoneWarning] = useState(false);
  const [customMfsWarning, setCustomMfsWarning] = useState(false);
  const [error, setError] = useState<FormFieldError | null>(null);
  const [pendingDeleteMfs, setPendingDeleteMfs] = useState<{ id: string; label: string } | null>(null);

  const reportError = (next: FormFieldError) => {
    setError(next);
    scrollAndFocusField(next.fieldId);
  };

  const hasBanglaFieldWarning =
    language === 'bn' && (bizNameWarning || phoneWarning);
  const additionalEnabledCount = mfsAccounts.filter((m) => m.id !== 'bkash' && m.enabled).length;

  const toggleMfs = (id: string) => {
    if (id === 'bkash') return; // bKash is default available
    setMfsAccounts((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;
        if (!m.enabled && additionalEnabledCount >= 2) {
          reportError({
            fieldId: 'setup-mfs-section',
            message:
              language === 'bn'
                ? 'প্রাথমিকভাবে ১-২টি অতিরিক্ত এমএফএস অ্যাকাউন্ট নির্বাচন করা যাবে।'
                : 'Initially select 1–2 additional MFS accounts.',
            suggestion:
              language === 'bn'
                ? 'পরে সেটিংস থেকে আরও এমএফএস যোগ করা যাবে।'
                : 'Uncheck one extra MFS account or add more later in Settings.',
          });
          return m;
        }
        setError(null);
        return { ...m, enabled: !m.enabled };
      })
    );
  };

  const handleAddCustomMfs = () => {
    const trimmed = normalizeBanglaNFC(customMfsName.trim());
    if (!trimmed) return;
    if (language === 'bn' && (customMfsWarning || !isStrictBanglaTextValid(trimmed))) {
      reportError({
        fieldId: 'setup-custom-mfs',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'বাংলা অক্ষরে এমএফএস অ্যাকাউন্টের নাম লিখুন (যেমন: উপায়)।',
      });
      return;
    }
    if (additionalEnabledCount >= 2) {
      reportError({
        fieldId: 'setup-mfs-section',
        message:
          language === 'bn'
            ? 'শুরুতে সর্বোচ্চ ২টি অতিরিক্ত এমএফএস সক্রিয় করা যাবে।'
            : 'Up to 2 additional MFS accounts can be enabled during initial setup.',
        suggestion:
          language === 'bn'
            ? 'অন্য একটি সক্রিয় এমএফএস বন্ধ করুন অথবা সেটআপ শেষে সেটিংসে গিয়ে যোগ করুন।'
            : 'Disable one extra MFS account or add this later in Settings.',
      });
      return;
    }
    const id = `mfs_${trimmed.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'bn'}_${Date.now().toString().slice(-4)}`;
    setMfsAccounts((prev) => [
      ...prev,
      { id, name: trimmed, ...(language === 'bn' ? { nameBn: trimmed } : {}), enabled: true },
    ]);
    setCustomMfsName('');
    setCustomMfsWarning(false);
    setError(null);
  };

  const handleRemoveCustom = (id: string) => {
    setMfsAccounts((prev) => prev.filter((m) => m.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanBiz = normalizeBanglaNFC(businessName.trim());
    const cleanPhone = normalizeBanglaNFC(phone.trim());
    if (language === 'bn' && (bizNameWarning || !isStrictBanglaTextValid(cleanBiz))) {
      reportError({
        fieldId: 'setup-bizname',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'প্রতিষ্ঠানের নাম শুধুমাত্র বাংলায় লিখুন।',
      });
      return;
    }
    if (language === 'bn' && (phoneWarning || !isStrictBanglaTextValid(cleanPhone))) {
      reportError({
        fieldId: 'setup-phone',
        message: BANGLA_ONLY_WARNING,
        suggestion: 'ফোন নম্বরে শুধুমাত্র বাংলা সংখ্যা (০-৯) ব্যবহার করুন।',
      });
      return;
    }
    if (!cleanBiz) {
      reportError({
        fieldId: 'setup-bizname',
        message: language === 'bn' ? 'প্রতিষ্ঠানের নাম আবশ্যক।' : 'Business / Entity Name is required.',
        suggestion:
          language === 'bn'
            ? 'আপনার দোকান বা ব্যবসার নাম লিখুন।'
            : 'Enter your shop or business name before continuing.',
      });
      return;
    }
    if (!cleanPhone) {
      reportError({
        fieldId: 'setup-phone',
        message: language === 'bn' ? 'ফোন নম্বর আবশ্যক।' : 'Phone Number is required.',
        suggestion:
          language === 'bn'
            ? 'ব্যবসার সচল ফোন নম্বর লিখুন।'
            : 'Enter a contact phone number for your business.',
      });
      return;
    }
    if (!businessOpenTime || !businessCloseTime || businessOpenTime === businessCloseTime) {
      reportError({
        fieldId: 'setup-close-time',
        message:
          language === 'bn'
            ? 'ব্যবসা খোলা ও বন্ধের সময় আলাদা হতে হবে।'
            : 'Business opening and closing times must be different.',
        suggestion:
          language === 'bn'
            ? 'যেমন: সকাল ৯:০০ থেকে রাত ১০:০০ নির্বাচন করুন।'
            : 'Set your regular daily hours (e.g. 9:00 AM to 10:00 PM).',
      });
      return;
    }
    onComplete({
      ...initialProfile,
      businessName: cleanBiz,
      phone: cleanPhone,
      businessOpenTime,
      businessCloseTime,
      language,
      theme,
      mfsAccounts,
      setupCompleted: true,
    });
  };

  return (
    <div className="aez-main-backdrop min-h-screen bg-[var(--bg-canvas)] py-8 px-4 sm:px-6 flex items-center justify-center">
      <div className="aez-card-decorated w-full max-w-xl rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-sm">
        <CardBrushAccents corners="tr-bl" tone="accent" />
        <div className="relative z-10 mb-6 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <AccountsEZSquareIcon
              size={42}
              alt={language === 'bn' ? 'একাউন্টস ইজি' : 'Accounts EZ'}
              className="mt-0.5 border border-[var(--border-hairline)] shadow-xs"
            />
            <div>
              <p className="text-xs font-medium text-[var(--accent-ink)]">
                {isAdditionalBusiness
                  ? language === 'bn' ? 'নতুন ব্যবসা যোগ' : 'Add Another Business Workspace'
                  : language === 'bn' ? 'ধাপ ১ · প্রাথমিক ব্যবসা সেটআপ' : 'Step 1 · Initial Business Setup'}
              </p>
              <h1 className="mt-1 text-2xl font-bold text-[var(--text-primary)]">
                {isAdditionalBusiness
                  ? language === 'bn' ? 'নতুন ব্যবসার তথ্য দিন' : 'Create a new business ledger'
                  : language === 'bn' ? 'আপনার ব্যবসার তথ্য দিন' : 'Set up your business profile'}
              </h1>
              <PageHeaderBrush />
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {language === 'bn'
                  ? 'এই তথ্যগুলো পরবর্তীতে যেকোনো সময় সেটিংস থেকে পরিবর্তন করা যাবে।'
                  : 'All details can be updated anytime from User & Settings.'}
              </p>
            </div>
          </div>
          {isAdditionalBusiness && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[38px] px-3 rounded-lg border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
            >
              {language === 'bn' ? 'বাতিল' : 'Cancel'}
            </button>
          )}
        </div>

        <FormErrorBanner error={error} lang={language} className="mb-4" />

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div>
            <label htmlFor="setup-bizname" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              {language === 'bn' ? 'ব্যবসা / প্রতিষ্ঠানের নাম *' : 'Business / Entity Name *'}
            </label>
            <BanglaTextInput
              id="setup-bizname"
              type="text"
              required
              lang={language}
              value={businessName}
              onChangeValue={setBusinessName}
              onWarningChange={setBizNameWarning}
              placeholder={language === 'bn' ? 'যেমন: করিম ট্রেডার্স' : 'e.g. Karim Traders'}
              className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] ${fieldHighlightClass('setup-bizname', error?.fieldId)}`}
            />
          </div>

          <div>
            <label htmlFor="setup-phone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
              {language === 'bn' ? 'ফোন নম্বর *' : 'Phone Number *'}
            </label>
            <BanglaTextInput
              id="setup-phone"
              type="tel"
              required
              lang={language}
              validationMode="phone"
              value={phone}
              onChangeValue={setPhone}
              onWarningChange={setPhoneWarning}
              placeholder={language === 'bn' ? '০১৭১২-৩৪৫৬৭৮' : '+880 17XX-XXXXXX'}
              className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] ${fieldHighlightClass('setup-phone', error?.fieldId)}`}
            />
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {t('businessOperationHours', language)}
              </span>
              <span className="text-[11px] font-medium text-[var(--accent-ink)]">
                {formatTime12h(businessOpenTime, language)} – {formatTime12h(businessCloseTime, language)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="setup-open-time" className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {t('openTime', language)}
                </label>
                <input
                  id="setup-open-time"
                  type="time"
                  value={businessOpenTime}
                  onChange={(e) => {
                    setBusinessOpenTime(e.target.value);
                    if (error) setError(null);
                  }}
                  className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num text-[var(--text-primary)] ${fieldHighlightClass('setup-open-time', error?.fieldId)}`}
                />
              </div>
              <div>
                <label htmlFor="setup-close-time" className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
                  {t('closeTime', language)}
                </label>
                <input
                  id="setup-close-time"
                  type="time"
                  value={businessCloseTime}
                  onChange={(e) => {
                    setBusinessCloseTime(e.target.value);
                    if (error) setError(null);
                  }}
                  className={`w-full min-h-[42px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num text-[var(--text-primary)] ${fieldHighlightClass('setup-close-time', error?.fieldId)}`}
                />
              </div>
            </div>
          </div>

          <div id="setup-mfs-section">
            <span className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
              {language === 'bn'
                ? 'মোবাইল ফিন্যান্সিয়াল সার্ভিস (এমএফএস) — বিকাশ ডিফল্ট, অতিরিক্ত ১–২টি নির্বাচন করুন'
                : 'Mobile Financial Services (MFS) — bKash default, choose 1–2 additional'}
            </span>
            <div className="flex flex-wrap gap-2">
              {mfsAccounts.map((m) => (
                <div key={m.id} className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => toggleMfs(m.id)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                      m.enabled
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {m.enabled && <Check className="w-3.5 h-3.5" />}
                    <span>{language === 'bn' && m.nameBn ? m.nameBn : m.name}</span>
                    {m.id === 'bkash' && (
                      <span className="text-[10px] opacity-75">
                        ({language === 'bn' ? 'ডিফল্ট' : 'Default'})
                      </span>
                    )}
                  </button>
                  {!['bkash', 'nagad', 'rocket'].includes(m.id) && (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingDeleteMfs({
                          id: m.id,
                          label: language === 'bn' && m.nameBn ? m.nameBn : m.name,
                        })
                      }
                      aria-label={
                        language === 'bn'
                          ? `${m.nameBn || m.name} মুছুন`
                          : `Remove ${m.name}`
                      }
                      className="p-2 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-2.5 flex gap-2 items-start">
              <div className="flex-1">
                <BanglaTextInput
                  id="setup-custom-mfs"
                  type="text"
                  lang={language}
                  value={customMfsName}
                  onChangeValue={setCustomMfsName}
                  onWarningChange={setCustomMfsWarning}
                  placeholder={language === 'bn' ? 'অন্যান্য এমএফএস (যেমন: উপায়)' : 'Add other MFS (e.g. Upay)'}
                  className={`w-full min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] ${fieldHighlightClass('setup-custom-mfs', error?.fieldId)}`}
                />
              </div>
              <button
                type="button"
                disabled={language === 'bn' && customMfsWarning}
                onClick={handleAddCustomMfs}
                className="min-h-[40px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] hover:opacity-90 inline-flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'যোগ করুন' : 'Add'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
                {language === 'bn' ? 'ভাষা' : 'Language'}
              </span>
              <div className="flex gap-2">
                {(['en', 'bn'] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setLanguage(code);
                      setPhone((prev) => (code === 'bn' ? toBanglaDigits(prev) : toAsciiDigits(prev)));
                      onPreviewLang(code);
                    }}
                    className={`flex-1 min-h-[44px] rounded-lg border text-sm font-medium cursor-pointer ${
                      language === code
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {code === 'en' ? 'English' : 'বাংলা'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
                {language === 'bn' ? 'থিম রঙ' : 'Theme Colour'}
              </span>
              <div className="grid grid-cols-2 gap-2">
                {THEME_PALETTES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setTheme(p.id);
                      onPreviewTheme(p.id);
                    }}
                    className={`min-h-[40px] px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-2 cursor-pointer ${
                      theme === p.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: p.swatch }}
                    />
                    <span className="truncate">{language === 'bn' ? p.nameBn : p.nameEn}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || hasBanglaFieldWarning}
            className="aez-btn-brush w-full min-h-[48px] rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold inline-flex items-center justify-center transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting ? (
              <AccountsEZLoader
                variant="button"
                tone="on-accent"
                label={
                  language === 'bn'
                    ? 'ব্যবসার খাতা তৈরি হচ্ছে...'
                    : 'Creating business workspace...'
                }
              />
            ) : language === 'bn' ? (
              'ব্যবসা শুরু করুন'
            ) : (
              'Complete Setup & Open Ledger'
            )}
          </button>
        </form>
      </div>

      <ConfirmDeleteModal
        open={pendingDeleteMfs !== null}
        lang={language}
        message={
          pendingDeleteMfs
            ? language === 'bn'
              ? `আপনি কি "${pendingDeleteMfs.label}" মুছে ফেলতে চান?`
              : `Are you sure you want to remove "${pendingDeleteMfs.label}"?`
            : ''
        }
        onCancel={() => setPendingDeleteMfs(null)}
        onConfirm={() => {
          if (pendingDeleteMfs) handleRemoveCustom(pendingDeleteMfs.id);
          setPendingDeleteMfs(null);
        }}
      />
    </div>
  );
};
