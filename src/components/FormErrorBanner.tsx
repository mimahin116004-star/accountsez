import React from 'react';
import { AlertTriangle, Lightbulb } from 'lucide-react';
import type { Language } from '../types/ledger';
import type { FormFieldError } from '../utils/formErrorHelper';

interface Props {
  error: FormFieldError | string | null | undefined;
  lang: Language;
  className?: string;
  testId?: string;
}

export const FormErrorBanner: React.FC<Props> = ({
  error,
  lang,
  className = '',
  testId = 'form-error-banner',
}) => {
  if (!error) return null;

  const normalized: FormFieldError =
    typeof error === 'string' ? { message: error } : error;

  if (!normalized.message) return null;

  return (
    <div
      role="alert"
      data-testid={testId}
      data-error-field={normalized.fieldId || undefined}
      className={`rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900 space-y-1.5 ${className}`}
    >
      <div className="flex items-start gap-2 font-bold text-red-800">
        <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
        <span>{normalized.message}</span>
      </div>
      {normalized.suggestion && (
        <div className="flex items-start gap-1.5 pl-6 text-[11px] font-medium text-red-800/90 leading-snug">
          <Lightbulb className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
          <span>
            <strong>{lang === 'bn' ? 'সমাধান:' : 'How to fix:'}</strong>{' '}
            {normalized.suggestion}
          </span>
        </div>
      )}
    </div>
  );
};
