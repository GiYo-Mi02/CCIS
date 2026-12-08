import { useEffect, useId, useState, type FormEvent } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { ROLE_LABELS, type UserRole } from '../../types/database';

const PAGE_SIZE = 25;
const ACTIONS = {
  'showcase.approved': 'Published Showcase project',
  'showcase.rejected': 'Requested Showcase changes',
  'showcase.hidden': 'Hid Showcase project',
  'verification.approved': 'Approved verification',
  'verification.rejected': 'Rejected verification',
  'concern.replied': 'Replied to concern',
  'concern.marked_read': 'Marked concern messages as read',
  'account.role_changed': 'Changed account role or position',
  'account.completion_changed': 'Changed profile completion',
  'account.ban_changed': 'Changed account ban',
  'account.deleted': 'Deleted account',
} as const;
const DETAIL_LABELS: Record<string, string> = {
  from: 'Before', to: 'After', position_changed: 'Position changed', message_id: 'Message ID', message_count: 'Messages read',
  expires_at: 'Ban expires',
};
const timeFormat = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });
const fieldClass = 'block w-full min-h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-admin-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#123524]';
const buttonClass = 'min-h-10 rounded-lg border border-[#123524]/25 bg-white px-4 text-sm font-semibold text-[#123524] hover:bg-green-50 disabled:opacity-50';

interface AuditEntry {
  sequence: number;
  occurred_at: string;
  actor_id: string;
  actor_role: UserRole;
  action: keyof typeof ACTIONS;
  target_id: string;
  details: Record<string, string | number | boolean | null>;
  previous_hash: string;
  entry_hash: string;
}

interface Filters {
  from: string;
  until: string;
  action: string;
  actor: string;
}

interface Integrity {
  valid: boolean;
  checked: number;
  broken_at: number | null;
  checked_at: string;
}

const EMPTY_FILTERS: Filters = { from: '', until: '', action: '', actor: '' };

function fromManilaDate(date: string, inclusiveEnd = false): string | null {
  if (!date) return null;
  const start = Date.parse(date + 'T00:00:00+08:00');
  return new Date(start + (inclusiveEnd ? 86_400_000 : 0)).toISOString();
}

function detailsValue(value: AuditEntry['details'][string]) {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return value ?? 'None';
}

