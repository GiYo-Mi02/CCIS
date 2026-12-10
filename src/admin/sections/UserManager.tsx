import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronRight, SearchX } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import { ROLE_LABELS } from '../../types/database';
import { accountName, accountState, STAFF_ROLES, type Account, type AccountListing } from '../accounts';
import AccountDrawer from '../components/AccountDrawer';
import Pagination from '../components/Pagination';
import TestAccountsDialog from '../components/TestAccountsDialog';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import { EmptyNote, LoadError, SkeletonRows } from '../ui/Feedback';
import { SearchField, SelectField } from '../ui/Field';
import { classLabel, yearLabel } from '../ui/format';
import Tag from '../ui/Tag';

const PAGE_SIZE = 25;

interface Query { search: string; role: string; state: string; program: string; year: string; section: string; sort: string; page: number }

const NO_FILTERS = { search: '', role: '', state: '', program: '', year: '', section: '' };
const START: Query = { ...NO_FILTERS, sort: 'name', page: 1 };

export default function UserManager() {
  const { profile } = useAuth();
  const [query, setQuery] = useState<Query>(START);
  const [searchText, setSearchText] = useState('');
  const [listing, setListing] = useState<AccountListing | null>(null);
  const [failed, setFailed] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const request = useRef(0);

  const filtered = Object.keys(NO_FILTERS).some(key => query[key as keyof typeof NO_FILTERS]);
  const open = listing?.rows.find(account => account.id === openId);

  const change = useCallback((next: Partial<Query>) => setQuery(current => ({ ...current, page: 1, ...next })), []);

  useEffect(() => {
    const search = searchText.trim();
    if (search === query.search) return;
    const timer = setTimeout(() => change({ search }), 300);
    return () => clearTimeout(timer);
  }, [change, query.search, searchText]);

  const load = useCallback(async () => {
    const id = ++request.current;
    const { data, error } = await supabase.rpc('list_accounts', {
      p_search: query.search || null,
      p_role: query.role || null,
      p_state: query.state || null,
      p_program: query.program || null,
      p_year: query.year ? Number(query.year) : null,
      p_section: query.section || null,
      p_sort: query.sort,
      p_limit: PAGE_SIZE,
      p_offset: (query.page - 1) * PAGE_SIZE,
    });
    if (id !== request.current) return;
    setFailed(Boolean(error));
    if (!error) setListing(data as AccountListing);
  }, [query]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        <SearchField className="col-span-2 md:col-span-3 xl:col-span-6" label="Search accounts" value={searchText} onChange={setSearchText} placeholder="Name, email or student number" />
        <SelectField label="Role" value={query.role} onChange={role => change({ role })}>
          <option value="">All roles</option>
          <option value="staff">Everyone on the team</option>
          {STAFF_ROLES.map(role => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
          <option value="student">Students</option>
        </SelectField>
        <SelectField label="Account status" value={query.state} onChange={state => change({ state })}>
          <option value="">Any status</option>
          <option value="verified">Verified</option>
          <option value="waiting">Waiting for verification</option>
          <option value="incomplete">Profile not finished</option>
          <option value="returned">Returned</option>
          <option value="banned">Banned or suspended</option>
        </SelectField>
        <SelectField label="Program" value={query.program} onChange={program => change({ program, section: '' })}>
          <option value="">All programs</option>
          {listing?.programs.map(program => <option key={program} value={program}>{program}</option>)}
        </SelectField>
        <SelectField label="Year level" value={query.year} onChange={year => change({ year, section: '' })}>
          <option value="">All years</option>
          {[1, 2, 3, 4].map(year => <option key={year} value={year}>{yearLabel(year)}</option>)}
        </SelectField>
        <SelectField label="Section" value={query.section} onChange={section => change({ section })}>
          <option value="">All sections</option>
          {listing?.sections.map(section => <option key={section} value={section}>{section}</option>)}
        </SelectField>
        <SelectField label="Sort by" value={query.sort} onChange={sort => change({ sort })}>
          <option value="name">Name, A to Z</option>
          <option value="newest">Newest account</option>
          <option value="section">Program and section</option>
          <option value="number">Student number</option>
        </SelectField>
      </div>

      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 md:min-h-9">
        <p role="status" className="text-sm text-ink-soft">
          {listing ? `${listing.total.toLocaleString()} ${listing.total === 1 ? 'account' : 'accounts'}` : 'Loading accounts'}
        </p>
        {filtered && <Button variant="ghost" size="sm" onClick={() => { setSearchText(''); change(NO_FILTERS); }}>Clear filters</Button>}
      </div>

      {failed ? <LoadError onRetry={load}>The accounts could not be loaded.</LoadError> : (
        <div className="overflow-hidden rounded-xl border border-line bg-card">
          {!listing ? <SkeletonRows rows={8} label="Loading accounts" /> : listing.rows.length === 0 ? (
            <EmptyNote icon={SearchX} title="No accounts match">Try a different name or clear the filters.</EmptyNote>
          ) : (
            <ul className="divide-y divide-line">
              {listing.rows.map(account => (
                <AccountRow key={account.id} account={account} isSelf={account.id === profile?.id} onOpen={() => setOpenId(account.id)} />
              ))}
            </ul>
          )}
        </div>
      )}

      {listing && (
        <Pagination
          currentPage={query.page}
          totalPages={Math.max(1, Math.ceil(listing.total / PAGE_SIZE))}
          onPageChange={page => { change({ page }); window.scrollTo({ top: 0 }); }}
        />
      )}

      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => setCleaning(true)}>Clean up test accounts</Button>
      </div>

      {open && (
        <AccountDrawer
          key={open.id}
          account={open}
          isSelf={open.id === profile?.id}
          onClose={() => setOpenId(null)}
          onChanged={() => void load()}
        />
      )}
      {cleaning && <TestAccountsDialog onClose={() => setCleaning(false)} onDone={() => { setCleaning(false); void load(); }} />}
    </div>
  );
}

function AccountRow({ account, isSelf, onOpen }: { account: Account; isSelf: boolean; onOpen: () => void }) {
  const state = accountState(account);
  return (
    <li>
      <button type="button" onClick={onOpen} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-admin-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_11rem_auto]">
        <span className="flex min-w-0 items-center gap-3">
          <Avatar name={accountName(account)} url={account.avatar_url} />
          <span className="min-w-0">
            <span className="block truncate text-base font-bold text-ink">{accountName(account)}{isSelf && <span className="font-medium text-ink-soft"> (you)</span>}</span>
            <span className="block truncate text-sm text-ink-soft">{account.email}</span>
          </span>
        </span>
        <span className="hidden min-w-0 text-sm md:block">
          <span className="block font-semibold text-ink tabular-nums">{account.student_number || 'No student number'}</span>
          <span className="block truncate text-ink-soft">{classLabel(account) || 'No program given'}</span>
        </span>
        <span className="col-start-1 row-start-2 flex flex-wrap gap-1.5 pl-13 md:col-start-3 md:row-start-1 md:pl-0">
          {account.role !== 'student' && <Tag tone={account.role === 'devcom_head' ? 'strong' : 'good'}>{ROLE_LABELS[account.role]}</Tag>}
          {(account.role === 'student' || state.label !== 'Verified') && <Tag tone={state.tone === 'good' ? 'neutral' : state.tone}>{state.label}</Tag>}
        </span>
        <ChevronRight size={18} aria-hidden="true" className="row-span-2 text-ink-soft md:col-start-4 md:row-span-1" />
      </button>
    </li>
  );
}
