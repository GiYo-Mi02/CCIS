import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, ImageUp, Loader2 } from 'lucide-react';
import { useAdmin } from '../AdminContext';
import Button from '../ui/Button';
import { LoadError } from '../ui/Feedback';
import { Field, controlClass } from '../ui/Field';
import { actionError } from '../ui/format';
import Tag from '../ui/Tag';
import { supabase } from '../../lib/supabase';
import { deleteManagedOptimizedImage, uploadOptimizedImage } from '../../lib/media/uploadOptimizedImage';
import type { MediaAsset } from '../../lib/media/types';
import type { HomeHeroMoment, ToastMessage } from '../../types/database';
import { HERO_MOMENT_COLUMNS, normalizeHeroMoments, setHeroMoments } from '../../components/home/heroMomentsStore';
import { MomentModal } from '../../components/home/HeroMoments';

/** The same limits as the table's CHECK constraints, so a save never fails on length. */
const LIMITS = { title: 120, event_name: 60, location: 120, description: 1200, photo_credit: 120, image_alt: 300 } as const;

/** Where each photo sits in the picture of the hero: the same places as on the home page (Hero.tsx). */
const SLOTS: { slot: number; name: string; place: string }[] = [
  { slot: 1, name: 'Left, large', place: 'sm:left-[2%] sm:top-[7%] sm:w-[27%] sm:-rotate-2' },
  { slot: 2, name: 'Left, small', place: 'sm:left-[8%] sm:top-[55%] sm:w-[21%] sm:rotate-2' },
  { slot: 3, name: 'Right, small', place: 'sm:left-[71%] sm:top-[7%] sm:w-[21%] sm:-rotate-1' },
  { slot: 4, name: 'Right, large', place: 'sm:left-[71%] sm:top-[46%] sm:w-[27%] sm:rotate-1' },
];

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
  if (!draft.title.trim()) return 'Give the photo a title.';
  if (!draft.event_name.trim()) return 'Add the event name.';
  if (!draft.image_alt.trim()) return 'Say what the photo shows.';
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
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState(1);
  // What each slot's editor holds now, saved or not: the picture shows it as it is typed.
  const [drafts, setDrafts] = useState<Record<number, { moment: HomeHeroMoment; dirty: boolean }>>({});
  const [preview, setPreview] = useState<{ index: number; trigger: HTMLElement } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    const { data, error } = await supabase
      .from('home_hero_moments')
      .select(HERO_MOMENT_COLUMNS)
      .order('slot', { ascending: true })
      .limit(4);
    if (error || !data || data.length === 0) setFailed(true);
    else setMoments(normalizeHeroMoments(data));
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

  const onDraft = useCallback((moment: HomeHeroMoment, dirty: boolean) => {
    setDrafts(current => ({ ...current, [moment.slot]: { moment, dirty } }));
  }, []);

  if (loading) return <div role="status" className="h-80 animate-pulse rounded-xl bg-forest/8 motion-reduce:animate-none"><span className="sr-only">Loading the home photos</span></div>;
  if (failed) return <LoadError onRetry={() => void load()}>The home photos could not load.</LoadError>;

  const shown = moments.map(moment => drafts[moment.slot]?.moment ?? moment);

  return (
    <div className="space-y-6">
      <section aria-label="The home page hero" className="rounded-xl border border-line bg-paper">
        <p className="px-4 pt-3 text-sm text-ink-soft">Choose a photo to change it. Nothing on the site changes until you save.</p>
        <div className="relative mx-auto grid max-w-5xl grid-cols-2 gap-4 p-4 sm:block sm:aspect-[16/7] sm:p-0">
          <div aria-hidden="true" className="absolute inset-y-0 left-[31%] hidden w-[38%] flex-col items-center justify-center gap-2 text-center sm:flex">
            <span className="font-display text-[clamp(1.1rem,2.6vw,2.1rem)] leading-tight font-bold text-ink/40">Code. Create.<br />Connect.</span>
            <span className="h-3 w-24 rounded-full bg-forest/10" />
            <span className="h-5 w-28 rounded-full bg-sun/50" />
          </div>
          {SLOTS.map(({ slot, name, place }) => {
            const moment = shown[slot - 1];
            if (!moment) return null;
            const active = slot === selected;
            return (
              <button
                key={slot}
                type="button"
                aria-pressed={active}
                aria-label={`Photo ${slot}, ${name.toLowerCase()}: ${moment.title}`}
                onClick={() => setSelected(slot)}
                className={`relative rounded-xl text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-forest sm:absolute ${place}`}
              >
                <img src={moment.image_thumb_url} alt="" width={640} height={360} className={`aspect-video w-full rounded-xl border-4 bg-forest object-contain shadow-soft ${active ? 'border-forest' : 'border-card'}`} />
                <span className="absolute inset-x-2 -bottom-2 flex">
                  <span className={`max-w-full truncate rounded-full px-2.5 py-0.5 text-xs font-bold shadow-soft ${active ? 'bg-forest text-white' : 'bg-card text-ink'}`}>{slot}. {moment.event_name || 'No event name'}</span>
                </span>
                {drafts[slot]?.dirty && <span className="absolute top-2 left-2 flex"><Tag tone="attention">Not saved</Tag></span>}
              </button>
            );
          })}
        </div>
      </section>

      {moments.map(moment => (
        <div key={moment.slot} hidden={moment.slot !== selected}>
          <MomentEditor
            moment={moment}
            onSaved={onSaved}
            onDraft={onDraft}
            onPreview={trigger => setPreview({ index: moment.slot - 1, trigger })}
            showToast={showToast}
          />
        </div>
      ))}

      {preview && (
        <MomentModal
          moments={shown}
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
  onDraft,
  onPreview,
  showToast,
}: {
  moment: HomeHeroMoment;
  onSaved: (moment: HomeHeroMoment) => void;
  onDraft: (moment: HomeHeroMoment, dirty: boolean) => void;
  onPreview: (trigger: HTMLElement) => void;
  showToast: (message: string, type?: ToastMessage['type']) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(moment));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  // A photo uploaded here but not saved yet: removed again if the edit is discarded or replaced.
  const [pendingAsset, setPendingAsset] = useState<MediaAsset | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const pending = useRef<MediaAsset | null>(null);
  pending.current = pendingAsset;

  useEffect(() => {
    setDraft(toDraft(moment));
  }, [moment]);

  // Leaving the page drops a photo that was uploaded but never saved.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (pending.current) void deleteManagedOptimizedImage(pending.current).catch(() => undefined);
    };
  }, []);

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
      if (!alive.current) {
        await discardPending(asset);
        return;
      }
      const thumb = asset.variants.find(v => v.label === 'card') ?? asset.variants.find(v => v.label === 'mobile');
      await discardPending(pendingAsset);
      setPendingAsset(asset);
      setDraft(current => ({ ...current, image_url: asset.publicUrl, image_thumb_url: thumb?.publicUrl ?? asset.publicUrl }));
      showToast('Photo ready. Check its description, then save.', 'info');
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
      if (!data) throw new Error('FORBIDDEN');
      pending.current = null;
      setPendingAsset(null);
      onSaved(normalizeHeroMoments([data])[moment.slot - 1]);
      showToast('Saved. The home page shows it now.');
    } catch (err) {
      showToast(actionError(err as { message?: string }, 'The photo was not saved. Check your connection and try again.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const draftMoment = useMemo<HomeHeroMoment>(() => ({
    ...moment,
    ...draft,
    taken_on: draft.taken_on || null,
    location: draft.location.trim() || null,
    photo_credit: draft.photo_credit.trim() || null,
  }), [moment, draft]);
  useEffect(() => { onDraft(draftMoment, dirty); }, [draftMoment, dirty, onDraft]);

  // Only worth saying when the limit is near.
  const left = (key: keyof typeof LIMITS) => {
    const room = LIMITS[key] - draft[key].length;
    return room <= 30 ? `${room} characters left` : undefined;
  };
  const busy = saving || uploading;

  return (
    <form onSubmit={save} noValidate aria-label={`Photo ${moment.slot}`} className="rounded-xl border border-line bg-card">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 p-4 sm:p-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="space-y-4">
          <div className="relative overflow-hidden rounded-xl bg-forest">
            <img src={draft.image_thumb_url} alt={draft.image_alt} width={640} height={360} className="block aspect-video w-full object-contain" />
            {uploading && (
              <div role="status" className="absolute inset-0 flex items-center justify-center gap-2 bg-black/60 text-sm font-semibold text-white">
                <Loader2 size={18} aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> Preparing the photo…
              </div>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" onChange={onPickPhoto} />
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => fileRef.current?.click()}><ImageUp size={16} aria-hidden="true" />Replace photo</Button>
            <Button onClick={event => onPreview(event.currentTarget)}><Eye size={16} aria-hidden="true" />See it opened</Button>
          </div>
          <p className="text-sm text-ink-soft">Wide photos fill the frame best. They show whole, never cropped.</p>
          <Field label="What the photo shows" hint={left('image_alt') ?? 'Read aloud to students who cannot see it.'}>
            {id => <textarea id={id} rows={2} maxLength={LIMITS.image_alt} value={draft.image_alt} onChange={set('image_alt')} className={`${controlClass} py-2`} />}
          </Field>
        </div>

        <div className="space-y-4">
          <Field label="Title" hint={left('title')}>
            {id => <input id={id} maxLength={LIMITS.title} value={draft.title} onChange={set('title')} className={controlClass} />}
          </Field>
          <Field label="Event name" hint={left('event_name') ?? 'The tag on the photo.'}>
            {id => <input id={id} maxLength={LIMITS.event_name} value={draft.event_name} onChange={set('event_name')} className={controlClass} />}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date (optional)">
              {id => <input id={id} type="date" value={draft.taken_on} onChange={set('taken_on')} className={controlClass} />}
            </Field>
            <Field label="Place (optional)" hint={left('location')}>
              {id => <input id={id} maxLength={LIMITS.location} value={draft.location} onChange={set('location')} className={controlClass} />}
            </Field>
          </div>
          <Field label="The story (optional)" hint={left('description')}>
            {id => <textarea id={id} rows={5} maxLength={LIMITS.description} value={draft.description} onChange={set('description')} className={`${controlClass} py-2`} />}
          </Field>
          <Field label="Photo by (optional)" hint={left('photo_credit')}>
            {id => <input id={id} maxLength={LIMITS.photo_credit} value={draft.photo_credit} onChange={set('photo_credit')} className={controlClass} />}
          </Field>
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-line px-4 py-3 sm:px-5">
        <Button variant="ghost" disabled={!dirty || busy} onClick={() => void reset()}>Undo changes</Button>
        <Button type="submit" variant="primary" loading={saving} disabled={!dirty || uploading}>Save photo {moment.slot}</Button>
      </div>
    </form>
  );
}
