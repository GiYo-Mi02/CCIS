import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAdmin } from '../AdminContext';
import { LoadError, SkeletonRows } from '../ui/Feedback';
import { fullTime } from '../ui/format';

/**
 * Settings > Committee photos: the switch for showing member photos on the public Committees page.
 * Off means every member shows as initials and the photo route refuses new requests, so it is the
 * quick way to stop photo traffic if it ever grows. Saving updates the one row in
 * public.site_feature_flags (DevCom Head only, enforced by RLS).
 */
export default function CommitteePhotosPanel() {
  const { showToast } = useAdmin();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('site_feature_flags').select('enabled, updated_at').eq('key', 'committee_photos').maybeSingle();
    setFailed(Boolean(error) || !data);
    if (data) { setEnabled(data.enabled); setUpdatedAt(data.updated_at); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const change = async (next: boolean) => {
    setSaving(true);
    const { data, error } = await supabase.from('site_feature_flags').update({ enabled: next }).eq('key', 'committee_photos').select('enabled, updated_at').maybeSingle();
    setSaving(false);
    if (error || !data) {
      showToast(error ? 'The setting could not be saved. Try again.' : 'Your role cannot change this setting.', 'error');
      return;
    }
    setEnabled(data.enabled);
    setUpdatedAt(data.updated_at);
    showToast(data.enabled ? 'Committee photos are now shown' : 'Committee photos are now hidden');
  };

  if (failed) return <LoadError onRetry={load}>This setting could not be loaded.</LoadError>;
  if (enabled === null) return <div className="rounded-xl border border-line bg-card"><SkeletonRows rows={2} label="Loading the setting" /></div>;

  return (
    <section className="rounded-xl border border-line bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-base font-bold text-ink">Show member photos on the Committees page</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
            Photos are stored in Cloudflare R2 and shown from the website itself, so they do not use Supabase bandwidth. Turn this off
            to show initials instead and stop serving photos right away (browsers that already have a photo keep it until they reload).
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Show member photos on the Committees page"
          disabled={saving}
          onClick={() => void change(!enabled)}
          className={`relative h-8 w-14 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:opacity-60 ${enabled ? 'bg-forest' : 'bg-ink-soft/40'}`}
        >
          <span aria-hidden="true" className={`absolute top-1 left-1 size-6 rounded-full bg-white shadow transition-transform ${enabled ? 'translate-x-6' : ''}`} />
        </button>
      </div>
      <p className="mt-4 text-sm font-semibold text-ink">{enabled ? 'Photos are on' : 'Photos are off'}</p>
      {updatedAt && <p className="mt-0.5 text-sm text-ink-soft">Last changed {fullTime(updatedAt)}</p>}
    </section>
  );
}