export default function AuditLogs() {
  const actionId = useId();
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [pages, setPages] = useState<number[]>([]);
  const cursor = pages.at(-1) ?? null;
  const [rows, setRows] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState(false);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [checkSequence, setCheckSequence] = useState(0);
  const [integrity, setIntegrity] = useState<Integrity | null>(null);
  const [checking, setChecking] = useState(true);
  const [checkError, setCheckError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function fetchPage() {
      setLoading(true);
      setListError(false);
      try {
        const { data, error } = await supabase.rpc('list_admin_audit_entries', {
          p_before: cursor, p_from: fromManilaDate(filters.from), p_until: fromManilaDate(filters.until, true),
          p_action: filters.action || null, p_actor: filters.actor || null,
        }).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error) throw error;
        setRows((data ?? []) as AuditEntry[]);
      } catch {
        if (!controller.signal.aborted) setListError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void fetchPage();
    return () => controller.abort();
  }, [cursor, filters]);

  useEffect(() => {
    const controller = new AbortController();
    async function verify() {
      setChecking(true);
      setCheckError(false);
      try {
        const { data, error } = await supabase.rpc('verify_admin_audit_chain').abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error) throw error;
        setIntegrity(data as Integrity);
      } catch {
        if (!controller.signal.aborted) setCheckError(true);
      } finally {
        if (!controller.signal.aborted) setChecking(false);
      }
    }
    void verify();
    return () => controller.abort();
  }, [checkSequence]);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const actor = draft.actor.trim();
    if (actor && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(actor)) {
      setFilterError('Enter a valid actor ID.');
      return;
    }
    if (draft.from && draft.until && draft.from > draft.until) {
      setFilterError('The end date must be on or after the start date.');
      return;
    }
    setFilterError(null);
    setPages([]);
    setFilters({ ...draft, actor });
  }

  const status = checking ? 'Checking log integrity…' : checkError ? 'Integrity check unavailable'
    : integrity?.valid ? `Chain verified · ${integrity.checked.toLocaleString()} entries` : 'Audit chain mismatch';
  const StatusIcon = integrity?.valid && !checkError ? ShieldCheck : ShieldAlert;

  return (
    <section className="space-y-5" aria-labelledby="audit-heading">
      <h1 id="audit-heading" className="text-2xl font-bold text-admin-text">Audit Logs</h1>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#123524]/20 bg-white p-4">
        <div role="status" className={`flex items-start gap-2 text-sm ${integrity?.valid !== false ? 'text-[#123524]' : 'text-rose-800'}`}>
          <StatusIcon size={19} aria-hidden="true" />
          <div>
            <p className="font-bold">{status}</p>
            {!checking && !checkError && integrity && (
              <p className="mt-1 text-xs">
                {integrity.broken_at ? `First mismatch at entry ${integrity.broken_at}. ` : ''}
                Last checked {timeFormat.format(new Date(integrity.checked_at))} (PHT)
              </p>
            )}
          </div>
        </div>
        <button type="button" onClick={() => setCheckSequence(value => value + 1)} disabled={checking} className={buttonClass}>Verify chain</button>
      </div>

      <form onSubmit={filter} className="grid items-end gap-3 rounded-xl border border-[#123524]/20 bg-white p-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1.5fr_1.5fr_auto]">
        <label className="space-y-1 text-xs font-bold text-admin-text">Start date (PHT)
          <input className={fieldClass} type="date" value={draft.from} onChange={e => setDraft({ ...draft, from: e.target.value })} />
        </label>
        <label className="space-y-1 text-xs font-bold text-admin-text">End date (PHT)
          <input className={fieldClass} type="date" value={draft.until} onChange={e => setDraft({ ...draft, until: e.target.value })} />
        </label>
        <div className="space-y-1 text-xs font-bold text-admin-text">
          <label htmlFor={actionId}>Action</label>
          <select id={actionId} className={fieldClass} value={draft.action} onChange={e => setDraft({ ...draft, action: e.target.value })}>
            <option value="">All actions</option>
            {Object.entries(ACTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <label className="space-y-1 text-xs font-bold text-admin-text">Actor ID
          <input className={fieldClass} value={draft.actor} maxLength={36} onChange={e => setDraft({ ...draft, actor: e.target.value })} />
        </label>
        <button type="submit" className={buttonClass}>Apply filters</button>
        {filterError && <p role="alert" className="text-sm text-rose-800 sm:col-span-full">{filterError}</p>}
      </form>

      {loading && <p role="status" className="text-sm text-admin-text">Loading audit entries…</p>}
      {!loading && listError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
          Audit entries could not be loaded.
          <button type="button" onClick={() => setFilters({ ...filters })} className={buttonClass}>Retry</button>
        </div>
      )}
      {!loading && !listError && (rows.length === 0 ? (
        <p className="rounded-xl border border-[#123524]/20 bg-white p-4 text-sm text-admin-text">No audit entries match these filters.</p>
      ) : (
        <ol className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-[#123524]/20 bg-white">
          {rows.slice(0, PAGE_SIZE).map(entry => (
            <li key={entry.sequence} className="space-y-2 p-4 text-sm text-admin-text">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="font-bold">{ACTIONS[entry.action] ?? entry.action}</p>
                <time dateTime={entry.occurred_at} className="text-xs text-gray-600">{timeFormat.format(new Date(entry.occurred_at))} PHT</time>
              </div>
              <p className="break-all text-xs text-gray-700">Actor {entry.actor_id} · {ROLE_LABELS[entry.actor_role] ?? entry.actor_role}</p>
              <p className="break-all text-xs text-gray-700">Target {entry.target_id}</p>
              {Object.entries(entry.details).map(([name, value]) => (
                <p key={name} className="break-all text-xs text-gray-700">{DETAIL_LABELS[name] ?? name} · {detailsValue(value)}</p>
              ))}
              <details className="text-xs text-[#123524]">
                <summary className="w-fit cursor-pointer font-semibold">Entry #{entry.sequence} hashes</summary>
                <p className="mt-1 break-all font-mono">Hash {entry.entry_hash}</p>
                <p className="mt-1 break-all font-mono">Previous {entry.previous_hash}</p>
              </details>
            </li>
          ))}
        </ol>
      ))}
      {!listError && (rows.length > PAGE_SIZE || pages.length > 0) && (
        <nav aria-label="Audit log pages" className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" disabled={loading || pages.length === 0} onClick={() => setPages(current => current.slice(0, -1))} className={buttonClass}>Newer</button>
          <span className="text-sm text-admin-text">Page {pages.length + 1}</span>
          <button type="button" disabled={loading || rows.length <= PAGE_SIZE} onClick={() => setPages(current => [...current, rows[PAGE_SIZE - 1].sequence])} className={buttonClass}>Older</button>
        </nav>
      )}
    </section>
  );
}
