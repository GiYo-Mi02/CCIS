import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { DEFAULT_SEASON_SETTING, normalizeSeasonSetting, resolveSeason, type Season, type SeasonSetting } from './seasons';

/**
 * The site season, read from public.site_season_settings once per visit.
 *
 * The page draws straight away from the last answer kept in localStorage (or 'auto'), then asks
 * the table in the background. If the table cannot answer (for example before the migration is
 * applied) the site keeps 'auto', so the calendar still decides.
 */

const STORAGE_KEY = 'ccis:season:v1';
/** A visitor who turned the moving effects off. */
const EFFECTS_OFF_KEY = 'ccis:season-effects:off';

function readStored(): SeasonSetting | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeSeasonSetting(raw) : null;
  } catch {
    return null;
  }
}

function store(setting: SeasonSetting) {
  try {
    window.localStorage.setItem(STORAGE_KEY, setting);
  } catch {
    // Private mode or a full quota: the season still shows, it is just not kept.
  }
}

let cached: SeasonSetting | null = null;
let fresh = false;
let inFlight: Promise<SeasonSetting> | null = null;
const listeners = new Set<(setting: SeasonSetting) => void>();

const publish = (setting: SeasonSetting) => {
  cached = setting;
  for (const listener of listeners) listener(setting);
};

/** What to draw right now, without waiting: the last answer, the stored one, or 'auto'. */
export function currentSeasonSetting(): SeasonSetting {
  if (cached) return cached;
  cached = (typeof window !== 'undefined' && readStored()) || DEFAULT_SEASON_SETTING;
  return cached;
}

/** Asks the table once per visit; concurrent callers share the one request. */
export function loadSeasonSetting(): Promise<SeasonSetting> {
  if (fresh && cached) return Promise.resolve(cached);
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const { data, error } = await supabase
        .from('site_season_settings')
        .select('season')
        .eq('id', 1)
        .maybeSingle();
      if (error || !data) return currentSeasonSetting();
      const setting = normalizeSeasonSetting((data as { season: unknown }).season);
      fresh = true;
      store(setting);
      publish(setting);
      return setting;
    } catch {
      return currentSeasonSetting();
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** Called by the admin console after a save, so the public site shows it without a reload. */
export function setSeasonSettingCache(setting: SeasonSetting) {
  fresh = true;
  store(setting);
  publish(setting);
}

export function useSeasonSetting(): SeasonSetting {
  const [setting, setSetting] = useState<SeasonSetting>(currentSeasonSetting);

  useEffect(() => {
    listeners.add(setSetting);
    void loadSeasonSetting();
    return () => {
      listeners.delete(setSetting);
    };
  }, []);

  return setting;
}

// --- The visitor's own switch for the moving effects ---------------------------------------

function readEffectsOff(): boolean {
  try {
    return window.localStorage.getItem(EFFECTS_OFF_KEY) === '1';
  } catch {
    return false;
  }
}

let effectsOff: boolean | null = null;
const effectsListeners = new Set<(off: boolean) => void>();

/** Marks <html> so CSS can rest other decorative motion too (the floating icons, index.css). */
function markEffectsOff(off: boolean) {
  if (typeof document !== 'undefined') document.documentElement.toggleAttribute('data-effects-off', off);
}

const currentEffectsOff = (): boolean => {
  if (effectsOff === null) {
    effectsOff = typeof window !== 'undefined' && readEffectsOff();
    markEffectsOff(effectsOff);
  }
  return effectsOff;
};

function setEffectsOff(off: boolean) {
  effectsOff = off;
  markEffectsOff(off);
  try {
    if (off) window.localStorage.setItem(EFFECTS_OFF_KEY, '1');
    else window.localStorage.removeItem(EFFECTS_OFF_KEY);
  } catch {
    // Not kept, but still applied for this visit.
  }
  for (const listener of effectsListeners) listener(off);
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(REDUCED_MOTION_QUERY).matches
      : false,
  );

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(REDUCED_MOTION_QUERY);
    const onChange = () => setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

export interface ActiveSeason {
  /** The season to dress up for, or null when decorations are off. */
  season: Season | null;
  /** True when moving effects (falling particles, the flying sleigh, twinkles) may play. */
  animate: boolean;
  /** The visitor turned the moving effects off. */
  effectsOff: boolean;
  /** The visitor's system asks for reduced motion. */
  reducedMotion: boolean;
  toggleEffects: () => void;
}

/**
 * The season and whether it may move. Still decorations (the garland, the snowman) stay when the
 * visitor turns effects off or asks for reduced motion; only the motion stops.
 */
export function useActiveSeason(): ActiveSeason {
  const setting = useSeasonSetting();
  const reducedMotion = usePrefersReducedMotion();
  const [off, setOff] = useState<boolean>(currentEffectsOff);

  useEffect(() => {
    effectsListeners.add(setOff);
    return () => {
      effectsListeners.delete(setOff);
    };
  }, []);

  const toggleEffects = useCallback(() => setEffectsOff(!currentEffectsOff()), []);
  const season = resolveSeason(setting);

  return {
    season,
    animate: Boolean(season) && !off && !reducedMotion,
    effectsOff: off,
    reducedMotion,
    toggleEffects,
  };
}
