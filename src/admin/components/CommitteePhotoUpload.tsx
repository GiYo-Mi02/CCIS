import { useMemo, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { matchPhotos } from '../../lib/committeePhotoMatch';
import { COMMITTEE_PHOTO_ACCEPT, committeePhotoUrl, removeCommitteePhoto, uploadCommitteePhoto } from '../../lib/committeePhotos';
import type { CommitteeMember } from '../../types/database';
import { useAdmin } from '../AdminContext';
import Button from '../ui/Button';
import Dialog from '../ui/Dialog';
import { controlClass } from '../ui/Field';

const problem = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

/** One member's photo: see it, replace it or take it off. Changes are saved at once. */
export function PhotoField({ member, onChanged }: { member: CommitteeMember; onChanged: () => void }) {
  const { showToast } = useAdmin();
  const [key, setKey] = useState(member.photo_key);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      setKey(await uploadCommitteePhoto(member.id, file));
      showToast(`The photo of ${member.full_name} was saved`);
      onChanged();
    } catch (error) {
      showToast(problem(error, 'The photo could not be saved. Try again.'), 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await removeCommitteePhoto(member.id);
      setKey(null);
      showToast(`The photo of ${member.full_name} was removed`);
      onChanged();
    } catch (error) {
      showToast(problem(error, 'The photo could not be removed. Try again.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <p className="pb-1.5 text-sm font-semibold text-ink">Photo</p>
      <div className="flex items-center gap-4">
        <div className="grid h-24 w-[4.8rem] shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-admin-bg text-ink-soft">
          {key ? <img src={committeePhotoUrl(key)} alt={`Photo of ${member.full_name}`} width={480} height={600} className="h-full w-full object-cover object-top" /> : <Camera size={22} aria-hidden="true" />}
        </div>
        <div className="flex flex-col items-start gap-2">
          <input ref={input} type="file" accept={COMMITTEE_PHOTO_ACCEPT} className="sr-only" aria-label={`Choose a photo of ${member.full_name}`} tabIndex={-1} onChange={event => void choose(event.target.files?.[0])} />
          <Button size="sm" loading={busy} onClick={() => input.current?.click()}>{key ? 'Replace photo' : 'Choose photo'}</Button>
          {key && <Button size="sm" variant="dangerQuiet" disabled={busy} onClick={() => void remove()}>Remove photo</Button>}
          <p className="max-w-60 text-xs leading-relaxed text-ink-soft">JPG, PNG or WebP. It is made small (about 90 KB) automatically.</p>
        </div>
      </div>
    </div>
  );
}

interface Row { id: string; file: File; chosen: string }
const SKIP = '';

/** Many photos at once: files are paired with members by file name ("Justin Maulion.jpg"), then checked and sent. */
export function PhotosDialog({ members, committeeNames, onClose, onDone }: {
  members: CommitteeMember[];
  committeeNames: Map<string, string>;
  onClose: () => void;
  onDone: () => void;
}) {
  const { showToast } = useAdmin();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Record<string, 'sent' | string>>({});
  const input = useRef<HTMLInputElement>(null);

  const sorted = useMemo(() => [...members].sort((a, b) => a.full_name.localeCompare(b.full_name)), [members]);
  const byId = useMemo(() => new Map(members.map(member => [member.id, member])), [members]);
  const label = (member: CommitteeMember) => `${member.full_name} (${committeeNames.get(member.committee_id) ?? 'committee'})`;

  const pick = (files: FileList | null) => {
    if (!files) return;
    const list = [...files];
    const matches = matchPhotos(list.map(file => ({ name: file.name, file })), members);
    setResults({});
    setRows(matches.map(match => ({
      id: crypto.randomUUID(), file: match.file.file, chosen: match.status === 'matched' ? match.member.id : SKIP,
    })));
  };

  const owners = rows.map(row => row.chosen).filter(Boolean);
  const duplicated = new Set(owners.filter((id, index) => owners.indexOf(id) !== index));
  const ready = rows.filter(row => row.chosen && !results[row.id]);
  const replacing = ready.filter(row => byId.get(row.chosen)?.photo_key).length;
  const failures = Object.values(results).filter(result => result !== 'sent').length;

  const send = async () => {
    setBusy(true);
    let sent = 0;
    for (const row of ready) {
      try {
        await uploadCommitteePhoto(row.chosen, row.file);
        sent += 1;
        setResults(current => ({ ...current, [row.id]: 'sent' }));
      } catch (error) {
        setResults(current => ({ ...current, [row.id]: problem(error, 'Not saved') }));
      }
    }
    setBusy(false);
    if (sent > 0) { showToast(`${sent} ${sent === 1 ? 'photo was' : 'photos were'} saved`); onDone(); }
  };

  return (
    <Dialog
      title="Upload photos"
      size="lg"
      onClose={busy ? () => {} : onClose}
      footer={<>
        <Button onClick={onClose} disabled={busy}>Close</Button>
        <Button variant="primary" loading={busy} disabled={ready.length === 0 || duplicated.size > 0} onClick={() => void send()}>
          {ready.length > 0 ? `Upload ${ready.length} ${ready.length === 1 ? 'photo' : 'photos'}` : 'Upload'}
        </Button>
      </>}
    >
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-ink-soft">
          Choose many pictures at once. Name each file after the person, such as <strong className="text-ink">Justin Maulion.jpg</strong>, and it is matched
          to them automatically. Check the list, fix any that did not match, then upload.
        </p>
        <input ref={input} type="file" multiple accept={COMMITTEE_PHOTO_ACCEPT} className="sr-only" aria-label="Choose photos" tabIndex={-1} onChange={event => pick(event.target.files)} />
        <Button disabled={busy} onClick={() => input.current?.click()}>{rows.length > 0 ? 'Choose different photos' : 'Choose photos'}</Button>

        {rows.length > 0 && (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {rows.map(row => {
              const result = results[row.id];
              const member = byId.get(row.chosen);
              return (
                <li key={row.id} className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
                  <p className="min-w-0 text-sm break-words text-ink">
                    {row.file.name} <span className="text-ink-soft">({Math.max(1, Math.round(row.file.size / 1024))} KB)</span>
                  </p>
                  <div className="min-w-0">
                    <select
                      aria-label={`Who is in ${row.file.name}`}
                      className={controlClass}
                      value={row.chosen}
                      disabled={busy || result === 'sent'}
                      onChange={event => setRows(current => current.map(item => (item.id === row.id ? { ...item, chosen: event.target.value } : item)))}
                    >
                      <option value={SKIP}>Skip this photo</option>
                      {sorted.map(person => <option key={person.id} value={person.id}>{label(person)}</option>)}
                    </select>
                    <p role={result && result !== 'sent' ? 'alert' : undefined} className={`mt-1 text-xs ${result && result !== 'sent' ? 'font-semibold text-admin-danger' : 'text-ink-soft'}`}>
                      {result === 'sent' ? 'Saved'
                        : result ? result
                        : !row.chosen ? 'No match yet. Choose the person or skip it.'
                        : duplicated.has(row.chosen) ? 'Two files are for this person. Skip one.'
                        : member?.photo_key ? 'Replaces their current photo' : 'Ready'}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {replacing > 0 && <p className="text-sm text-ink-soft">{replacing} {replacing === 1 ? 'photo replaces' : 'photos replace'} one that is already there.</p>}
        {failures > 0 && <p role="alert" className="text-sm font-semibold text-admin-danger">{failures} {failures === 1 ? 'photo was' : 'photos were'} not saved. Fix them above and upload again.</p>}
      </div>
    </Dialog>
  );
}
