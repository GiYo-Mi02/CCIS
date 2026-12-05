export interface ThemeSettings {
  primaryGreen: string;
  accentGold: string;
  bgCream: string;
}

// Canonical brand colours from documentation/BRANDING.md.
export const DEFAULT_THEME: ThemeSettings = {
  primaryGreen: '#123524',
  accentGold: '#FFBC00',
  bgCream: '#FAF7EA',
};

// Older databases (and the stored 'Default CCIS SC' preset) still carry the retired shades.
// They are the same identity, so they resolve to the canonical colours instead of a second green/gold.
const RETIRED_BRAND_SHADES: Record<string, string> = {
  '#1a3c2e': DEFAULT_THEME.primaryGreen.toLowerCase(),
  '#f5b400': DEFAULT_THEME.accentGold.toLowerCase(),
};

export const normalizeBrandColor = (hex: string): string =>
  RETIRED_BRAND_SHADES[hex.trim().toLowerCase()] ?? hex;

const THEME_PRESETS: { name: string; colors: ThemeSettings }[] = [
  {
    name: 'Default CCIS SC',
    colors: DEFAULT_THEME,
  },
  {
    name: 'Cyber Tiger Tech',
    colors: {
      primaryGreen: '#0F172A',
      accentGold: '#38BDF8',
      bgCream: '#F8FAFC',
    },
  },
  {
    name: 'Sportsfest Tiger Blood',
    colors: {
      primaryGreen: '#7F1D1D',
      accentGold: '#F5B400',
      bgCream: '#FFFBEB',
    },
  },
  {
    name: 'CCIS Innovate Hackathon',
    colors: {
      primaryGreen: '#3B0764',
      accentGold: '#22C55E',
      bgCream: '#F5F3FF',
    },
  },
  {
    name: 'Retro Terminal',
    colors: {
      primaryGreen: '#090D16',
      accentGold: '#39FF14',
      bgCream: '#121824',
    },
  },
];

export const hexToRgb = (hex: string): string => {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}`
    : '';
};

export const lightenColor = (color: string, percent: number): string => {
  const num = parseInt(color.replace('#', ''), 16);
  const amt = Math.round(2.55 * percent);
  const R = (num >> 16) + amt;
  const G = ((num >> 8) & 0x00ff) + amt;
  const B = (num & 0x0000ff) + amt;
  return (
    '#' +
    (
      0x1000000 +
      (R < 255 ? (R < 0 ? 0 : R) : 255) * 0x10000 +
      (G < 255 ? (G < 0 ? 0 : G) : 255) * 0x100 +
      (B < 255 ? (B < 0 ? 0 : B) : 255)
    )
      .toString(16)
      .slice(1)
  );
};

export const applyTheme = (theme: ThemeSettings) => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const primaryGreen = normalizeBrandColor(theme.primaryGreen);
  const accentGold = normalizeBrandColor(theme.accentGold);

  root.style.setProperty('--color-primary-green', primaryGreen);
  root.style.setProperty('--color-primary-green-rgb', hexToRgb(primaryGreen));

  root.style.setProperty('--color-accent-gold', accentGold);
  root.style.setProperty('--color-accent-gold-rgb', hexToRgb(accentGold));

  const hoverGold = lightenColor(accentGold, 10);
  root.style.setProperty('--color-accent-gold-hover', hoverGold);

  root.style.setProperty('--color-bg-cream', theme.bgCream);
  root.style.setProperty('--color-bg-cream-rgb', hexToRgb(theme.bgCream));
};
