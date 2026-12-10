import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { eventTimeLabel, manilaToday } from '../../lib/eventTime';
import { useAdmin } from '../AdminContext';
import NewEventDialog from '../components/events/NewEventDialog';
import EventTags from '../components/events/EventTags';
import { loadEvents, type AdminEvent } from '../eventData';
import Button from '../ui/Button';
import { EmptyNote, LoadError } from '../ui/Feedback';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MOST_PER_DAY = 3;
const pad = (value: number) => String(value).padStart(2, '0');

/** A month as weeks of "2026-12-10" dates, with null for the days of other months. */
function monthWeeks(year: number, month: number): (string | null)[][] {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const days = [
    ...Array<null>(first).fill(null),
    ...Array.from({ length }, (_, index) => `${year}-${pad(month + 1)}-${pad(index + 1)}`),
  ];
  while (days.length % 7 !== 0) days.push(null);
  return Array.from({ length: days.length / 7 }, (_, week) => days.slice(week * 7, week * 7 + 7));
}

const longDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-PH', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
const chipTime = (event: AdminEvent) => eventTimeLabel(event.event_time).replace(':00', '');

export default function EventCalendar() {
  const { setActiveSection } = useAdmin();
  const today = manilaToday();
  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [events, setEvents] = useState<AdminEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [newDate, setNewDate] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setEvents(await loadEvents());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const byDate = useMemo(() => {
    const days = new Map<string, AdminEvent[]>();
    for (const event of events ?? []) days.set(event.event_date, [...(days.get(event.event_date) ?? []), event]);
    for (const list of days.values()) list.sort((a, b) => (a.event_time ?? '').localeCompare(b.event_time ?? ''));
    return days;
  }, [events]);

  const [year, number] = month.split('-').map(Number);
  const step = (by: number) => setMonth(new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7));
  const title = new Date(Date.UTC(year, number - 1, 1)).toLocaleDateString('en-PH', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  const busyDays = [...byDate.keys()].filter(date => date.startsWith(month)).sort();
  const open = (event: AdminEvent) => setActiveSection('events', event.id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 aria-live="polite" className="mr-2 min-w-40 text-xl font-bold">{title}</h2>
        <Button aria-label="Previous month" className="px-0! w-11 md:w-10" onClick={() => step(-1)}><ChevronLeft size={18} aria-hidden="true" /></Button>
        <Button aria-label="Next month" className="px-0! w-11 md:w-10" onClick={() => step(1)}><ChevronRight size={18} aria-hidden="true" /></Button>
        {month !== today.slice(0, 7) && <Button variant="ghost" onClick={() => setMonth(today.slice(0, 7))}>Today</Button>}
        <Button variant="primary" className="sm:ml-auto" onClick={() => setNewDate(month === today.slice(0, 7) ? today : `${month}-01`)}><Plus size={16} aria-hidden="true" />New event</Button>
      </div>
      {failed && <LoadError onRetry={() => void load()}>The events could not load.</LoadError>}

      {/* From tablets up: the month. */}
      <table className="hidden w-full table-fixed border-separate border-spacing-0 overflow-hidden rounded-xl border border-line bg-card md:table" aria-busy={!events && !failed}>
        <caption className="sr-only">Events in {title}</caption>
        <thead>
          <tr>{WEEKDAYS.map(day => <th key={day} scope="col" className="border-b border-line px-2 py-2 text-left text-sm font-semibold text-ink-soft">{day}</th>)}</tr>
        </thead>
        <tbody>
          {monthWeeks(year, number - 1).map((week, index) => (
            <tr key={index}>
              {week.map((date, day) => (
                <td key={day} className={`group relative h-28 border-line p-1.5 align-top ${day < 6 ? 'border-r' : ''} ${index > 0 ? 'border-t' : ''} ${date ? '' : 'bg-admin-bg'}`}>
                  {date && (
                    <>
                      <div className="flex h-7 items-center justify-between">
                        <span aria-current={date === today ? 'date' : undefined} className={`grid size-7 place-items-center rounded-full text-sm tabular-nums ${date === today ? 'bg-forest font-bold text-white' : 'text-ink-soft'}`}>{Number(date.slice(8))}</span>
                        <button type="button" onClick={() => setNewDate(date)} aria-label={`Add an event on ${longDate(date)}`} className="grid size-7 place-items-center rounded-lg text-ink-soft opacity-0 group-hover:opacity-100 hover:bg-forest/8 hover:text-ink focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-forest">
                          <Plus size={16} aria-hidden="true" />
                        </button>
                      </div>
                      <DayEvents events={byDate.get(date) ?? []} date={date} onOpen={open} />
                    </>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {/* On phones: the days that have something. */}
      <div className="md:hidden">
        {events && busyDays.length === 0 ? (
          <div className="rounded-xl border border-line bg-card"><EmptyNote icon={CalendarDays} title="Nothing this month" /></div>
        ) : (
          <ol className="space-y-4">
            {busyDays.map(date => (
              <li key={date}>
                <h3 className="pb-1.5 text-sm font-semibold text-ink-soft">{date === today ? `Today, ${longDate(date)}` : longDate(date)}</h3>
                <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
                  {byDate.get(date)?.map(event => (
                    <li key={event.id}>
                      <button type="button" onClick={() => open(event)} className="block w-full px-4 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest">
                        <span className="flex flex-wrap items-center gap-2"><span className="font-bold break-words">{event.title}</span><EventTags event={event} /></span>
                        <span className="block pt-0.5 text-sm text-ink-soft">{[eventTimeLabel(event.event_time), event.location].filter(Boolean).join(', ') || 'No time set'}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        )}
      </div>

      {newDate && <NewEventDialog date={newDate} onClose={() => setNewDate(null)} />}
    </div>
  );
}

function DayEvents({ events, date, onOpen }: { events: AdminEvent[]; date: string; onOpen: (event: AdminEvent) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? events : events.slice(0, MOST_PER_DAY);
  if (events.length === 0) return null;
  return (
    <ul className="space-y-1 pt-1">
      {shown.map(event => (
        <li key={event.id}>
          <button
            type="button"
            onClick={() => onOpen(event)}
            title={event.title}
            className={`block w-full rounded-md px-2 py-1 text-left text-xs leading-snug focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-forest ${event.event_type === 'competition' ? 'bg-forest text-white hover:bg-forest-raised' : 'bg-mint text-ink hover:bg-forest/20'}`}
          >
            <span className="line-clamp-2 font-semibold break-words">{event.category === 'priority' && <span aria-label="Priority" role="img" className="mr-1 inline-block size-2 rounded-full bg-sun" />}{event.title}</span>
            {event.event_time && <span className="block">{chipTime(event)}</span>}
          </button>
        </li>
      ))}
      {events.length > shown.length && (
        <li><button type="button" onClick={() => setAll(true)} aria-label={`Show all ${events.length} events on ${longDate(date)}`} className="rounded px-2 py-1 text-xs font-semibold text-forest hover:underline">{events.length - shown.length} more</button></li>
      )}
    </ul>
  );
}
