import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { Language } from '../types/ledger';
import { DismissibleOverlay } from './DismissibleOverlay';

interface Props {
  open: boolean;
  lang: Language;
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDeleteModal: React.FC<Props> = ({
  open,
  lang,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  const isBn = lang === 'bn';
  const resolvedTitle = title || (isBn ? 'মুছে ফেলার সতর্কতা' : 'Delete Warning');
  const resolvedConfirm = confirmLabel || (isBn ? 'হ্যাঁ, মুছুন' : 'Yes, Delete');
  const resolvedCancel = cancelLabel || (isBn ? 'বাতিল' : 'Cancel');

  return (
    <DismissibleOverlay onClose={onCancel} ariaLabelledBy="confirm-delete-modal-title">
      <div
        data-testid="confirm-delete-modal"
        className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden"
      >
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-red-50 border border-red-200 flex items-center justify-center shrink-0 text-red-600">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <h3
                id="confirm-delete-modal-title"
                className="text-base font-bold text-[var(--text-primary)]"
              >
                {resolvedTitle}
              </h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {message}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
            <button
              type="button"
              data-testid="confirm-delete-cancel-btn"
              onClick={onCancel}
              className="min-h-[40px] px-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--text-primary)] cursor-pointer"
            >
              {resolvedCancel}
            </button>
            <button
              type="button"
              data-testid="confirm-delete-confirm-btn"
              onClick={onConfirm}
              className="min-h-[40px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
            >
              {resolvedConfirm}
            </button>
          </div>
        </div>
      </div>
    </DismissibleOverlay>
  );
};
