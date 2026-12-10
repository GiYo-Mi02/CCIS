import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, ScrollText, ShieldAlert, ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { ROLE_LABELS, type UserRole } from '../../types/database';
import { AUDIT_KINDS, auditSentence, type AuditSentence } from '../auditText';
import Pagination from '../components/Pagination';
import Button from '../ui/Button';
import { EmptyNote, LoadError, SkeletonRows } from '../ui/Feedback';
import { controlClass, Field } from '../ui/Field';
import { actionError } from '../ui/format';

// The server's page size (list_admin_audit).
const PAGE_SIZE = 20;

interface Entry extends AuditSentence {
  sequence: number;
  occurred_at: string;
  actor_id: string;
  actor_role: UserRole;
  target_id: string;
  previous_hash: string;
  entry_hash: string;
}

interface Listing { rows: Entry[]; total: number; people: { id: string; name: string }[] }
interface Query { kind: string; person: string; from: string; until: string; page: number }
interface Integrity { valid: boolean; checked: number; broken_at: number | null }

const START: Query = { kind: '', person: '', from: '', until: '', page: 1 };
const manila = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', ...options });
const dayFormat = manila({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const timeFormat = manila({ hour: 'numeric', minute: '2-digit' });

function fromManilaDate(date: string, inclusiveEnd = false): string | null {
  if (!date) return null;
  return new Date(Date.parse(`${date}T00:00:00+08:00`) + (inclusiveEnd ? 86_400_000 : 0)).toISOString();
}

function dayLabel(date: Date): string {
  const day = dayFormat.format(date);
  if (day === dayFormat.format(new Date())) return 'Today';
  if (day === dayFormat.format(new Date(Date.now() - 86_400_000))) return 'Yesterday';
  return day;
}

/** The page's entries under one heading per day. The server already sorts them newest first. */
function byDay(rows: Entry[]): { day: string; entries: Entry[] }[] {
  const days: { day: string; entries: Entry[] }[] = [];
  for (const entry of rows) {
    const day = dayLabel(new Date(entry.occurred_at));
    const last = days.at(-1);
    if (last?.day === day) last.entries.push(entry);
    else days.push({ day, entries: [entry] });
  }
  return days;
}

export default function AuditLogs() {
  const [query, setQuery] = useState<Query>(START);
  const [loaded, setLoaded] = useState<{ query: Query; listing: Listing } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  const listing = loaded?.listing;
  const wrongDates = Boolean(query.from && query.until && query.from > query.until);
  const filtered = Boolean(query.kind || query.person || query.from || query.until);
  const change = (next: Partial<Query>) => setQuery(current => ({ ...current, page: 1, ...next }));

  const load = useCallback(async () => {
    if (wrongDates) return;
    const id = ++request.current;
    const { data, error: failure } = await supabase.rpc('list_admin_audit', {
      p_page: query.page,
      p_kinds: AUDIT_KINDS.find(kind => kind.id === query.kind)?.actions ?? null,
      p_actor: query.person || null,
      p_from: fromManilaDate(query.from),
      p_until: fromManilaDate(query.until, true),
    });
    if (id !== request.current) return;
    setError(failure ? actionError(failure, 'The log could not be loaded.') : null);
    if (!failure) setLoaded({ query, listing: data as Listing });
  }, [query, wrongDates]);

  useEffect(() => { void load(); }, [load]);

  const total = listing?.total ?? 0;
  const first = ((loaded?.query.page ?? 1) - 1) * PAGE_SIZE + 1;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-x-2 gap-y-3 lg:grid-cols-4">
        <Field label="What">
          {id => (
            <select id={id} className={`${controlClass} cursor-pointer`} value={query.kind} onChange={event => change({ kind: event.target.value })}>
              <option value="">Everything</option>
              {AUDIT_KINDS.map(kind => <option key={kind.id} value={kind.id}>{kind.label}</option>)}
            </select>
          )}
        </Field>
        <Field label="Who">
          {id => (
            <select id={id} className={`${controlClass} cursor-pointer`} value={query.person} onChange={event => change({ person: event.target.value })}>
              <option value="">Everyone</option>
              {listing?.people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          )}
        </Field>
        <Field label="From">
          {id => <input id={id} type="date" className={controlClass} value={query.from} max={query.until || undefined} onChange={event => change({ from: event.target.value })} />}
        </Field>
        <Field label="To">
          {id => <input id={id} type="date" className={controlClass} value={query.until} min={query.from || undefined} onChange={event => change({ until: event.target.value })} />}
        </Field>
      </div>

      <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 md:min-h-9">
        <p role="status" className="text-sm text-ink-soft">
          {wrongDates ? 'The end date must be on or after the start date.'
            : !listing ? 'Loading the log'
              : total === 0 ? 'No actions'
                : `${first.toLocaleString()} to ${Math.min(total, first + PAGE_SIZE - 1).toLocaleString()} of ${total.toLocaleString()} ${total === 1 ? 'action' : 'actions'}`}
        </p>
        {filtered && <Button size="sm" variant="ghost" onClick={() => setQuery(START)}>Clear filters</Button>}
      </div>

      {error ? <LoadError onRetry={load}>{error}</LoadError> : (
        <div className={`overflow-hidden rounded-xl border border-line bg-card transition-opacity ${loaded && loaded.query !== query ? 'opacity-60' : ''}`}>
          {!listing ? <SkeletonRows rows={8} label="Loading the log" /> : listing.rows.length === 0 ? (
            <EmptyNote icon={ScrollText} title={filtered ? 'Nothing matches' : 'Nothing recorded yet'}>{filtered ? 'Try other dates or clear the filters.' : 'What the team does in the admin shows up here.'}</EmptyNote>
          ) : byDay(listing.rows).map(({ day, entries }) => (
            <section key={day} aria-label={day} className="border-b border-line last:border-b-0">
              <h2 className="border-b border-line bg-admin-bg px-4 py-2 text-sm font-bold text-ink">{day}</h2>
              <ol className="divide-y divide-line">
                {entries.map(entry => <EntryRow key={entry.sequence} entry={entry} />)}
              </ol>
            </section>
          ))}
        </div>
      )}

      <Pagination currentPage={query.page} totalPages={Math.max(1, Math.ceil(total / PAGE_SIZE))} onPageChange={page => { change({ page }); window.scrollTo({ top: 0 }); }} />

      <IntegrityCheck />
    </div>
  );
}

function EntryRow({ entry }: { entry: Entry }) {
  const [open, setOpen] = useState(false);
  const recordId = useId();
  const sentence = auditSentence(entry);
  const record: [string, string][] = [
    ['Entry', `${entry.sequence}, ${entry.action}`],
    ['By', `${entry.actor_id} (${ROLE_LABELS[entry.actor_role] ?? entry.actor_role})`],
    ['On', entry.target_id],
    ['Details', JSON.stringify(entry.details)],
    ['Seal', entry.entry_hash],
    ['Seal before it', entry.previous_hash],
  ];
  return (
    <li className="grid grid-cols-[4.25rem_minmax(0,1fr)_auto] items-start gap-x-3 py-1 pr-2 pl-4 text-sm">
      <time dateTime={entry.occurred_at} className="pt-3 text-ink-soft tabular-nums md:pt-2">{timeFormat.format(new Date(entry.occurred_at))}</time>
      <p className="min-w-0 py-3 font-medium break-words text-ink md:py-2">{sentence}</p>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={recordId}
        aria-label={`Technical record: ${sentence}`}
        title="Technical record"
        onClick={() => setOpen(value => !value)}
        className="grid size-11 cursor-pointer place-items-center rounded-lg text-ink-soft hover:bg-forest/8 hover:text-ink focus-visible:outline-2 focus-visible:outline-forest md:size-9"
      >
        <ChevronDown size={16} aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
      </button>
      <dl id={recordId} hidden={!open} className="col-span-full space-y-1 pr-2 pb-3 break-all text-ink-soft sm:col-span-1 sm:col-start-2">
        {record.map(([label, value]) => (
          <div key={label}><dt className="inline font-semibold">{label}: </dt><dd className="inline">{value}</dd></div>
        ))}
      </dl>
    </li>
  );
}

/** Each entry is sealed with the one before it. Reading the whole chain is slow, so it runs when asked. */
function IntegrityCheck() {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<Integrity | 'failed' | null>(null);

  const check = async () => {
    setChecking(true);
    const { data, error } = await supabase.rpc('verify_admin_audit_chain');
    setChecking(false);
    setResult(error ? 'failed' : data as Integrity);
  };

  const bad = result === 'failed' || (result !== null && !result.valid);
  const Icon = bad ? ShieldAlert : ShieldCheck;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3">
      <div role="status" className="flex min-w-0 items-start gap-2.5 text-sm">
        <Icon size={18} aria-hidden="true" className={`mt-0.5 shrink-0 ${bad ? 'text-admin-danger' : 'text-leaf'}`} />
        <p className="text-ink">
          {result === null ? 'This log cannot be edited. Check that nobody has tampered with it.'
            : result === 'failed' ? 'The check could not run. Try again.'
              : result.valid ? `All ${result.checked.toLocaleString()} entries are intact.`
                : `The log was changed outside the portal${result.broken_at ? `, starting at entry ${result.broken_at}` : ''}. Tell the DevCom team.`}
        </p>
      </div>
      <Button size="sm" loading={checking} onClick={() => void check()}>Check the log</Button>
    </div>
  );
}
