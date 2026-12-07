import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, CircleOff, Flower2, Leaf, Snowflake, Sun, type LucideIcon } from 'lucide-react';
import { useAdmin } from '../AdminContext';
import { supabase } from '../../lib/supabase';
import type { SiteSeasonSetting } from '../../types/database';
import {
  isSeasonSetting,
  resolveSeason,
  SEASON_SETTING_META,
  SEASON_SETTINGS,
  type SeasonSetting,
} from '../../components/seasonal/seasons';
import { setSeasonSettingCache } from '../../components/seasonal/seasonStore';

const ICONS: Record<SeasonSetting, LucideIcon> = {
  off: CircleOff,
  auto: CalendarClock,
  winter: Snowflake,
  spring: Flower2,
  summer: Sun,
  fall: Leaf,
};

/**
 * Settings > Seasonal Theme: which seasonal decorations the public site shows. The admin console
 * itself is never decorated. Saving updates the one row in public.site_season_settings (DevCom
 * Head only, enforced by RLS).
 */
export default function SeasonalThemePanel() {
  const { showToast } = useAdmin();
  const [saved, setSaved] = useState<SeasonSetting | null>(null);
  const [selected, setSelected] = useState<SeasonSetting>('auto');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase
      .from('site_season_settings')
      .select('season, updated_at')
      .eq('id', 1)
      .maybeSingle();
    const row = data as Pick<SiteSeasonSetting, 'season' | 'updated_at'> | null;
    if (error || !row || !isSeasonSetting(row.season)) {
      setLoadError(error?.message ?? 'The season setting was not found.');
      setSaved(null);
    } else {
      setSaved(row.season);
      setSelected(row.season);
      setUpdatedAt(row.updated_at);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    const { data, error } = await supabase
      .from('site_season_settings')
      .update({ season: selected })
      .eq('id', 1)
      .select('season, updated_at')
      .maybeSingle();
    const row = data as Pick<SiteSeasonSetting, 'season' | 'updated_at'> | null;
    setSaving(false);
    if (error || !row || !isSeasonSetting(row.season)) {
      showToast(error ? 'Could not save the season. Please try again.' : 'You do not have permission to change the season.', 'error');
      return;
    }
    setSaved(row.season);
    setUpdatedAt(row.updated_at);
    // The public site reads the same cache, so it changes without a reload in this browser.
    setSeasonSettingCache(row.season);
    showToast(`Seasonal theme set to ${SEASON_SETTING_META[row.season].label}.`, 'success');
  };

  const autoNow = resolveSeason('auto');
  const autoLabel = autoNow ? SEASON_SETTING_META[autoNow].label : SEASON_SETTING_META.off.label;

  return (
    <div className="grid gap-6 md:grid-cols-3">
      <div className="space-y-4 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm md:col-span-2">
        <div>
          <h2 className="text-base font-bold text-[#1A3C2E]">Seasonal Decorations</h2>
          <p className="mt-0.5 text-xs text-stone-400">
            Choose what the public and student pages wear. The admin console is never decorated.
          </p>
        </div>

        {loading ? (
          <div className="flex justify-center py-6">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#F5B400] border-t-transparent" />
          </div>
        ) : loadError ? (
          <div role="alert" className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p>
              {loadError} If this is a new setup, the site_season_settings migration may not be applied yet. Until
              then the public site follows Auto (currently {autoLabel}).
            </p>
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-lg bg-[#1A3C2E] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1A3C2E]/90"
            >
              Try again
            </button>
          </div>
        ) : (
          <fieldset className="space-y-4">
            <legend className="sr-only">Seasonal theme</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {SEASON_SETTINGS.map(option => {
                const Icon = ICONS[option];
                const meta = SEASON_SETTING_META[option];
                const isSelected = selected === option;
                return (
                  <label
                    key={option}
                    className={`relative flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors has-focus-visible:ring-2 has-focus-visible:ring-[#F5B400] ${
                      isSelected
                        ? 'border-2 border-[#F5B400] bg-amber-50/40'
                        : 'border-stone-200 bg-white hover:border-[#1A3C2E]/30'
                    }`}
                  >
                    <input
                      type="radio"
                      name="site-season"
                      value={option}
                      checked={isSelected}
                      onChange={() => setSelected(option)}
                      className="sr-only"
                    />
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1A3C2E]/5 text-[#1A3C2E]">
                      <Icon size={18} />
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 text-sm font-bold text-stone-800">
                        {meta.label}
                        {saved === option && (
                          <span className="rounded-full bg-[#F5B400]/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#B38600]">
                            Live
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block text-xs text-stone-500">
                        {option === 'auto' ? `${meta.blurb} Showing now: ${autoLabel}.` : meta.blurb}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
              <p className="text-xs text-stone-400">
                {updatedAt ? `Last changed ${new Date(updatedAt).toLocaleString('en-PH')}` : null}
              </p>
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving || selected === saved}
                className="rounded-lg bg-[#1A3C2E] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1A3C2E]/90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save season'}
              </button>
            </div>
          </fieldset>
        )}
      </div>

      <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-5 text-xs text-stone-500 shadow-sm">
        <h2 className="text-base font-bold text-[#1A3C2E]">How it shows</h2>
        <ul className="list-disc space-y-1.5 pl-4">
          <li>Every public page gets the falling particles and a garland under the navigation bar.</li>
          <li>The home hero adds the season&apos;s moment: at Christmas, a snowman, a parol and Santa&apos;s sleigh with a robot reindeer.</li>
          <li>Visitors can turn the moving effects off with the season button in the navigation bar. People who ask their device for reduced motion never see them move.</li>
          <li>All art is drawn in code, so it adds no image downloads.</li>
          <li>Visitors see a new choice on their next page load.</li>
        </ul>
      </div>
    </div>
  );
}
