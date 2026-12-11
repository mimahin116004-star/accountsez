import type {
  CustomThemePalette,
  PresetSolidThemeId,
  ThemeGradientId,
  ThemeId,
} from '../types/ledger.ts';

export interface SolidThemeOption {
  id: PresetSolidThemeId;
  nameEn: string;
  nameBn: string;
  swatch: string;
  hoverSwatch: string;
  secondarySwatch: string;
  isOriginalPreset?: boolean;
  tokens: {
    bgCanvas: string;
    bgSurface: string;
    bgSubtle: string;
    borderHairline: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    accent: string;
    accentHover: string;
    accentSoft: string;
    accentInk: string;
    accentBorder: string;
  };
}

export interface GradientOption {
  id: ThemeGradientId;
  nameEn: string;
  nameBn: string;
  cssGradient: string;
  previewStops: [string, string, string?];
  isDerived?: boolean;
}

export const SOLID_THEME_OPTIONS: SolidThemeOption[] = [
  // Original 4 presets preserved intact
  {
    id: 'emerald',
    nameEn: 'Emerald Ledger',
    nameBn: 'পান্না সবুজ',
    swatch: '#01602E',
    hoverSwatch: '#014D25',
    secondarySwatch: '#078C48',
    isOriginalPreset: true,
    tokens: {
      bgCanvas: '#F8FBF9',
      bgSurface: '#FFFFFF',
      bgSubtle: '#EFF7F2',
      borderHairline: '#DCE9E1',
      textPrimary: '#173B2A',
      textSecondary: '#3E5D4E',
      textMuted: '#5F7A6D',
      accent: '#01602E',
      accentHover: '#014D25',
      accentSoft: '#DDF3E6',
      accentInk: '#01602E',
      accentBorder: '#A7DFBE',
    },
  },
  {
    id: 'indigo',
    nameEn: 'Royal Indigo',
    nameBn: 'রয়্যাল নীল',
    swatch: '#1E3A8A',
    hoverSwatch: '#172554',
    secondarySwatch: '#3B82F6',
    isOriginalPreset: true,
    tokens: {
      bgCanvas: '#F8FAFC',
      bgSurface: '#FFFFFF',
      bgSubtle: '#F1F5F9',
      borderHairline: '#E2E8F0',
      textPrimary: '#0F172A',
      textSecondary: '#475569',
      textMuted: '#64748B',
      accent: '#1E3A8A',
      accentHover: '#172554',
      accentSoft: '#EFF6FF',
      accentInk: '#1D4ED8',
      accentBorder: '#BFDBFE',
    },
  },
  {
    id: 'amber',
    nameEn: 'Teak & Amber',
    nameBn: 'সোনালি অ্যাম্বার',
    swatch: '#9A3412',
    hoverSwatch: '#7C2D12',
    secondarySwatch: '#D97706',
    isOriginalPreset: true,
    tokens: {
      bgCanvas: '#FAFAF9',
      bgSurface: '#FFFFFF',
      bgSubtle: '#F5F5F4',
      borderHairline: '#E7E5E4',
      textPrimary: '#1C1917',
      textSecondary: '#57534E',
      textMuted: '#78716C',
      accent: '#9A3412',
      accentHover: '#7C2D12',
      accentSoft: '#FFF7ED',
      accentInk: '#B45309',
      accentBorder: '#FED7AA',
    },
  },
  {
    id: 'slate',
    nameEn: 'Ocean Slate',
    nameBn: 'স্লেট ব্লু',
    swatch: '#0369A1',
    hoverSwatch: '#075985',
    secondarySwatch: '#0EA5E9',
    isOriginalPreset: true,
    tokens: {
      bgCanvas: '#F1F5F9',
      bgSurface: '#FFFFFF',
      bgSubtle: '#E2E8F0',
      borderHairline: '#CBD5E1',
      textPrimary: '#0F172A',
      textSecondary: '#334155',
      textMuted: '#64748B',
      accent: '#0369A1',
      accentHover: '#075985',
      accentSoft: '#F0F9FF',
      accentInk: '#0284C7',
      accentBorder: '#BAE6FD',
    },
  },
  // Additional solid color choices
  {
    id: 'teal',
    nameEn: 'River Teal',
    nameBn: 'গাঢ় টিল',
    swatch: '#0F766E',
    hoverSwatch: '#115E59',
    secondarySwatch: '#14B8A6',
    tokens: {
      bgCanvas: '#F6FBFA',
      bgSurface: '#FFFFFF',
      bgSubtle: '#EAF6F4',
      borderHairline: '#CFE8E4',
      textPrimary: '#133A37',
      textSecondary: '#355E5A',
      textMuted: '#577B77',
      accent: '#0F766E',
      accentHover: '#115E59',
      accentSoft: '#CCFBF1',
      accentInk: '#0F766E',
      accentBorder: '#99F6E4',
    },
  },
  {
    id: 'rose',
    nameEn: 'Crimson Rose',
    nameBn: 'রক্তিম গোলাপ',
    swatch: '#BE123C',
    hoverSwatch: '#9F1239',
    secondarySwatch: '#E11D48',
    tokens: {
      bgCanvas: '#FDF8F9',
      bgSurface: '#FFFFFF',
      bgSubtle: '#FBF0F2',
      borderHairline: '#F2DCE1',
      textPrimary: '#3B121E',
      textSecondary: '#663443',
      textMuted: '#825260',
      accent: '#BE123C',
      accentHover: '#9F1239',
      accentSoft: '#FFE4E6',
      accentInk: '#BE123C',
      accentBorder: '#FECDD3',
    },
  },
  {
    id: 'violet',
    nameEn: 'Plum Violet',
    nameBn: 'বেগুনি ভায়োলেট',
    swatch: '#6D28D9',
    hoverSwatch: '#5B21B6',
    secondarySwatch: '#8B5CF6',
    tokens: {
      bgCanvas: '#FAF9FE',
      bgSurface: '#FFFFFF',
      bgSubtle: '#F2EEFD',
      borderHairline: '#E2DAFA',
      textPrimary: '#241446',
      textSecondary: '#4B3973',
      textMuted: '#6A5A91',
      accent: '#6D28D9',
      accentHover: '#5B21B6',
      accentSoft: '#EDE9FE',
      accentInk: '#6D28D9',
      accentBorder: '#DDD6FE',
    },
  },
  {
    id: 'cobalt',
    nameEn: 'Cobalt Blue',
    nameBn: 'কোবাল্ট নীল',
    swatch: '#1D4ED8',
    hoverSwatch: '#1E40AF',
    secondarySwatch: '#2563EB',
    tokens: {
      bgCanvas: '#F7FAFF',
      bgSurface: '#FFFFFF',
      bgSubtle: '#EDF3FE',
      borderHairline: '#D6E4FC',
      textPrimary: '#11224D',
      textSecondary: '#374B7D',
      textMuted: '#586A99',
      accent: '#1D4ED8',
      accentHover: '#1E40AF',
      accentSoft: '#DBEAFE',
      accentInk: '#1D4ED8',
      accentBorder: '#BFDBFE',
    },
  },
  {
    id: 'terracotta',
    nameEn: 'Warm Terracotta',
    nameBn: 'পোড়ামাটি বাদামি',
    swatch: '#B45309',
    hoverSwatch: '#92400E',
    secondarySwatch: '#D97706',
    tokens: {
      bgCanvas: '#FCF9F5',
      bgSurface: '#FFFFFF',
      bgSubtle: '#F8F0E6',
      borderHairline: '#EDE0CE',
      textPrimary: '#36210C',
      textSecondary: '#61462C',
      textMuted: '#7E6449',
      accent: '#B45309',
      accentHover: '#92400E',
      accentSoft: '#FEF3C7',
      accentInk: '#92400E',
      accentBorder: '#FDE68A',
    },
  },
  {
    id: 'forest',
    nameEn: 'Botanical Pine',
    nameBn: 'অরণ্য সবুজ',
    swatch: '#166534',
    hoverSwatch: '#14532D',
    secondarySwatch: '#15803D',
    tokens: {
      bgCanvas: '#F6FAF7',
      bgSurface: '#FFFFFF',
      bgSubtle: '#EBF4EE',
      borderHairline: '#D4E6DA',
      textPrimary: '#133320',
      textSecondary: '#365943',
      textMuted: '#567862',
      accent: '#166534',
      accentHover: '#14532D',
      accentSoft: '#DCFCE7',
      accentInk: '#166534',
      accentBorder: '#BBF7D0',
    },
  },
];

