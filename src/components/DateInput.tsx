import React, { useEffect, useState } from 'react';
import { Calendar } from 'lucide-react';
import { formatDateDDMMYYYY, parseDDMMYYYYToISO } from '../utils/dateDhaka';

export interface DateInputProps {
  id?: string;
  value: string; // Canonical YYYY-MM-DD or ''
  onChange: (isoDate: string) => void;
  required?: boolean;
  placeholder?: string;
  className?: string;
  wrapperClassName?: string;
  ariaLabel?: string;
  disabled?: boolean;
  min?: string;
  max?: string;
}

function autoFormatTyping(raw: string, prev: string): string {
  const cleaned = raw.replace(/[^\d/-]/g, '').replace(/-/g, '/');
  // Avoid re-inserting slash if user is deleting characters
  if (cleaned.length < prev.length) {
    return cleaned.slice(0, 10);
  }

  // If user pasted or typed 8 continuous digits without slashes, format cleanly
  if (/^\d{8}$/.test(cleaned)) {
    return `${cleaned.slice(0, 2)}/${cleaned.slice(2, 4)}/${cleaned.slice(4, 8)}`;
  }

  // Auto-insert slashes after dd and dd/mm when typing digits sequentially
  if (/^\d{2}$/.test(cleaned) && prev.length === 1) {
    return `${cleaned}/`;
  }
  if (/^\d{2}\/\d{2}$/.test(cleaned) && prev.length === 4) {
    return `${cleaned}/`;
  }

  return cleaned.slice(0, 10);
}

export const DateInput: React.FC<DateInputProps> = ({
  id,
  value,
  onChange,
  required = false,
  placeholder = 'dd/mm/yyyy',
  className = 'w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm font-mono-num',
  wrapperClassName = 'relative flex items-center w-full',
  ariaLabel,
  disabled = false,
  min,
  max,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatDateDDMMYYYY(value));

  useEffect(() => {
    if (!focused) {
      setDraft(formatDateDDMMYYYY(value));
    }
  }, [value, focused]);

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = autoFormatTyping(e.target.value, draft);
    setDraft(next);

    if (next.trim() === '' && !required) {
      onChange('');
      return;
    }

    const parsedIso = parseDDMMYYYYToISO(next);
    if (parsedIso) {
      if (min && parsedIso < min) return;
      if (max && parsedIso > max) return;
      onChange(parsedIso);
    }
  };

  const handleBlur = () => {
    setFocused(false);
    const trimmed = draft.trim();
    if (!trimmed) {
      if (!required) {
        onChange('');
        setDraft('');
      } else {
        setDraft(formatDateDDMMYYYY(value));
      }
      return;
    }

    const parsedIso = parseDDMMYYYYToISO(trimmed);
    if (parsedIso && (!min || parsedIso >= min) && (!max || parsedIso <= max)) {
      onChange(parsedIso);
      setDraft(formatDateDDMMYYYY(parsedIso));
    } else {
      setDraft(formatDateDDMMYYYY(value));
    }
  };

  return (
    <div className={wrapperClassName}>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        required={required}
        disabled={disabled}
        placeholder={placeholder}
        maxLength={10}
        aria-label={ariaLabel}
        value={draft}
        onFocus={() => setFocused(true)}
        onChange={handleTextChange}
        onBlur={handleBlur}
        className={`${className} pr-10`}
      />
      <div
        className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
        title={placeholder}
      >
        <Calendar className="w-4 h-4 pointer-events-none" />
        <input
          type="date"
          tabIndex={-1}
          disabled={disabled}
          min={min}
          max={max}
          value={value}
          aria-label="Choose date from calendar"
          onChange={(e) => {
            const iso = e.target.value;
            onChange(iso);
            setDraft(formatDateDDMMYYYY(iso));
          }}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
      </div>
    </div>
  );
};
