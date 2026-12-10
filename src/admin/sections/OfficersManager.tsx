import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, Plus, Users } from 'lucide-react';
import { ACADEMIC_YEARS, STUDENT_ORGS } from '../../components/about/orgs';
import { deleteManagedOptimizedImage, deleteManagedOptimizedImageByUrl, uploadOptimizedImage } from '../../lib/media/uploadOptimizedImage';
import type { MediaAsset } from '../../lib/media/types';
import { supabase } from '../../lib/supabase';
import type { Committee, Officer } from '../../types/database';
import { useAdmin } from '../AdminContext';
import CommitteesManager from '../components/CommitteesManager';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import Dialog, { ConfirmDialog } from '../ui/Dialog';
import { EmptyNote, LoadError, SkeletonRows } from '../ui/Feedback';
import { controlClass, Field, SelectField } from '../ui/Field';
import { actionError } from '../ui/format';
import Tabs from '../ui/Tabs';
import Tag from '../ui/Tag';

type Tab = 'officers' | 'committees';

const ORGS = STUDENT_ORGS.map(org => org.dbOrgName);
const sameName = (a: string | null | undefined, b: string | null | undefined) => Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

export default function OfficersManager() {
  const { showToast } = useAdmin();
  const [tab, setTab] = useState<Tab>('officers');
  const [term, setTerm] = useState<string>(ACADEMIC_YEARS[0]);
  const [org, setOrg] = useState<string>(ORGS[0]);
  const [officers, setOfficers] = useState<Officer[] | null>(null);
  const [committees, setCommittees] = useState<Committee[]>([]);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<Officer | 'new' | null>(null);
  const [resigning, setResigning] = useState<Officer | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [officerResult, committeeResult] = await Promise.all([
      supabase.from('officers').select('id, name, position, committee_id, photo_url, email, display_order, created_at, quote, term, organization, is_active').order('display_order'),
      supabase.from('committees').select('id, name, slug, description, icon, responsibilities, display_order, head_name, created_at').order('display_order').order('name'),
    ]);
    const error = officerResult.error ?? committeeResult.error;
    setFailed(Boolean(error));
    if (error) return;
    setOfficers((officerResult.data ?? []) as Officer[]);
    setCommittees((committeeResult.data ?? []) as Committee[]);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const shown = (officers ?? []).filter(officer => officer.term === term && officer.organization === org);
  const terms = [...new Set([...ACADEMIC_YEARS, ...(officers ?? []).map(officer => officer.term ?? '').filter(Boolean)])].sort().reverse();
  const headOf = resigning ? committees.filter(committee => sameName(committee.head_name, resigning.name)) : [];

  const move = async (officer: Officer, direction: 'up' | 'down') => {
    setBusyId(officer.id);
    const { error } = await supabase.rpc('swap_officer_order', { p_officer_id: officer.id, p_direction: direction });
    if (error) showToast(actionError(error, 'The order could not be changed. Try again.'), 'error');
    else await load();
    setBusyId(null);
  };

  const setActive = async (officer: Officer, isActive: boolean) => {
    setBusyId(officer.id);
    const { error } = await supabase.from('officers').update({ is_active: isActive }).eq('id', officer.id);
    const cleared = !error && !isActive && headOf.length > 0
      ? await supabase.from('committees').update({ head_name: null }).in('id', headOf.map(committee => committee.id))
      : null;
    setBusyId(null);
    if (error || cleared?.error) {
      showToast(actionError(error ?? cleared?.error, `${officer.name} could not be updated. Try again.`), 'error');
    } else {
      showToast(isActive ? `${officer.name} is back on the website` : `${officer.name} is marked as resigned`);
      setResigning(null);
    }
    await load();
  };

  return (
    <div className="space-y-4">
      <Tabs<Tab>
        label="Officers and committees"
        value={tab}
        onChange={setTab}
        tabs={[{ id: 'officers', label: 'Officers' }, { id: 'committees', label: 'Committees' }]}
      />

      {failed ? <LoadError onRetry={load}>The officers and committees could not be loaded.</LoadError>
        : tab === 'committees' ? <CommitteesManager committees={officers ? committees : null} officers={officers ?? []} onChanged={load} /> : (
          <>
            <div className="flex flex-wrap gap-2">
              <SelectField label="Organization" className="w-full sm:w-64" value={org} onChange={setOrg}>
                {ORGS.map(name => <option key={name} value={name}>{name}</option>)}
              </SelectField>
              <SelectField label="Academic year" className="flex-1 sm:w-44 sm:flex-none" value={term} onChange={setTerm}>
                {terms.map(value => <option key={value} value={value}>AY {value}</option>)}
              </SelectField>
              <Button variant="primary" className="sm:ml-auto" onClick={() => setEditing('new')}><Plus size={16} aria-hidden="true" /> Add officer</Button>
            </div>

            <div className="overflow-hidden rounded-xl border border-line bg-card">
              {!officers ? <SkeletonRows rows={6} label="Loading officers" /> : shown.length === 0 ? (
                <EmptyNote icon={Users} title="No officers listed">Add the officers of {org} for AY {term}.</EmptyNote>
              ) : (
                <ol className="divide-y divide-line">
                  {shown.map((officer, index) => (
                    <li key={officer.id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 sm:flex-nowrap sm:px-4 ${officer.is_active ? '' : 'bg-admin-bg'}`}>
                      <div className="flex shrink-0 flex-col">
                        <OrderButton label={`Move ${officer.name} up`} disabled={index === 0 || busyId !== null} onClick={() => void move(officer, 'up')} up />
                        <OrderButton label={`Move ${officer.name} down`} disabled={index === shown.length - 1 || busyId !== null} onClick={() => void move(officer, 'down')} />
                      </div>
                      <Avatar name={officer.name} url={officer.photo_url} />
                      <div className="min-w-0 flex-1 basis-40">
                        <p className="flex flex-wrap items-center gap-x-2 text-base font-bold break-words text-ink">
                          {officer.name} {!officer.is_active && <Tag>Resigned, not on the website</Tag>}
                        </p>
                        <p className="text-sm text-ink-soft">{officer.position}</p>
                      </div>
                      <div className="flex w-full justify-end gap-1 sm:ml-auto sm:w-auto">
                        {officer.is_active
                          ? <Button size="sm" variant="ghost" onClick={() => setResigning(officer)} aria-label={`Mark ${officer.name} as resigned`}>Mark as resigned</Button>
                          : <Button size="sm" variant="ghost" loading={busyId === officer.id} onClick={() => void setActive(officer, true)} aria-label={`Restore ${officer.name}`}>Restore</Button>}
                        <Button size="sm" onClick={() => setEditing(officer)} aria-label={`Edit ${officer.name}`}>Edit</Button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <p className="text-sm text-ink-soft">The website shows them in this order.</p>
          </>
        )}

      {editing && (
        <OfficerDialog
          officer={editing === 'new' ? null : editing}
          start={{ term, organization: org }}
          terms={terms}
          committees={committees}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); void load(); }}
        />
      )}
      {resigning && (
        <ConfirmDialog title={`Mark ${resigning.name} as resigned?`} confirmLabel="Mark as resigned" busy={busyId === resigning.id} onConfirm={() => void setActive(resigning, false)} onClose={() => setResigning(null)}>
          <p>The website stops showing them as {resigning.position}. Their record stays here, and you can restore it.</p>
          {headOf.length > 0 && <p className="mt-2">They are also removed as head of the {headOf.map(committee => committee.name).join(' and the ')}.</p>}
        </ConfirmDialog>
      )}
    </div>
  );
}

function OrderButton({ label, up, disabled, onClick }: { label: string; up?: boolean; disabled: boolean; onClick: () => void }) {
  const Icon = up ? ChevronUp : ChevronDown;
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className="grid h-8 w-11 place-items-center rounded-lg text-ink-soft hover:bg-forest/8 hover:text-ink focus-visible:outline-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:opacity-30 md:h-6 md:w-8">
      <Icon size={18} aria-hidden="true" />
    </button>
  );
}

interface OfficerDialogProps {
  officer: Officer | null;
  start: { term: string; organization: string };
  terms: string[];
  committees: Committee[];
  onClose: () => void;
  onSaved: () => void;
}

interface Suggestion { id: string; full_name: string | null; email: string | null }

function OfficerDialog({ officer, start, terms, committees, onClose, onSaved }: OfficerDialogProps) {
  const { showToast } = useAdmin();
  const [form, setForm] = useState({
    name: officer?.name ?? '',
    position: officer?.position ?? '',
    committee_id: officer?.committee_id ?? '',
    term: officer?.term ?? start.term,
    organization: officer?.organization ?? start.organization,
    email: officer?.email ?? '',
    quote: officer?.quote ?? '',
    photo_url: officer?.photo_url ?? '',
  });
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const pickedName = useRef(officer?.name ?? '');
  const formId = useId();
  const set = (next: Partial<typeof form>) => setForm(current => ({ ...current, ...next }));
  const shownPhoto = preview ?? form.photo_url;

  useEffect(() => {
    if (!photo) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  // Students already on the portal, so the name and email match their account.
  useEffect(() => {
    const search = form.name.trim();
    if (officer || search.length < 2 || search === pickedName.current) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const { data } = await supabase.rpc('search_users', { p_search: search, p_limit: 5 });
      if (!cancelled) setSuggestions((data ?? []) as Suggestion[]);
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [form.name, officer]);

  const choosePhoto = (file: File | undefined) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) showToast('Use a JPG, PNG or WebP photo.', 'error');
    else if (file.size > 10 * 1024 * 1024) showToast('That photo is larger than 10 MB.', 'error');
    else setPhoto(file);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    let uploaded: MediaAsset | null = null;
    try {
      if (photo) {
        const result = await uploadOptimizedImage(photo, { category: 'officer', bucket: 'gallery-images', folder: 'officers', entityType: 'officers', entityId: officer?.id });
        uploaded = result.asset;
      }
      const values = {
        ...form,
        name: form.name.trim(),
        position: form.position.trim(),
        committee_id: form.committee_id || null,
        photo_url: uploaded?.publicUrl ?? form.photo_url,
      };
      // A new officer, or one moved to another year or organization, goes last: the database picks the place.
      const { error } = officer
        ? await supabase.from('officers').update(values).eq('id', officer.id)
        : await supabase.from('officers').insert(values);
      if (error) throw error;
      if (officer?.photo_url && officer.photo_url !== values.photo_url) {
        await deleteManagedOptimizedImageByUrl(officer.photo_url, 'gallery-images').catch(failure => console.error('Failed to clean up replaced officer image:', failure));
      }
      showToast(officer ? `${values.name} was saved` : `${values.name} was added`);
      onSaved();
    } catch (failure) {
      if (uploaded) await deleteManagedOptimizedImage(uploaded).catch(() => undefined);
      console.error('Saving an officer failed:', failure);
      showToast(actionError(failure as { message?: string }, 'The officer could not be saved. Try again.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!officer) return;
    setBusy(true);
    const { error } = await supabase.from('officers').delete().eq('id', officer.id);
    if (error) {
      setBusy(false);
      showToast(actionError(error, `${officer.name} could not be deleted. Try again.`), 'error');
      return;
    }
    await deleteManagedOptimizedImageByUrl(officer.photo_url, 'gallery-images').catch(failure => console.error('Failed to clean up managed officer image:', failure));
    showToast(`${officer.name} was deleted`);
    onSaved();
  };

  if (deleting && officer) {
    return (
      <ConfirmDialog title={`Delete ${officer.name}?`} confirmLabel="Delete" danger busy={busy} onConfirm={remove} onClose={() => setDeleting(false)}>
        <p>This erases their record and photo. If they only left the position, mark them as resigned instead, so the record is kept.</p>
      </ConfirmDialog>
    );
  }

  return (
    <Dialog
      title={officer ? 'Edit officer' : 'Add officer'}
      onClose={busy ? () => {} : onClose}
      footer={<>
        {officer && <Button variant="dangerQuiet" className="mr-auto" disabled={busy} onClick={() => setDeleting(true)}>Delete</Button>}
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="primary" type="submit" form={formId} loading={busy}>Save</Button>
      </>}
    >
      <form id={formId} onSubmit={save} className="space-y-4">
        <div>
          <Field label="Full name">
            {id => <input id={id} required maxLength={120} autoComplete="off" className={controlClass} value={form.name} onChange={event => set({ name: event.target.value })} />}
          </Field>
          {suggestions.length > 0 && (
            <ul aria-label="Students with this name" className="mt-1.5 overflow-hidden rounded-lg border border-line">
              {suggestions.map(person => (
                <li key={person.id}>
                  <button
                    type="button"
                    onClick={() => {
                      pickedName.current = person.full_name ?? '';
                      set({ name: person.full_name ?? '', email: person.email ?? '' });
                      setSuggestions([]);
                    }}
                    className="block min-h-11 w-full px-3 py-1.5 text-left text-sm hover:bg-admin-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest"
                  >
                    <span className="font-semibold">{person.full_name || 'No name yet'}</span> <span className="text-ink-soft">{person.email}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Position">
            {id => <input id={id} required maxLength={120} className={controlClass} value={form.position} placeholder="Secretary" onChange={event => set({ position: event.target.value })} />}
          </Field>
          <Field label="Committee">
            {id => (
              <select id={id} className={controlClass} value={form.committee_id} onChange={event => set({ committee_id: event.target.value })}>
                <option value="">None (executive board)</option>
                {committees.map(committee => <option key={committee.id} value={committee.id}>{committee.name}</option>)}
              </select>
            )}
          </Field>
          <Field label="Organization">
            {id => (
              <select id={id} className={controlClass} value={form.organization} onChange={event => set({ organization: event.target.value })}>
                {ORGS.map(name => <option key={name} value={name}>{name}</option>)}
              </select>
            )}
          </Field>
          <Field label="Academic year">
            {id => (
              <select id={id} className={controlClass} value={form.term} onChange={event => set({ term: event.target.value })}>
                {terms.map(value => <option key={value} value={value}>AY {value}</option>)}
              </select>
            )}
          </Field>
        </div>

        <div className="flex items-center gap-4">
          <span className="grid size-18 shrink-0 place-items-center overflow-hidden rounded-full bg-mint text-sm text-ink-soft">
            {shownPhoto ? <img src={shownPhoto} alt="Their photo" width={72} height={72} referrerPolicy="no-referrer" className="size-full object-cover" /> : 'No photo'}
          </span>
          <Field label="Photo" className="min-w-0 flex-1" hint="JPG, PNG or WebP. It is made smaller for you.">
            {id => (
              <input
                id={id}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={event => choosePhoto(event.target.files?.[0])}
                className="block w-full text-sm text-ink-soft file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-forest/25 file:bg-card file:px-4 file:text-sm file:font-semibold file:text-ink md:file:min-h-10"
              />
            )}
          </Field>
          {shownPhoto && <Button size="sm" variant="ghost" onClick={() => { setPhoto(null); set({ photo_url: '' }); }}>Remove</Button>}
        </div>

        <Field label="Email" hint="Shown on the website. Leave it empty to hide it.">
          {id => <input id={id} type="email" maxLength={200} className={controlClass} value={form.email} onChange={event => set({ email: event.target.value })} />}
        </Field>
        <Field label="Quote">
          {id => <input id={id} maxLength={300} className={controlClass} value={form.quote} onChange={event => set({ quote: event.target.value })} />}
        </Field>
      </form>
    </Dialog>
  );
}
