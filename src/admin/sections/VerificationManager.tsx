import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowUp, Check, CheckCircle2, Inbox, SearchX } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAdmin } from '../AdminContext';
import { refreshAdminActivity } from '../adminActivity';
import Pagination from '../components/Pagination';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import Dialog, { ConfirmDialog } from '../ui/Dialog';
import { EmptyNote, LoadError, SkeletonRows } from '../ui/Feedback';
import { controlClass, SearchField, SelectField } from '../ui/Field';
import { actionError, classLabel, shortTime, waited, yearLabel } from '../ui/format';
import Tabs from '../ui/Tabs';

// One page is also the most the server approves in one go.
const PAGE_SIZE = 50;

type Status = 'pending' | 'approved' | 'rejected';
type Sort = 'oldest' | 'newest' | 'name' | 'section' | 'number';

interface Student {
  id: string;
  email: string;
  full_name: string | null;
  student_number: string | null;
  year_level: number | null;
  program: string | null;
  section: string | null;
  status: Status;
  listed_at: string | null;
  rejection_reason: string | null;
  approved_by_name: string | null;
  duplicate_number: boolean;
}

interface Listing {
  rows: Student[];
  total: number;
  counts: Record<Status, number>;
  programs: string[];
  sections: string[];
}

interface Query { status: Status; search: string; program: string; year: string; section: string; sort: Sort; page: number }

const NO_FILTERS = { search: '', program: '', year: '', section: '' };
const START: Query = { status: 'pending', ...NO_FILTERS, sort: 'oldest', page: 1 };

const REASONS = [
  'Your student number does not match UMak records.',
  'Please use your full name as it appears in UMak records.',
  'Please correct your program, year or section.',
  'This account is a duplicate. Please use your first account.',
  'CCIS accounts are for students of the College of Computing and Information Sciences.',
];

const studentName = (student: Student) => student.full_name?.trim() || student.email;

