import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { Language } from '../types/ledger';
import {
  BANGLA_ONLY_WARNING,
  containsEnglishLetters,
  normalizeBanglaNFC,
  sanitizeStrictBanglaNumber,
  sanitizeStrictBanglaPhone,
  sanitizeStrictBanglaText,
  toAsciiDigits,
  toBanglaDigits,
} from '../utils/banglaInput';
import {
  type BilingualDomainHint,
  convertTrailingEnglishWordOnSpace,
  registerBilingualPair,
  suggestBanglaConversion,
} from '../utils/bilingualEngine';
import {
  type ProfileFieldDomain,
  autoCapitalizeCompletedWordsLive,
  normalizeAndAutoCorrectProfileText,
  suggestProfileSpelling,
} from '../utils/textNormalization';

export interface BanglaTextInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string;
  onChangeValue: (nextValue: string) => void;
  lang: Language;
  validationMode?: 'text' | 'phone' | 'exempt';
  domainHint?: BilingualDomainHint;
  profileDomain?: ProfileFieldDomain;
  autoFormatProfile?: boolean;
  spellingCorpus?: string[];
  onWarningChange?: (hasWarning: boolean) => void;
  warningClassName?: string;
  showWarningInline?: boolean;
}

/**
 * IME-safe text input supporting phonetic & mobile Bangla keyboards (Avro, Ridmik, Gboard),
 * Gboard-style Space/Enter/chip conversion in Bangla Mode, and automatic English Title Case +
 * typo-tolerant spelling suggestions for customer/supplier/address/company profile fields.
 */