export const ALL_THEME_IDS: ThemeId[] = [
  ...SOLID_THEME_OPTIONS.map((o) => o.id),
  'custom',
];

export const PRESET_GRADIENT_OPTIONS: GradientOption[] = [
  {
    id: 'none',
    nameEn: 'Solid Accent',
    nameBn: 'একরঙা অ্যাকসেন্ট',
    cssGradient: '',
    previewStops: ['#01602E', '#01602E'],
  },
  {
    id: 'theme-derived',
    nameEn: 'Auto Palette Blend',
    nameBn: 'থিম অনুযায়ী গ্রেডিয়েন্ট',
    cssGradient: '',
    previewStops: ['#01602E', '#078C48'],
    isDerived: true,
  },
  {
    id: 'emerald-mint',
    nameEn: 'Emerald Mint',
    nameBn: 'পান্না ও মিন্ট',
    cssGradient: 'linear-gradient(135deg, #01602E 0%, #059669 52%, #0D9488 100%)',
    previewStops: ['#01602E', '#059669', '#0D9488'],
  },
  {
    id: 'ocean-breeze',
    nameEn: 'Ocean Breeze',
    nameBn: 'সাগর নীল ঢেউ',
    cssGradient: 'linear-gradient(135deg, #075985 0%, #0284C7 52%, #0F766E 100%)',
    previewStops: ['#075985', '#0284C7', '#0F766E'],
  },
  {
    id: 'royal-twilight',
    nameEn: 'Royal Twilight',
    nameBn: 'রয়্যাল গোধূলি',
    cssGradient: 'linear-gradient(135deg, #1E3A8A 0%, #4338CA 52%, #6D28D9 100%)',
    previewStops: ['#1E3A8A', '#4338CA', '#6D28D9'],
  },
  {
    id: 'sunset-copper',
    nameEn: 'Sunset Copper',
    nameBn: 'সোনালি তামা',
    cssGradient: 'linear-gradient(135deg, #9A3412 0%, #C2410C 52%, #B45309 100%)',
    previewStops: ['#9A3412', '#C2410C', '#B45309'],
  },
  {
    id: 'berry-rose',
    nameEn: 'Berry Rose',
    nameBn: 'বেরি ও গোলাপ',
    cssGradient: 'linear-gradient(135deg, #9F1239 0%, #BE123C 52%, #7E22CE 100%)',
    previewStops: ['#9F1239', '#BE123C', '#7E22CE'],
  },
];

