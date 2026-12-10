import { eventDateLabel, manilaToday } from '../../../lib/eventTime';
import type { AdminEvent } from '../../eventData';
import { Field, controlClass } from '../../ui/Field';

/** Chooses the event to work on: today's and upcoming ones first, then past ones, latest first. */
export default function EventPicker({ events, value, onChange, className = '' }: {
  events: AdminEvent[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  const today = manilaToday();
  const option = (event: AdminEvent) => (
    <option key={event.id} value={event.id}>{event.title}, {event.event_date === today ? 'today' : eventDateLabel(event.event_date)}</option>
  );
  const upcoming = events.filter(event => event.event_date >= today).reverse();
  const past = events.filter(event => event.event_date < today);
  return (
    <Field label="Event" className={className}>
      {id => (
        <select id={id} value={value} onChange={change => onChange(change.target.value)} className={`${controlClass} cursor-pointer font-semibold`}>
          {upcoming.length > 0 && <optgroup label="Upcoming">{upcoming.map(option)}</optgroup>}
          {past.length > 0 && <optgroup label="Past">{past.map(option)}</optgroup>}
        </select>
      )}
    </Field>
  );
}
