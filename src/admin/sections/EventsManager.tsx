import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CalendarDays, Plus } from 'lucide-react';
import type { EventForm, FormKind } from '../../lib/eventForms';
import { manilaToday } from '../../lib/eventTime';
import { deleteManagedOptimizedImageByUrl } from '../../lib/media/uploadOptimizedImage';
import { supabase } from '../../lib/supabase';
import { useRolePreview } from '../../context/RolePreviewContext';
import { useAdmin } from '../AdminContext';
import EvaluationResults from '../components/events/EvaluationResults';
import EventDetailsForm from '../components/events/EventDetailsForm';
import EventTags from '../components/events/EventTags';
import FormBuilder from '../components/events/FormBuilder';
import NewEventDialog from '../components/events/NewEventDialog';
import { eventLine, loadEvents, type AdminEvent } from '../eventData';
import { canAccessAdminSection } from '../roleAccess';
import Button from '../ui/Button';
import { ConfirmDialog } from '../ui/Dialog';
import { EmptyNote, LoadError, SkeletonRows } from '../ui/Feedback';
import { SearchField } from '../ui/Field';
import Notice from '../ui/Notice';
import Tabs from '../ui/Tabs';
import Tag from '../ui/Tag';

const FORM_COLUMNS = 'event_id, kind, is_open, intro, questions';

export default function EventsManager() {
  const { activeItem } = useAdmin();
  return activeItem ? <EventPage key={activeItem} id={activeItem} /> : <EventList />;
}

type OpenForms = Map<string, Set<FormKind>>;

function EventList() {
  const { setActiveSection } = useAdmin();
  const [events, setEvents] = useState<AdminEvent[] | null>(null);
  const [openForms, setOpenForms] = useState<OpenForms>(new Map());
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<'upcoming' | 'past'>('upcoming');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const today = manilaToday();

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [list, forms] = await Promise.all([
        loadEvents(),
        supabase.from('event_forms').select('event_id, kind').eq('is_open', true).returns<{ event_id: string; kind: FormKind }[]>(),
      ]);
      const open: OpenForms = new Map();
      for (const form of forms.data ?? []) open.set(form.event_id, new Set([...(open.get(form.event_id) ?? []), form.kind]));
      setEvents(list);
      setOpenForms(open);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const words = search.trim().toLowerCase();
  const upcoming = (events ?? []).filter(event => event.event_date >= today).reverse();
  const past = (events ?? []).filter(event => event.event_date < today);
  const shown = (view === 'upcoming' ? upcoming : past).filter(event => `${event.title} ${event.location ?? ''}`.toLowerCase().includes(words));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <SearchField label="Search events" placeholder="Search events" value={search} onChange={setSearch} className="min-w-40 flex-1 sm:max-w-72" />
        <Button variant="primary" className="ml-auto" onClick={() => setAdding(true)}><Plus size={16} aria-hidden="true" />New event</Button>
      </div>
      <Tabs<'upcoming' | 'past'>
        label="Events"
        value={view}
        onChange={setView}
        tabs={[
          { id: 'upcoming', label: 'Upcoming', count: events && upcoming.length },
          { id: 'past', label: 'Past', count: events && past.length },
        ]}
      />
      {failed ? <LoadError onRetry={() => void load()}>The events could not load.</LoadError> : (
        <div className="overflow-hidden rounded-xl border border-line bg-card">
          {!events ? <SkeletonRows label="Loading events" /> : shown.length === 0 ? (
            <EmptyNote icon={CalendarDays} title={words ? 'No events match' : view === 'upcoming' ? 'No upcoming events' : 'No past events'}>
              {!words && view === 'upcoming' && 'Add one and it appears on the website right away.'}
            </EmptyNote>
          ) : (
            <ul className="divide-y divide-line">
              {shown.map(event => <EventRow key={event.id} event={event} forms={openForms.get(event.id)} onOpen={() => setActiveSection('events', event.id)} />)}
            </ul>
          )}
        </div>
      )}
      {adding && <NewEventDialog date={today} onClose={() => setAdding(false)} />}
    </div>
  );
}

function EventRow({ event, forms, onOpen }: { event: AdminEvent; forms?: Set<FormKind>; onOpen: () => void }) {
  const date = new Date(`${event.event_date}T00:00:00Z`);
  const signedUp = Number(event.registered_count) || 0;
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-admin-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest">
        <span aria-hidden="true" className="grid size-12 shrink-0 place-content-center rounded-lg bg-mint text-center text-forest">
          <span className="text-lg leading-none font-bold">{date.getUTCDate()}</span>
          <span className="text-xs">{date.toLocaleDateString('en-PH', { month: 'short', timeZone: 'UTC' })}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-bold break-words">{event.title}</span>
            <EventTags event={event} />
          </span>
          <span className="block pt-0.5 text-sm text-ink-soft">{eventLine(event)}</span>
          <span className="flex flex-wrap items-center gap-1.5 pt-1.5 text-sm">
            <span className="text-ink-soft">{event.registration_required ? `${signedUp}${event.registration_cap ? ` of ${event.registration_cap}` : ''} registered` : 'Open to all'}</span>
            {forms?.has('registration') && <Tag tone="good">Form</Tag>}
            {forms?.has('evaluation') && <Tag tone="good">Evaluation</Tag>}
          </span>
        </span>
      </button>
    </li>
  );
}