export const ALL_GRADIENT_IDS: ThemeGradientId[] = [
  ...PRESET_GRADIENT_OPTIONS.map((g) => g.id),
  'image-extracted',
];

export function isValidThemeId(val: unknown): val is ThemeId {
  return typeof val === 'string' && ALL_THEME_IDS.includes(val as ThemeId);
}

export function isValidThemeGradientId(val: unknown): val is ThemeGradientId {
  return typeof val === 'string' && ALL_GRADIENT_IDS.includes(val as ThemeGradientId);
}

export function getCompanionThemeForGradient(
  gradientId: ThemeGradientId,
  fallbackTheme: ThemeId = 'emerald'
): ThemeId {
  switch (gradientId) {
    case 'emerald-mint':
      return 'emerald';
    case 'ocean-breeze':
      return 'cobalt';
    case 'royal-twilight':
      return 'violet';
    case 'sunset-copper':
      return 'terracotta';
    case 'berry-rose':
      return 'rose';
    case 'image-extracted':
      return 'custom';
    case 'theme-derived':
    case 'none':
    default:
      return fallbackTheme;
  }
}

// --- Color Math Helpers (Pure, WCAG AA Contrast Enforced) ---

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (!/^[0-9A-Fa-f]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
  }
  return { h: h * 360, s, l };
}

