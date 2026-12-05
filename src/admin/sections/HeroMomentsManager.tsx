import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, ImageUp, Images, Loader2, RotateCcw, Save } from 'lucide-react';
import { useAdmin } from '../AdminContext';
import EmptyState from '../components/EmptyState';
import { supabase } from '../../lib/supabase';
import { deleteManagedOptimizedImage, uploadOptimizedImage } from '../../lib/media/uploadOptimizedImage';
import type { MediaAsset } from '../../lib/media/types';
import type { HomeHeroMoment, ToastMessage } from '../../types/database';
import { HERO_MOMENT_COLUMNS, normalizeHeroMoments, setHeroMoments } from '../../components/home/heroMomentsStore';
import { MomentModal } from '../../components/home/HeroMoments';

/** The same limits as the table's CHECK constraints, so a save never fails on length. */
const LIMITS = { title: 120, event_name: 60, location: 120, description: 1200, photo_credit: 120, image_alt: 300 } as const;

const SLOT_PLACE: Record<number, string> = {
  1: 'Left column, large',
  2: 'Left column, small',
  3: 'Right column, small',
  4: 'Right column, large',
};

interface Draft {
  title: string;
  event_name: string;
  taken_on: string;
  location: string;
  description: string;
  photo_credit: string;
  image_url: string;
  image_thumb_url: string;
  image_alt: string;
}

const toDraft = (moment: HomeHeroMoment): Draft => ({
  title: moment.title,
  event_name: moment.event_name,
  taken_on: moment.taken_on ?? '',
  location: moment.location ?? '',
  description: moment.description,
  photo_credit: moment.photo_credit ?? '',
  image_url: moment.image_url,
  image_thumb_url: moment.image_thumb_url,
  image_alt: moment.image_alt,
});

const sameDraft = (a: Draft, b: Draft) =>
  (Object.keys(a) as (keyof Draft)[]).every(key => a[key] === b[key]);

function validate(draft: Draft): string | null {
  if (!draft.title.trim()) return 'Give the moment a title.';
  if (!draft.event_name.trim()) return 'Add the event name for the photo tag.';
  if (!draft.image_alt.trim()) return 'Describe the photo for screen readers (alt text).';
  for (const [key, max] of Object.entries(LIMITS) as [keyof typeof LIMITS, number][]) {
    if (draft[key].length > max) return `One field is longer than ${max} characters.`;
  }
  return null;
}

/**
 * Home Hero Moments: the four event photographs on the public home page and the story each one
 * opens. Slots are fixed (no adding or removing), so the hero always has four photos.
 */
export default function HeroMomentsManager() {
  const { showToast } = useAdmin();
  const [moments, setMoments] = useState<HomeHeroMoment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ moments: HomeHeroMoment[]; index: number; trigger: HTMLElement } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase
      .from('home_hero_moments')
      .select(HERO_MOMENT_COLUMNS)
      .order('slot', { ascending: true })
      .limit(4);
    if (error || !data || data.length === 0) {
      setLoadError(error?.message ?? 'No hero moments were found.');
      setMoments([]);
    } else {
      setMoments(normalizeHeroMoments(data));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onSaved = useCallback((saved: HomeHeroMoment) => {
    const next = moments.map(moment => (moment.slot === saved.slot ? saved : moment));
    setMoments(next);
    // The public hero reads the same cache, so the home page shows the edit without a reload.
    setHeroMoments(next);
  }, [moments]);

  return (
    <div className="animate-fade-in space-y-6 font-sans">
      <div>
        <h1 className="text-2xl font-black text-[#1A3C2E]">Home Hero Moments</h1>
        <p className="max-w-3xl text-sm text-stone-500">
          The four event photos on the home page. Visitors click one to see what moment it was. Edit the story,
          swap the photo, then save: the home page updates straight away. Photos are shown whole, never cropped.
        </p>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white p-20 shadow-sm">
          <div className="mb-4 h-8 w-8 animate-spin rounded-full border-3 border-[#F5B400] border-t-transparent" />
          <p className="font-mono text-xs uppercase tracking-wider text-stone-400">Loading the hero moments...</p>
        </div>
      ) : loadError ? (
        <EmptyState
          icon={Images}
          title="The hero moments could not be loaded"
          description={`${loadError} If this is a new setup, the home_hero_moments migration may not be applied yet.`}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 2xl:grid-cols-2">
          {moments.map(moment => (
            <MomentEditor
              key={moment.slot}
              moment={moment}
              onSaved={onSaved}
              onPreview={(draftMoment, trigger) => setPreview({
                moments: moments.map(item => (item.slot === draftMoment.slot ? draftMoment : item)),
                index: draftMoment.slot - 1,
                trigger,
              })}
              showToast={showToast}
            />
          ))}
        </div>
      )}

      {preview && (
        <MomentModal
          moments={preview.moments}
          index={preview.index}
          onIndexChange={index => setPreview(current => (current ? { ...current, index } : current))}
          onClose={() => setPreview(null)}
          returnFocusTo={preview.trigger}
        />
      )}
    </div>
  );
}

