import React from 'react';

interface SquareIconProps {
  size?: number;
  className?: string;
  alt?: string;
  decorative?: boolean;
}

/**
 * Accounts EZ rounded-square app icon (derived directly from user-provided PNG assets).
 */
export const AccountsEZSquareIcon: React.FC<SquareIconProps> = ({
  size = 36,
  className = '',
  alt = 'Accounts EZ',
  decorative = false,
}) => {
  const src = size <= 24 ? '/favicon-32x32.png' : '/pwa-192x192.png';
  return (
    <img
      src={src}
      width={size}
      height={size}
      alt={decorative ? '' : alt}
      aria-hidden={decorative || undefined}
      decoding="async"
      className={`shrink-0 select-none object-cover rounded-[22%] ${className}`}
      style={{ width: size, height: size }}
    />
  );
};

interface WordmarkLogoProps {
  height?: number;
  className?: string;
  alt?: string;
}

/**
 * Original Accounts EZ logo featuring the split green/white canvas,
 * "Accounts EZ" wordmark, and curved brushstroke underline.
 */
export const AccountsEZWordmarkLogo: React.FC<WordmarkLogoProps> = ({
  height = 44,
  className = '',
  alt = 'Accounts EZ',
}) => {
  return (
    <img
      src="/accounts-ez-logo.png"
      alt={alt}
      decoding="async"
      className={`shrink-0 select-none object-cover rounded-xl border border-[#DCE9E1] shadow-xs ${className}`}
      style={{ width: height, height }}
    />
  );
};

interface BannerLogoProps {
  className?: string;
  alt?: string;
}

/**
 * Wide official Accounts EZ banner logo (1254x481) with high readability
 * for main application header and login header.
 */
export const AccountsEZBannerLogo: React.FC<BannerLogoProps> = ({
  className = 'h-[42px] sm:h-[46px] lg:h-[48px] w-auto',
  alt = 'Accounts EZ',
}) => {
  return (
    <img
      src="/assets/aistudio/IMG_20261202_004013_940c0529.png"
      width={1254}
      height={481}
      alt={alt}
      decoding="async"
      className={`shrink-0 select-none object-contain rounded-lg border border-[#DCE9E1] bg-white shadow-xs max-w-full ${className}`}
    />
  );
};

interface PdfWordmarkProps {
  size?: 'credit' | 'footer';
  className?: string;
}

/**
 * Exact Accounts EZ PDF wordmark: #096634 color, "Accounts" in Playfair Display bold,
 * "EZ" in normal bold sans-serif, enlarged slightly to match the brand logo.
 */
export const AccountsEZPdfWordmark: React.FC<PdfWordmarkProps> = ({
  size = 'credit',
  className = '',
}) => {
  const accountsFontPx = size === 'footer' ? 14 : 16;
  const ezFontPx = size === 'footer' ? 13 : 15;
  return (
    <span
      className={`inline-flex items-baseline gap-[3px] whitespace-nowrap leading-none ${className}`}
      style={{ color: '#096634' }}
    >
      <span
        className="aez-credit-accounts"
        style={{ fontSize: `${accountsFontPx}px`, fontWeight: 700 }}
      >
        Accounts
      </span>
      <span
        className="aez-credit-ez"
        style={{ fontSize: `${ezFontPx}px`, fontWeight: 700 }}
      >
        EZ
      </span>
    </span>
  );
};

/**
 * Renders footer or label strings while upgrading any "Accounts EZ" substring
 * into the branded #096634 Playfair Display + bold EZ wordmark.
 */
export const renderTextWithAccountsEZWordmark = (
  text: string,
  size: 'credit' | 'footer' = 'footer'
): React.ReactNode => {
  const parts = text.split(/(Accounts EZ)/g);
  if (parts.length === 1) return text;
  return parts.map((part, idx) =>
    part === 'Accounts EZ' ? (
      <AccountsEZPdfWordmark key={`aez-wm-${idx}`} size={size} />
    ) : (
      <React.Fragment key={`txt-${idx}`}>{part}</React.Fragment>
    )
  );
};
