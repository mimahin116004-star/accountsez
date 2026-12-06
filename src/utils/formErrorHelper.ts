export interface FormFieldError {
  fieldId?: string;
  message: string;
  suggestion?: string;
}

/**
 * Smoothly scrolls to a form field or section, highlights it cleanly,
 * and moves keyboard focus to it when focusable.
 */
export function scrollAndFocusField(fieldId?: string): void {
  if (typeof document === 'undefined' || !fieldId) return;
  const target = document.getElementById(fieldId);
  if (!target) return;

  target.scrollIntoView({ behavior: 'smooth', block: 'center' });

  window.setTimeout(() => {
    const focusTarget =
      target.matches('input, select, textarea, button, [tabindex]')
        ? target
        : (target.querySelector('input, select, textarea, button') as HTMLElement | null);
    if (focusTarget && typeof focusTarget.focus === 'function') {
      try {
        focusTarget.focus({ preventScroll: true });
      } catch {
        focusTarget.focus();
      }
    }
  }, 80);
}

export function fieldHighlightClass(
  currentFieldId: string,
  invalidFieldId?: string
): string {
  if (!invalidFieldId || invalidFieldId !== currentFieldId) return '';
  return 'border-red-500 ring-2 ring-red-500/35 bg-red-50/30';
}
