import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, CircleOff, Flower2, Leaf, Snowflake, Sun, type LucideIcon } from 'lucide-react';
import {
  isSeasonSetting,
  resolveSeason,
  SEASON_SETTING_META,
  SEASON_SETTINGS,
  type SeasonSetting,
} from '../../components/seasonal/seasons';
import { setSeasonSettingCache } from '../../components/seasonal/seasonStore';
import { supabase } from '../../lib/supabase';
import type { SiteSeasonSetting } from '../../types/database';
import { useAdmin } from '../AdminContext';
import Button from '../ui/Button';
import { LoadError, SkeletonRows } from '../ui/Feedback';
import { fullTime } from '../ui/format';
import Tag from '../ui/Tag';

const ICONS: Record<SeasonSetting, LucideIcon> = {
  off: CircleOff,
  auto: CalendarClock,
  winter: Snowflake,
  spring: Flower2,
  summer: Sun,
  fall: Leaf,
};

/**
 * Settings > Season: which seasonal decorations the public site shows. The admin console itself is
 * never decorated. Saving updates the one row in public.site_season_settings (DevCom Head only,
 * enforced by RLS).
 */
export default function SeasonalThemePanel() {
  const { showToast } = useAdmin();
  const [saved, setSaved] = useState<SeasonSetting | null>(null);
  const [selected, setSelected] = useState<SeasonSetting>('auto');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('site_season_settings')
      .select('season, updated_at')
      .eq('id', 1)
      .maybeSingle();
    const row = data as Pick<SiteSeasonSetting, 'season' | 'updated_at'> | null;
    if (error || !row || !isSeasonSetting(row.season)) {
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
      showToast(error ? 'The season could not be saved. Try again.' : 'Your role cannot change the season.', 'error');
      return;
    }
    setSaved(row.season);
    setUpdatedAt(row.updated_at);
    // The public site reads the same cache, so it changes without a reload in this browser.
    setSeasonSettingCache(row.season);
    showToast(`The season is now ${SEASON_SETTING_META[row.season].label}`);
  };

  const autoNow = resolveSeason('auto');
  const autoLabel = autoNow ? SEASON_SETTING_META[autoNow].label : SEASON_SETTING_META.off.label;

  if (loading) return <div className="rounded-xl border border-line bg-card"><SkeletonRows rows={4} label="Loading the season" /></div>;
  if (!saved) return <LoadError onRetry={load}>The season could not be loaded. Until then the website follows the calendar, which is {autoLabel} now.</LoadError>;

  return (
    <fieldset className="rounded-xl border border-line bg-card p-4 sm:p-5">
      <legend className="sr-only">Season</legend>
      <p className="max-w-2xl text-sm leading-relaxed text-ink-soft">
        Decorations for the public pages: falling leaves or snow, and a garland under the menu. Visitors can turn the movement off. The admin is never decorated.
      </p>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {SEASON_SETTINGS.map(option => {
          const Icon = ICONS[option];
          const meta = SEASON_SETTING_META[option];
          const checked = selected === option;
          return (
            <label key={option} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-focus-visible:outline-2 has-focus-visible:outline-forest ${checked ? 'border-forest bg-mint' : 'border-forest/25 hover:bg-admin-bg'}`}>
              <input type="radio" name="site-season" value={option} checked={checked} onChange={() => setSelected(option)} className="mt-0.5 size-4.5 shrink-0 accent-forest" />
              <span className="min-w-0 flex-1 text-sm">
                <span className="flex items-center gap-2 font-semibold text-ink">{meta.label}{saved === option && <Tag tone="strong">On now</Tag>}</span>
                <span className="mt-0.5 block leading-relaxed text-ink-soft">
                  {option === 'auto' ? `${meta.blurb} Showing now: ${autoLabel}.` : meta.blurb}
                </span>
              </span>
              <Icon size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-leaf" />
            </label>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">{updatedAt && `Last changed ${fullTime(updatedAt)}`}</p>
        <Button variant="primary" loading={saving} disabled={selected === saved} onClick={() => void save()}>Save season</Button>
      </div>
    </fieldset>
  );
}