export const BanglaTextInput: React.FC<BanglaTextInputProps> = ({
  value,
  onChangeValue,
  lang,
  validationMode = 'text',
  domainHint = 'generic',
  profileDomain,
  autoFormatProfile = true,
  spellingCorpus = [],
  onWarningChange,
  warningClassName,
  showWarningInline = true,
  className = '',
  onCompositionStart,
  onCompositionUpdate,
  onCompositionEnd,
  onKeyDown,
  onBlur,
  onPaste,
  ...rest
}) => {
  const isStrict = lang === 'bn' && validationMode !== 'exempt';
  const isSmartText = isStrict && validationMode === 'text';
  const isEnglishAutoFormat =
    lang === 'en' && validationMode === 'text' && autoFormatProfile;
  const resolvedProfileDomain: ProfileFieldDomain = profileDomain || domainHint;

  const isComposingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draftValue, setDraftValue] = useState<string | null>(null);
  const [hasWarning, setHasWarning] = useState(false);

  const reportWarning = (next: boolean) => {
    setHasWarning(next);
    onWarningChange?.(next);
  };

  useEffect(() => {
    if (!isStrict && hasWarning) {
      reportWarning(false);
    }
    if (!isStrict && draftValue !== null) {
      setDraftValue(null);
      isComposingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStrict]);

  useEffect(() => {
    if (!isStrict) return;
    if (draftValue === null && hasWarning) {
      const str = String(value ?? '');
      if (!str) {
        reportWarning(false);
      } else if (validationMode === 'phone') {
        if (!containsEnglishLetters(str) && !sanitizeStrictBanglaPhone(str).hadDisallowed) {
          reportWarning(false);
        }
      } else if (!containsEnglishLetters(str) && !sanitizeStrictBanglaText(str).hadDisallowed) {
        reportWarning(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, draftValue, isStrict, validationMode]);

  useEffect(() => {
    if (draftValue !== null && value === draftValue) {
      setDraftValue(null);
    }
  }, [value, draftValue]);

  const displayedValue =
    draftValue !== null
      ? draftValue
      : validationMode === 'phone'
      ? isStrict
        ? toBanglaDigits(value)
        : toAsciiDigits(value)
      : value;

  const gboardSuggestion = useMemo(() => {
    if (!isSmartText) return null;
    return suggestBanglaConversion(displayedValue, domainHint);
  }, [isSmartText, displayedValue, domainHint]);

  const englishSpellingSuggestion = useMemo(() => {
    if (!isEnglishAutoFormat) return null;
    const trimmed = displayedValue.trim();
    if (trimmed.length < 3) return null;
    const list = suggestProfileSpelling(displayedValue, resolvedProfileDomain, spellingCorpus);
    const first = list[0];
    if (!first || first.fullSuggestion === displayedValue) return null;
    return first;
  }, [isEnglishAutoFormat, displayedValue, resolvedProfileDomain, spellingCorpus]);

  const applyGboardSuggestion = (bnText: string) => {
    registerBilingualPair(displayedValue, bnText);
    const sanitized = sanitizeStrictBanglaText(bnText);
    setDraftValue(null);
    onChangeValue(sanitized.value);
    reportWarning(containsEnglishLetters(sanitized.value) || sanitized.hadDisallowed);
    inputRef.current?.focus();
  };

  const applyEnglishSpellingSuggestion = (correctedText: string) => {
    setDraftValue(null);
    onChangeValue(correctedText);
    inputRef.current?.focus();
  };

  const commitStrictValue = (raw: string, clearOnValid: boolean) => {
    if (!isStrict) {
      onChangeValue(raw);
      return;
    }
    if (isSmartText && containsEnglishLetters(raw)) {
      setDraftValue(raw);
      onChangeValue(raw);
      reportWarning(true);
      return;
    }
    const sanitized =
      validationMode === 'phone'
        ? sanitizeStrictBanglaPhone(raw)
        : sanitizeStrictBanglaText(raw);

    if (sanitized.hadDisallowed) {
      reportWarning(true);
    } else if (clearOnValid && sanitized.value.length > 0) {
      reportWarning(false);
    } else if (clearOnValid && raw.length === 0 && !containsEnglishLetters(raw)) {
      reportWarning(false);
    }

    onChangeValue(sanitized.value);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const nativeEvent = e.nativeEvent as InputEvent | undefined;
    const isIme =
      isComposingRef.current || Boolean(nativeEvent && nativeEvent.isComposing);

    if (!isStrict) {
      if (isIme) {
        setDraftValue(raw);
        return;
      }
      setDraftValue(null);
      if (validationMode === 'phone') {
        onChangeValue(toAsciiDigits(raw));
      } else if (isEnglishAutoFormat) {
        const el = e.target;
        const caretAtEnd =
          el.selectionStart === null || el.selectionStart === raw.length;
        const formatted = caretAtEnd
          ? autoCapitalizeCompletedWordsLive(raw, resolvedProfileDomain)
          : raw;
        onChangeValue(formatted);
      } else {
        onChangeValue(raw);
      }
      return;
    }

    if (isIme) {
      // Hold composition buffer untouched without emitting false English/Bangla warnings
      // mid-keystroke while Avro/Ridmik/Gboard is assembling phonetic Bangla Unicode.
      setDraftValue(raw);
      return;
    }

    setDraftValue(null);
    commitStrictValue(raw, true);
  };

  const handleCompositionStart = (e: React.CompositionEvent<HTMLInputElement>) => {
    isComposingRef.current = true;
    setDraftValue(e.currentTarget.value);
    onCompositionStart?.(e);
  };

  const handleCompositionUpdate = (e: React.CompositionEvent<HTMLInputElement>) => {
    setDraftValue(e.currentTarget.value);
    onCompositionUpdate?.(e);
  };

  const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
    isComposingRef.current = false;
    const raw = e.currentTarget.value;
    setDraftValue(null);
    if (!isStrict) {
      onChangeValue(
        validationMode === 'phone'
          ? toAsciiDigits(raw)
          : isEnglishAutoFormat
          ? autoCapitalizeCompletedWordsLive(raw, resolvedProfileDomain)
          : raw
      );
    } else {
      commitStrictValue(raw, true);
    }
    onCompositionEnd?.(e);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isSmartText && !isComposingRef.current) {
      if (e.key === ' ' && containsEnglishLetters(displayedValue)) {
        const el = e.currentTarget;
        const caretAtEnd =
          el.selectionStart === null || el.selectionStart === displayedValue.length;
        if (caretAtEnd && /[A-Za-z]\.?$/.test(displayedValue)) {
          e.preventDefault();
          const { nextValue } = convertTrailingEnglishWordOnSpace(displayedValue, domainHint);
          const cleaned = sanitizeStrictBanglaText(nextValue).value;
          setDraftValue(null);
          onChangeValue(cleaned);
          reportWarning(containsEnglishLetters(cleaned));
          return;
        }
      }
      if (e.key === 'Enter' && containsEnglishLetters(displayedValue) && gboardSuggestion) {
        e.preventDefault();
        applyGboardSuggestion(gboardSuggestion);
        return;
      }
    }
    onKeyDown?.(e);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    onPaste?.(e);
    if (!isStrict || e.defaultPrevented) return;
    const pasted = e.clipboardData?.getData('text') ?? '';
    if (pasted) {
      const check =
        validationMode === 'phone'
          ? sanitizeStrictBanglaPhone(pasted)
          : sanitizeStrictBanglaText(pasted);
      if (check.hadDisallowed) {
        reportWarning(true);
      }
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    if (isComposingRef.current) {
      isComposingRef.current = false;
      const raw = e.currentTarget.value;
      setDraftValue(null);
      if (!isStrict) {
        onChangeValue(
          isEnglishAutoFormat
            ? normalizeAndAutoCorrectProfileText(raw, resolvedProfileDomain).trim()
            : raw
        );
      } else {
        commitStrictValue(raw, true);
      }
    } else if (isStrict && value) {
      const normalized = normalizeBanglaNFC(value);
      if (normalized !== value) {
        onChangeValue(normalized);
      }
      if (!containsEnglishLetters(normalized) && hasWarning && normalized.length > 0) {
        reportWarning(false);
      }
    } else if (isEnglishAutoFormat && value.trim()) {
      const normalized = normalizeAndAutoCorrectProfileText(value, resolvedProfileDomain).trim();
      if (normalized && normalized !== value) {
        onChangeValue(normalized);
      }
    }
    onBlur?.(e);
  };

  return (
    <div className="w-full">
      <input
        ref={inputRef}
        {...rest}
        value={displayedValue}
        onChange={handleChange}
        onCompositionStart={handleCompositionStart}
        onCompositionUpdate={handleCompositionUpdate}
        onCompositionEnd={handleCompositionEnd}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onBlur={handleBlur}
        aria-invalid={isStrict && hasWarning ? true : undefined}
        className={`${className} ${
          isStrict && hasWarning ? 'border-red-500 focus:ring-red-500/20' : ''
        }`}
      />
      {isSmartText && gboardSuggestion && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onMouseDown={(ev) => ev.preventDefault()}
            onClick={() => applyGboardSuggestion(gboardSuggestion)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent)]/30 text-xs font-bold text-[var(--accent-ink)] hover:brightness-95 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>বাংলায় রূপান্তর: {gboardSuggestion}</span>
          </button>
        </div>
      )}
      {isEnglishAutoFormat && englishSpellingSuggestion && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="spelling-suggestion-chip"
            onMouseDown={(ev) => ev.preventDefault()}
            onClick={() =>
              applyEnglishSpellingSuggestion(englishSpellingSuggestion.fullSuggestion)
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs font-semibold text-[var(--accent-ink)] hover:brightness-95 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>
              Suggestion: <strong>{englishSpellingSuggestion.fullSuggestion}</strong>
            </span>
          </button>
        </div>
      )}
      {isStrict && showWarningInline && hasWarning && (
        <p
          role="alert"
          className={
            warningClassName ||
            'mt-1 text-[11px] font-semibold text-red-600 leading-snug'
          }
        >
          {BANGLA_ONLY_WARNING}
          {isSmartText && gboardSuggestion
            ? ' (Space বা Enter চেপে বাংলায় রূপান্তর করুন)'
            : ''}
        </p>
      )}
    </div>
  );
};