export function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const hn = ((h % 360) + 360) % 360 / 360;
  const sn = clamp(s, 0, 1);
  const ln = clamp(l, 0, 1);
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  };
}

export function hslToHex(h: number, s: number, l: number): string {
  const { r, g, b } = hslToRgb(h, s, l);
  return rgbToHex(r, g, b);
}

export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Ensures a color has at least `minContrast` against `#FFFFFF` (for solid buttons/white labels)
 * by lowering lightness while preserving hue & vibrancy.
 */
export function ensureDarkAccentForWhiteText(hex: string, minContrast = 4.6): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#01602E';
  const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
  let curL = clamp(l, 0.14, 0.55);
  const sat = s < 0.08 ? s : clamp(s, 0.35, 0.88);
  let candidate = hslToHex(h, sat, curL);
  while (contrastRatio(candidate, '#FFFFFF') < minContrast && curL > 0.12) {
    curL -= 0.025;
    candidate = hslToHex(h, sat, curL);
  }
  return candidate;
}

export function buildCustomThemeFromSwatches(params: {
  dominantHex: string;
  vibrantHex: string;
  mutedHex: string;
  primarySeedHex?: string;
  name?: string;
}): CustomThemePalette {
  const seed = params.primarySeedHex || params.vibrantHex || params.dominantHex;
  const seedRgb = hexToRgb(seed) || { r: 1, g: 96, b: 46 };
  const seedHsl = rgbToHsl(seedRgb.r, seedRgb.g, seedRgb.b);

  const accentHex = ensureDarkAccentForWhiteText(seed, 4.7);
  const accentRgb = hexToRgb(accentHex) || seedRgb;
  const accentHsl = rgbToHsl(accentRgb.r, accentRgb.g, accentRgb.b);

  const accentHoverHex = hslToHex(accentHsl.h, accentHsl.s, clamp(accentHsl.l - 0.06, 0.08, 0.4));
  const accentInkHex = ensureDarkAccentForWhiteText(seed, 4.8);

  const softSat = seedHsl.s < 0.08 ? 0.06 : clamp(seedHsl.s * 0.65, 0.25, 0.72);
  const accentSoftHex = hslToHex(seedHsl.h, softSat, 0.93);
  const accentBorderHex = hslToHex(seedHsl.h, softSat, 0.81);

  // Derive subtle canvas/border/typography tints from the selected primary accent hue
  // so re-picking any swatch produces a harmonious, high-contrast surface without muddy clashes.
  const surfaceSat = seedHsl.s < 0.06 ? 0.03 : clamp(seedHsl.s * 0.24, 0.05, 0.16);
  const canvasHex = hslToHex(seedHsl.h, surfaceSat, 0.978);
  const subtleHex = hslToHex(seedHsl.h, clamp(surfaceSat * 1.15, 0.05, 0.2), 0.942);
  const borderHex = hslToHex(seedHsl.h, clamp(surfaceSat * 1.25, 0.07, 0.22), 0.868);

  const textSat = seedHsl.s < 0.06 ? 0.05 : clamp(seedHsl.s * 0.34, 0.08, 0.24);
  const textPrimaryHex = hslToHex(seedHsl.h, textSat, 0.14);
  const textSecondaryHex = hslToHex(seedHsl.h, textSat, 0.31);
  let textMutedHex = hslToHex(seedHsl.h, textSat * 0.85, 0.42);
  if (contrastRatio(textMutedHex, '#FFFFFF') < 4.5) {
    textMutedHex = hslToHex(seedHsl.h, textSat * 0.85, 0.38);
  }

  return {
    ...(params.name ? { name: params.name.slice(0, 80) } : {}),
    dominantHex: params.dominantHex,
    vibrantHex: params.vibrantHex,
    mutedHex: params.mutedHex,
    accentHex,
    accentHoverHex,
    accentSoftHex,
    accentInkHex,
    accentBorderHex,
    canvasHex,
    subtleHex,
    borderHex,
    textPrimaryHex,
    textSecondaryHex,
    textMutedHex,
  };
}

