import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { Language } from '../types/ledger';
import {
  BANGLA_ONLY_WARNING,
  containsEnglishLetters,
  normalizeBanglaNFC,
  sanitizeStrictBanglaText,
} from '../utils/banglaInput';
import {
  convertEnglishToBangla,
  convertTrailingEnglishWordOnSpace,
  registerBilingualPair,
  suggestBanglaConversion,
} from '../utils/bilingualEngine';
import {
  applyWordCompletion,
  parseTrailingWordToken,
  suggestWordCompletions,
} from '../utils/wordAutocomplete';

export interface WordAutocompleteInputProps {
  id?: string;
  value: string;
  onChangeValue: (nextValue: string) => void;
  lang: Language;
  corpusWords?: string[];
  placeholder?: string;
  ariaLabel?: string;
  required?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  onWarningChange?: (hasWarning: boolean) => void;
  className?: string;
  threshold?: number;
  belowInput?: React.ReactNode;
}

/**
 * Word-by-word typo-tolerant autocomplete input for product/item creation and editing.
 * Typing "dril" suggests "Drill"; clicking or pressing Tab/Enter replaces "dril" with
 * "Drill " (with trailing space) so typing "meshin" suggests "Machine" -> "Drill Machine ".
 * In Bangla Mode (`lang === 'bn'`), also supports Gboard-style Space conversion and full
 * Avro/Ridmik/Gboard IME composition safety with strict Bangla validation before submission.
 */
