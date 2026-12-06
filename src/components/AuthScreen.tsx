import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { ExternalLink, Eye, EyeOff, KeyRound, Languages, ShieldCheck } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, googleProvider } from '../firebase';
import type { BusinessWorkspaceSummary, Language, LedgerData, UserAccount } from '../types/ledger';
import {
  BANGLA_ONLY_WARNING,
  isStrictBanglaTextValid,
  isValidFlexibleEmail,
  normalizeBanglaNFC,
} from '../utils/banglaInput';
import {
  ensureUserCloudBootstrap,
  formatFirebaseAuthError,
  registerPendingDisplayName,
} from '../utils/cloudLedger';
import {
  fieldHighlightClass,
  FormFieldError,
  scrollAndFocusField,
} from '../utils/formErrorHelper';
import { localDemoAuth } from '../utils/localAuthFallback';
import { AccountsEZBannerLogo } from './AccountsEZBrand';
import { AccountsEZLoader } from './AccountsEZLoader';
import { BanglaTextInput } from './BanglaInputs';
import { BrandBrushstroke, CardBrushAccents, PageHeaderBrush } from './BrandDecoration';
import { FormErrorBanner } from './FormErrorBanner';

export interface AuthCompletedPayload {
  token: string;
  user: UserAccount;
  ledger: LedgerData;
  activeBusinessId?: string;
  businesses?: BusinessWorkspaceSummary[];
  ledgersByBusiness?: Record<string, LedgerData>;
  deletedIdsByBusiness?: Record<string, Record<string, string>>;
  isDemo?: boolean;
  migratedLocalData?: boolean;
}

interface Props {
  lang: Language;
  onToggleLang: () => void;
  onAuthenticated: (payload: AuthCompletedPayload) => void;
}

type AuthMode = 'login' | 'register' | 'forgot';