/**
 * Extracts dominant, vibrant, and muted swatches from raw RGBA pixel bytes
 * and synthesizes a WCAG-compliant full app theme palette.
 */
export function extractThemeFromRgbaPixels(
  rgba: Uint8ClampedArray | number[],
  imageName?: string
): CustomThemePalette {
  interface Bucket {
    count: number;
    rSum: number;
    gSum: number;
    bSum: number;
    satWeighted: number;
  }

  const buckets = new Map<number, Bucket>();
  const len = rgba.length;
  const stride = len > 40000 ? 8 : 4; // downsample fast on large buffers while remaining exact on small fixtures

  for (let i = 0; i + 3 < len; i += stride) {
    const a = rgba[i + 3];
    if (a < 128) continue;
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];

    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    // Skip near-pure white backgrounds & near-pure black outlines unless image is tiny/monochrome
    if (lum > 0.96 || lum < 0.04) continue;

    const { s } = rgbToHsl(r, g, b);
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      existing.satWeighted += s;
    } else {
      buckets.set(key, { count: 1, rSum: r, gSum: g, bSum: b, satWeighted: s });
    }
  }

  // Fallback pass including extreme lights/darks if image was almost all white/black
  if (buckets.size === 0) {
    for (let i = 0; i + 3 < len; i += 4) {
      if (rgba[i + 3] < 64) continue;
      const r = rgba[i];
      const g = rgba[i + 1];
      const b = rgba[i + 2];
      const { s } = rgbToHsl(r, g, b);
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const existing = buckets.get(key);
      if (existing) {
        existing.count += 1;
        existing.rSum += r;
        existing.gSum += g;
        existing.bSum += b;
        existing.satWeighted += s;
      } else {
        buckets.set(key, { count: 1, rSum: r, gSum: g, bSum: b, satWeighted: s });
      }
    }
  }

  const list = Array.from(buckets.values()).map((b) => {
    const avgR = b.rSum / b.count;
    const avgG = b.gSum / b.count;
    const avgB = b.bSum / b.count;
    const hsl = rgbToHsl(avgR, avgG, avgB);
    return {
      count: b.count,
      hex: rgbToHex(avgR, avgG, avgB),
      hsl,
      avgSat: b.satWeighted / b.count,
    };
  });

  if (list.length === 0) {
    return buildCustomThemeFromSwatches({
      dominantHex: '#01602E',
      vibrantHex: '#059669',
      mutedHex: '#4E6E5D',
      name: imageName,
    });
  }

  // Dominant: weighted balance of pixel population and non-gray presence
  const byDominant = [...list].sort((a, b) => {
    const scoreA = a.count * (0.45 + a.avgSat * 1.4);
    const scoreB = b.count * (0.45 + b.avgSat * 1.4);
    return scoreB - scoreA;
  });
  const dominant = byDominant[0];

  // Vibrant: richest saturation with meaningful presence
  const totalPixels = list.reduce((sum, x) => sum + x.count, 0);
  const byVibrant = [...list].sort((a, b) => {
    const presenceA = Math.min(1, a.count / Math.max(1, totalPixels * 0.03));
    const presenceB = Math.min(1, b.count / Math.max(1, totalPixels * 0.03));
    const midLightBonusA = 1 - Math.abs(a.hsl.l - 0.45);
    const midLightBonusB = 1 - Math.abs(b.hsl.l - 0.45);
    const scoreA = a.avgSat * 2.2 * presenceA + midLightBonusA * 0.4;
    const scoreB = b.avgSat * 2.2 * presenceB + midLightBonusB * 0.4;
    return scoreB - scoreA;
  });
  const vibrant = byVibrant[0] || dominant;

  // Muted: calm supporting tone distinct from vibrant if available
  const byMuted = [...list].sort((a, b) => {
    const scoreA = a.count * (1.2 - Math.abs(a.avgSat - 0.25));
    const scoreB = b.count * (1.2 - Math.abs(b.avgSat - 0.25));
    return scoreB - scoreA;
  });
  const muted =
    byMuted.find((x) => x.hex !== vibrant.hex) || byMuted[0] || dominant;

  return buildCustomThemeFromSwatches({
    dominantHex: dominant.hex,
    vibrantHex: vibrant.hex,
    mutedHex: muted.hex,
    primarySeedHex: vibrant.avgSat >= 0.22 ? vibrant.hex : dominant.hex,
    name: imageName,
  });
}

