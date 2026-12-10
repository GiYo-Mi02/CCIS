import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { manilaToday } from '../../../lib/eventTime';
import type { MediaAsset } from '../../../lib/media/types';
import { deleteManagedOptimizedImage, deleteManagedOptimizedImageByUrl, uploadOptimizedImage } from '../../../lib/media/uploadOptimizedImage';
import { supabase } from '../../../lib/supabase';
import { useAdmin } from '../../AdminContext';
import type { AdminEvent, EventDraft } from '../../eventData';
import Button from '../../ui/Button';
import { Field, controlClass } from '../../ui/Field';
import { actionError } from '../../ui/format';

const dropBanner = (asset: MediaAsset | null) => {
  if (asset) void deleteManagedOptimizedImage(asset).catch(() => undefined);
};

interface EventDetailsFormProps {
  event: EventDraft;
  onSaved: (event: AdminEvent) => void;
  onCancel?: () => void;
}

/** What an event is, when and where it happens, and how students join it. */
export default function EventDetailsForm({ event, onSaved, onCancel }: EventDetailsFormProps) {
  const { user } = useAuth();
  const { showToast } = useAdmin();
  const [form, setForm] = useState<EventDraft>(event);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // A new banner belongs to the event only once the event is saved.
  const pendingBanner = useRef<MediaAsset | null>(null);
  const mounted = useRef(true);
  const creating = !event.id;
  const set = (change: Partial<EventDraft>) => setForm(current => ({ ...current, ...change }));

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      dropBanner(pendingBanner.current);
      pendingBanner.current = null;
    };
  }, []);

  async function chooseBanner(input: ChangeEvent<HTMLInputElement>) {
    const file = input.target.files?.[0];
    input.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const { asset } = await uploadOptimizedImage(file, { category: 'banner', bucket: 'banners', folder: 'events', entityType: 'events', entityId: event.id });
      if (!mounted.current) {
        dropBanner(asset);
        return;
      }
      dropBanner(pendingBanner.current);
      pendingBanner.current = asset;
      set({ banner_url: asset.variants.find(variant => variant.label === 'card')?.publicUrl ?? asset.publicUrl });
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : 'The banner was not uploaded. Try again.');
    } finally {
      if (mounted.current) setUploading(false);
    }
  }

  function removeBanner() {
    dropBanner(pendingBanner.current);
    pendingBanner.current = null;
    set({ banner_url: null });
  }

  async function save(submitted: FormEvent) {
    submitted.preventDefault();
    if (saving || uploading) return;
    setSaving(true);
    setError('');
    const values = {
      title: form.title.trim(),
      description: form.description?.trim() ?? '',
      category: form.category,
      event_type: form.event_type ?? 'general',
      event_date: form.event_date,
      event_time: form.event_time || null,
      location: form.location?.trim() || null,
      registration_required: form.registration_required,
      registration_cap: form.registration_required ? form.registration_cap : null,
      banner_url: form.banner_url,
    };
    const { data, error: failure } = await (event.id
      ? supabase.from('events').update(values).eq('id', event.id)
      : supabase.from('events').insert({ ...values, email_subscribers: form.email_subscribers, created_by: user?.id })
    ).select('*').single<AdminEvent>();
    if (failure || !data) {
      if (mounted.current) {
        setSaving(false);
        setError(actionError(failure, 'The event was not saved. Check your connection and try again.'));
      }
      return;
    }
    pendingBanner.current = null;
    if (event.banner_url && event.banner_url !== data.banner_url) {
      void deleteManagedOptimizedImageByUrl(event.banner_url, 'banners').catch(() => undefined);
    }
    showToast(creating ? 'Event added' : 'Event saved');
    if (mounted.current) setSaving(false);
    onSaved(data);
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" className="sm:col-span-2">
          {id => <input id={id} required maxLength={200} data-autofocus={creating || undefined} value={form.title} onChange={e => set({ title: e.target.value })} className={controlClass} />}
        </Field>
        <Field label="Date">
          {id => <input id={id} type="date" required value={form.event_date} onChange={e => set({ event_date: e.target.value })} className={controlClass} />}
        </Field>
        <Field label="Start time (optional)">
          {id => <input id={id} type="time" value={form.event_time?.slice(0, 5) ?? ''} onChange={e => set({ event_time: e.target.value || null })} className={controlClass} />}
        </Field>
        <Field label="Location (optional)" className="sm:col-span-2">
          {id => <input id={id} maxLength={200} value={form.location ?? ''} onChange={e => set({ location: e.target.value })} className={controlClass} />}
        </Field>
        <Field label="Description (optional)" className="sm:col-span-2">
          {id => <textarea id={id} rows={4} maxLength={5000} value={form.description ?? ''} onChange={e => set({ description: e.target.value })} className={`${controlClass} py-2`} />}
        </Field>
      </div>

      <Choices
        legend="What kind of event is it?"
        value={form.event_type === 'competition' ? 'competition' : 'general'}
        onChange={kind => set({ event_type: kind, ...(kind === 'competition' && creating ? { registration_required: true } : {}) })}
        choices={[
          { id: 'general', label: 'General event', hint: 'Assembly, seminar or activity.' },
          { id: 'competition', label: 'Competition', hint: 'Hackathon, contest or tournament.' },
        ]}
      />
      <Choices
        legend="How do students join?"
        value={form.registration_required ? 'register' : 'open'}
        onChange={how => set({ registration_required: how === 'register' })}
        choices={[
          { id: 'open', label: 'Open to all', hint: 'Students show their attendance QR at the door.' },
          { id: 'register', label: 'Registration needed', hint: 'Students sign up on the website and get a ticket.' },
        ]}
      />
      {form.registration_required && (
        <Field label="Slots (optional)" hint="Leave empty for no limit." className="max-w-56">
          {id => <input id={id} type="number" min={1} max={100000} step={1} value={form.registration_cap ?? ''} onChange={e => set({ registration_cap: e.target.value ? Number(e.target.value) : null })} className={controlClass} />}
        </Field>
      )}
      <Choices
        legend="Priority"
        value={form.category}
        onChange={category => set({ category })}
        choices={[
          { id: 'general', label: 'Standard', hint: 'A regular event.' },
          { id: 'priority', label: 'Priority', hint: 'Marked on the Events page as important.' },
        ]}
      />

      <div>
        <p className="pb-1.5 text-sm font-semibold">Banner (optional)</p>
        <div className="flex flex-wrap items-center gap-4">
          {form.banner_url && <img src={form.banner_url} alt="" width={192} height={80} className="aspect-[12/5] w-48 rounded-lg border border-line object-cover" />}
          <div className="flex flex-wrap gap-2">
            <label className={`inline-flex min-h-11 items-center gap-2 rounded-lg border border-forest/25 bg-card px-4 text-sm font-semibold has-focus-visible:outline-2 has-focus-visible:outline-forest md:min-h-10 ${uploading ? 'opacity-60' : 'cursor-pointer hover:border-forest/50 hover:bg-admin-bg'}`}>
              <ImagePlus size={16} aria-hidden="true" />
              <span aria-live="polite">{uploading ? 'Uploading…' : form.banner_url ? 'Change picture' : 'Choose a picture'}</span>
              <input type="file" accept="image/*" disabled={uploading || saving} onChange={chooseBanner} className="sr-only" />
            </label>
            {form.banner_url && <Button variant="ghost" onClick={removeBanner} disabled={uploading || saving}>Remove</Button>}
          </div>
        </div>
      </div>

      {creating && form.event_date >= manilaToday() && (
        <label className="flex min-h-11 items-start gap-2.5 text-sm">
          <input type="checkbox" checked={form.email_subscribers ?? true} onChange={e => set({ email_subscribers: e.target.checked })} className="mt-0.5 size-4 accent-forest" />
          <span><strong className="font-semibold">Email all subscribers</strong><br /><span className="text-ink-soft">Everyone who asked for event emails hears about it once, when you add it.</span></span>
        </label>
      )}

      {error && <p role="alert" className="rounded-lg bg-admin-danger/8 px-3 py-2.5 text-sm text-admin-danger">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        {onCancel && <Button onClick={onCancel} disabled={saving}>Cancel</Button>}
        <Button type="submit" variant="primary" loading={saving} disabled={uploading}>{creating ? 'Add event' : 'Save details'}</Button>
      </div>
    </form>
  );
}

function Choices<T extends string>({ legend, value, onChange, choices }: {
  legend: string;
  value: T;
  onChange: (value: T) => void;
  choices: { id: T; label: string; hint: string }[];
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="pb-1.5 text-sm font-semibold">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {choices.map(choice => (
          <label key={choice.id} className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-forest/25 px-3 py-2.5 text-sm hover:border-forest/50 has-checked:border-forest has-checked:bg-mint has-focus-visible:outline-2 has-focus-visible:outline-forest">
            <input type="radio" name={name} checked={value === choice.id} onChange={() => onChange(choice.id)} className="mt-0.5 size-4 shrink-0 accent-forest" />
            <span><span className="font-semibold">{choice.label}</span><br /><span className="text-ink-soft">{choice.hint}</span></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
