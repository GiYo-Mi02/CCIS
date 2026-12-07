import type { Season } from './seasons';
import { HangingParol } from './art/Parol';
import SantaSleigh from './art/SantaSleigh';
import Snowman from './art/Snowman';
import { BlossomBranch, LeafPile, SnowDrift, SummerSun } from './art/SeasonAccents';

/**
 * The home hero's seasonal moment, drawn behind the words and photographs. In winter: a snow
 * drift with a snowman in headphones, a hanging parol, and Santa's sleigh (pulled by a robot
 * reindeer) crossing the sky now and then. Other seasons get one quiet accent each.
 * Moving parts only play when `animate` is true (not reduced motion, not turned off).
 */
export default function HeroSeasonal({ season, animate }: { season: Season; animate: boolean }) {
  return (
    <div aria-hidden="true" data-seasonal-hero={season} className="pointer-events-none absolute inset-0 select-none">
      {season === 'winter' && (
        <>
          {animate && (
            // Flies just below the navbar garland, so the two never tangle.
            <div className="animate-sleigh absolute left-0 top-12 w-40 sm:top-14 sm:w-52">
              <SantaSleigh twinkle className="animate-bob h-auto w-full" />
            </div>
          )}
          <HangingParol color="#FFBC00" twinkle={animate} className="absolute right-[15%] top-0 hidden h-28 w-auto lg:block" />
          <SnowDrift className="absolute inset-x-0 bottom-0 h-6 w-full sm:h-8" />
          <Snowman className="absolute bottom-2 right-4 hidden h-24 w-auto sm:block xl:left-1/2 xl:right-auto xl:h-28 xl:-translate-x-1/2" />
        </>
      )}
      {season === 'spring' && (
        <BlossomBranch sway={animate} className="absolute right-0 top-0 hidden w-44 md:block lg:w-56" />
      )}
      {season === 'summer' && (
        <SummerSun spin={animate} className="absolute right-[12%] top-[4%] hidden w-20 md:block lg:w-24" />
      )}
      {season === 'fall' && <LeafPile className="absolute inset-x-0 bottom-0 h-6 w-full sm:h-8" />}
    </div>
  );
}