export const AuthScreen: React.FC<Props> = ({ lang, onToggleLang, onAuthenticated }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [fullNameWarning, setFullNameWarning] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<FormFieldError | null>(null);
  const [needsEmailEnableHelp, setNeedsEmailEnableHelp] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [loadingAction, setLoadingAction] = useState<'submit' | 'google' | 'demo' | null>(null);
  const loading = loadingAction !== null;
  const hasFullNameBanglaBlock =
    mode === 'register' && lang === 'bn' && fullNameWarning;

  const reportError = (next: FormFieldError) => {
    setError(next);
    scrollAndFocusField(next.fieldId);
  };

  const firebaseProvidersUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setNeedsEmailEnableHelp(false);
    setSuccessMsg('');
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNeedsEmailEnableHelp(false);
    setSuccessMsg('');
    setLoadingAction('google');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const boot = await ensureUserCloudBootstrap(cred.user);
      const activeId = boot.activeBusinessId;
      onAuthenticated({
        token: 'firebase-cloud-session',
        user: boot.user,
        ledger: boot.ledgersByBusiness[activeId],
        activeBusinessId: activeId,
        businesses: boot.businesses,
        ledgersByBusiness: boot.ledgersByBusiness,
        deletedIdsByBusiness: boot.deletedIdsByBusiness,
        isDemo: false,
        migratedLocalData: boot.migratedLocalData,
      });
    } catch (err) {
      const formatted = formatFirebaseAuthError(err, lang);
      reportError({
        message: formatted.message,
        suggestion:
          lang === 'bn'
            ? 'পপ-আপ ব্লকার বন্ধ রেখে আবার গুগল দিয়ে চেষ্টা করুন অথবা ইমেইল-পাসওয়ার্ড ব্যবহার করুন।'
            : 'Ensure pop-ups are allowed and try again, or sign in with Email & Password.',
      });
      setNeedsEmailEnableHelp(!!formatted.needsEmailProviderEnable);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNeedsEmailEnableHelp(false);
    setSuccessMsg('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !isValidFlexibleEmail(cleanEmail)) {
      reportError({
        fieldId: 'auth-email',
        message: lang === 'bn' ? 'সঠিক ইমেইল দিন।' : 'Please enter a valid email address.',
        suggestion:
          lang === 'bn'
            ? 'name@example.com ফরম্যাটে সঠিক ইমেইল ঠিকানা লিখুন।'
            : 'Enter a valid email such as name@gmail.com.',
      });
      return;
    }

    if (mode === 'register') {
      const normalizedName = normalizeBanglaNFC(fullName.trim());
      if (lang === 'bn' && (fullNameWarning || !isStrictBanglaTextValid(normalizedName))) {
        reportError({
          fieldId: 'auth-fullname',
          message: BANGLA_ONLY_WARNING,
          suggestion: 'পূর্ণ নাম শুধুমাত্র বাংলায় লিখুন।',
        });
        return;
      }
      if (!normalizedName) {
        reportError({
          fieldId: 'auth-fullname',
          message: lang === 'bn' ? 'পূর্ণ নাম আবশ্যক।' : 'Full Name is required.',
          suggestion:
            lang === 'bn' ? 'আপনার নাম লিখুন।' : 'Enter your full name to register.',
        });
        return;
      }
      if (password.length < 8) {
        reportError({
          fieldId: 'auth-password',
          message: lang === 'bn' ? 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।' : 'Password must be at least 8 characters.',
          suggestion:
            lang === 'bn'
              ? 'অন্তত ৮ অক্ষরের একটি শক্তিশালী পাসওয়ার্ড দিন।'
              : 'Use at least 8 characters for your password.',
        });
        return;
      }
      if (password !== confirmPassword) {
        reportError({
          fieldId: 'auth-confirm',
          message: lang === 'bn' ? 'পাসওয়ার্ড দুটি মেলেনি।' : 'Passwords do not match.',
          suggestion:
            lang === 'bn'
              ? 'উভয় ঘরে একই পাসওয়ার্ড লিখুন।'
              : 'Re-type the exact same password in Confirm Password.',
        });
        return;
      }
    } else if (mode === 'login' && !password) {
      reportError({
        fieldId: 'auth-password',
        message: lang === 'bn' ? 'পাসওয়ার্ড লিখুন।' : 'Password is required.',
        suggestion:
          lang === 'bn'
            ? 'আপনার একাউন্টের পাসওয়ার্ড লিখুন।'
            : 'Enter your account password to log in.',
      });
      return;
    }

    setLoadingAction('submit');
    try {
      if (mode === 'login') {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        const boot = await ensureUserCloudBootstrap(cred.user);
        const activeId = boot.activeBusinessId;
        onAuthenticated({
          token: 'firebase-cloud-session',
          user: boot.user,
          ledger: boot.ledgersByBusiness[activeId],
          activeBusinessId: activeId,
          businesses: boot.businesses,
          ledgersByBusiness: boot.ledgersByBusiness,
          deletedIdsByBusiness: boot.deletedIdsByBusiness,
          isDemo: false,
          migratedLocalData: boot.migratedLocalData,
        });
      } else if (mode === 'register') {
        const cleanName = normalizeBanglaNFC(fullName.trim());
        registerPendingDisplayName(cleanEmail, cleanName);
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
        const boot = await ensureUserCloudBootstrap(cred.user, cleanName);
        const activeId = boot.activeBusinessId;
        onAuthenticated({
          token: 'firebase-cloud-session',
          user: boot.user,
          ledger: boot.ledgersByBusiness[activeId],
          activeBusinessId: activeId,
          businesses: boot.businesses,
          ledgersByBusiness: boot.ledgersByBusiness,
          deletedIdsByBusiness: boot.deletedIdsByBusiness,
          isDemo: false,
          migratedLocalData: boot.migratedLocalData,
        });
      } else {
        auth.languageCode = lang === 'bn' ? 'bn' : 'en';
        await sendPasswordResetEmail(auth, cleanEmail);
        setSuccessMsg(
          lang === 'bn'
            ? `${cleanEmail} ঠিকানায় পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে। অনুগ্রহ করে ইনবক্স (বা স্প্যাম ফোল্ডার) দেখুন।`
            : `Password reset link sent to ${cleanEmail}. Check your inbox (and spam folder), click the link to set a new password, then log in.`
        );
        setMode('login');
        setPassword('');
      }
    } catch (err) {
      const formatted = formatFirebaseAuthError(
        err,
        lang,
        mode === 'forgot' ? 'reset' : 'auth'
      );
      reportError({
        fieldId: 'auth-email',
        message: formatted.message,
        suggestion:
          lang === 'bn'
            ? 'ইমেইল ও পাসওয়ার্ড যাচাই করে আবার চেষ্টা করুন।'
            : 'Double-check your email and password and try again.',
      });
      setNeedsEmailEnableHelp(!!formatted.needsEmailProviderEnable);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleDemoStart = async () => {
    setError(null);
    setNeedsEmailEnableHelp(false);
    setSuccessMsg('');
    setLoadingAction('demo');
    try {
      const localDemo = await localDemoAuth();
      onAuthenticated({
        ...localDemo,
        isDemo: true,
      });
    } finally {
      setLoadingAction(null);
    }
  };

  return (
    <div className="aez-main-backdrop min-h-screen bg-[var(--bg-canvas)] flex flex-col">
      <header className="relative overflow-hidden w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
        <BrandBrushstroke
          variant="header-swoosh"
          className="hidden sm:block absolute right-24 bottom-0 w-72 h-7 text-[var(--accent)] opacity-15"
        />
        <button
          type="button"
          onClick={() => {
            switchMode('login');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="relative z-10 rounded-lg flex items-center cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          aria-label={lang === 'bn' ? 'একাউন্টস ইজি হোম' : 'Accounts EZ Home'}
        >
          <AccountsEZBannerLogo
            className="h-[44px] sm:h-[52px] w-auto"
            alt={lang === 'bn' ? 'একাউন্টস ইজি' : 'Accounts EZ'}
          />
        </button>
        <button
          type="button"
          onClick={onToggleLang}
          className="relative z-10 inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer whitespace-nowrap"
        >
          <Languages className="w-4 h-4" />
          <span>{lang === 'en' ? 'বাংলা' : 'English'}</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        <div className="lg:col-span-6 space-y-6">
          <p className="text-xs font-medium text-[var(--accent-ink)]">
            {lang === 'bn'
              ? 'ক্লাউড সিঙ্ক · অফলাইন-সক্ষম · বিডিটি (৳)'
              : 'Cloud Synced · Offline Ready · BDT (৳)'}
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-primary)] [text-wrap:balance]">
            {lang === 'bn'
              ? 'ক্ষুদ্র ও মাঝারি ব্যবসার সহজ, নির্ভরযোগ্য হিসাব খাতা'
              : 'Simple, continuous business recording built for shop owners'}
          </h1>
          <PageHeaderBrush className="!mt-2 w-40 sm:w-48" />
          <p className="text-base text-[var(--text-secondary)] max-w-xl leading-relaxed">
            {lang === 'bn'
              ? 'যেকোনো ব্রাউজার বা মোবাইল থেকে আপনার একাউন্টে প্রবেশ করুন। প্রতিদিনের বিক্রয়, ক্রয়, চলমান গড় মজুদ মূল্য, নগদ-ব্যাংক-বিকাশ ব্যালেন্স ও মাসিক রিপোর্ট স্বয়ংক্রিয়ভাবে ক্লাউডে সুরক্ষিত থাকে।'
              : 'Access your business from any browser, laptop, or phone. Record sales and purchases, track moving-average inventory, manage Cash, Bank and MFS balances, and sync continuously across devices.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-hairline)]">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {lang === 'bn' ? 'যেকোনো ডিভাইস থেকে সিঙ্ক' : 'Cross-Device Cloud Sync'}
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {lang === 'bn'
                  ? 'একই ইমেইল দিয়ে যেকোনো ফোন বা পিসিতে লগইন করে সাথে সাথে সব হিসাব দেখুন।'
                  : 'Sign in on any browser or mobile phone to access the same live business records.'}
              </p>
            </div>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {lang === 'bn' ? 'অফলাইন ও ধারাবাহিক মাসিক জের' : 'Offline Recording & Carry-Forward'}
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {lang === 'bn'
                  ? 'নেট না থাকলেও হিসাব রাখুন; ইন্টারনেট ফিরলে স্বয়ংক্রিয়ভাবে ক্লাউডে সিঙ্ক হবে।'
                  : 'Keep recording offline; changes merge automatically with cloud records once back online.'}
              </p>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="button"
              disabled={loading}
              onClick={handleDemoStart}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)] text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-60 cursor-pointer"
            >
              {loadingAction === 'demo' ? (
                <AccountsEZLoader
                  variant="button"
                  tone="brand"
                  label={lang === 'bn' ? 'ডেমো দোকান খুলছে...' : 'Opening demo shop...'}
                />
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {lang === 'bn'
                      ? 'ডেমো দোকান দেখুন (বিসমিল্লাহ ট্রেডার্স)'
                      : 'Explore Demo Shop (Bismillah Traders)'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="aez-card-decorated w-full max-w-md mx-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-sm">
            <CardBrushAccents corners="tr-bl" tone="accent" />
            <div className="relative z-10 flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-subtle)] mb-6">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`flex-1 min-h-[40px] rounded-md text-sm font-medium transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {lang === 'bn' ? 'লগইন' : 'Log In'}
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`flex-1 min-h-[40px] rounded-md text-sm font-medium transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {lang === 'bn' ? 'নিবন্ধন করুন' : 'Register'}
              </button>
            </div>

            {error && (
              <div className="mb-4 space-y-2">
                <FormErrorBanner error={error} lang={lang} />
                {needsEmailEnableHelp && (
                  <a
                    href={firebaseProvidersUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-900 underline"
                  >
                    <span>
                      {lang === 'bn'
                        ? 'ফায়ারবেস কনসোলে ইমেইল ও পাসওয়ার্ড লগইন চালু করুন'
                        : 'Open Firebase Console Sign-in Providers'}
                    </span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}
            {successMsg && (
              <div
                role="status"
                className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
              >
                {successMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-fullname" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {lang === 'bn' ? 'পূর্ণ নাম *' : 'Full Name *'}
                  </label>
                  <BanglaTextInput
                    id="auth-fullname"
                    type="text"
                    required
                    lang={lang}
                    value={fullName}
                    onChangeValue={setFullName}
                    onWarningChange={setFullNameWarning}
                    placeholder={lang === 'bn' ? 'আপনার নাম লিখুন' : 'e.g. Tariqul Islam'}
                    className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] ${fieldHighlightClass('auth-fullname', error?.fieldId)}`}
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {lang === 'bn' ? 'ইমেইল / জিমেইল ঠিকানা *' : 'Email / Gmail Address *'}
                </label>
                <input
                  id="auth-email"
                  type="text"
                  inputMode="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@gmail.com"
                  className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] ${fieldHighlightClass('auth-email', error?.fieldId)}`}
                />
              </div>

              {mode === 'forgot' && (
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {lang === 'bn'
                    ? 'আপনার নিবন্ধিত ইমেইলে পাসওয়ার্ড পরিবর্তনের লিংক পাঠানো হবে।'
                    : 'Enter your registered email address and we will send a password reset link directly to your inbox.'}
                </p>
              )}

              {mode !== 'forgot' && (
                <div>
                  <label htmlFor="auth-password" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {lang === 'bn' ? 'পাসওয়ার্ড *' : 'Password *'}
                  </label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={mode === 'login' ? 1 : 8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className={`w-full min-h-[44px] pl-3 pr-11 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] ${fieldHighlightClass('auth-password', error?.fieldId)}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={
                        showPassword
                          ? lang === 'bn'
                            ? 'পাসওয়ার্ড লুকান'
                            : 'Hide password'
                          : lang === 'bn'
                          ? 'পাসওয়ার্ড দেখান'
                          : 'Show password'
                      }
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-confirm" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {lang === 'bn' ? 'পাসওয়ার্ড নিশ্চিত করুন *' : 'Confirm Password *'}
                  </label>
                  <input
                    id="auth-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className={`w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] ${fieldHighlightClass('auth-confirm', error?.fieldId)}`}
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading || hasFullNameBanglaBlock}
                className="aez-btn-brush w-full min-h-[46px] rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold inline-flex items-center justify-center transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {loadingAction === 'submit' ? (
                  <AccountsEZLoader
                    variant="button"
                    tone="on-accent"
                    label={
                      mode === 'login'
                        ? lang === 'bn'
                          ? 'লগইন হচ্ছে...'
                          : 'Signing in...'
                        : mode === 'register'
                        ? lang === 'bn'
                          ? 'অ্যাকাউন্ট তৈরি হচ্ছে...'
                          : 'Creating account...'
                        : lang === 'bn'
                        ? 'লিংক পাঠানো হচ্ছে...'
                        : 'Sending link...'
                    }
                  />
                ) : mode === 'login' ? (
                  lang === 'bn' ? (
                    'লগইন করুন'
                  ) : (
                    'Log In'
                  )
                ) : mode === 'register' ? (
                  lang === 'bn' ? (
                    'অ্যাকাউন্ট তৈরি করুন'
                  ) : (
                    'Create Account'
                  )
                ) : lang === 'bn' ? (
                  'রিসেট লিংক পাঠান'
                ) : (
                  'Send Password Reset Email'
                )}
              </button>
            </form>

            {mode !== 'forgot' && (
              <>
                <div className="my-4 flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
                  <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                  <span>{lang === 'bn' ? 'অথবা' : 'OR'}</span>
                  <span className="h-px flex-1 bg-[var(--border-hairline)]" />
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleSignIn}
                  className="w-full min-h-[44px] px-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {loadingAction === 'google' ? (
                    <AccountsEZLoader
                      variant="button"
                      tone="brand"
                      label={lang === 'bn' ? 'গুগল সংযোগ হচ্ছে...' : 'Connecting Google...'}
                    />
                  ) : (
                    <>
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                        />
                      </svg>
                      <span>{lang === 'bn' ? 'গুগল দিয়ে প্রবেশ করুন' : 'Continue with Google'}</span>
                    </>
                  )}
                </button>
              </>
            )}

            <div className="mt-4 pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs">
              {mode !== 'forgot' ? (
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className="inline-flex items-center gap-1.5 text-[var(--accent-ink)] font-medium hover:underline cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'পাসওয়ার্ড ভুলে গেছেন?' : 'Forgot password?'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-[var(--accent-ink)] font-medium hover:underline cursor-pointer"
                >
                  {lang === 'bn' ? 'লগইনে ফিরে যান' : 'Back to Log In'}
                </button>
              )}
              <span className="text-[var(--text-muted)]">
                {lang === 'bn' ? 'সময় অঞ্চল: ঢাকা' : 'Asia/Dhaka (UTC+6)'}
              </span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
