import { useEffect, useId, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAdmin } from '../AdminContext';
import Button from '../ui/Button';
import Dialog from '../ui/Dialog';
import { EmptyNote, LoadError, SkeletonRows } from '../ui/Feedback';
import { controlClass } from '../ui/Field';
import Notice from '../ui/Notice';

interface Target { id: string; email: string | null; full_name: string | null }

// The server also lists any address that starts with "test". A real student can have one
// (Testa, Testado), so only the load-test accounts start out ticked.
const isLoadTest = (target: Target) => !target.email || /^loadtest/i.test(target.email);

/** Removes the accounts left over from load testing, after showing exactly which ones. */
export default function TestAccountsDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { showToast } = useAdmin();
  const [targets, setTargets] = useState<Target[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [typed, setTyped] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const typedId = useId();
  const busy = progress !== null;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setFailed(false);
      const { data, error } = await supabase.rpc('list_loadtest_account_ids');
      const ids = ((data ?? []) as { user_id: string }[]).map(row => row.user_id);
      const found = new Map<string, Target>();
      let profileError = error;
      for (let index = 0; index < ids.length && !profileError; index += 100) {
        const result = await supabase.from('profiles').select('id, email, full_name').in('id', ids.slice(index, index + 100));
        profileError = result.error;
        for (const row of (result.data ?? []) as Target[]) found.set(row.id, row);
      }
      if (cancelled) return;
      if (profileError) {
        setFailed(true);
        return;
      }
      const list = ids.map(id => found.get(id) ?? { id, email: null, full_name: null });
      setTargets(list);
      setSelected(new Set(list.filter(isLoadTest).map(target => target.id)));
    }
    void load();
    return () => { cancelled = true; };
  }, [attempt]);

  const toggle = (id: string) => setSelected(current => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const remove = async () => {
    const ids = [...selected];
    let deleted = 0;
    setProgress(0);
    // One at a time: the function also removes each account's files.
    for (const userId of ids) {
      const { data, error } = await supabase.functions.invoke('delete-user', { body: { userId } });
      if (!error && data?.deleted) deleted += 1;
      setProgress(current => (current ?? 0) + 1);
    }
    const missed = ids.length - deleted;
    showToast(`${deleted} test ${deleted === 1 ? 'account' : 'accounts'} deleted${missed ? `. ${missed} could not be deleted, so try again.` : ''}`, missed ? 'error' : 'success');
    onDone();
  };

  return (
    <Dialog
      title="Clean up test accounts"
      onClose={busy ? () => {} : onClose}
      footer={targets && targets.length > 0 ? <>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="danger" loading={busy} disabled={selected.size === 0 || typed.trim().toLowerCase() !== 'delete'} onClick={() => void remove()}>
          {busy ? `Deleting ${progress} of ${selected.size}` : `Delete ${selected.size}`}
        </Button>
      </> : <Button onClick={onClose}>Close</Button>}
    >
      {failed ? <LoadError onRetry={() => setAttempt(value => value + 1)}>The test accounts could not be loaded.</LoadError>
        : !targets ? <SkeletonRows rows={3} label="Looking for test accounts" />
          : targets.length === 0 ? <EmptyNote icon={CheckCircle2} title="No test accounts">Nothing to clean up.</EmptyNote> : (
            <div className="space-y-4">
              <Notice>Check every name. Accounts that only start with &ldquo;test&rdquo; may be real students, so those are not ticked.</Notice>
              <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                {targets.map(target => (
                  <li key={target.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-admin-bg">
                      <input type="checkbox" className="size-5 accent-forest" checked={selected.has(target.id)} disabled={busy} onChange={() => toggle(target.id)} />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-ink">{target.full_name?.trim() || target.email || 'Unfinished deletion'}</span>
                        {target.email && <span className="block truncate text-ink-soft">{target.email}</span>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <div>
                <label htmlFor={typedId} className="block pb-1.5 text-sm font-semibold">Type delete to confirm</label>
                <input id={typedId} className={controlClass} value={typed} autoComplete="off" disabled={busy} onChange={event => setTyped(event.target.value)} />
              </div>
            </div>
          )}
    </Dialog>
  );
}