function MomentEditor({
  moment,
  onSaved,
  onPreview,
  showToast,
}: {
  moment: HomeHeroMoment;
  onSaved: (moment: HomeHeroMoment) => void;
  onPreview: (moment: HomeHeroMoment, trigger: HTMLElement) => void;
  showToast: (message: string, type?: ToastMessage['type']) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(moment));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  // A photo uploaded here but not saved yet: removed again if the edit is discarded or replaced.
  const [pendingAsset, setPendingAsset] = useState<MediaAsset | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const idPrefix = `hero-moment-${moment.slot}`;

  useEffect(() => {
    setDraft(toDraft(moment));
  }, [moment]);

  const dirty = !sameDraft(draft, toDraft(moment));
  const set = <K extends keyof Draft>(key: K) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft(current => ({ ...current, [key]: event.target.value }));

  const discardPending = async (asset: MediaAsset | null) => {
    if (!asset) return;
    try {
      await deleteManagedOptimizedImage(asset);
    } catch {
      // Not fatal: an unused upload only takes space.
    }
  };

  const onPickPhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const result = await uploadOptimizedImage(file, {
        category: 'banner',
        bucket: 'banners',
        folder: 'home-moments',
        entityType: 'home_hero_moments',
        entityId: moment.id,
      });
      const { asset } = result;
      const thumb = asset.variants.find(v => v.label === 'card') ?? asset.variants.find(v => v.label === 'mobile');
      await discardPending(pendingAsset);
      setPendingAsset(asset);
      setDraft(current => ({ ...current, image_url: asset.publicUrl, image_thumb_url: thumb?.publicUrl ?? asset.publicUrl }));
      showToast(`Photo optimized (${result.percentageSaved}% smaller). Update the alt text, then save.`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'The photo could not be uploaded.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const reset = async () => {
    await discardPending(pendingAsset);
    setPendingAsset(null);
    setDraft(toDraft(moment));
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = validate(draft);
    if (problem) {
      showToast(problem, 'warning');
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase
        .from('home_hero_moments')
        .update({
          title: draft.title.trim(),
          event_name: draft.event_name.trim(),
          taken_on: draft.taken_on || null,
          location: draft.location.trim() || null,
          description: draft.description.trim(),
          photo_credit: draft.photo_credit.trim() || null,
          image_url: draft.image_url,
          image_thumb_url: draft.image_thumb_url,
          image_alt: draft.image_alt.trim(),
        })
        .eq('slot', moment.slot)
        .select(HERO_MOMENT_COLUMNS)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('You do not have permission to edit the home hero.');
      setPendingAsset(null);
      onSaved(normalizeHeroMoments([data])[moment.slot - 1]);
      showToast(`Moment ${moment.slot} saved. The home page shows it now.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? `Could not save: ${err.message}` : 'Could not save the moment.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const draftMoment: HomeHeroMoment = {
    ...moment,
    ...draft,
    taken_on: draft.taken_on || null,
    location: draft.location.trim() || null,
    photo_credit: draft.photo_credit.trim() || null,
  };

  const inputClass = 'w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none transition-colors focus:border-[#F5B400]';
  const labelClass = 'flex items-baseline justify-between text-xs font-bold uppercase tracking-wider text-stone-500';
  const counter = (key: keyof typeof LIMITS) => (
    <span className={`font-mono text-[10px] normal-case ${draft[key].length > LIMITS[key] ? 'text-rose-600' : 'text-stone-400'}`}>
      {draft[key].length}/{LIMITS[key]}
    </span>
  );

  return (
    <form onSubmit={save} className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm" aria-labelledby={`${idPrefix}-heading`}>
      <div className="flex items-center justify-between gap-3 border-b border-stone-100 bg-stone-50 px-5 py-3">
        <h2 id={`${idPrefix}-heading`} className="text-sm font-black text-[#1A3C2E]">
          Moment {moment.slot}
          <span className="ml-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-stone-400">{SLOT_PLACE[moment.slot]}</span>
        </h2>
        {dirty && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700">Unsaved</span>}
      </div>

      <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="space-y-3">
          <div className="relative overflow-hidden rounded-xl bg-[#123524]">
            <img
              src={draft.image_thumb_url}
              alt={draft.image_alt}
              width={640}
              height={360}
              className="block aspect-video w-full object-contain"
            />
            {uploading && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm font-bold text-white">
                <Loader2 size={18} className="mr-2 animate-spin" /> Optimizing...
              </div>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" onChange={onPickPhoto} />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={uploading || saving}
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-bold text-[#1A3C2E] transition-colors hover:bg-stone-50 disabled:opacity-50"
            >
              <ImageUp size={14} /> Replace photo
            </button>
            <button
              type="button"
              onClick={event => onPreview(draftMoment, event.currentTarget)}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-2 text-xs font-bold text-[#1A3C2E] transition-colors hover:bg-stone-50"
            >
              <Eye size={14} /> Preview pop-up
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-stone-400">
            JPG, PNG, WebP or AVIF. It is resized and converted to WebP automatically; landscape (16:9) photos fill the frame best.
          </p>

          <div className="space-y-1">
            <label htmlFor={`${idPrefix}-alt`} className={labelClass}>Alt text {counter('image_alt')}</label>
            <textarea id={`${idPrefix}-alt`} rows={2} value={draft.image_alt} onChange={set('image_alt')} className={inputClass}
              placeholder="What the photo shows, for screen readers" required />
          </div>
        </div>

        <div className="space-y-4">
          <div className="space-y-1">
            <label htmlFor={`${idPrefix}-title`} className={labelClass}>Title {counter('title')}</label>
            <input id={`${idPrefix}-title`} type="text" value={draft.title} onChange={set('title')} className={inputClass} required />
          </div>
          <div className="space-y-1">
            <label htmlFor={`${idPrefix}-event`} className={labelClass}>Event name (photo tag) {counter('event_name')}</label>
            <input id={`${idPrefix}-event`} type="text" value={draft.event_name} onChange={set('event_name')} className={inputClass} required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor={`${idPrefix}-date`} className={labelClass}>Date taken</label>
              <input id={`${idPrefix}-date`} type="date" value={draft.taken_on} onChange={set('taken_on')} className={inputClass} />
            </div>
            <div className="space-y-1">
              <label htmlFor={`${idPrefix}-location`} className={labelClass}>Location {counter('location')}</label>
              <input id={`${idPrefix}-location`} type="text" value={draft.location} onChange={set('location')} className={inputClass}
                placeholder="e.g. UMak Auditorium" />
            </div>
          </div>
          <div className="space-y-1">
            <label htmlFor={`${idPrefix}-description`} className={labelClass}>What happened {counter('description')}</label>
            <textarea id={`${idPrefix}-description`} rows={4} value={draft.description} onChange={set('description')} className={inputClass} />
          </div>
          <div className="space-y-1">
            <label htmlFor={`${idPrefix}-credit`} className={labelClass}>Photo credit {counter('photo_credit')}</label>
            <input id={`${idPrefix}-credit`} type="text" value={draft.photo_credit} onChange={set('photo_credit')} className={inputClass}
              placeholder="Photographer's name (optional)" />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={!dirty || saving || uploading}
              onClick={() => void reset()}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-stone-500 transition-colors hover:bg-stone-100 disabled:opacity-40"
            >
              <RotateCcw size={14} /> Discard
            </button>
            <button
              type="submit"
              disabled={!dirty || saving || uploading}
              className="flex items-center gap-1.5 rounded-lg bg-[#F5B400] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#1A3C2E] shadow-xs transition-colors hover:bg-[#ffc522] disabled:opacity-40"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save moment
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
