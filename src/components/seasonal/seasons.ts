/**
 * Seasonal decorations: which season the public site dresses up for.
 *
 * The DevCom Head picks a setting in the admin console (Settings > Seasonal Theme); the row lives
 * in public.site_season_settings. 'auto' follows the calendar in Manila, 'off' shows nothing.
 * Everything here is pure, so it can be tested without a browser.
 */

export const SEASONS = ['winter', 'spring', 'summer', 'fall'] as const;
export type Season = typeof SEASONS[number];

export const SEASON_SETTINGS = ['off', 'auto', ...SEASONS] as const;
export type SeasonSetting = typeof SEASON_SETTINGS[number];

export const DEFAULT_SEASON_SETTING: SeasonSetting = 'auto';

export const isSeasonSetting = (value: unknown): value is SeasonSetting =>
  typeof value === 'string' && (SEASON_SETTINGS as readonly string[]).includes(value);

/** A stored or fetched value as a setting; anything unknown falls back to 'auto'. */
export const normalizeSeasonSetting = (value: unknown): SeasonSetting =>
  isSeasonSetting(value) ? value : DEFAULT_SEASON_SETTING;

/** Manila keeps UTC+8 all year (no daylight saving), so a fixed offset is exact. */
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;

/** The month (1-12) and day of the month in Manila at the given instant. */
export function manilaMonthDay(now: Date): { month: number; day: number } {
  const manila = new Date(now.getTime() + MANILA_OFFSET_MS);
  return { month: manila.getUTCMonth() + 1, day: manila.getUTCDate() };
}

/**
 * The season 'auto' shows on a given date, Philippine style:
 * - Winter (Christmas): September 1 to January 6. The "ber" months up to Three Kings.
 * - Spring: January 7 to the end of February.
 * - Summer: March to May (tag-init).
 * - Fall: June to August.
 */
export function seasonForDate(now: Date): Season {
  const { month, day } = manilaMonthDay(now);
  if (month >= 9 || (month === 1 && day <= 6)) return 'winter';
  if (month <= 2) return 'spring';
  if (month <= 5) return 'summer';
  return 'fall';
}

/** The season to draw, or null when decorations are off. */
export function resolveSeason(setting: SeasonSetting, now: Date = new Date()): Season | null {
  if (setting === 'off') return null;
  if (setting === 'auto') return seasonForDate(now);
  return setting;
}

export interface SeasonMeta {
  label: string;
  /** A short description for the admin picker. */
  blurb: string;
}

export const SEASON_SETTING_META: Record<SeasonSetting, SeasonMeta> = {
  off: { label: 'Off', blurb: 'No seasonal decorations.' },
  auto: { label: 'Auto', blurb: 'Follows the calendar: Christmas from September to January 6.' },
  winter: { label: 'Winter / Christmas', blurb: 'Snowfall with code glyphs, parol garland, Santa and a snowman.' },
  spring: { label: 'Spring', blurb: 'Drifting petals and a blossom garland.' },
  summer: { label: 'Summer', blurb: 'Sun glints and fiesta banderitas.' },
  fall: { label: 'Fall', blurb: 'Tumbling leaves and a leaf garland.' },
};
