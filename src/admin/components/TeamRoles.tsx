import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, SearchX } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import { ROLE_LABELS, type UserRole } from '../../types/database';
import { accountName, accountState, roleOpens, STAFF_ROLES, type Account, type AccountListing } from '../accounts';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import Dialog from '../ui/Dialog';
import { EmptyNote, LoadError, SkeletonRows } from '../ui/Feedback';
import { SearchField } from '../ui/Field';
import { classLabel } from '../ui/format';
import Tag from '../ui/Tag';
import RoleDialog from './RoleDialog';

/** Every role, what it opens, and who holds it, so a role nobody holds is easy to see. */
export default function TeamRoles() {
  const { profile } = useAuth();
  const [staff, setStaff] = useState<Account[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState<{ role?: UserRole } | null>(null);
  const [editing, setEditing] = useState<{ account: Account; role?: UserRole } | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('list_accounts', { p_role: 'staff', p_limit: 100 });
    setFailed(Boolean(error));
    if (!error) setStaff((data as AccountListing).rows);
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">{staff ? `${staff.length} ${staff.length === 1 ? 'person' : 'people'} on the team` : 'Loading the team'}</p>
        <Button variant="primary" onClick={() => setAdding({})}><Plus size={16} aria-hidden="true" /> Add a team member</Button>
      </div>

      {failed ? <LoadError onRetry={load}>The team could not be loaded.</LoadError> : (
        <div className="overflow-hidden rounded-xl border border-line bg-card">
          {!staff ? <SkeletonRows rows={5} label="Loading the team" /> : (
            <div className="divide-y divide-line">
              {STAFF_ROLES.map(role => {
                const people = staff.filter(account => account.role === role);
                return (
                  <section key={role} aria-label={ROLE_LABELS[role]} className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-3 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
                    <div>
                      <h2 className="text-base font-bold text-ink">{ROLE_LABELS[role]}</h2>
                      <p className="mt-0.5 text-sm leading-relaxed text-ink-soft">{roleOpens(role)}</p>
                    </div>
                    <div className="min-w-0">
                      {people.length > 0 && (
                        <ul>
                          {people.map(account => {
                            const state = accountState(account);
                            const isSelf = account.id === profile?.id;
                            return (
                              <li key={account.id} className="flex min-h-13 items-center gap-3">
                                <Avatar name={accountName(account)} url={account.avatar_url} size="sm" />
                                <div className="min-w-0 flex-1 text-sm">
                                  <p className="flex items-center gap-2 font-semibold text-ink">
                                    <span className="truncate">{accountName(account)}{isSelf && ' (you)'}</span>
                                    {state.label !== 'Verified' && <Tag tone={state.tone}>{state.label}</Tag>}
                                  </p>
                                  <p className="truncate text-ink-soft">{account.position || account.email}</p>
                                </div>
                                {!isSelf && <Button size="sm" variant="ghost" onClick={() => setEditing({ account })} aria-label={`Change ${accountName(account)}'s role`}>Change</Button>}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      <Button size="sm" variant="ghost" className="-ml-3 text-ink-soft" onClick={() => setAdding({ role })} aria-label={`Add someone as ${ROLE_LABELS[role]}`}>
                        <Plus size={16} aria-hidden="true" /> {people.length > 0 ? 'Add' : 'Nobody yet. Add someone'}
                      </Button>
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {adding && (
        <PersonPicker
          onClose={() => setAdding(null)}
          onPick={account => { setEditing({ account, role: adding.role }); setAdding(null); }}
        />
      )}
      {editing && (
        <RoleDialog
          account={editing.account}
          initialRole={editing.role}
          onClose={() => setEditing(null)}
          onDone={() => { setEditing(null); void load(); }}
        />
      )}
    </div>
  );
}

/** Finds a student among every account, not only the first fifty. */
function PersonPicker({ onPick, onClose }: { onPick: (account: Account) => void; onClose: () => void }) {
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<Account[] | null>(null);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);
  const term = search.trim();

  const find = useCallback(async () => {
    const id = ++request.current;
    const { data, error } = await supabase.rpc('list_accounts', { p_role: 'student', p_search: term || null, p_limit: 20 });
    if (id !== request.current) return;
    setFailed(Boolean(error));
    if (!error) setResults((data as AccountListing).rows);
  }, [term]);

  useEffect(() => {
    const timer = setTimeout(() => void find(), term ? 250 : 0);
    return () => clearTimeout(timer);
  }, [find, term]);

  return (
    <Dialog title="Add a team member" onClose={onClose}>
      <SearchField label="Search students" startHere value={search} onChange={setSearch} placeholder="Name, email or student number" />
      <div className="mt-3 min-h-72 overflow-hidden rounded-lg border border-line">
        {failed ? <LoadError onRetry={find}>The students could not be loaded.</LoadError>
          : !results ? <SkeletonRows rows={4} label="Looking for students" />
            : results.length === 0 ? <EmptyNote icon={SearchX} title="No students match">They need to sign in to the portal once before they can get a role.</EmptyNote> : (
              <ul className="divide-y divide-line">
                {results.map(account => {
                  const state = accountState(account);
                  return (
                    <li key={account.id}>
                      <button type="button" onClick={() => onPick(account)} className="flex min-h-13 w-full items-center gap-3 px-3 py-2 text-left hover:bg-admin-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest">
                        <Avatar name={accountName(account)} url={account.avatar_url} size="sm" />
                        <span className="min-w-0 flex-1 text-sm">
                          <span className="block truncate font-semibold text-ink">{accountName(account)}</span>
                          <span className="block truncate text-ink-soft">{classLabel(account) || account.email}</span>
                        </span>
                        {state.label !== 'Verified' && <Tag tone={state.tone}>{state.label}</Tag>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
      </div>
    </Dialog>
  );
}
