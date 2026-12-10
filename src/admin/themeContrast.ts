/** Mixes two colors the way the site's CSS does: share of `a`, the rest `b`. */
export function mix(a: string, b: string, share: number): string {
  const channel = (index: number) => Math.round(parseInt(a.slice(index, index + 2), 16) * share + parseInt(b.slice(index, index + 2), 16) * (1 - share));
  return `#${[1, 3, 5].map(index => channel(index).toString(16).padStart(2, '0')).join('')}`;
}

function luminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map(index => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** WCAG contrast between two #rrggbb colors, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

export const isHex = (value: string): boolean => /^#[0-9a-f]{6}$/i.test(value);

/** What would be hard to read with these three colors. Mirrors the tokens in src/index.css. */
export function themeProblems({ primary, accent, canvas }: { primary: string; accent: string; canvas: string }): string[] {
  const ink = mix(primary, '#000000', 0.4);
  return [
    contrast(ink, canvas) < 4.5 ? 'Text on the page background is hard to read. Use a lighter background.' : '',
    contrast('#ffffff', primary) < 4.5 ? 'White text on the main color is hard to read. Use a darker main color.' : '',
    contrast(mix(primary, '#000000', 0.7), accent) < 4.5 ? 'Text on the highlight color is hard to read. Use a brighter highlight.' : '',
  ].filter(Boolean);
}
