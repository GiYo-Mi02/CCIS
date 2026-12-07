import { Flower2, Leaf, Snowflake, Sun, type LucideIcon } from 'lucide-react';
import type { Season } from './seasons';
import { useActiveSeason } from './seasonStore';

const ICONS: Record<Season, LucideIcon> = {
  winter: Snowflake,
  spring: Flower2,
  summer: Sun,
  fall: Leaf,
};

/**
 * The visitor's switch for the moving seasonal effects (falling particles, the flying sleigh,
 * twinkling lights). Remembered in this browser. Hidden when no season is on, and when the
 * system already asks for reduced motion (the effects are off then anyway).
 *
 * `icon` is the round button in the navigation bar; `row` is the labelled line in the phone menu.
 */
export default function SeasonEffectsToggle({ className = '', variant = 'icon' }: { className?: string; variant?: 'icon' | 'row' }) {
  const { season, effectsOff, reducedMotion, toggleEffects } = useActiveSeason();
  if (!season || reducedMotion) return null;
  const Icon = ICONS[season];
  const action = effectsOff ? 'Turn on seasonal effects' : 'Turn off seasonal effects';

  if (variant === 'row') {
    return (
      <button
        type="button"
        onClick={toggleEffects}
        aria-pressed={!effectsOff}
        className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left text-base font-semibold transition-colors motion-reduce:transition-none ${className}`}
      >
        <span className="flex items-center gap-2.5">
          <Icon size={18} strokeWidth={2} /> Seasonal effects
        </span>
        <span className="text-sm font-medium opacity-75">{effectsOff ? 'Off' : 'On'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleEffects}
      aria-pressed={!effectsOff}
      aria-label="Seasonal effects"
      title={action}
      id="nav-season-effects-toggle"
      className={`relative h-11 w-11 items-center justify-center rounded-full transition-colors motion-reduce:transition-none ${className}`}
    >
      <Icon size={19} strokeWidth={2} className={effectsOff ? 'opacity-45' : undefined} />
      {effectsOff && (
        <span aria-hidden="true" className="absolute h-0.5 w-6 rotate-45 rounded-full bg-current opacity-70" />
      )}
    </button>
  );
}
