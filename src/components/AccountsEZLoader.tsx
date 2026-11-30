import React, { useId } from 'react';

export type AccountsEZLoaderVariant = 'fullscreen' | 'inline' | 'button' | 'dashboard' | 'report';
export type AccountsEZLoaderSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;
export type AccountsEZLoaderTone = 'brand' | 'on-accent';

export interface AccountsEZLoaderProps {
  variant?: AccountsEZLoaderVariant;
  size?: AccountsEZLoaderSize;
  label?: string;
  sublabel?: string;
  tone?: AccountsEZLoaderTone;
  active?: boolean;
  className?: string;
}

const SIZE_MAP: Record<Exclude<AccountsEZLoaderSize, number>, number> = {
  xs: 18,
  sm: 24,
  md: 36,
  lg: 56,
  xl: 96,
};

function resolveDiameter(
  variant: AccountsEZLoaderVariant,
  size?: AccountsEZLoaderSize
): number {
  if (typeof size === 'number' && size > 0) return size;
  if (size && size in SIZE_MAP) {
    return SIZE_MAP[size as Exclude<AccountsEZLoaderSize, number>];
  }
  switch (variant) {
    case 'fullscreen':
      return 96;
    case 'report':
      return 42;
    case 'dashboard':
      return 28;
    case 'button':
      return 22;
    case 'inline':
    default:
      return 24;
  }
}

interface SpinnerCoreProps {
  diameter: number;
  tone: AccountsEZLoaderTone;
}

