import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { Language } from '../types/ledger';
import { t } from '../utils/i18n';
import { DismissibleOverlay } from './DismissibleOverlay';

interface Props {
  lang: Language;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<Props> = ({ lang, compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{t('installApp', lang)}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 rounded-lg text-xs font-medium border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          {!compact && <span>{lang === 'bn' ? 'অ্যাপ ইনস্টল' : 'Install App (iOS)'}</span>}
        </button>

        {showIOSGuide && (
          <DismissibleOverlay
            onClose={() => setShowIOSGuide(false)}
            ariaLabel={lang === 'bn' ? 'আইফোন / আইপ্যাডে ইনস্টল' : 'Install on iPhone / iPad'}
          >
            <div className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-6 shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  {lang === 'bn' ? 'আইফোন / আইপ্যাডে ইনস্টল' : 'Install on iPhone / iPad'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                  className="p-2 rounded-lg hover:bg-[var(--bg-subtle)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-3 text-sm text-[var(--text-secondary)] leading-relaxed">
                {lang === 'bn'
                  ? '১. সাফারি ব্রাউজারের শেয়ার বাটনে ট্যাপ করুন। ২. নিচে স্ক্রল করে "হোম স্ক্রিনে যোগ করুন" নির্বাচন করুন।'
                  : '1. Tap the Share button in Safari toolbar. 2. Scroll down and tap "Add to Home Screen".'}
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-lg bg-[var(--accent)] text-white text-sm font-medium"
              >
                {lang === 'bn' ? 'ঠিক আছে' : 'Got it'}
              </button>
            </div>
          </DismissibleOverlay>
        )}
      </>
    );
  }

  return null;
};
