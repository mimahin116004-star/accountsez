import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Languages, Mail, ShieldCheck } from 'lucide-react';
import type { BusinessWorkspaceSummary, Language, LedgerData, UserAccount } from '../types/ledger';
import { safeFetchJson } from '../utils/api';
import {
  localDemoAuth,
  localForgotPassword,
  localLogin,
  localRegister,
  localResetPassword,
} from '../utils/localAuthFallback';

interface Props {
  lang: Language;
  onToggleLang: () => void;
  onAuthenticated: (payload: {
    token: string;
    user: UserAccount;
    ledger: LedgerData;
    activeBusinessId?: string;
    businesses?: BusinessWorkspaceSummary[];
  }) => void;
}

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

interface AuthApiPayload {
  token: string;
  user: UserAccount;
  ledger: LedgerData;
  activeBusinessId?: string;
  businesses?: BusinessWorkspaceSummary[];
}

interface ForgotApiPayload {
  ok: boolean;
  deliveryMode?: 'email' | 'preview';
  previewEmail?: {
    to: string;
    code: string;
    resetUrl: string;
  };
  message?: string;
}

interface ResetApiPayload {
  ok: boolean;
  message?: string;
}

export const AuthScreen: React.FC<Props> = ({ lang, onToggleLang, onAuthenticated }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [previewEmail, setPreviewEmail] = useState<ForgotApiPayload['previewEmail'] | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  // Support clicking a password renewal link (?resetToken=...&email=...) directly from email
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('resetToken');
    const urlEmail = params.get('email');
    if (urlToken && urlEmail) {
      setEmail(urlEmail);
      setResetToken(urlToken);
      setMode('reset');
      setSuccessMsg(
        lang === 'bn'
          ? 'ইমেইল রিসেট লিংক যাচাই হয়েছে। এখন নতুন পাসওয়ার্ড দিন।'
          : 'Reset link loaded. Please enter your new password below.'
      );
    }
  }, [lang]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setSuccessMsg('');
    if (next !== 'reset') {
      setResetToken('');
    }
    if (next === 'login' || next === 'register') {
      setPreviewEmail(null);
      setResetCode('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError(lang === 'bn' ? 'সঠিক ইমেইল দিন।' : 'Please enter a valid email address.');
      return;
    }

    if (mode === 'register') {
      if (!fullName.trim()) {
        setError(lang === 'bn' ? 'পূর্ণ নাম আবশ্যক।' : 'Full Name is required.');
        return;
      }
      if (password.length < 8) {
        setError(lang === 'bn' ? 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।' : 'Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError(lang === 'bn' ? 'পাসওয়ার্ড দুটি মেলেনি।' : 'Passwords do not match.');
        return;
      }
    }

    if (mode === 'reset') {
      if (!resetToken && !resetCode.trim()) {
        setError(lang === 'bn' ? 'ইমেইলে পাঠানো ৬ সংখ্যার কোড দিন।' : 'Please enter the 6-digit reset code from your email.');
        return;
      }
      if (password.length < 8) {
        setError(lang === 'bn' ? 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।' : 'New password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError(lang === 'bn' ? 'পাসওয়ার্ড দুটি মেলেনি।' : 'Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await safeFetchJson<AuthApiPayload>('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AccountsEZ' },
          body: JSON.stringify({ email: cleanEmail, password }),
        });
        if (res.apiUnavailable) {
          const localRes = await localLogin({ email: cleanEmail, password });
          if (!localRes.ok) {
            setError(localRes.error);
            return;
          }
          onAuthenticated(localRes.data);
          return;
        }
        if (!res.ok || !res.data?.user) {
          setError(res.error || 'Login failed');
          return;
        }
        onAuthenticated(res.data);
      } else if (mode === 'register') {
        const res = await safeFetchJson<AuthApiPayload>('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AccountsEZ' },
          body: JSON.stringify({
            fullName: fullName.trim(),
            email: cleanEmail,
            password,
            confirmPassword,
          }),
        });
        if (res.apiUnavailable) {
          const localRes = await localRegister({
            fullName: fullName.trim(),
            email: cleanEmail,
            password,
            confirmPassword,
          });
          if (!localRes.ok) {
            setError(localRes.error);
            return;
          }
          onAuthenticated(localRes.data);
          return;
        }
        if (!res.ok || !res.data?.user) {
          setError(res.error || 'Registration failed');
          return;
        }
        onAuthenticated(res.data);
      } else if (mode === 'forgot') {
        const res = await safeFetchJson<ForgotApiPayload>('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AccountsEZ' },
          body: JSON.stringify({ email: cleanEmail }),
        });
        let forgotData = res.data;
        if (res.apiUnavailable) {
          const localRes = await localForgotPassword(cleanEmail);
          if (!localRes.ok) {
            setError(localRes.error);
            return;
          }
          forgotData = localRes.data;
        } else if (!res.ok || !res.data?.ok) {
          setError(res.error || 'Unable to send reset email');
          return;
        }
        setPreviewEmail(forgotData?.previewEmail || null);
        setPassword('');
        setConfirmPassword('');
        setResetCode('');
        setResetToken('');
        setMode('reset');
        setSuccessMsg(
          forgotData?.deliveryMode === 'email'
            ? lang === 'bn'
              ? `${cleanEmail} ঠিকানায় পাসওয়ার্ড রিসেট কোড ও লিংক পাঠানো হয়েছে। ইনবক্স দেখুন।`
              : `Password reset code & link sent to ${cleanEmail}. Please check your email inbox.`
            : lang === 'bn'
            ? `${cleanEmail}-এর জন্য পাসওয়ার্ড রিসেট কোড তৈরি হয়েছে (নিচে দেখুন)।`
            : `Password reset code prepared for ${cleanEmail}.`
        );
      } else {
        const res = await safeFetchJson<ResetApiPayload>('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AccountsEZ' },
          body: JSON.stringify({
            email: cleanEmail,
            code: resetCode.trim() || undefined,
            resetToken: resetToken || undefined,
            newPassword: password,
            confirmPassword,
          }),
        });
        if (res.apiUnavailable) {
          const localRes = await localResetPassword({
            email: cleanEmail,
            code: resetCode.trim(),
            newPassword: password,
            confirmPassword,
          });
          if (!localRes.ok) {
            setError(localRes.error);
            return;
          }
        } else if (!res.ok || !res.data?.ok) {
          setError(res.error || 'Password reset failed');
          return;
        }
        // Clean URL query if user arrived via resetToken link
        if (window.location.search.includes('resetToken')) {
          window.history.replaceState({}, '', window.location.pathname);
        }
        setSuccessMsg(
          lang === 'bn'
            ? 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে। এখন নতুন পাসওয়ার্ড দিয়ে লগইন করুন।'
            : 'Password renewed successfully. You can now log in with your new password.'
        );
        setPassword('');
        setConfirmPassword('');
        setResetCode('');
        setResetToken('');
        setPreviewEmail(null);
        setMode('login');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDemoStart = async () => {
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await safeFetchJson<AuthApiPayload>('/api/auth/demo', {
        method: 'POST',
        headers: { 'X-Requested-With': 'AccountsEZ' },
      });
      if (res.apiUnavailable) {
        const localDemo = await localDemoAuth();
        onAuthenticated(localDemo);
        return;
      }
      if (!res.ok || !res.data?.user) {
        setError(res.error || 'Failed to load demo workspace');
        return;
      }
      onAuthenticated(res.data);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center font-bold text-lg">
            ৳
          </div>
          <span className="text-lg font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
            {lang === 'bn' ? 'একাউন্টস ইজি' : 'Accounts EZ'}
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleLang}
          className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer whitespace-nowrap"
        >
          <Languages className="w-4 h-4" />
          <span>{lang === 'en' ? 'বাংলা' : 'English'}</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        <div className="lg:col-span-6 space-y-6">
          <p className="text-xs font-medium text-[var(--accent-ink)]">
            {lang === 'bn'
              ? 'দৈনন্দিন ব্যবসার হিসাব · অফলাইন-সক্ষম · বিডিটি (৳)'
              : 'Daily Business Ledger · Offline Ready · BDT (৳)'}
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[var(--text-primary)] [text-wrap:balance]">
            {lang === 'bn'
              ? 'ক্ষুদ্র ও মাঝারি ব্যবসার সহজ, নির্ভরযোগ্য হিসাব খাতা'
              : 'Simple, continuous business recording built for shop owners'}
          </h1>
          <p className="text-base text-[var(--text-secondary)] max-w-xl leading-relaxed">
            {lang === 'bn'
              ? 'প্রতিদিনের বিক্রয়, ক্রয়, চলমান গড় মজুদ মূল্য, নগদ-ব্যাংক-বিকাশ ব্যালেন্স, দেনা-পাওনা এবং মাসিক প্রিন্টযোগ্য রিপোর্ট রাখুন কোনো জটিলতা ছাড়াই।'
              : 'Record sales and purchases in seconds, track moving-average inventory, manage Cash, Bank and MFS balances, follow up on receivables and payables, and print A4 monthly reports.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-hairline)]">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {lang === 'bn' ? 'অফলাইন ও স্বয়ংক্রিয় সিঙ্ক' : 'Offline Recording & Sync'}
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {lang === 'bn'
                  ? 'ইন্টারনেট ছাড়াও হিসাব রাখুন; নেট ফিরলে স্বয়ংক্রিয়ভাবে সিঙ্ক হবে।'
                  : 'Keep recording even when connectivity drops; syncs automatically when back online.'}
              </p>
            </div>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {lang === 'bn' ? 'ধারাবাহিক মাসিক জের' : 'Continuous Monthly Carry-Forward'}
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {lang === 'bn'
                  ? 'মাস শেষ হলে নগদ ও মজুদের জের পরের মাসে স্বয়ংক্রিয়ভাবে যুক্ত হয়।'
                  : 'Closing cash, MFS, and inventory balances roll into the next month automatically.'}
              </p>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="button"
              disabled={loading}
              onClick={handleDemoStart}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-ink)] text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {lang === 'bn'
                  ? 'ডেমো দোকান দেখুন (বিসমিল্লাহ ট্রেডার্স)'
                  : 'Explore Demo Shop (Bismillah Traders)'}
              </span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="w-full max-w-md mx-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-sm">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-subtle)] mb-6">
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
              <div
                role="alert"
                className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
              >
                {error}
              </div>
            )}
            {successMsg && (
              <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                {successMsg}
              </div>
            )}

            {mode === 'reset' && previewEmail && (
              <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 space-y-2 text-xs text-amber-950">
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-amber-700" />
                    {lang === 'bn' ? 'ইমেইল প্রিভিউ (ডেভ মোড)' : 'Reset Mail Preview (Dev Mode)'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setResetCode(previewEmail.code)}
                    className="px-2 py-0.5 rounded bg-amber-200/70 hover:bg-amber-200 text-amber-950 font-semibold cursor-pointer"
                  >
                    {lang === 'bn' ? 'কোড বসান' : 'Use Code'}
                  </button>
                </div>
                <p className="text-[11px] text-amber-900">
                  {lang === 'bn'
                    ? `SMTP/Resend কনফিগার না থাকায় কোডটি এখানে দেখানো হচ্ছে। আপনার কোড: `
                    : `No SMTP/Resend mail key configured yet. 6-digit code for ${previewEmail.to}: `}
                  <strong className="font-mono-num tracking-wider text-sm">{previewEmail.code}</strong>
                </p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-fullname" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {lang === 'bn' ? 'পূর্ণ নাম *' : 'Full Name *'}
                  </label>
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={lang === 'bn' ? 'আপনার নাম লিখুন' : 'e.g. Tariqul Islam'}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  {lang === 'bn' ? 'ইমেইল / জিমেইল ঠিকানা *' : 'Email / Gmail Address *'}
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@gmail.com"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>

              {mode === 'forgot' && (
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {lang === 'bn'
                    ? 'আপনার নিবন্ধিত ইমেইলে ৬ সংখ্যার কোড ও পাসওয়ার্ড পরিবর্তনের লিংক পাঠানো হবে।'
                    : 'Enter your registered email address and we will send a 6-digit renewal code and link to your inbox.'}
                </p>
              )}

              {mode === 'reset' && !resetToken && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="auth-reset-code" className="block text-xs font-medium text-[var(--text-secondary)]">
                      {lang === 'bn' ? 'ইমেইলে প্রাপ্ত ৬ সংখ্যার কোড *' : '6-Digit Code from Email *'}
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-[11px] font-medium text-[var(--accent-ink)] hover:underline cursor-pointer"
                    >
                      {lang === 'bn' ? 'পুনরায় কোড পাঠান' : 'Resend email'}
                    </button>
                  </div>
                  <input
                    id="auth-reset-code"
                    type="text"
                    inputMode="numeric"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="123456"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num tracking-widest text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
              )}

              {mode !== 'forgot' && (
                <div>
                  <label htmlFor="auth-password" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {mode === 'reset'
                      ? lang === 'bn' ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর) *' : 'New Password (min 8 chars) *'
                      : lang === 'bn' ? 'পাসওয়ার্ড *' : 'Password *'}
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
                      className="w-full min-h-[44px] pl-3 pr-11 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {(mode === 'register' || mode === 'reset') && (
                <div>
                  <label htmlFor="auth-confirm" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {mode === 'reset'
                      ? lang === 'bn' ? 'নতুন পাসওয়ার্ড নিশ্চিত করুন *' : 'Confirm New Password *'
                      : lang === 'bn' ? 'পাসওয়ার্ড নিশ্চিত করুন *' : 'Confirm Password *'}
                  </label>
                  <input
                    id="auth-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[46px] rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {loading
                  ? lang === 'bn' ? 'অপেক্ষা করুন...' : 'Please wait...'
                  : mode === 'login'
                  ? lang === 'bn' ? 'লগইন করুন' : 'Log In'
                  : mode === 'register'
                  ? lang === 'bn' ? 'অ্যাকাউন্ট তৈরি করুন' : 'Create Account'
                  : mode === 'forgot'
                  ? lang === 'bn' ? 'ইমেইলে রিসেট কোড পাঠান' : 'Send Password Reset Email'
                  : lang === 'bn' ? 'নতুন পাসওয়ার্ড সংরক্ষণ করুন' : 'Renew Password'}
              </button>
            </form>

            <div className="mt-4 pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs">
              {mode !== 'forgot' && mode !== 'reset' ? (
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
