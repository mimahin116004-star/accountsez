import React from 'react';

export type BrushstrokeVariant = 'header-swoosh' | 'corner' | 'section-arc';

interface BrandBrushstrokeProps {
  variant: BrushstrokeVariant;
  className?: string;
}

/**
 * Lightweight inline SVG signature brushstroke derived from the official
 * Accounts EZ logo swoosh. Uses `currentColor` so it inherits the active
 * theme colour (`--accent`) automatically with zero network requests.
 */
export const BrandBrushstroke: React.FC<BrandBrushstrokeProps> = React.memo(
  ({ variant, className = '' }) => {
    if (variant === 'header-swoosh') {
      return (
        <svg
          viewBox="0 0 420 56"
          fill="none"
          aria-hidden="true"
          focusable="false"
          className={`pointer-events-none select-none ${className}`}
        >
          <path
            fill="currentColor"
            d="M8 46C68 24 152 10 242 12C312 13 368 24 410 38C414 39.4 411 43 406 42.2C395 40.5 384 37.5 373 35.8C378 39.2 387 42.5 396 45C398 45.6 396 47.4 392 46.8C354 39.5 304 28 240 26C198 24.8 156 26.2 118 30.8C124 31.6 130 32.1 137 32.4C102 35.5 64 41.2 28 49.4C19 51.4 11 49.8 8 46ZM164 18.2C176 16.9 189 16.1 202 15.8C194 17.3 181 18.4 164 18.2ZM292 22.4C307 24.1 323 26.5 338 29.8C324 27.9 308 25.5 292 22.4Z"
          />
          <path
            fill="currentColor"
            fillOpacity="0.6"
            d="M342 33.5C362 38.2 380 43.8 394 49.6C396 50.4 394 52 391 51.2C374 46.5 356 41.2 336 36.2L342 33.5Z"
          />
        </svg>
      );
    }

    if (variant === 'corner') {
      return (
        <svg
          viewBox="0 0 72 72"
          fill="none"
          aria-hidden="true"
          focusable="false"
          className={`pointer-events-none select-none ${className}`}
        >
          <path
            fill="currentColor"
            d="M8 3.5C28 2.2 47 7.8 58.5 19.5C67.8 29 70.6 42.5 68.8 58C68.4 61 65.5 60.5 65.2 57.2C64.4 45.2 60.8 33.4 52.8 24.6C42.5 13.4 26.5 7.6 10.5 6.8C6.8 6.6 5.2 3.7 8 3.5Z"
          />
          <path
            fill="currentColor"
            fillOpacity="0.55"
            d="M38 9.2C47.5 12.6 55.2 18.8 60.2 27.6C56.2 21.8 49.4 15.8 38 9.2Z"
          />
        </svg>
      );
    }

    return (
      <svg
        viewBox="0 0 240 22"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className={`pointer-events-none select-none ${className}`}
      >
        <path
          fill="currentColor"
          d="M4 16C54 6 122 3 186 7.5C206 9 223 12 236 15.5C238 16.1 236.5 18 233.5 17.5C208 13.5 178 11.4 146 11C98 10.4 48 13.4 10 19.5C6 20.1 2.5 17.2 4 16Z"
        />
        <path
          fill="currentColor"
          fillOpacity="0.5"
          d="M196 14C210 15.6 222 17.6 231 20C220 18.6 208 16.8 196 14Z"
        />
      </svg>
    );
  }
);

BrandBrushstroke.displayName = 'BrandBrushstroke';

interface CardBrushAccentsProps {
  corners?: 'tr-bl' | 'tr' | 'bl';
  tone?: 'accent' | 'subtle' | 'on-accent';
}

/**
 * Reusable organic brushstroke corner accents for selected cards & containers.
 * Parent container should have `relative overflow-hidden`.
 */
export const CardBrushAccents: React.FC<CardBrushAccentsProps> = React.memo(
  ({ corners = 'tr', tone = 'accent' }) => {
    const colorClass =
      tone === 'on-accent'
        ? 'text-white/30'
        : tone === 'subtle'
        ? 'text-[var(--accent)]/40'
        : 'text-[var(--accent)]/85';

    return (
      <>
        {(corners === 'tr' || corners === 'tr-bl') && (
          <BrandBrushstroke
            variant="corner"
            className={`no-print-decor absolute -top-0.5 -right-0.5 w-8 h-8 sm:w-9 sm:h-9 ${colorClass}`}
          />
        )}
        {(corners === 'bl' || corners === 'tr-bl') && (
          <BrandBrushstroke
            variant="corner"
            className={`no-print-decor absolute -bottom-0.5 -left-0.5 w-8 h-8 sm:w-9 sm:h-9 rotate-180 ${colorClass}`}
          />
        )}
      </>
    );
  }
);

CardBrushAccents.displayName = 'CardBrushAccents';

interface PageHeaderBrushProps {
  className?: string;
}

/**
 * Subtle thin brand swoosh accent placed cleanly under module headings.
 */
export const PageHeaderBrush: React.FC<PageHeaderBrushProps> = React.memo(
  ({ className = '' }) => (
    <BrandBrushstroke
      variant="section-arc"
      className={`block w-28 sm:w-36 h-2.5 text-[var(--accent)]/75 mt-1 ${className}`}
    />
  )
);

PageHeaderBrush.displayName = 'PageHeaderBrush';
