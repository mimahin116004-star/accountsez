import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Languages, ShieldCheck } from 'lucide-react';
import type { Language, LedgerData, UserAccount } from '../types/ledger';

interface Props {
  lang: Language;
  onToggleLang: () => void;
  onAuthenticated: (payload: { token: string; user: UserAccount; ledger: LedgerData }) => void;
}

type AuthMode = 'login' | 'register' | 'reset';

export const AuthScreen: React.FC<Props> = ({ lang, onToggleLang, onAuthenticated }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [verificationText, setVerificationText] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (mode === 'register') {
      if (!fullName.trim()) {
        setError(lang === 'bn' ? 'পূর্ণ নাম আবশ্যক।' : 'Full Name is required.');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError(lang === 'bn' ? 'সঠিক ইমেইল দিন।' : 'Please enter a valid email address.');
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

    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim(), password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Login failed');
        onAuthenticated(data);
      } else if (mode === 'register') {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: fullName.trim(),
            email: email.trim(),
            password,
            confirmPassword,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Registration failed');
        onAuthenticated(data);
      } else {
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: email.trim(),
            verificationText: verificationText.trim(),
            newPassword: password,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Password reset failed');
        setSuccessMsg(
          lang === 'bn'
            ? 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে। এখন লগইন করুন।'
            : 'Password updated successfully. You can now log in.'
        );
        setPassword('');
        setConfirmPassword('');
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoStart = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/demo', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load demo workspace');
      onAuthenticated(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start demo');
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
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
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
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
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

              {mode === 'reset' && (
                <div>
                  <label htmlFor="auth-verify" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    {lang === 'bn'
                      ? 'নিবন্ধিত পূর্ণ নাম অথবা ব্যবসার ফোন নম্বর *'
                      : 'Registered Full Name or Business Phone *'}
                  </label>
                  <input
                    id="auth-verify"
                    type="text"
                    required
                    value={verificationText}
                    onChange={(e) => setVerificationText(e.target.value)}
                    placeholder={lang === 'bn' ? 'যাচাইয়ের জন্য নাম বা ফোন দিন' : 'Verify your identity'}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
              )}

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
                  : lang === 'bn' ? 'পাসওয়ার্ড রিসেট করুন' : 'Reset Password'}
              </button>
            </form>

            <div className="mt-4 pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs">
              {mode !== 'reset' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    setError('');
                  }}
                  className="inline-flex items-center gap-1.5 text-[var(--accent-ink)] font-medium hover:underline cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'পাসওয়ার্ড ভুলে গেছেন?' : 'Forgot password?'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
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
