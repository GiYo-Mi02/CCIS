import { lazy, Suspense } from 'react';
import { useActiveSeason } from './seasonStore';

/**
 * The places the public site shows its seasonal decorations. Each slot is tiny and lives in the
 * main bundle; the drawings themselves load lazily, and only when a season is on. The admin
 * console never mounts these, so it stays undecorated.
 */

const ParticleField = lazy(() => import('./ParticleField'));
const Garland = lazy(() => import('./Garland'));
const HeroSeasonal = lazy(() => import('./HeroSeasonal'));

/** Falling snow, petals, glints or leaves over every public page (moving effects only). */
export function SeasonalOverlay() {
  const { season, animate } = useActiveSeason();
  if (!season || !animate) return null;
  return (
    <Suspense fallback={null}>
      <ParticleField season={season} />
    </Suspense>
  );
}

/** The garland hung under the navigation bar. Its parent must be positioned. */
export function SeasonalGarland() {
  const { season, animate } = useActiveSeason();
  if (!season) return null;
  return (
    <Suspense fallback={null}>
      <Garland season={season} animate={animate} />
    </Suspense>
  );
}

/** The home hero's seasonal moment. Its parent must be positioned. */
export function SeasonalHeroDecor() {
  const { season, animate } = useActiveSeason();
  if (!season) return null;
  return (
    <Suspense fallback={null}>
      <HeroSeasonal season={season} animate={animate} />
    </Suspense>
  );
}

/** A short greeting above the home headline, in Christmas season only. */
export function SeasonalGreeting({ className = '' }: { className?: string }) {
  const { season } = useActiveSeason();
  if (season !== 'winter') return null;
  return (
    <p
      className={`inline-flex items-center gap-2 rounded-full bg-sun-soft px-3.5 py-1.5 text-xs font-semibold text-forest sm:text-[0.8125rem] ${className}`}
      lang="fil"
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#C8102E]" />
      Maligayang Pasko at Manigong Bagong Taon!
    </p>
  );
}