export default function VerificationManager() {
  const { showToast, activity } = useAdmin();
  const [query, setQuery] = useState<Query>(START);
  const [searchText, setSearchText] = useState('');
  const [loaded, setLoaded] = useState<{ status: Status; listing: Listing } | null>(null);
  const [failed, setFailed] = useState(false);
  const [arrived, setArrived] = useState(0);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [returning, setReturning] = useState<Student | null>(null);
  const [confirmingBulk, setConfirmingBulk] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const request = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);

  const { status } = query;
  const counts = loaded?.listing.counts;
  const listing = loaded?.status === status ? loaded.listing : null;
  const rows = listing?.rows ?? [];
  const pageCount = Math.max(1, Math.ceil((listing?.total ?? 0) / PAGE_SIZE));
  const filtered = Boolean(query.search || query.program || query.year || query.section);
  const selectedHere = rows.filter(row => selected.has(row.id));
  const allSelected = rows.length > 0 && selectedHere.length === rows.length;

  const change = useCallback((next: Partial<Query>) => {
    setSelected(new Set());
    setQuery(current => ({ ...current, page: 1, ...next }));
  }, []);

  useEffect(() => {
    const search = searchText.trim();
    if (search === query.search) return;
    const timer = setTimeout(() => change({ search }), 300);
    return () => clearTimeout(timer);
  }, [change, query.search, searchText]);

  const load = useCallback(async () => {
    const id = ++request.current;
    const { data, error } = await supabase.rpc('list_verifications', {
      p_status: query.status,
      p_search: query.search || null,
      p_program: query.program || null,
      p_year: query.year ? Number(query.year) : null,
      p_section: query.section || null,
      p_sort: query.sort,
      p_limit: PAGE_SIZE,
      p_offset: (query.page - 1) * PAGE_SIZE,
    });
    if (id !== request.current) return;
    setFailed(Boolean(error));
    if (error) return;
    setLoaded({ status: query.status, listing: data as Listing });
    setArrived(0);
  }, [query]);

  useEffect(() => { void load(); }, [load]);

  // New submissions wait behind a button, so rows never move while someone is about to press Approve.
  const pendingRef = useRef<number | null>(null);
  pendingRef.current = counts?.pending ?? null;
  const summary = activity?.data;
  useEffect(() => {
    if (summary?.verification != null && pendingRef.current !== null) setArrived(Math.max(0, summary.verification - pendingRef.current));
  }, [summary]);

  // The last row of this page was handled, and there are more: read the list again.
  const emptied = listing !== null && rows.length === 0 && listing.total > 0;
  useEffect(() => {
    if (!emptied) return;
    if (query.page > 1) change({ page: query.page - 1 });
    else void load();
  }, [change, emptied, load, query.page]);

  const moveOut = (ids: ReadonlySet<string>, to: Status) => {
    setLoaded(current => current && {
      ...current,
      listing: {
        ...current.listing,
        rows: current.listing.rows.filter(row => !ids.has(row.id)),
        total: Math.max(0, current.listing.total - ids.size),
        counts: {
          ...current.listing.counts,
          [status]: Math.max(0, current.listing.counts[status] - ids.size),
          [to]: current.listing.counts[to] + ids.size,
        },
      },
    });
    setSelected(current => new Set([...current].filter(id => !ids.has(id))));
    refreshAdminActivity();
  };

  const approve = async (student: Student) => {
    const next = rows[rows.indexOf(student) + 1];
    setBusyId(student.id);
    const { error } = await supabase.rpc('admin_approve_user', { p_user_id: student.id });
    setBusyId(null);
    if (error) {
      showToast(actionError(error, `${studentName(student)} could not be approved. Try again.`), 'error');
      return;
    }
    moveOut(new Set([student.id]), 'approved');
    showToast(`${studentName(student)} is approved`);
    // Keyboard users land on the next student instead of at the top of the page.
    if (next) requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-approve="${next.id}"]`)?.focus());
  };

  const approveSelected = async () => {
    const ids = selectedHere.map(student => student.id);
    setBulkBusy(true);
    const { data, error } = await supabase.rpc('admin_approve_users', { p_user_ids: ids });
    setBulkBusy(false);
    setConfirmingBulk(false);
    if (error) {
      showToast(actionError(error, 'Those students could not be approved. Try again.'), 'error');
      return;
    }
    const { approved, skipped } = data as { approved: number; skipped: number };
    showToast(`${approved} ${approved === 1 ? 'student' : 'students'} approved${skipped ? `. ${skipped} had already been handled.` : ''}`);
    moveOut(new Set(ids), 'approved');
    if (skipped) void load();
  };

  const toggle = (id: string) => setSelected(current => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <div className="space-y-4">
      <Tabs<Status>
        label="Verification status"
        value={status}
        onChange={next => {
          setSearchText('');
          change({ ...NO_FILTERS, status: next, sort: next === 'pending' ? 'oldest' : 'newest' });
        }}
        tabs={[
          { id: 'pending', label: 'Waiting', count: counts?.pending ?? summary?.verification, attention: true },
          { id: 'approved', label: 'Approved', count: counts?.approved },
          { id: 'rejected', label: 'Returned', count: counts?.rejected },
        ]}
      />

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:flex">
        <SearchField className="col-span-2 md:col-span-4 xl:flex-1" label="Search students" value={searchText} onChange={setSearchText} placeholder="Name, student number or email" />
        <SelectField className="xl:w-42" label="Program" value={query.program} onChange={program => change({ program, section: '' })}>
          <option value="">All programs</option>
          {listing?.programs.map(program => <option key={program} value={program}>{program}</option>)}
        </SelectField>
        <SelectField className="xl:w-42" label="Year level" value={query.year} onChange={year => change({ year, section: '' })}>
          <option value="">All years</option>
          {[1, 2, 3, 4].map(year => <option key={year} value={year}>{yearLabel(year)}</option>)}
        </SelectField>
        <SelectField className="xl:w-42" label="Section" value={query.section} onChange={section => change({ section })}>
          <option value="">All sections</option>
          {listing?.sections.map(section => <option key={section} value={section}>{section}</option>)}
        </SelectField>
        <SelectField className="xl:w-42" label="Sort by" value={query.sort} onChange={sort => change({ sort: sort as Sort })}>
          <option value="oldest">{status === 'pending' ? 'Waiting longest' : 'Oldest first'}</option>
          <option value="newest">Newest first</option>
          <option value="name">Name, A to Z</option>
          <option value="section">Program and section</option>
          <option value="number">Student number</option>
        </SelectField>
        {filtered && (
          <Button variant="ghost" className="col-span-2 md:col-span-4" onClick={() => { setSearchText(''); change(NO_FILTERS); }}>Clear filters</Button>
        )}
      </div>

      {arrived > 0 && status === 'pending' && listing && (
        <button type="button" onClick={() => void load()} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-sun-soft px-4 text-sm font-semibold text-ink hover:bg-sun/40 focus-visible:outline-2 focus-visible:outline-forest">
          <ArrowUp size={16} aria-hidden="true" /> Show {arrived} new {arrived === 1 ? 'student' : 'students'}
        </button>
      )}

      {failed ? <LoadError onRetry={load}>The list could not be loaded.</LoadError> : (
        <div ref={listRef} className="overflow-hidden rounded-xl border border-line bg-card">
          {status === 'pending' && rows.length > 0 && (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-line bg-admin-bg px-4 text-sm font-medium text-ink-soft">
              <input
                type="checkbox"
                className="size-5 accent-forest"
                checked={allSelected}
                ref={box => { if (box) box.indeterminate = selectedHere.length > 0 && !allSelected; }}
                onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map(row => row.id)))}
              />
              {filtered || pageCount > 1 ? `Select the ${rows.length} shown` : `Select all ${rows.length}`}
            </label>
          )}

          {!listing || emptied ? <SkeletonRows rows={6} label="Loading students" /> : rows.length === 0 ? (
            filtered
              ? <EmptyNote icon={SearchX} title="No students match">Try a different name or clear the filters.</EmptyNote>
              : status === 'pending'
                ? <EmptyNote icon={CheckCircle2} title="Everyone is verified">New sign-ups show up here, and in the bell at the top.</EmptyNote>
                : <EmptyNote icon={Inbox} title={status === 'approved' ? 'No approved students yet' : 'No returned submissions'} />
          ) : (
            <ul className="divide-y divide-line">
              {rows.map(student => (
                <StudentRow
                  key={student.id}
                  student={student}
                  selected={selected.has(student.id)}
                  busy={busyId === student.id}
                  onToggle={() => toggle(student.id)}
                  onApprove={() => void approve(student)}
                  onReturn={() => setReturning(student)}
                />
              ))}
            </ul>
          )}
        </div>
      )}

      <Pagination currentPage={query.page} totalPages={pageCount} onPageChange={page => { change({ page }); window.scrollTo({ top: 0 }); }} />

      {selectedHere.length > 0 && (
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-forest px-4 py-2.5 text-white shadow-lift">
          <p role="status" className="text-sm font-semibold">{selectedHere.length} selected</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setSelected(new Set())} className="min-h-11 rounded-lg px-4 text-sm font-semibold hover:bg-white/12 focus-visible:outline-2 focus-visible:outline-white md:min-h-10">Clear</button>
            <button type="button" onClick={() => setConfirmingBulk(true)} className="min-h-11 rounded-lg bg-white px-4 text-sm font-semibold text-forest hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:min-h-10">Approve {selectedHere.length}</button>
          </div>
        </div>
      )}

      {confirmingBulk && (
        <ConfirmDialog
          title={`Approve ${selectedHere.length} ${selectedHere.length === 1 ? 'student' : 'students'}?`}
          confirmLabel={`Approve ${selectedHere.length}`}
          busy={bulkBusy}
          onConfirm={approveSelected}
          onClose={() => setConfirmingBulk(false)}
        >
          <p>They can use the portal right away, and each one gets an email.</p>
          {selectedHere.some(student => student.duplicate_number) && <Warning>Some share a student number with another account. Check those first.</Warning>}
        </ConfirmDialog>
      )}

      {returning && (
        <ReturnDialog
          student={returning}
          onClose={() => setReturning(null)}
          onDone={() => { moveOut(new Set([returning.id]), 'rejected'); setReturning(null); }}
        />
      )}
    </div>
  );
}

interface StudentRowProps {
  student: Student;
  selected: boolean;
  busy: boolean;
  onToggle: () => void;
  onApprove: () => void;
  onReturn: () => void;
}

function StudentRow({ student, selected, busy, onToggle, onApprove, onReturn }: StudentRowProps) {
  const name = studentName(student);
  const pending = student.status === 'pending';
  return (
    <li className={`grid items-center gap-x-5 gap-y-2.5 px-4 py-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto] ${selected ? 'bg-mint' : ''}`}>
      <div className="flex min-w-0 items-center gap-3">
        {pending && (
          <label className="-m-3 grid size-11 shrink-0 cursor-pointer place-items-center">
            <span className="sr-only">Select {name}</span>
            <input type="checkbox" className="size-5 accent-forest" checked={selected} onChange={onToggle} />
          </label>
        )}
        <Avatar name={name} />
        <div className="min-w-0">
          <p className="truncate text-base font-bold text-ink">{name}</p>
          <p className="truncate text-sm text-ink-soft">{student.email}</p>
        </div>
      </div>

      <div className="min-w-0 text-sm lg:row-span-2 xl:row-span-1">
        <p className="font-semibold text-ink tabular-nums">{student.student_number || 'No student number'}</p>
        <p className="text-ink-soft">{classLabel(student) || 'No program given'}</p>
      </div>

      <div className="min-w-0 text-sm text-ink-soft sm:row-start-2 xl:col-start-3 xl:row-start-1">
        {pending && student.listed_at && <p>Waiting {waited(student.listed_at)}</p>}
        {student.status === 'approved' && <p>{student.approved_by_name ? `Approved by ${student.approved_by_name}` : 'Approved'}{student.listed_at && `, ${shortTime(student.listed_at)}`}</p>}
        {student.status === 'rejected' && <p>{student.rejection_reason}</p>}
        {student.duplicate_number && <Warning>Number used by another account</Warning>}
        {pending && !student.email.toLowerCase().endsWith('@umak.edu.ph') && <Warning>Not a UMak email</Warning>}
      </div>

      <div className="flex gap-2 sm:col-start-2 sm:justify-end lg:col-start-3 lg:row-span-2 lg:row-start-1 xl:col-start-4 xl:row-span-1">
        {student.status !== 'rejected' && (
          <Button variant={pending ? 'secondary' : 'ghost'} className="flex-1 sm:flex-none" onClick={onReturn} aria-label={pending ? `Return ${name}` : `Undo approval of ${name}`}>
            {pending ? 'Return' : 'Undo approval'}
          </Button>
        )}
        {student.status !== 'approved' && (
          <Button variant="primary" className="flex-1 sm:flex-none" data-approve={student.id} loading={busy} onClick={onApprove} aria-label={`Approve ${name}`}>
            {!busy && <Check size={16} aria-hidden="true" />} Approve
          </Button>
        )}
      </div>
    </li>
  );
}

function Warning({ children }: { children: string }) {
  return (
    <p className="mt-1 flex w-fit items-start gap-1.5 rounded-md bg-sun-soft px-2 py-0.5 text-sm font-medium text-ink">
      <AlertTriangle size={14} aria-hidden="true" className="mt-1 shrink-0" /> {children}
    </p>
  );
}

function ReturnDialog({ student, onClose, onDone }: { student: Student; onClose: () => void; onDone: () => void }) {
  const { showToast } = useAdmin();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const formId = useId();
  const reasonId = useId();
  const action = student.status === 'approved' ? 'Undo approval' : 'Return to student';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!reason.trim()) return;
    setBusy(true);
    const { error } = await supabase.rpc('admin_reject_user', { p_user_id: student.id, p_reason: reason.trim() });
    setBusy(false);
    if (error) {
      showToast(actionError(error, `${studentName(student)} could not be returned. Try again.`), 'error');
      return;
    }
    showToast(`${studentName(student)} was returned and will get an email`);
    onDone();
  };

  return (
    <Dialog
      title={student.status === 'approved' ? 'Undo approval' : 'Return for changes'}
      onClose={onClose}
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant={student.status === 'approved' ? 'danger' : 'primary'} type="submit" form={formId} loading={busy} disabled={!reason.trim()}>{action}</Button>
      </>}
    >
      <form id={formId} onSubmit={submit} className="space-y-4">
        <p className="text-sm leading-relaxed">
          <strong>{studentName(student)}</strong> gets this reason by email, and can correct their profile and submit it again.
        </p>
        <div className="space-y-1.5">
          {REASONS.map(text => (
            <button key={text} type="button" aria-pressed={reason === text} onClick={() => setReason(text)} className={`block min-h-11 w-full rounded-lg border px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-forest ${reason === text ? 'border-forest bg-mint font-semibold' : 'border-forest/25 hover:bg-admin-bg'}`}>{text}</button>
          ))}
        </div>
        <div>
          <label htmlFor={reasonId} className="block pb-1.5 text-sm font-semibold">What the student will read</label>
          <textarea id={reasonId} required rows={3} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} className={`${controlClass} py-2 leading-relaxed`} />
        </div>
      </form>
    </Dialog>
  );
}