export function resolveGradientCss(
  theme: ThemeId,
  gradientId?: ThemeGradientId,
  customTheme?: CustomThemePalette
): string | null {
  if (!gradientId || gradientId === 'none') return null;

  if (gradientId === 'image-extracted' || (theme === 'custom' && gradientId === 'theme-derived')) {
    if (customTheme) {
      const stop1 = ensureDarkAccentForWhiteText(customTheme.accentHex, 4.7);
      const stop2 = ensureDarkAccentForWhiteText(customTheme.vibrantHex, 4.5);
      const stop3 = ensureDarkAccentForWhiteText(customTheme.dominantHex, 4.6);
      return `linear-gradient(135deg, ${stop1} 0%, ${stop2} 55%, ${stop3} 100%)`;
    }
  }

  if (gradientId === 'theme-derived') {
    const opt = SOLID_THEME_OPTIONS.find((o) => o.id === theme) || SOLID_THEME_OPTIONS[0];
    const stop2 = ensureDarkAccentForWhiteText(opt.secondarySwatch, 4.5);
    return `linear-gradient(135deg, ${opt.tokens.accent} 0%, ${stop2} 100%)`;
  }

  const preset = PRESET_GRADIENT_OPTIONS.find((g) => g.id === gradientId);
  return preset?.cssGradient || null;
}

export interface PdfThemePalette {
  themeId: ThemeId;
  accent: string;
  accentHover: string;
  accentInk: string;
  accentSoft: string;
  accentBorder: string;
  subtleBg: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  headerGradient: string | null;
}

/**
 * Resolves consistent hex colors and optional linear-gradient CSS for white-paper
 * PDF previews and exports (Invoices & Reports) matching the active app theme.
 */
