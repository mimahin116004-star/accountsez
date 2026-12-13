import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export interface DismissibleOverlayProps {
  isOpen?: boolean;
  onClose: () => void;
  variant?: 'modal' | 'drawer-bottom' | 'drawer-right';
  ariaLabel?: string;
  ariaLabelledBy?: string;
  overlayClassName?: string;
  panelClassName?: string;
  children: React.ReactNode;
}

/**
 * Shared reusable overlay wrapper for all partial-screen modals, slide-over drawers, and popups.
 * - Portals into document.body so the dimmed backdrop always sits above fixed sidebars/headers.
 * - Clicking the dimmed backdrop outside the panel immediately calls onClose().
 * - Interacting/clicking/typing/scrolling inside the panel never bubbles to the backdrop.
 * - Pressing Escape closes the active overlay (unless an inner control already handled/prevented Escape).
 */
export const DismissibleOverlay: React.FC<DismissibleOverlayProps> = ({
  isOpen = true,
  onClose,
  variant = 'modal',
  ariaLabel,
  ariaLabelledBy,
  overlayClassName = '',
  panelClassName = '',
  children,
}) => {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const pointerDownOnBackdropRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        const overlays = document.querySelectorAll('[data-testid="dismissible-overlay-backdrop"]');
        if (overlays.length > 0 && overlays[overlays.length - 1] !== backdropRef.current) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const baseOverlayClass =
    variant === 'drawer-bottom'
      ? 'fixed inset-0 z-50 flex items-end bg-black/55 backdrop-blur-[2px] transition-opacity'
      : variant === 'drawer-right'
      ? 'fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px] transition-opacity'
      : 'fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4 transition-opacity';

  const overlayNode = (
    <div
      ref={backdropRef}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      data-testid="dismissible-overlay-backdrop"
      onMouseDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && pointerDownOnBackdropRef.current) {
          pointerDownOnBackdropRef.current = false;
          onClose();
        }
      }}
      className={`${baseOverlayClass} ${overlayClassName}`.trim()}
    >
      <div
        onMouseDown={(e) => {
          pointerDownOnBackdropRef.current = false;
          e.stopPropagation();
        }}
        onClick={(e) => {
          e.stopPropagation();
        }}
        className={panelClassName || 'contents'}
      >
        {children}
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(overlayNode, document.body);
  }
  return overlayNode;
};
