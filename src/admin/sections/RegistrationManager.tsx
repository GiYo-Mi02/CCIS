import { useCallback, useEffect, useRef, useState } from 'react';
import { ClipboardList, Download, SearchX } from 'lucide-react';
import type { EventForm, FormQuestion } from '../../lib/eventForms';
import { manilaToday } from '../../lib/eventTime';
import { supabase } from '../../lib/supabase';
import { useAdmin } from '../AdminContext';
import EventPicker from '../components/events/EventPicker';
import RegistrantDrawer, { FileButton } from '../components/events/RegistrantDrawer';
import Pagination from '../components/Pagination';
import { eventLine, likelyEvent, type AdminEvent } from '../eventData';
import { listRegistrants } from '../listRegistrants';
import {
  registrantAnswer, registrantName, registrantsCsv, registrantTag,
  type FileNames, type Registrant, type RegistrantList, type RegistrantQuery, type RegistrantSort, type RegistrantState,
} from '../registrants';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { EmptyNote, LoadError, SkeletonRows } from '../ui/Feedback';
import { SearchField, SelectField } from '../ui/Field';
import { actionError, classLabel, fullTime, shortTime } from '../ui/format';
import Tabs from '../ui/Tabs';
import Tag from '../ui/Tag';
import { useEvents } from '../useEvents';

const PAGE_SIZE = 50;

/** Who signed up for an event, who came, and what they answered. */
export default function RegistrationManager() {
  const { activeItem, setActiveSection } = useAdmin();
  const { events, failed, retry } = useEvents();

  if (failed) return <LoadError onRetry={retry}>The events could not load.</LoadError>;
  if (!events) return <div className="rounded-xl border border-line bg-card"><SkeletonRows label="Loading events" /></div>;
  const event = events.find(item => item.id === activeItem) ?? likelyEvent(events, manilaToday());
  if (!event) return <div className="rounded-xl border border-line bg-card"><EmptyNote icon={ClipboardList} title="No events yet">Registrations show up here once there is an event.</EmptyNote></div>;

  return (
    <div className="space-y-4">
      <div>
        <EventPicker events={events} value={event.id} onChange={id => setActiveSection('registration', id)} className="max-w-xl" />
        <p className="pt-1.5 text-sm text-ink-soft">{eventLine(event)}</p>
      </div>
      <Registrants key={event.id} event={event} />
    </div>
  );
}

type Status = 'confirmed' | 'attended' | 'cancelled';

const NOBODY: Record<RegistrantState | '', string> = {
  '': 'No one yet',
  going: 'No one is waiting to arrive',
  attended: 'No one has arrived yet',
  walk_in: 'No walk-ins',
  cancelled: 'No cancelled registrations',
};

const DONE: Record<Status, string> = { confirmed: 'back on the list', attended: 'marked as attended', cancelled: 'cancelled' };