export const WordAutocompleteInput: React.FC<WordAutocompleteInputProps> = ({
  id,
  value,
  onChangeValue,
  lang,
  corpusWords = [],
  placeholder,
  ariaLabel,
  required = false,
  disabled = false,
  autoFocus = false,
  onWarningChange,
  className = '',
  threshold = 0.4,
  belowInput,
}) => {
  const generatedId = useId();
  const inputId = id || `word-autocomplete-${generatedId}`;
  const listboxId = `${inputId}-word-listbox`;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const isComposingRef = useRef(false);

  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [smartDraft, setSmartDraft] = useState<string | null>(null);
  const [hasWarning, setHasWarning] = useState(false);

  const isBangla = lang === 'bn';
  const displayedValue = smartDraft !== null ? smartDraft : value;

  const reportWarning = (next: boolean) => {
    setHasWarning(next);
    onWarningChange?.(next);
  };

  useEffect(() => {
    if (!isBangla && (hasWarning || smartDraft !== null)) {
      setSmartDraft(null);
      reportWarning(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBangla]);

  // Clear stale draft and warning when external value changes cleanly (e.g. form reset/edit load)
  useEffect(() => {
    if (smartDraft !== null && value === smartDraft) {
      setSmartDraft(null);
    }
    if (isBangla && smartDraft === null && hasWarning) {
      if (!value || (!containsEnglishLetters(value) && !sanitizeStrictBanglaText(value).hadDisallowed)) {
        reportWarning(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, smartDraft, isBangla]);

  const trailingTokenInfo = useMemo(
    () => parseTrailingWordToken(displayedValue),
    [displayedValue]
  );

  const suggestions = useMemo(() => {
    if (disabled) return [];
    return suggestWordCompletions(displayedValue, corpusWords, lang, {
      threshold,
      limit: 6,
    });
  }, [displayedValue, corpusWords, lang, threshold, disabled]);

  const gboardPhraseSuggestion = useMemo(() => {
    if (!isBangla) return null;
    return suggestBanglaConversion(displayedValue, 'product');
  }, [isBangla, displayedValue]);

  useEffect(() => {
    if (suggestions.length > 0) {
      setActiveIndex(0);
    } else {
      setActiveIndex(-1);
    }
  }, [suggestions]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (ev: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [isOpen]);

  const acceptWordSuggestion = (chosenWord: string) => {
    const rawBefore = displayedValue;
    const nextWithSpace = applyWordCompletion(rawBefore, chosenWord);

    if (isBangla) {
      const sanitized = sanitizeStrictBanglaText(nextWithSpace);
      // Remember EN->BN pair if user completed a Bangla word from English/Banglish token
      if (containsEnglishLetters(trailingTokenInfo.token)) {
        registerBilingualPair(trailingTokenInfo.token, chosenWord);
      }
      setSmartDraft(null);
      onChangeValue(sanitized.value);
      reportWarning(containsEnglishLetters(sanitized.value));
    } else {
      setSmartDraft(null);
      onChangeValue(nextWithSpace);
    }

    setIsOpen(false);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        const len = el.value.length;
        try {
          el.setSelectionRange(len, len);
        } catch {
          // ignore selection range errors on unsupported inputs
        }
      }
    });
  };

  const applyGboardPhrase = (bnText: string) => {
    registerBilingualPair(displayedValue, bnText);
    const cleaned = sanitizeStrictBanglaText(bnText).value;
    setSmartDraft(null);
    onChangeValue(cleaned);
    reportWarning(false);
    setIsOpen(false);
    inputRef.current?.focus();
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const nativeEvent = e.nativeEvent as InputEvent | undefined;
    const isIme =
      isBangla && (isComposingRef.current || Boolean(nativeEvent && nativeEvent.isComposing));

    if (isIme) {
      setSmartDraft(raw);
      setIsOpen(true);
      return;
    }

    if (isBangla) {
      if (containsEnglishLetters(raw)) {
        // Hold live English buffer briefly so user can press Space/Enter or pick a word/Gboard chip,
        // while still marking raw English as warned (disables form submit until converted).
        setSmartDraft(raw);
        onChangeValue(raw);
        reportWarning(true);
        setIsOpen(true);
        return;
      }
      const sanitized = sanitizeStrictBanglaText(raw);
      setSmartDraft(null);
      onChangeValue(sanitized.value);
      reportWarning(sanitized.hadDisallowed);
      setIsOpen(true);
      return;
    }

    setSmartDraft(null);
    onChangeValue(raw);
    setIsOpen(true);
  };

  const handleCompositionStart = (e: React.CompositionEvent<HTMLInputElement>) => {
    isComposingRef.current = true;
    setSmartDraft(e.currentTarget.value);
  };

  const handleCompositionUpdate = (e: React.CompositionEvent<HTMLInputElement>) => {
    setSmartDraft(e.currentTarget.value);
  };

  const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
    isComposingRef.current = false;
    const raw = normalizeBanglaNFC(e.currentTarget.value);
    if (!isBangla) {
      setSmartDraft(null);
      onChangeValue(raw);
      return;
    }
    if (containsEnglishLetters(raw)) {
      setSmartDraft(raw);
      onChangeValue(raw);
      reportWarning(true);
      return;
    }
    const sanitized = sanitizeStrictBanglaText(raw);
    setSmartDraft(null);
    onChangeValue(sanitized.value);
    reportWarning(sanitized.hadDisallowed);
    setIsOpen(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled || isComposingRef.current) return;

    const hasSuggestions = isOpen && suggestions.length > 0;

    if (e.key === 'ArrowDown' && suggestions.length > 0) {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(0);
      } else {
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
      }
      return;
    }

    if (e.key === 'ArrowUp' && suggestions.length > 0) {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(suggestions.length - 1);
      } else {
        setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
      }
      return;
    }

    if (e.key === 'Tab' && hasSuggestions) {
      e.preventDefault();
      const target = suggestions[activeIndex >= 0 ? activeIndex : 0] || suggestions[0];
      if (target) acceptWordSuggestion(target.word);
      return;
    }

    if (e.key === 'Enter') {
      if (hasSuggestions) {
        e.preventDefault();
        const target = suggestions[activeIndex >= 0 ? activeIndex : 0] || suggestions[0];
        if (target) acceptWordSuggestion(target.word);
        return;
      }
      if (isBangla && containsEnglishLetters(displayedValue) && gboardPhraseSuggestion) {
        e.preventDefault();
        applyGboardPhrase(gboardPhraseSuggestion);
        return;
      }
    }

    if (e.key === ' ' && isBangla && containsEnglishLetters(displayedValue)) {
      // Gboard-style automatic Space conversion of preceding English word token
      const el = e.currentTarget;
      const caretAtEnd =
        el.selectionStart === null || el.selectionStart === displayedValue.length;
      if (caretAtEnd && /[A-Za-z]\.?$/.test(displayedValue)) {
        e.preventDefault();
        const { nextValue } = convertTrailingEnglishWordOnSpace(displayedValue, 'product');
        const cleaned = sanitizeStrictBanglaText(nextValue).value;
        setSmartDraft(null);
        onChangeValue(cleaned);
        reportWarning(containsEnglishLetters(cleaned));
        setIsOpen(false);
        return;
      }
    }

    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        setIsOpen(false);
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (!isBangla) return;
    const pasted = e.clipboardData?.getData('text') ?? '';
    if (pasted && containsEnglishLetters(pasted)) {
      reportWarning(true);
    }
  };

  const handleBlur = () => {
    if (isComposingRef.current) {
      isComposingRef.current = false;
    }
    setIsOpen(false);
    if (isBangla && displayedValue) {
      const normalized = normalizeBanglaNFC(displayedValue);
      if (normalized !== displayedValue) {
        onChangeValue(normalized);
      }
      if (!containsEnglishLetters(normalized) && hasWarning) {
        reportWarning(false);
      }
    }
  };

  const showWordMenu = isOpen && suggestions.length > 0;
  const activeOptionId =
    showWordMenu && activeIndex >= 0 && suggestions[activeIndex]
      ? `${inputId}-word-${activeIndex}`
      : undefined;

  return (
    <div ref={containerRef} className="relative w-full">
      <input
        ref={inputRef}
        id={inputId}
        type="text"
        autoComplete="off"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={showWordMenu}
        aria-controls={listboxId}
        aria-activedescendant={activeOptionId}
        aria-invalid={isBangla && hasWarning ? true : undefined}
        required={required}
        disabled={disabled}
        autoFocus={autoFocus}
        value={displayedValue}
        placeholder={placeholder}
        onFocus={() => setIsOpen(true)}
        onChange={handleChange}
        onCompositionStart={handleCompositionStart}
        onCompositionUpdate={handleCompositionUpdate}
        onCompositionEnd={handleCompositionEnd}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onBlur={handleBlur}
        className={`${className} ${
          isBangla && hasWarning ? 'border-red-500 focus:ring-red-500/20' : ''
        }`}
      />

      {belowInput}

      {showWordMenu && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={isBangla ? 'শব্দ পরামর্শ' : 'Word suggestions'}
          className="absolute left-0 right-0 top-full mt-1 z-40 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-lg overflow-hidden divide-y divide-[var(--border-hairline)]"
        >
          <li className="px-3 py-1.5 bg-[var(--bg-subtle)]/70 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            <span>{isBangla ? 'শব্দ সম্পূর্ণ করুন' : 'Word Autocomplete'}</span>
            <span>{isBangla ? 'Tab / Enter / ক্লিক' : 'Tab / Enter / Click'}</span>
          </li>
          {suggestions.map((sug, idx) => {
            const active = idx === activeIndex;
            const previewPhrase = applyWordCompletion(displayedValue, sug.word).trimEnd();
            const bnEquiv =
              lang === 'en' ? convertEnglishToBangla(sug.word, 'product') : undefined;
            return (
              <li key={`${sug.word}-${idx}`} role="presentation">
                <button
                  id={`${inputId}-word-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseDown={(ev) => ev.preventDefault()}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => acceptWordSuggestion(sug.word)}
                  className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-sm cursor-pointer transition-colors ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]'
                      : 'hover:bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold">{sug.word}</span>
                    {bnEquiv && (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        ({bnEquiv})
                      </span>
                    )}
                    <span className="text-[11px] text-[var(--text-muted)] truncate">
                      → &ldquo;{previewPhrase}&rdquo;
                    </span>
                  </div>
                  <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-muted)]">
                    {sug.source === 'inventory'
                      ? isBangla
                        ? 'তালিকা'
                        : 'Stock'
                      : 'Tab'}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {isBangla && gboardPhraseSuggestion && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onMouseDown={(ev) => ev.preventDefault()}
            onClick={() => applyGboardPhrase(gboardPhraseSuggestion)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent)]/30 text-xs font-bold text-[var(--accent-ink)] hover:brightness-95 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>বাংলায় রূপান্তর: {gboardPhraseSuggestion}</span>
          </button>
        </div>
      )}

      {isBangla && hasWarning && (
        <p role="alert" className="mt-1 text-[11px] font-semibold text-red-600 leading-snug">
          {BANGLA_ONLY_WARNING}
          {gboardPhraseSuggestion ? ' (Space বা Enter চেপে বাংলায় রূপান্তর করুন)' : ''}
        </p>
      )}
    </div>
  );
};
