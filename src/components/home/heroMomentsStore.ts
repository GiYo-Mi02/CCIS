import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import type { HomeHeroMoment } from '../../types/database';

/**
 * The four event photographs on the home hero and the story of each moment.
 *
 * Content staff edit them in the admin console (Home Hero Moments); the rows live in
 * public.home_hero_moments. The page shows the built-in moments below until the table answers,
 * and keeps showing them if it cannot (for example before the migration is applied). The last
 * answer is kept in localStorage, so a returning visitor sees the edited moments straight away;
 * the table is still asked once per visit, in the background.
 */

export const HERO_MOMENT_COLUMNS =
  'slot, id, title, event_name, taken_on, location, description, photo_credit, image_url, image_thumb_url, image_alt, updated_at';

const STORAGE_KEY = 'ccis:hero-moments:v1';

/** The photographs the site ships with: the same text as the migration's seed rows. */
export const DEFAULT_HERO_MOMENTS: readonly HomeHeroMoment[] = [
  {
    slot: 1,
    id: 'default-1',
    title: 'InfoTechnOlympics 2026: The Tech Odyssey',
    event_name: 'InfoTechnOlympics 2026',
    taken_on: null,
    location: null,
    description: 'Competitors and faculty gather in the computer laboratory during InfoTechnOlympics 2026: The Tech Odyssey.',
    photo_credit: 'Misael Christian Gaddi',
    image_url: '/images/moments/moment-1.3b8010f5.webp',
    image_thumb_url: '/images/home/moment-1-sm.eacb84b6.webp',
    image_alt: 'Students and two faculty members posing in a computer laboratory during InfoTechnOlympics 2026',
    updated_at: '2026-12-05T00:00:00Z',
  },
  {
    slot: 2,
    id: 'default-2',
    title: 'Linux Administration category awardees',
    event_name: 'InfoTechnOlympics 2026',
    taken_on: null,
    location: null,
    description: 'Linux Administration competitors hold up their certificates beside the category judges on the InfoTechnOlympics 2026 stage.',
    photo_credit: 'Steven Brylle Mendoza',
    image_url: '/images/moments/moment-2.a5288252.webp',
    image_thumb_url: '/images/home/moment-2-sm.e36d4752.webp',
    image_alt: 'Students holding certificates on a stage under a Linux Administration category judges screen',
    updated_at: '2026-12-05T00:00:00Z',
  },
  {
    slot: 3,
    id: 'default-3',
    title: 'UMak C.A.R.E.S',
    event_name: 'UMak C.A.R.E.S',
    taken_on: null,
    location: null,
    description: 'Students fill the auditorium for UMak C.A.R.E.S, the Campus Awareness Response Educational Service.',
    photo_credit: null,
    image_url: '/images/moments/moment-3.3cc7a6a8.webp',
    image_thumb_url: '/images/home/moment-3-sm.042cf989.webp',
    image_alt: 'A full auditorium of students in university uniforms seated for UMak C.A.R.E.S',
    updated_at: '2026-12-05T00:00:00Z',
  },
  {
    slot: 4,
    id: 'default-4',
    title: 'UMak C.A.R.E.S group photo',
    event_name: 'UMak C.A.R.E.S',
    taken_on: null,
    location: null,
    description: 'Students and speakers gather for a group photo at UMak C.A.R.E.S.',
    photo_credit: null,
    image_url: '/images/moments/moment-4.28f48c56.webp',
    image_thumb_url: '/images/home/moment-4-sm.9836f6a9.webp',
    image_alt: 'Hundreds of students and three speakers posing for a group photo in an auditorium',
    updated_at: '2026-12-05T00:00:00Z',
  },
];

const isMoment = (value: unknown): value is HomeHeroMoment => {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.slot === 'number'
    && row.slot >= 1 && row.slot <= 4
    && typeof row.title === 'string'
    && typeof row.event_name === 'string'
    && typeof row.image_url === 'string'
    && typeof row.image_thumb_url === 'string'
    && typeof row.image_alt === 'string';
};

/** Always four moments in slot order: a slot the answer lacks keeps its built-in photograph. */
export function normalizeHeroMoments(rows: readonly unknown[] | null | undefined): HomeHeroMoment[] {
  const bySlot = new Map<number, HomeHeroMoment>();
  for (const row of rows ?? []) {
    if (isMoment(row)) bySlot.set(row.slot, { ...row, description: row.description ?? '' });
  }
  return DEFAULT_HERO_MOMENTS.map(fallback => bySlot.get(fallback.slot) ?? fallback);
}

function readStored(): HomeHeroMoment[] | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeHeroMoments(parsed) : null;
  } catch {
    return null;
  }
}

function store(rows: HomeHeroMoment[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
  } catch {
    // Private mode or a full quota: the moments still show, they are just not kept.
  }
}

let cached: HomeHeroMoment[] | null = null;
let fresh = false;
let inFlight: Promise<HomeHeroMoment[]> | null = null;
const listeners = new Set<(rows: HomeHeroMoment[]) => void>();

const publish = (rows: HomeHeroMoment[]) => {
  cached = rows;
  for (const listener of listeners) listener(rows);
};

/** What to draw right now, without waiting: the last answer, the stored one, or the built-in set. */
export function currentHeroMoments(): HomeHeroMoment[] {
  if (cached) return cached;
  cached = (typeof window !== 'undefined' && readStored()) || [...DEFAULT_HERO_MOMENTS];
  return cached;
}

/** Asks the table once per visit; concurrent callers share the one request. */
export function loadHeroMoments(): Promise<HomeHeroMoment[]> {
  if (fresh && cached) return Promise.resolve(cached);
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const { data, error } = await supabase
        .from('home_hero_moments')
        .select(HERO_MOMENT_COLUMNS)
        .order('slot', { ascending: true })
        .limit(4);
      if (error || !data) return currentHeroMoments();
      const rows = normalizeHeroMoments(data);
      fresh = true;
      store(rows);
      publish(rows);
      return rows;
    } catch {
      return currentHeroMoments();
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** Called by the admin console after a save, so the home page shows the edit without a reload. */
export function setHeroMoments(rows: readonly HomeHeroMoment[]) {
  const normalized = normalizeHeroMoments(rows);
  fresh = true;
  store(normalized);
  publish(normalized);
}

export function useHeroMoments(): HomeHeroMoment[] {
  const [moments, setMoments] = useState<HomeHeroMoment[]>(currentHeroMoments);

  useEffect(() => {
    listeners.add(setMoments);
    void loadHeroMoments();
    return () => {
      listeners.delete(setMoments);
    };
  }, []);

  return moments;
}

/** "November 20, 2026" from an ISO date, read as a calendar date (no time-zone shift). */
export function formatMomentDate(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' });
}