export interface LocalizedNumberInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'type' | 'value' | 'onChange' | 'min' | 'max' | 'step'
  > {
  value: string | number;
  onChangeValue: (asciiNumericString: string) => void;
  lang: Language;
  min?: string | number;
  max?: string | number;
  step?: string | number;
  onWarningChange?: (hasWarning: boolean) => void;
  warningClassName?: string;
  showWarningInline?: boolean;
}

/**
 * Numeric input that renders and accepts Bangla numerals (০-৯) in Bangla Mode
 * while preserving full numeric behavior in English Mode and emitting standard
 * ASCII numeric strings ('125.5') to calculation handlers.
 */
export const LocalizedNumberInput: React.FC<LocalizedNumberInputProps> = ({
  value,
  onChangeValue,
  lang,
  min,
  max,
  step,
  onWarningChange,
  warningClassName,
  showWarningInline = true,
  className = '',
  placeholder,
  onCompositionStart,
  onCompositionUpdate,
  onCompositionEnd,
  onBlur,
  ...rest
}) => {
  const isBangla = lang === 'bn';
  const allowNegative =
    min === undefined || (typeof min === 'number' ? min < 0 : Number(min) < 0);
  const isComposingRef = useRef(false);
  const [draftValue, setDraftValue] = useState<string | null>(null);
  const [hasWarning, setHasWarning] = useState(false);

  const reportWarning = (next: boolean) => {
    setHasWarning(next);
    onWarningChange?.(next);
  };

  useEffect(() => {
    if (!isBangla && hasWarning) {
      reportWarning(false);
    }
    if (!isBangla && draftValue !== null) {
      setDraftValue(null);
      isComposingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBangla]);

  useEffect(() => {
    if (!isBangla) return;
    if (draftValue === null && hasWarning) {
      const str = String(value ?? '');
      if (!str || !containsEnglishLetters(str)) {
        reportWarning(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, draftValue, isBangla]);

  if (!isBangla) {
    return (
      <input
        {...rest}
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChangeValue(e.target.value)}
        onBlur={onBlur}
        className={className}
      />
    );
  }

  const commitBanglaNumber = (raw: string) => {
    const res = sanitizeStrictBanglaNumber(raw, allowNegative);
    if (res.hadDisallowed) {
      reportWarning(true);
    } else if (!containsEnglishLetters(raw)) {
      reportWarning(false);
    }
    onChangeValue(res.asciiValue);
  };

  const localizedPlaceholder = placeholder ? toBanglaDigits(placeholder) : undefined;
  const displayedValue =
    draftValue !== null ? draftValue : toBanglaDigits(String(value ?? ''));

  return (
    <div className="w-full">
      <input
        {...rest}
        type="text"
        inputMode="decimal"
        value={displayedValue}
        placeholder={localizedPlaceholder}
        onChange={(e) => {
          const raw = e.target.value;
          const nativeEvent = e.nativeEvent as InputEvent | undefined;
          const isIme =
            isComposingRef.current || Boolean(nativeEvent && nativeEvent.isComposing);
          if (isIme) {
            setDraftValue(raw);
            return;
          }
          setDraftValue(null);
          commitBanglaNumber(raw);
        }}
        onCompositionStart={(e) => {
          isComposingRef.current = true;
          setDraftValue(e.currentTarget.value);
          onCompositionStart?.(e);
        }}
        onCompositionUpdate={(e) => {
          setDraftValue(e.currentTarget.value);
          onCompositionUpdate?.(e);
        }}
        onCompositionEnd={(e) => {
          isComposingRef.current = false;
          const raw = e.currentTarget.value;
          setDraftValue(null);
          commitBanglaNumber(raw);
          onCompositionEnd?.(e);
        }}
        onBlur={(e) => {
          if (isComposingRef.current) {
            isComposingRef.current = false;
            const raw = e.currentTarget.value;
            setDraftValue(null);
            commitBanglaNumber(raw);
          } else if (!containsEnglishLetters(String(value ?? ''))) {
            reportWarning(false);
          }
          onBlur?.(e);
        }}
        aria-invalid={hasWarning ? true : undefined}
        className={`${className} ${
          hasWarning ? 'border-red-500 focus:ring-red-500/20' : ''
        }`}
      />
      {showWarningInline && hasWarning && (
        <p
          role="alert"
          className={
            warningClassName ||
            'mt-1 text-[11px] font-semibold text-red-600 leading-snug'
          }
        >
          {BANGLA_ONLY_WARNING}
        </p>
      )}
    </div>
  );
};