function Registrants({ event }: { event: AdminEvent }) {
  const { showToast } = useAdmin();
  const [view, setView] = useState<'people' | 'answers'>('people');
  const [query, setQuery] = useState<RegistrantQuery>({ search: '', state: '', sort: 'newest' });
  const [searchText, setSearchText] = useState('');
  const [page, setPage] = useState(1);
  const [list, setList] = useState<RegistrantList | null>(null);
  const [failed, setFailed] = useState(false);
  const [questions, setQuestions] = useState<FormQuestion[]>([]);
  const [files, setFiles] = useState<FileNames>(new Map());
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<Registrant[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const request = useRef(0);

  const change = useCallback((next: Partial<RegistrantQuery>) => {
    setSelected(new Set());
    setPage(1);
    setQuery(current => ({ ...current, ...next }));
  }, []);

  useEffect(() => {
    const search = searchText.trim();
    if (search === query.search) return;
    const timer = setTimeout(() => change({ search }), 300);
    return () => clearTimeout(timer);
  }, [change, query.search, searchText]);

  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const found = await listRegistrants(event.id, query, PAGE_SIZE, (page - 1) * PAGE_SIZE);
      if (id !== request.current) return;
      setList(found);
      setFailed(false);
      if (found.rows.length === 0 && found.total > 0) setPage(Math.ceil(found.total / PAGE_SIZE));
    } catch {
      if (id === request.current) setFailed(true);
    }
  }, [event.id, page, query]);
  useEffect(() => {
    void load();
    // Scans and sign-ups keep arriving while the page is open.
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', refresh);
    return () => {
      request.current += 1;
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data: form } = await supabase.from('event_forms').select('questions').eq('event_id', event.id).eq('kind', 'registration').maybeSingle<Pick<EventForm, 'questions'>>();
      const asked = form?.questions.filter(question => question.type !== 'heading') ?? [];
      if (cancelled) return;
      setQuestions(asked);
      if (!asked.some(question => question.type === 'file')) return;
      const { data: attached } = await supabase.from('event_form_files').select('id, file_name').eq('event_id', event.id).not('registration_id', 'is', null).limit(5000).returns<{ id: string; file_name: string }[]>();
      if (!cancelled) setFiles(new Map(attached?.map(file => [file.id, file.file_name])));
    })();
    return () => { cancelled = true; };
  }, [event.id]);

  const rows = list?.rows ?? [];
  const counts = list?.counts;
  const everyone = counts ? counts.going + counts.attended + counts.cancelled : 0;
  const chosen = rows.filter(row => selected.has(row.id));
  const opened = rows.find(row => row.id === openId);
  const pages = Math.max(1, Math.ceil((list?.total ?? 0) / PAGE_SIZE));
  const filtered = Boolean(query.search || query.state);

  async function setStatus(people: Registrant[], status: Status) {
    setBusy(true);
    const { data, error } = await supabase.rpc('set_registration_status', { p_ids: people.map(person => person.id), p_status: status });
    setBusy(false);
    setCancelling(null);
    if (error) {
      showToast(error.message === 'EVENT_FULL' ? 'This event is full. Raise its slots in Events & Forms first.' : actionError(error, 'Nothing was changed. Try again.'), 'error');
      return;
    }
    const changed = Number(data);
    const who = people.length === 1 ? registrantName(people[0]) : `${changed} ${changed === 1 ? 'student' : 'students'}`;
    showToast(changed === 0 ? 'Nothing to change' : `${who} ${people.length === 1 ? 'is' : changed === 1 ? 'is' : 'are'} ${DONE[status]}`);
    setSelected(new Set());
    setOpenId(null);
    void load();
  }

  const ask = (people: Registrant[], status: Status) => {
    if (status === 'cancelled') setCancelling(people);
    else void setStatus(people, status);
  };

  async function download() {
    setExporting(true);
    try {
      const all: Registrant[] = [];
      for (let total = Infinity; all.length < total;) {
        const part = await listRegistrants(event.id, { ...query, sort: 'name' }, 5000, all.length);
        all.push(...part.rows);
        total = part.rows.length === 0 ? all.length : part.total;
      }
      // The mark at the start tells Excel the file is UTF-8.
      const url = URL.createObjectURL(new Blob(['\uFEFF', registrantsCsv(all, questions, files)], { type: 'text/csv;charset=utf-8' }));
      const name = event.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event';
      Object.assign(document.createElement('a'), { href: url, download: `${name}-registrants.csv` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      showToast('The list was not downloaded. Try again.', 'error');
    } finally {
      setExporting(false);
    }
  }

  const toggle = (id: string) => setSelected(current => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const allChosen = rows.length > 0 && chosen.length === rows.length;
  const arriving = chosen.filter(row => row.status === 'confirmed' || row.status === 'pending');
  const active = chosen.filter(row => row.status !== 'cancelled');
  const gone = chosen.filter(row => row.status === 'cancelled');

  return (
    <div className="space-y-4">
      {counts && (
        <dl className="flex flex-wrap gap-x-6 gap-y-2 sm:gap-x-8">
          <Count label="Registered" value={counts.going + counts.attended - counts.walk_in} of={event.registration_required ? event.registration_cap : null} />
          <Count label="Attended" value={counts.attended} />
          {counts.walk_in > 0 && <Count label="Walk-ins" value={counts.walk_in} />}
          {counts.cancelled > 0 && <Count label="Cancelled" value={counts.cancelled} />}
        </dl>
      )}
      {questions.length > 0 && (
        <Tabs<'people' | 'answers'> label="View" value={view} onChange={setView} tabs={[{ id: 'people', label: 'Registrants' }, { id: 'answers', label: 'Answers' }]} />
      )}

      <div className="grid grid-cols-2 gap-2 lg:flex">
        <SearchField className="col-span-2 lg:flex-1" label="Search registrants" value={searchText} onChange={setSearchText} placeholder="Name, student number, email or section" />
        <SelectField className="lg:w-44" label="Status" value={query.state} onChange={state => change({ state: state as RegistrantQuery['state'] })}>
          <option value="">Everyone</option>
          <option value="going">Not yet arrived</option>
          <option value="attended">Attended</option>
          <option value="walk_in">Walk-ins</option>
          <option value="cancelled">Cancelled</option>
        </SelectField>
        <SelectField className="lg:w-44" label="Sort by" value={query.sort} onChange={sort => change({ sort: sort as RegistrantSort })}>
          <option value="newest">Newest first</option>
          <option value="name">Name, A to Z</option>
          <option value="section">Program and section</option>
        </SelectField>
        <Button variant="primary" className="col-span-2" onClick={() => void download()} loading={exporting} disabled={!list?.total}>
          {!exporting && <Download size={16} aria-hidden="true" />}Download list
        </Button>
      </div>

      {failed ? <LoadError onRetry={() => void load()}>The registrants could not load.</LoadError> : (
        <div className="overflow-hidden rounded-xl border border-line bg-card">
          {!list ? <SkeletonRows rows={6} label="Loading registrants" /> : rows.length === 0 ? (
            filtered && everyone > 0
              ? <EmptyNote icon={SearchX} title={query.search ? 'No one matches' : NOBODY[query.state]} />
              : <EmptyNote icon={ClipboardList} title="No one yet">{event.registration_required ? 'Students appear here as they register.' : 'This event is open to all. Students appear here when they are scanned in.'}</EmptyNote>
          ) : view === 'answers' && questions.length > 0 ? (
            <AnswerTable rows={rows} questions={questions} files={files} onOpen={setOpenId} />
          ) : (
            <>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-line bg-admin-bg px-4 text-sm font-medium text-ink-soft">
                <input
                  type="checkbox"
                  className="size-5 accent-forest"
                  checked={allChosen}
                  ref={box => { if (box) box.indeterminate = chosen.length > 0 && !allChosen; }}
                  onChange={() => setSelected(allChosen ? new Set() : new Set(rows.map(row => row.id)))}
                />
                Select the {rows.length} shown
              </label>
              <ul className="divide-y divide-line">
                {rows.map(row => <RegistrantRow key={row.id} row={row} chosen={selected.has(row.id)} onToggle={() => toggle(row.id)} onOpen={() => setOpenId(row.id)} />)}
              </ul>
            </>
          )}
        </div>
      )}
      <Pagination currentPage={page} totalPages={pages} onPageChange={next => { setSelected(new Set()); setPage(next); window.scrollTo({ top: 0 }); }} />

      {chosen.length > 0 && view === 'people' && (
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-forest px-4 py-2.5 text-white shadow-lift">
          <p role="status" className="text-sm font-semibold">{chosen.length} selected</p>
          <div className="flex flex-wrap gap-2">
            <BarButton onClick={() => setSelected(new Set())}>Clear</BarButton>
            {active.length > 0 && <BarButton disabled={busy} onClick={() => ask(active, 'cancelled')}>Cancel {active.length}</BarButton>}
            {gone.length > 0 && <BarButton disabled={busy} onClick={() => ask(gone, 'confirmed')}>Restore {gone.length}</BarButton>}
            {arriving.length > 0 && <BarButton strong disabled={busy} onClick={() => ask(arriving, 'attended')}>Mark {arriving.length} attended</BarButton>}
          </div>
        </div>
      )}

      {opened && !cancelling && (
        <RegistrantDrawer registrant={opened} questions={questions} files={files} busy={busy} onStatus={status => ask([opened], status)} onClose={() => setOpenId(null)} />
      )}
      {cancelling && (
        <ConfirmDialog
          title={cancelling.length === 1 ? 'Cancel this registration?' : `Cancel ${cancelling.length} registrations?`}
          confirmLabel={cancelling.length === 1 ? 'Cancel registration' : `Cancel ${cancelling.length}`}
          danger
          busy={busy}
          onConfirm={() => void setStatus(cancelling, 'cancelled')}
          onClose={() => setCancelling(null)}
        >
          <p>{cancelling.length === 1 ? <><strong>{registrantName(cancelling[0])}</strong> loses their place and their ticket stops working.</> : 'These students lose their places and their tickets stop working.'}</p>
          <p className="pt-2">Nothing is deleted. You can restore a registration later.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function Count({ label, value, of }: { label: string; value: number; of?: number | null }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="text-2xl font-bold">{value}{of ? <span className="text-base font-medium text-ink-soft"> of {of}</span> : null}</dd>
    </div>
  );
}

function BarButton({ strong, children, ...rest }: { strong?: boolean; children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" {...rest} className={`min-h-11 rounded-lg px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60 md:min-h-10 ${strong ? 'bg-white text-forest hover:bg-white/90' : 'hover:bg-white/12'}`}>{children}</button>
  );
}

function RegistrantRow({ row, chosen, onToggle, onOpen }: { row: Registrant; chosen: boolean; onToggle: () => void; onOpen: () => void }) {
  const tag = registrantTag(row);
  const name = registrantName(row);
  const time = row.status === 'attended' && row.attended_at ? row.attended_at : row.registered_at;
  return (
    <li className={`flex items-center ${chosen ? 'bg-mint' : ''}`}>
      <label className="grid size-12 shrink-0 cursor-pointer place-items-center">
        <span className="sr-only">Select {name}</span>
        <input type="checkbox" className="size-5 accent-forest" checked={chosen} onChange={onToggle} />
      </label>
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 py-3 pr-4 text-left hover:bg-forest/4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest">
        <span className="hidden sm:block"><Avatar name={name} url={row.avatar_url} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold">{name}</span>
          <span className="block truncate text-sm text-ink-soft">{[row.student_number, classLabel(row)].filter(Boolean).join(', ')}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <Tag tone={tag.tone}>{tag.label}</Tag>
          <time dateTime={time} title={fullTime(time)} className="text-xs text-ink-soft">{shortTime(time)}</time>
        </span>
      </button>
    </li>
  );
}

function AnswerTable({ rows, questions, files, onOpen }: { rows: Registrant[]; questions: FormQuestion[]; files: FileNames; onOpen: (id: string) => void }) {
  const asked = questions.filter(question => !question.archived || rows.some(row => row.answers && question.id in row.answers));
  return (
    <div className="overflow-x-auto" role="region" aria-label="Answers" tabIndex={0}>
      <table className="w-full border-separate border-spacing-0 text-left text-sm">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 border-r border-b border-line bg-admin-bg px-4 py-2.5 font-semibold">Student</th>
            {asked.map(question => <th key={question.id} scope="col" className="max-w-72 min-w-44 border-b border-line bg-admin-bg px-4 py-2.5 align-bottom font-semibold">{question.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id}>
              <th scope="row" className="sticky left-0 z-10 max-w-40 min-w-32 border-r border-b border-line bg-card px-4 py-2.5 align-top font-normal sm:max-w-64 sm:min-w-52">
                <button type="button" onClick={() => onOpen(row.id)} className="text-left font-bold hover:underline focus-visible:outline-2 focus-visible:outline-forest">{registrantName(row)}</button>
              </th>
              {asked.map(question => {
                const answer = row.answers?.[question.id];
                return (
                  <td key={question.id} className="max-w-72 min-w-44 border-b border-line px-4 py-2.5 align-top break-words">
                    {question.type === 'file' && typeof answer === 'string'
                      ? <FileButton id={answer} name={files.get(answer) ?? 'file'} />
                      : <span className="line-clamp-4">{registrantAnswer(question, row, files) || <span className="text-ink-soft">–</span>}</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
