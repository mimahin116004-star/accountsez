import React, { useState } from 'react';
import type { Language } from '../types/ledger';
import { COMMON_UNITS, isPresetUnit } from '../utils/units';

interface Props {
  id?: string;
  value: string;
  onChange: (unit: string) => void;
  lang: Language;
  required?: boolean;
}

export const UnitSelector: React.FC<Props> = ({
  id = 'unit-select',
  value,
  onChange,
  lang,
  required = true,
}) => {
  const initialCustom = Boolean(value && !isPresetUnit(value));
  const [customMode, setCustomMode] = useState(initialCustom);

  const selectValue = customMode || (value && !isPresetUnit(value)) ? '__custom__' : value || 'Piece';

  const handleSelectChange = (next: string) => {
    if (next === '__custom__') {
      setCustomMode(true);
      if (isPresetUnit(value)) {
        onChange('');
      }
    } else {
      setCustomMode(false);
      onChange(next);
    }
  };

  return (
    <div className="space-y-2">
      <select
        id={id}
        value={selectValue}
        onChange={(e) => handleSelectChange(e.target.value)}
        className="w-full min-h-[44px] px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
      >
        {COMMON_UNITS.map((u) => (
          <option key={u.value} value={u.value}>
            {lang === 'bn' ? u.labelBn : u.labelEn}
          </option>
        ))}
        <option value="__custom__">
          {lang === 'bn' ? '+ নিজস্ব একক লিখুন (Custom)...' : '+ Custom Unit...'}
        </option>
      </select>

      {(customMode || selectValue === '__custom__') && (
        <input
          type="text"
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={lang === 'bn' ? 'যেমন: ড্রাম, কৌটা, স্কয়ার ফিট' : 'Enter custom unit (e.g. Drum, Sqft, Tray)'}
          aria-label={lang === 'bn' ? 'কাস্টম একক' : 'Custom unit'}
          className="w-full min-h-[42px] px-3 rounded-lg border border-[var(--accent-border)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
        />
      )}
    </div>
  );
};