export function resolvePdfThemePalette(profile?: {
  theme?: ThemeId;
  themeMode?: 'solid' | 'gradient' | 'none';
  themeGradient?: ThemeGradientId;
  customTheme?: CustomThemePalette;
}): PdfThemePalette {
  const themeId: ThemeId =
    profile?.theme && isValidThemeId(profile.theme) ? profile.theme : 'emerald';
  const useGradient =
    profile?.themeMode !== 'solid' &&
    profile?.themeMode !== 'none' &&
    Boolean(profile?.themeGradient && profile.themeGradient !== 'none');
  const headerGradient = useGradient
    ? resolveGradientCss(themeId, profile?.themeGradient, profile?.customTheme)
    : null;

  if (themeId === 'custom' && profile?.customTheme) {
    const c = profile.customTheme;
    return {
      themeId: 'custom',
      accent: c.accentHex,
      accentHover: c.accentHoverHex,
      accentInk: c.accentInkHex,
      accentSoft: c.accentSoftHex,
      accentBorder: c.accentBorderHex,
      subtleBg: c.subtleHex,
      border: c.borderHex,
      textPrimary: c.textPrimaryHex,
      textSecondary: c.textSecondaryHex,
      headerGradient,
    };
  }

  const preset =
    SOLID_THEME_OPTIONS.find((o) => o.id === themeId) || SOLID_THEME_OPTIONS[0];
  return {
    themeId: preset.id,
    accent: preset.tokens.accent,
    accentHover: preset.tokens.accentHover,
    accentInk: preset.tokens.accentInk,
    accentSoft: preset.tokens.accentSoft,
    accentBorder: preset.tokens.accentBorder,
    subtleBg: preset.tokens.bgSubtle,
    border: preset.tokens.borderHairline,
    textPrimary: preset.tokens.textPrimary,
    textSecondary: preset.tokens.textSecondary,
    headerGradient,
  };
}

/**
 * Applies solid, custom image-extracted, and gradient CSS variables cleanly to `<html>`.
 */
export function applyThemeToDocument(
  theme: ThemeId,
  customTheme?: CustomThemePalette,
  gradientId?: ThemeGradientId
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);

  const customVars = [
    '--bg-canvas',
    '--bg-surface',
    '--bg-subtle',
    '--border-hairline',
    '--text-primary',
    '--text-secondary',
    '--text-muted',
    '--accent',
    '--accent-hover',
    '--accent-soft',
    '--accent-ink',
    '--accent-border',
    '--accent-gradient',
  ];

  if (theme === 'custom' && customTheme) {
    root.style.setProperty('--bg-canvas', customTheme.canvasHex);
    root.style.setProperty('--bg-surface', '#FFFFFF');
    root.style.setProperty('--bg-subtle', customTheme.subtleHex);
    root.style.setProperty('--border-hairline', customTheme.borderHex);
    root.style.setProperty('--text-primary', customTheme.textPrimaryHex);
    root.style.setProperty('--text-secondary', customTheme.textSecondaryHex);
    root.style.setProperty('--text-muted', customTheme.textMutedHex);
    root.style.setProperty('--accent', customTheme.accentHex);
    root.style.setProperty('--accent-hover', customTheme.accentHoverHex);
    root.style.setProperty('--accent-soft', customTheme.accentSoftHex);
    root.style.setProperty('--accent-ink', customTheme.accentInkHex);
    root.style.setProperty('--accent-border', customTheme.accentBorderHex);
  } else {
    for (const v of customVars) {
      if (v !== '--accent-gradient') root.style.removeProperty(v);
    }
  }

  const grad = resolveGradientCss(theme, gradientId, customTheme);
  if (grad) {
    root.setAttribute('data-theme-gradient', gradientId || 'theme-derived');
    root.style.setProperty('--accent-gradient', grad);
  } else {
    root.removeAttribute('data-theme-gradient');
    root.style.removeProperty('--accent-gradient');
  }
}

/**
 * Browser-only helper: decodes any valid image file (`image/*`) via an offscreen canvas
 * and returns the extracted WCAG-compliant theme palette without retaining large raw image data.
 */
export async function extractThemeFromImageFile(file: File): Promise<CustomThemePalette> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('Image theme extraction requires a browser environment.');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image for theme extraction.'));
      el.src = objectUrl;
    });

    const size = 96;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    const cleanName = file.name ? file.name.replace(/\.[^.]+$/, '').slice(0, 60) : 'Custom Image';
    return extractThemeFromRgbaPixels(data, cleanName);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