const SpinnerCore: React.FC<SpinnerCoreProps> = ({ diameter, tone }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const arcGradId = `aez-arc-${uid}`;
  const highlightGradId = `aez-hl-${uid}`;
  const glowId = `aez-glow-${uid}`;

  const isCompact = diameter <= 24;
  const strokeWidth = isCompact ? 7.6 : diameter <= 44 ? 6.5 : 5.4;
  const radius = 44;
  const circumference = 2 * Math.PI * radius; // ~276.46
  const mainArcLength = circumference * 0.66;
  const highlightLength = circumference * 0.16;
  const iconDiameter = Math.round(diameter * (isCompact ? 0.58 : 0.6));
  const iconSrc = iconDiameter <= 24 ? '/favicon-32x32.png' : '/pwa-192x192.png';

  const trackStroke =
    tone === 'on-accent' ? 'rgba(255, 255, 255, 0.24)' : '#DDF3E6';

  return (
    <span
      aria-hidden="true"
      className="relative inline-flex items-center justify-center shrink-0 select-none"
      style={{ width: diameter, height: diameter }}
    >
      {/* Rotating SVG Emerald-Mint Gradient Progress Arc + Travelling Reflection */}
      <svg
        viewBox="0 0 100 100"
        className="aez-loader-spin absolute inset-0 w-full h-full overflow-visible"
      >
        <defs>
          <linearGradient id={arcGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            {tone === 'on-accent' ? (
              <>
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
                <stop offset="55%" stopColor="#DDF3E6" stopOpacity="0.92" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="1" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#A7DFBE" stopOpacity="0.55" />
                <stop offset="48%" stopColor="#078C48" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#01602E" stopOpacity="1" />
              </>
            )}
          </linearGradient>

          <linearGradient id={highlightGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            {tone === 'on-accent' ? (
              <>
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.98" />
                <stop offset="100%" stopColor="#DDF3E6" stopOpacity="1" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#078C48" stopOpacity="0" />
                <stop offset="55%" stopColor="#DDF3E6" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="1" />
              </>
            )}
          </linearGradient>

          {!isCompact && (
            <filter id={glowId} x="-25%" y="-25%" width="150%" height="150%">
              <feDropShadow
                dx="0"
                dy="0"
                stdDeviation="1.8"
                floodColor={tone === 'on-accent' ? '#FFFFFF' : '#078C48'}
                floodOpacity="0.38"
              />
            </filter>
          )}
        </defs>

        {/* Track */}
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={trackStroke}
          strokeWidth={strokeWidth}
        />

        {/* Main Brand Gradient Progress Arc */}
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={`url(#${arcGradId})`}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${mainArcLength.toFixed(2)} ${(circumference - mainArcLength).toFixed(2)}`}
          strokeDashoffset="0"
          filter={!isCompact ? `url(#${glowId})` : undefined}
        />

        {/* Moving Light Reflection Along Leading Edge */}
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={`url(#${highlightGradId})`}
          strokeWidth={Math.max(2.4, strokeWidth * 0.72)}
          strokeLinecap="round"
          strokeDasharray={`${highlightLength.toFixed(2)} ${(circumference - highlightLength).toFixed(2)}`}
          strokeDashoffset={(-mainArcLength + highlightLength * 0.75).toFixed(2)}
        />
      </svg>

      {/* Central Accounts EZ Square App Icon with Subtle Breathing Effect */}
      <span
        className={`aez-loader-breathe relative flex items-center justify-center rounded-[24%] overflow-hidden ${
          tone === 'on-accent'
            ? 'bg-white ring-1 ring-white/90'
            : 'bg-white ring-1 ring-[#DDF3E6] shadow-xs'
        }`}
        style={{ width: iconDiameter, height: iconDiameter }}
      >
        <img
          src={iconSrc}
          alt=""
          width={iconDiameter}
          height={iconDiameter}
          decoding="async"
          className="w-full h-full object-cover"
        />
      </span>
    </span>
  );
};

export const AccountsEZLoader: React.FC<AccountsEZLoaderProps> = ({
  variant = 'inline',
  size,
  label,
  sublabel,
  tone = 'brand',
  active = true,
  className = '',
}) => {
  if (!active) return null;

  const diameter = resolveDiameter(variant, size);

  if (variant === 'fullscreen') {
    const resolvedLabel = label || 'Loading your workspace...';
    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        data-testid="accountsez-fullscreen-loader"
        className={`aez-loader-enter min-h-screen w-full flex flex-col items-center justify-center px-6 py-12 ${className}`}
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(221, 243, 230, 0.78) 0%, #FFFFFF 64%)',
        }}
      >
        <div className="relative flex flex-col items-center text-center max-w-sm">
          {/* Subtle green ambient halo behind the circular progress arc */}
          <div
            aria-hidden="true"
            className="absolute -top-6 w-36 h-36 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(7, 140, 72, 0.16) 0%, rgba(221, 243, 230, 0) 70%)',
            }}
          />

          <div className="relative mb-6">
            <SpinnerCore diameter={diameter} tone="brand" />
          </div>

          <div className="flex items-center gap-2 text-lg font-bold tracking-tight text-[#173B2A]">
            <span>Accounts EZ</span>
          </div>
          <p className="mt-1.5 text-sm font-medium text-[#3E5D4E]">{resolvedLabel}</p>
          {sublabel && (
            <p className="mt-1 text-xs text-[#5F7A6D]">{sublabel}</p>
          )}
        </div>
      </div>
    );
  }

  if (variant === 'button') {
    return (
      <span
        role="status"
        aria-live="polite"
        aria-busy="true"
        className={`inline-flex items-center justify-center gap-2 ${className}`}
      >
        <SpinnerCore diameter={diameter} tone={tone} />
        {label && <span>{label}</span>}
      </span>
    );
  }

  if (variant === 'dashboard') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        data-testid="accountsez-dashboard-loader"
        className={`aez-loader-enter inline-flex items-center gap-2.5 rounded-xl border border-[#A7DFBE] bg-[#DDF3E6]/60 px-3.5 py-2 text-xs font-semibold text-[#173B2A] ${className}`}
      >
        <SpinnerCore diameter={diameter} tone="brand" />
        <div className="min-w-0">
          <div className="truncate">{label || 'Syncing workspace data...'}</div>
          {sublabel && (
            <div className="text-[11px] font-normal text-[#3E5D4E] truncate">{sublabel}</div>
          )}
        </div>
      </div>
    );
  }

  if (variant === 'report') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        data-testid="accountsez-report-loader"
        className={`aez-loader-enter rounded-xl border border-[#A7DFBE] bg-[#DDF3E6]/55 px-4 py-3 flex items-center gap-3 text-sm font-semibold text-[#173B2A] ${className}`}
      >
        <SpinnerCore diameter={diameter} tone="brand" />
        <div className="min-w-0">
          <div>{label || 'Preparing financial report...'}</div>
          {sublabel && (
            <div className="text-xs font-normal text-[#3E5D4E] mt-0.5">{sublabel}</div>
          )}
        </div>
      </div>
    );
  }

  // Inline default
  return (
    <span
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={`inline-flex items-center gap-2 text-xs font-medium text-[#173B2A] ${className}`}
    >
      <SpinnerCore diameter={diameter} tone={tone} />
      {label && <span>{label}</span>}
    </span>
  );
};

/**
 * Lightweight dashboard skeleton placeholder that pairs with AccountsEZLoader
 * so partial/background refreshes avoid replacing the whole screen unnecessarily.
 */
export const AccountsEZDashboardSkeleton: React.FC<{
  active?: boolean;
  label?: string;
}> = ({ active = true, label }) => {
  if (!active) return null;
  return (
    <div
      className="space-y-3"
      aria-live="polite"
      aria-busy="true"
      data-testid="accountsez-dashboard-skeleton"
    >
      <AccountsEZLoader variant="dashboard" label={label} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            aria-hidden="true"
            className="aez-skeleton-pulse h-16 rounded-xl border border-[#DCE9E1] bg-[#DDF3E6]/35 p-3.5 flex flex-col justify-between"
          >
            <div className="h-2.5 w-24 rounded bg-[#A7DFBE]/60" />
            <div className="h-4 w-32 rounded bg-[#A7DFBE]/80" />
          </div>
        ))}
      </div>
    </div>
  );
};
