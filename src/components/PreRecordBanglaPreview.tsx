import React, { useEffect, useState } from 'react';
import { Check, Pencil, RotateCcw } from 'lucide-react';
import type { Language } from '../types/ledger';
import {
  BANGLA_ONLY_WARNING,
  containsEnglishLetters,
  isStrictBanglaTextValid,
  normalizeBanglaNFC,
} from '../utils/banglaInput';
import { type BilingualDomainHint, localizeLedgerText } from '../utils/bilingualEngine';
import { BanglaTextInput } from './BanglaInputs';

interface Props {
  visible: boolean;
  lang: Language;
  englishValue: string;
  domainHint: BilingualDomainHint;
  customBn?: string;
  onChangeCustomBn: (next: string | undefined) => void;
  testId?: string;
}

export const PreRecordBanglaPreview: React.FC<Props> = ({
  visible,
  lang,
  englishValue,
  domainHint,
  customBn,
  onChangeCustomBn,
  testId,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [hasWarning, setHasWarning] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const cleanEn = englishValue.trim();
  const shouldShow = visible && lang === 'en' && cleanEn.length > 0 && containsEnglishLetters(cleanEn);

  const autoBn = shouldShow ? localizeLedgerText(cleanEn, 'bn', domainHint) : '';
  const hasCustomOverride = Boolean(customBn && customBn.trim());
  const effectiveBn = hasCustomOverride ? normalizeBanglaNFC(customBn!.trim()) : autoBn;

  useEffect(() => {
    if (!shouldShow && editing) {
      setEditing(false);
      setErrMsg('');
      setHasWarning(false);
    }
  }, [shouldShow, editing]);

  if (!shouldShow || !effectiveBn) return null;

  const openEditor = () => {
    setDraft(effectiveBn);
    setHasWarning(false);
    setErrMsg('');
    setEditing(true);
  };

  const handleApply = () => {
    const cleaned = normalizeBanglaNFC(draft.trim());
    if (!cleaned) {
      onChangeCustomBn(undefined);
      setEditing(false);
      setErrMsg('');
      return;
    }
    if (hasWarning || !isStrictBanglaTextValid(cleaned)) {
      setErrMsg(BANGLA_ONLY_WARNING);
      return;
    }
    onChangeCustomBn(cleaned === autoBn ? undefined : cleaned);
    setEditing(false);
    setErrMsg('');
  };

  const handleReset = () => {
    onChangeCustomBn(undefined);
    setDraft(autoBn);
    setEditing(false);
    setHasWarning(false);
    setErrMsg('');
  };

  return (
    <div
      data-testid={testId}
      className="mt-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/65 px-2.5 py-1.5 text-xs"
    >
      {!editing ? (
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span className="shrink-0 font-bold text-[var(--accent-ink)]">বাং:</span>
            <span
              data-testid={testId ? `${testId}-value` : undefined}
              className="font-medium text-[var(--text-primary)] truncate"
            >
              {effectiveBn}
            </span>
            {hasCustomOverride && (
              <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-ink)]">
                Edited
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {hasCustomOverride && (
              <button
                type="button"
                data-testid={testId ? `${testId}-reset` : undefined}
                onClick={handleReset}
                title="Reset to auto-translation"
                aria-label="Reset Bangla translation"
                className="p-1 rounded hover:bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              data-testid={testId ? `${testId}-edit` : undefined}
              onClick={openEditor}
              title="Edit Bangla spelling before recording"
              aria-label="Edit Bangla translation"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--accent-soft)] text-[11px] font-semibold text-[var(--accent-ink)] cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
              <span>Edit</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
            <span className="font-semibold text-[var(--accent-ink)]">
              Edit Bangla before recording (locks once saved)
            </span>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setErrMsg('');
              }}
              className="hover:underline cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="flex items-start gap-1.5">
            <div className="flex-1 min-w-0">
              <BanglaTextInput
                data-testid={testId ? `${testId}-input` : undefined}
                value={draft}
                onChangeValue={(val) => {
                  setDraft(val);
                  if (errMsg) setErrMsg('');
                }}
                lang="bn"
                domainHint={domainHint}
                onWarningChange={setHasWarning}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !containsEnglishLetters(draft)) {
                    e.preventDefault();
                    handleApply();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setEditing(false);
                  }
                }}
                placeholder="বাংলা বানান লিখুন..."
                className="w-full min-h-[34px] px-2.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
              />
            </div>
            <button
              type="button"
              data-testid={testId ? `${testId}-apply` : undefined}
              onClick={handleApply}
              disabled={hasWarning}
              className="min-h-[34px] px-2.5 rounded-md bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Apply</span>
            </button>
          </div>
          {errMsg && (
            <p role="alert" className="text-[11px] font-semibold text-red-600">
              {errMsg}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
