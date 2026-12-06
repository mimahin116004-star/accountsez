import React, { useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';
import type { Language } from '../types/ledger';
import {
  BANGLA_ONLY_WARNING,
  containsEnglishLetters,
  toAsciiDigits,
  toBanglaDigits,
} from '../utils/banglaInput';
import { formatDateDDMMYYYY, parseDDMMYYYYToISO } from '../utils/dateDhaka';

export interface DateInputProps {
  id?: string;
  value: string; // Canonical YYYY-MM-DD or ''
  onChange: (isoDate: string) => void;
  lang?: Language;
  required?: boolean;
  placeholder?: string;
  className?: string;
  wrapperClassName?: string;
  ariaLabel?: string;
  disabled?: boolean;
  min?: string;
  max?: string;
  openCalendarOnClick?: boolean;
}

function resolveLang(lang?: Language): Language {
  if (lang) return lang;
  if (typeof document !== 'undefined' && document.documentElement.lang === 'bn') {
    return 'bn';
  }
  return 'en';
}

function autoFormatTyping(raw: string, prev: string): { formatted: string; hadEnglish: boolean } {
  const hadEnglish = containsEnglishLetters(raw);
  const asciiRaw = toAsciiDigits(raw);
  const asciiPrev = toAsciiDigits(prev);
  const cleaned = asciiRaw.replace(/[^\d/-]/g, '').replace(/-/g, '/');

  // Avoid re-inserting slash if user is deleting characters
  if (cleaned.length < asciiPrev.length) {
    return { formatted: cleaned.slice(0, 10), hadEnglish };
  }

  // If user pasted or typed 8 continuous digits without slashes, format cleanly
  if (/^\d{8}$/.test(cleaned)) {
    return {
      formatted: `${cleaned.slice(0, 2)}/${cleaned.slice(2, 4)}/${cleaned.slice(4, 8)}`,
      hadEnglish,
    };
  }

  // Auto-insert slashes after dd and dd/mm when typing digits sequentially
  if (/^\d{2}$/.test(cleaned) && asciiPrev.length === 1) {
    return { formatted: `${cleaned}/`, hadEnglish };
  }
  if (/^\d{2}\/\d{2}$/.test(cleaned) && asciiPrev.length === 4) {
    return { formatted: `${cleaned}/`, hadEnglish };
  }

  return { formatted: cleaned.slice(0, 10), hadEnglish };
}

export const DateInput: React.FC<DateInputProps> = ({
  id,
  value,
  onChange,
  lang,
  required = false,
  placeholder,
  className = 'w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num',
  wrapperClassName = 'relative flex items-center w-full',
  ariaLabel,
  disabled = false,
  min,
  max,
  openCalendarOnClick = false,
}) => {
  const activeLang = resolveLang(lang);
  const isBangla = activeLang === 'bn';
  const resolvedPlaceholder =
    placeholder && placeholder !== 'dd/mm/yyyy'
      ? placeholder
      : isBangla
      ? 'দিন/মাস/বছর'
      : 'dd/mm/yyyy';

  const isComposingRef = useRef(false);
  const nativeDateRef = useRef<HTMLInputElement | null>(null);
  const iconWrapRef = useRef<HTMLDivElement | null>(null);
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatDateDDMMYYYY(value, activeLang));
  const [hasBanglaWarning, setHasBanglaWarning] = useState(false);

  const openNativeCalendar = () => {
    if (disabled) return;
    const el = nativeDateRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
    if (!el) return;
    try {
      if (typeof el.showPicker === 'function') {
        el.showPicker();
        return;
      }
    } catch {
      // Fallback for browsers without showPicker support
    }
    el.focus();
    el.click();
  };

  useEffect(() => {
    if (!focused) {
      setDraft(formatDateDDMMYYYY(value, activeLang));
    }
  }, [value, focused, activeLang]);

  useEffect(() => {
    if (!isBangla && hasBanglaWarning) {
      setHasBanglaWarning(false);
    }
  }, [isBangla, hasBanglaWarning]);

  const applyCommittedDateText = (raw: string) => {
    const { formatted, hadEnglish } = autoFormatTyping(raw, draft);
    const displayNext = isBangla ? toBanglaDigits(formatted) : formatted;
    setDraft(displayNext);

    if (isBangla && hadEnglish) {
      setHasBanglaWarning(true);
    } else if (!hadEnglish) {
      setHasBanglaWarning(false);
    }

    if (formatted.trim() === '' && !required) {
      onChange('');
      return;
    }

    const parsedIso = parseDDMMYYYYToISO(formatted);
    if (parsedIso) {
      if (min && parsedIso < min) return;
      if (max && parsedIso > max) return;
      onChange(parsedIso);
    }
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const nativeEvent = e.nativeEvent as InputEvent | undefined;
    const isIme =
      isBangla &&
      (isComposingRef.current || Boolean(nativeEvent && nativeEvent.isComposing));
    if (isIme) {
      setDraft(raw);
      return;
    }
    applyCommittedDateText(raw);
  };

  const handleBlur = () => {
    setFocused(false);
    isComposingRef.current = false;
    setHasBanglaWarning(false);
    const trimmed = toAsciiDigits(draft).trim();
    if (!trimmed) {
      if (!required) {
        onChange('');
        setDraft('');
      } else {
        setDraft(formatDateDDMMYYYY(value, activeLang));
      }
      return;
    }

    const parsedIso = parseDDMMYYYYToISO(trimmed);
    if (parsedIso && (!min || parsedIso >= min) && (!max || parsedIso <= max)) {
      onChange(parsedIso);
      setDraft(formatDateDDMMYYYY(parsedIso, activeLang));
    } else {
      setDraft(formatDateDDMMYYYY(value, activeLang));
    }
  };

  return (
    <div className="w-full">
      <div
        className={`${wrapperClassName} ${openCalendarOnClick && !disabled ? 'cursor-pointer' : ''}`}
        onClick={(e) => {
          if (!openCalendarOnClick || disabled) return;
          if (iconWrapRef.current && iconWrapRef.current.contains(e.target as Node)) return;
          openNativeCalendar();
        }}
      >
        <input
          id={id}
          type="text"
          inputMode="numeric"
          required={required}
          disabled={disabled}
          placeholder={resolvedPlaceholder}
          maxLength={10}
          aria-label={ariaLabel}
          aria-invalid={isBangla && hasBanglaWarning ? true : undefined}
          value={draft}
          onFocus={() => setFocused(true)}
          onChange={handleTextChange}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={(e) => {
            isComposingRef.current = false;
            applyCommittedDateText(e.currentTarget.value);
          }}
          onBlur={handleBlur}
          className={`${className} pr-10 ${openCalendarOnClick && !disabled ? 'cursor-pointer' : ''} ${
            isBangla && hasBanglaWarning ? 'border-red-500 focus:ring-red-500/20' : ''
          }`}
        />
        <div
          ref={iconWrapRef}
          className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          title={resolvedPlaceholder}
        >
          <Calendar className="w-4 h-4 pointer-events-none" />
          <input
            ref={nativeDateRef}
            data-picker-for={id}
            type="date"
            tabIndex={-1}
            disabled={disabled}
            min={min}
            max={max}
            value={value}
            aria-label={
              isBangla ? 'ক্যালেন্ডার থেকে তারিখ নির্বাচন করুন' : 'Choose date from calendar'
            }
            onChange={(e) => {
              const iso = e.target.value;
              onChange(iso);
              setHasBanglaWarning(false);
              setDraft(formatDateDDMMYYYY(iso, activeLang));
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </div>
      </div>
      {isBangla && hasBanglaWarning && (
        <p role="alert" className="mt-1 text-[11px] font-semibold text-red-600 leading-snug">
          {BANGLA_ONLY_WARNING}
        </p>
      )}
    </div>
  );
};