type EventTab = 'details' | FormKind | 'results';

function EventPage({ id }: { id: string }) {
  const { setActiveSection, showToast } = useAdmin();
  const { effectiveRole } = useRolePreview();
  const [event, setEvent] = useState<AdminEvent | null | undefined>(undefined);
  const [forms, setForms] = useState<EventForm[]>([]);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<EventTab>('details');
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const [found, saved] = await Promise.all([
      supabase.from('events').select('*').eq('id', id).maybeSingle<AdminEvent>(),
      supabase.from('event_forms').select(FORM_COLUMNS).eq('event_id', id).returns<EventForm[]>(),
    ]);
    if (found.error || saved.error) {
      setFailed(true);
      return;
    }
    setForms(saved.data ?? []);
    setEvent(found.data);
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  const formOf = (kind: FormKind) => forms.find(form => form.kind === kind) ?? null;
  const keepForm = (form: EventForm) => setForms(current => [...current.filter(item => item.kind !== form.kind), form]);

  const back = (
    <Button variant="ghost" size="sm" className="-ml-3" onClick={() => setActiveSection('events')}><ArrowLeft size={16} aria-hidden="true" />All events</Button>
  );
  if (failed) return <div className="space-y-4">{back}<LoadError onRetry={() => void load()}>This event could not load.</LoadError></div>;
  if (event === undefined) return <div className="space-y-4">{back}<div className="rounded-xl border border-line bg-card"><SkeletonRows rows={4} label="Loading the event" /></div></div>;
  if (event === null) return <div className="space-y-4">{back}<div className="rounded-xl border border-line bg-card"><EmptyNote icon={CalendarDays} title="This event is gone">It may have been deleted.</EmptyNote></div></div>;

  return (
    <div className="space-y-4">
      <div>
        {back}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold break-words">{event.title}</h2>
              <EventTags event={event} />
            </div>
            <p className="pt-0.5 text-sm text-ink-soft">{eventLine(event)}</p>
          </div>
          {canAccessAdminSection(effectiveRole, 'registration') && <Button onClick={() => setActiveSection('registration', event.id)}>See registrants</Button>}
        </div>
      </div>
      <Tabs<EventTab>
        label="Parts of this event"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'details', label: 'Details' },
          { id: 'registration', label: 'Registration form' },
          { id: 'evaluation', label: 'Evaluation' },
          { id: 'results', label: 'Results' },
        ]}
      />

      {/* Stays mounted so that edits survive a look at another tab. */}
      <div hidden={tab !== 'details'} className="max-w-3xl space-y-5">
        <div className="rounded-xl border border-line bg-card p-5">
          <EventDetailsForm key={event.id} event={event} onSaved={saved => setEvent(saved)} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card px-5 py-4">
          <p className="text-sm text-ink-soft">Removes the event from the website, with its registrations and answers.</p>
          <Button variant="dangerQuiet" onClick={() => setDeleting(true)}>Delete event</Button>
        </div>
      </div>
      {tab === 'registration' && (
        <FormBuilder
          key="registration"
          eventId={event.id}
          kind="registration"
          saved={formOf('registration')}
          onSaved={keepForm}
          note={!event.registration_required && (
            <Notice>This event is open to all, so students never see this form. To use it, choose “Registration needed” under Details.</Notice>
          )}
        />
      )}
      {tab === 'evaluation' && <FormBuilder key="evaluation" eventId={event.id} kind="evaluation" saved={formOf('evaluation')} onSaved={keepForm} />}
      {tab === 'results' && <EvaluationResults eventId={event.id} questions={formOf('evaluation')?.questions ?? []} />}

      {deleting && (
        <DeleteEvent
          event={event}
          onClose={() => setDeleting(false)}
          onDeleted={() => {
            showToast('Event deleted');
            setActiveSection('events');
          }}
        />
      )}
    </div>
  );
}

function DeleteEvent({ event, onClose, onDeleted }: { event: AdminEvent; onClose: () => void; onDeleted: () => void }) {
  const { showToast } = useAdmin();
  const [busy, setBusy] = useState(false);
  const [registered, setRegistered] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void supabase.from('events_with_slots').select('registered_count').eq('id', event.id).maybeSingle<{ registered_count: number }>()
      .then(({ data }) => { if (!cancelled) setRegistered(Number(data?.registered_count) || 0); });
    return () => { cancelled = true; };
  }, [event.id]);

  async function remove() {
    setBusy(true);
    const { data, error } = await supabase.from('events').delete().eq('id', event.id).select('id');
    if (error || data.length === 0) {
      setBusy(false);
      showToast('The event was not deleted. Try again.', 'error');
      return;
    }
    void deleteManagedOptimizedImageByUrl(event.banner_url, 'banners').catch(() => undefined);
    onDeleted();
  }

  return (
    <ConfirmDialog title="Delete this event?" confirmLabel="Delete event" danger busy={busy} disabled={registered === null} onConfirm={() => void remove()} onClose={onClose}>
      <p><strong>{event.title}</strong> will be removed from the website.</p>
      {registered !== null && registered > 0 && (
        <p className="pt-2">{registered === 1 ? '1 student has registered. The registration' : `${registered} students have registered. Their registrations`}, attendance and answers will be deleted too, along with any evaluation.</p>
      )}
      <p className="pt-2">This cannot be undone.</p>
    </ConfirmDialog>
  );
}
