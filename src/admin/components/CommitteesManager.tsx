import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { Camera, Images, Plus, Users } from 'lucide-react';
import { WELFARE_SLUG } from '../../lib/committeeTiers';
import { removeCommitteePhoto } from '../../lib/committeePhotos';
import { supabase } from '../../lib/supabase';
import type { Committee, CommitteeMember, CommitteeSubteam, Officer } from '../../types/database';
import { useAdmin } from '../AdminContext';
import { newNames } from '../committeeNames';
import Button from '../ui/Button';
import Dialog, { ConfirmDialog } from '../ui/Dialog';
import { EmptyNote, LoadError, SkeletonRows } from '../ui/Feedback';
import { controlClass, Field, SelectField } from '../ui/Field';
import { actionError } from '../ui/format';
import { PhotoField, PhotosDialog } from './CommitteePhotoUpload';

interface CommitteesManagerProps {
  /** null while loading. */
  committees: Committee[] | null;
  officers: Officer[];
  onChanged: () => Promise<void> | void;
}

interface People { teams: CommitteeSubteam[]; members: CommitteeMember[] }

/** Each committee with its head, teams and members, as the public About page shows them. */
export default function CommitteesManager({ committees, officers, onChanged }: CommitteesManagerProps) {
  const [people, setPeople] = useState<People | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosenId, setChosenId] = useState('');
  const [editing, setEditing] = useState<'new' | 'committee' | null>(null);
  const [adding, setAdding] = useState(false);
  const [member, setMember] = useState<CommitteeMember | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    const [teams, members] = await Promise.all([
      supabase.from('committee_subteams').select('id, committee_id, name, description, display_order').order('display_order'),
      supabase.from('committee_members').select('id, committee_id, subteam_id, full_name, role, display_order, photo_key').order('display_order').order('full_name'),
    ]);
    const error = teams.error ?? members.error;
    setFailed(Boolean(error));
    if (!error) setPeople({ teams: (teams.data ?? []) as CommitteeSubteam[], members: (members.data ?? []) as CommitteeMember[] });
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (failed) return <LoadError onRetry={load}>The committee members could not be loaded.</LoadError>;
  if (!committees || !people) return <div className="rounded-xl border border-line bg-card"><SkeletonRows rows={6} label="Loading committees" /></div>;

  const committee = committees.find(item => item.id === chosenId) ?? committees[0];
  const teams = committee ? people.teams.filter(team => team.committee_id === committee.id) : [];
  const members = committee ? people.members.filter(person => person.committee_id === committee.id) : [];
  const countOf = (id: string) => people.members.filter(person => person.committee_id === id).length;
  const groups = [
    { id: null as string | null, name: teams.length > 0 ? 'No team' : '', people: members.filter(person => !person.subteam_id) },
    ...teams.map(team => ({ id: team.id as string | null, name: team.name, people: members.filter(person => person.subteam_id === team.id) })),
  ].filter(group => group.people.length > 0);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <div className="space-y-2">
        {committees.length > 0 && (
          <SelectField label="Committee" className="lg:hidden" value={committee?.id ?? ''} onChange={setChosenId}>
            {committees.map(item => <option key={item.id} value={item.id}>{item.name} ({countOf(item.id)})</option>)}
          </SelectField>
        )}
        <ul className="hidden overflow-hidden rounded-xl border border-line bg-card lg:block">
          {committees.map(item => {
            const active = item.id === committee?.id;
            return (
              <li key={item.id}>
                <button type="button" aria-pressed={active} onClick={() => setChosenId(item.id)} className={`flex min-h-11 w-full items-center justify-between gap-3 px-4 text-left text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest ${active ? 'bg-mint font-bold text-ink' : 'text-ink hover:bg-admin-bg'}`}>
                  {item.name} <span className="text-ink-soft tabular-nums">{countOf(item.id)}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <Button variant="ghost" size="sm" onClick={() => setEditing('new')}><Plus size={16} aria-hidden="true" /> New committee</Button>
      </div>

      {!committee ? <EmptyNote icon={Users} title="No committees yet">Add the first one.</EmptyNote> : (
        <section aria-label={committee.name} className="rounded-xl border border-line bg-card">
          <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 pb-5 sm:px-5">
            <div className="min-w-0 flex-1 basis-64">
              <h2 className="text-lg font-bold text-ink">{committee.name}</h2>
              {committee.slug === WELFARE_SLUG
                ? <p className="mt-1 text-sm text-ink">Heads: <span className="text-ink-soft">all the Year Level Representatives (automatic)</span></p>
                : <p className="mt-1 text-sm text-ink">Head: {committee.head_name || <span className="text-ink-soft">nobody yet</span>}</p>}
              {committee.description && <p className="mt-2 max-w-prose text-sm leading-relaxed text-ink-soft">{committee.description}</p>}
            </div>
            <Button size="sm" onClick={() => setEditing('committee')}>Edit details</Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-line bg-admin-bg px-4 py-2 sm:px-5">
            <h3 className="text-sm font-bold text-ink">{members.length} {members.length === 1 ? 'member' : 'members'}</h3>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setUploading(true)}><Images size={16} aria-hidden="true" /> Upload photos</Button>
              <Button size="sm" variant="primary" onClick={() => setAdding(true)}><Plus size={16} aria-hidden="true" /> Add members</Button>
            </div>
          </div>
          {members.length === 0 ? (
            <EmptyNote icon={Users} title="No members listed">Add their names and the About page shows them under this committee.</EmptyNote>
          ) : groups.map(group => (
            <div key={group.id ?? 'none'} className="border-b border-line last:border-b-0">
              {group.name && <h4 className="px-4 pt-3 text-sm font-semibold text-ink-soft sm:px-5">{group.name}</h4>}
              <ul className="divide-y divide-line">
                {group.people.map(person => (
                  <li key={person.id} className="flex min-h-12 items-center gap-3 px-4 py-1 sm:px-5">
                    <p className="min-w-0 flex-1 text-sm break-words">
                      <span className="font-semibold text-ink">{person.full_name}</span>
                      <span className="text-ink-soft">, {person.role}</span>
                      {person.photo_key && <Camera size={14} aria-label="Has a photo" className="ml-2 inline align-[-2px] text-leaf" />}
                    </p>
                    <Button size="sm" variant="ghost" onClick={() => setMember(person)} aria-label={`Edit ${person.full_name}`}>Edit</Button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {adding && committee && (
        <AddMembersDialog committee={committee} teams={teams} members={members} onClose={() => setAdding(false)} onDone={() => { setAdding(false); void load(); }} />
      )}
      {member && (
        <MemberDialog member={member} teams={teams} onClose={() => { setMember(null); void load(); }} onDone={() => { setMember(null); void load(); }} />
      )}
      {uploading && (
        <PhotosDialog members={people.members} committeeNames={new Map(committees.map(item => [item.id, item.name]))} onClose={() => setUploading(false)} onDone={() => void load()} />
      )}
      {editing && (
        <CommitteeDialog
          committee={editing === 'new' ? null : committee ?? null}
          teams={editing === 'new' ? [] : teams}
          memberCount={editing === 'new' ? 0 : members.length}
          photoMemberIds={editing === 'new' ? [] : members.filter(person => person.photo_key).map(person => person.id)}
          nextOrder={Math.max(0, ...committees.map(item => item.display_order)) + 1}
          officers={officers}
          onClose={() => setEditing(null)}
          onDone={async id => {
            setEditing(null);
            await Promise.all([onChanged(), load()]);
            if (id) setChosenId(id);
          }}
        />
      )}
    </div>
  );
}

function AddMembersDialog({ committee, teams, members, onClose, onDone }: { committee: Committee; teams: CommitteeSubteam[]; members: CommitteeMember[]; onClose: () => void; onDone: () => void }) {
  const { showToast } = useAdmin();
  const [text, setText] = useState('');
  const [role, setRole] = useState('Member');
  const [team, setTeam] = useState('');
  const [busy, setBusy] = useState(false);
  const formId = useId();
  const { names, repeated } = newNames(text, members.map(person => person.full_name));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (names.length === 0) return;
    setBusy(true);
    const start = Math.max(0, ...members.map(person => person.display_order));
    const { error } = await supabase.from('committee_members').insert(names.map((full_name, index) => ({
      committee_id: committee.id, subteam_id: team || null, full_name, role: role.trim() || 'Member', display_order: start + index + 1,
    })));
    setBusy(false);
    if (error) {
      showToast(actionError(error, 'The members could not be added. Try again.'), 'error');
      return;
    }
    showToast(`${names.length} ${names.length === 1 ? 'member' : 'members'} added`);
    onDone();
  };

  return (
    <Dialog
      title={`Add members to the ${committee.name}`}
      onClose={onClose}
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" type="submit" form={formId} loading={busy} disabled={names.length === 0}>{names.length > 0 ? `Add ${names.length}` : 'Add'}</Button>
      </>}
    >
      <form id={formId} onSubmit={save} className="space-y-4">
        <Field
          label="Names, one on each line"
          hint={repeated > 0 ? `${repeated} ${repeated === 1 ? 'name is' : 'names are'} already listed and will be left out.` : 'You can paste a whole column from a spreadsheet. Only names and roles are shown publicly.'}
        >
          {id => <textarea id={id} data-autofocus required rows={8} className={`${controlClass} py-2 leading-relaxed`} value={text} placeholder={'Juan A. Dela Cruz\nMaria B. Santos'} onChange={event => setText(event.target.value)} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Their role">
            {id => <input id={id} required maxLength={80} className={controlClass} value={role} onChange={event => setRole(event.target.value)} />}
          </Field>
          {teams.length > 0 && <TeamField teams={teams} value={team} onChange={setTeam} />}
        </div>
      </form>
    </Dialog>
  );
}

function MemberDialog({ member, teams, onClose, onDone }: { member: CommitteeMember; teams: CommitteeSubteam[]; onClose: () => void; onDone: () => void }) {
  const { showToast } = useAdmin();
  const [name, setName] = useState(member.full_name);
  const [role, setRole] = useState(member.role);
  const [team, setTeam] = useState(member.subteam_id ?? '');
  const [busy, setBusy] = useState(false);
  const formId = useId();

  const finish = (error: { message?: string; code?: string } | null, done: string) => {
    setBusy(false);
    if (error) {
      showToast(error.code === '23505' ? 'That name is already in this committee.' : actionError(error, 'That could not be saved. Try again.'), 'error');
      return;
    }
    showToast(done);
    onDone();
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const { error } = await supabase.from('committee_members').update({ full_name: name.trim(), role: role.trim() || 'Member', subteam_id: team || null }).eq('id', member.id);
    finish(error, `${name.trim()} was saved`);
  };

  const remove = async () => {
    setBusy(true);
    // Take the photo file out of storage first; a failure here only leaves a small unused file behind.
    if (member.photo_key) await removeCommitteePhoto(member.id).catch(() => undefined);
    const { error } = await supabase.from('committee_members').delete().eq('id', member.id);
    finish(error, `${member.full_name} was removed`);
  };

  return (
    <Dialog
      title="Edit member"
      size="sm"
      onClose={onClose}
      footer={<>
        <Button variant="dangerQuiet" className="mr-auto" disabled={busy} onClick={() => void remove()}>Remove</Button>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" type="submit" form={formId} loading={busy}>Save</Button>
      </>}
    >
      <form id={formId} onSubmit={save} className="space-y-4">
        <Field label="Full name">
          {id => <input id={id} required maxLength={120} className={controlClass} value={name} onChange={event => setName(event.target.value)} />}
        </Field>
        <Field label="Role">
          {id => <input id={id} required maxLength={80} className={controlClass} value={role} onChange={event => setRole(event.target.value)} />}
        </Field>
        {teams.length > 0 && <TeamField teams={teams} value={team} onChange={setTeam} />}
      </form>
      <div className="mt-5 border-t border-line pt-4"><PhotoField member={member} onChanged={() => undefined} /></div>
    </Dialog>
  );
}

function TeamField({ teams, value, onChange }: { teams: CommitteeSubteam[]; value: string; onChange: (value: string) => void }) {
  return (
    <Field label="Team">
      {id => (
        <select id={id} className={controlClass} value={value} onChange={event => onChange(event.target.value)}>
          <option value="">No team</option>
          {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>
      )}
    </Field>
  );
}

interface CommitteeDialogProps {
  committee: Committee | null;
  teams: CommitteeSubteam[];
  memberCount: number;
  /** Members who have a photo file, to be taken out of storage if the committee is deleted. */
  photoMemberIds: string[];
  nextOrder: number;
  officers: Officer[];
  onClose: () => void;
  onDone: (id?: string) => void;
}

interface TeamDraft { key: string; id: string | null; name: string; description: string }

const slugOf = (name: string) => name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

function CommitteeDialog({ committee, teams, memberCount, photoMemberIds, nextOrder, officers, onClose, onDone }: CommitteeDialogProps) {
  const { showToast } = useAdmin();
  const [form, setForm] = useState({
    name: committee?.name ?? '',
    head_name: committee?.head_name ?? '',
    description: committee?.description ?? '',
    duties: (committee?.responsibilities ?? []).join('\n'),
  });
  const [drafts, setDrafts] = useState<TeamDraft[]>(teams.map(team => ({ key: team.id, id: team.id, name: team.name, description: team.description ?? '' })));
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const formId = useId();
  const headListId = useId();
  const set = (next: Partial<typeof form>) => setForm(current => ({ ...current, ...next }));
  const setTeam = (key: string, next: Partial<TeamDraft>) => setDrafts(current => current.map(draft => (draft.key === key ? { ...draft, ...next } : draft)));

  const saveTeams = async (committeeId: string) => {
    const kept = drafts.filter(draft => draft.name.trim());
    const removed = teams.filter(team => !kept.some(draft => draft.id === team.id)).map(team => team.id);
    if (removed.length > 0) {
      const { error } = await supabase.from('committee_subteams').delete().in('id', removed);
      if (error) throw error;
    }
    for (const [index, draft] of kept.entries()) {
      const values = { name: draft.name.trim(), description: draft.description.trim() || null, display_order: index + 1 };
      const before = teams.find(team => team.id === draft.id);
      if (before && before.name === values.name && before.description === values.description && before.display_order === values.display_order) continue;
      const { error } = draft.id
        ? await supabase.from('committee_subteams').update(values).eq('id', draft.id)
        : await supabase.from('committee_subteams').insert({ ...values, committee_id: committeeId });
      if (error) throw error;
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const values = {
      name: form.name.trim(),
      head_name: form.head_name.trim() || null,
      description: form.description.trim() || null,
      responsibilities: form.duties.split('\n').map(line => line.trim()).filter(Boolean),
    };
    try {
      let id = committee?.id;
      if (id) {
        const { error } = await supabase.from('committees').update(values).eq('id', id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from('committees').insert({ ...values, slug: slugOf(values.name), icon: 'users', display_order: nextOrder }).select('id').single();
        if (error) throw error;
        id = (data as { id: string }).id;
      }
      await saveTeams(id);
      showToast(committee ? `The ${values.name} was saved` : `The ${values.name} was added`);
      onDone(id);
    } catch (failure) {
      const error = failure as { message?: string; code?: string };
      showToast(error.code === '23505' ? 'There is already a committee with that name.' : actionError(error, 'The committee could not be saved. Try again.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!committee) return;
    setBusy(true);
    await Promise.all(photoMemberIds.map(id => removeCommitteePhoto(id).catch(() => undefined)));
    const { error } = await supabase.from('committees').delete().eq('id', committee.id);
    setBusy(false);
    if (error) {
      showToast(actionError(error, 'The committee could not be deleted. Try again.'), 'error');
      return;
    }
    showToast(`The ${committee.name} was deleted`);
    onDone();
  };

  if (deleting && committee) {
    return (
      <ConfirmDialog title={`Delete the ${committee.name}?`} confirmLabel="Delete" danger busy={busy} onConfirm={remove} onClose={() => setDeleting(false)}>
        <p>It disappears from the About page{memberCount > 0 && <>, together with its list of <strong>{memberCount} {memberCount === 1 ? 'member' : 'members'}</strong></>}. This cannot be undone.</p>
      </ConfirmDialog>
    );
  }

  return (
    <Dialog
      title={committee ? 'Edit committee' : 'New committee'}
      onClose={busy ? () => {} : onClose}
      footer={<>
        {committee && <Button variant="dangerQuiet" className="mr-auto" disabled={busy} onClick={() => setDeleting(true)}>Delete</Button>}
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="primary" type="submit" form={formId} loading={busy}>Save</Button>
      </>}
    >
      <form id={formId} onSubmit={save} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Committee name">
            {id => <input id={id} required maxLength={80} className={controlClass} value={form.name} placeholder="Welfare Committee" onChange={event => set({ name: event.target.value })} />}
          </Field>
          <Field label="Head" hint="Leave empty if nobody has the post.">
            {id => <input id={id} list={headListId} maxLength={120} autoComplete="off" className={controlClass} value={form.head_name} onChange={event => set({ head_name: event.target.value })} />}
          </Field>
          <datalist id={headListId}>
            {[...new Set(officers.filter(officer => officer.is_active !== false).map(officer => officer.name))].map(name => <option key={name} value={name} />)}
          </datalist>
        </div>
        <Field label="What it does">
          {id => <textarea id={id} rows={3} maxLength={1000} className={`${controlClass} py-2 leading-relaxed`} value={form.description} onChange={event => set({ description: event.target.value })} />}
        </Field>
        <Field label="Responsibilities, one on each line">
          {id => <textarea id={id} rows={4} maxLength={2000} className={`${controlClass} py-2 leading-relaxed`} value={form.duties} onChange={event => set({ duties: event.target.value })} />}
        </Field>
        <fieldset>
          <legend className="pb-1.5 text-sm font-semibold text-ink">Teams inside the committee</legend>
          <div className="space-y-2">
            {drafts.map((draft, index) => (
              <div key={draft.key} className="space-y-2 rounded-lg border border-line p-3">
                <div className="flex gap-2">
                  <input aria-label={`Team ${index + 1} name`} maxLength={80} className={controlClass} value={draft.name} placeholder="Creatives Team" onChange={event => setTeam(draft.key, { name: event.target.value })} />
                  <Button variant="ghost" onClick={() => setDrafts(current => current.filter(item => item.key !== draft.key))} aria-label={`Remove ${draft.name || `team ${index + 1}`}`}>Remove</Button>
                </div>
                <input aria-label={`Team ${index + 1} description`} maxLength={300} className={controlClass} value={draft.description} placeholder="What this team does" onChange={event => setTeam(draft.key, { description: event.target.value })} />
              </div>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setDrafts(current => [...current, { key: crypto.randomUUID(), id: null, name: '', description: '' }])}><Plus size={16} aria-hidden="true" /> Add a team</Button>
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}
