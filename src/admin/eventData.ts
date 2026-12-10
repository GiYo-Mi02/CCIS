import { supabase } from '../lib/supabase';
import { withSessionRefreshRetry } from '../lib/supabaseRequest';
import { eventDateLabel, eventTimeLabel } from '../lib/eventTime';
import type { EventItem } from '../types/database';

export type AdminEvent = EventItem & { email_subscribers?: boolean };
/** An event on its way in: everything but what the database fills in. */
export type EventDraft = Omit<AdminEvent, 'id' | 'created_at' | 'created_by' | 'registered_count'> & { id?: string };

export const newEvent = (date: string): EventDraft => ({
  title: '', description: '', category: 'general', event_type: 'general', event_date: date, event_time: null,
  location: '', registration_required: false, registration_cap: null, banner_url: null, email_subscribers: true,
});

/** Every event, newest date first. The college holds a few dozen a year. */
export async function loadEvents(): Promise<AdminEvent[]> {
  const { data, error } = await withSessionRefreshRetry<AdminEvent[]>(() => supabase
    .from('events_with_slots')
    .select('*')
    .order('event_date', { ascending: false })
    .limit(500)
    .returns<AdminEvent[]>());
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** "Thu, Dec 10, 2026, 2:00 PM, HPSB Hall 1", leaving out what is not set. */
export const eventLine = (event: Pick<AdminEvent, 'event_date' | 'event_time' | 'location'>): string =>
  [eventDateLabel(event.event_date), eventTimeLabel(event.event_time), event.location].filter(Boolean).join(', ');

/** The event staff most likely want: today's, else the next one, else the last one. */
export function likelyEvent(events: AdminEvent[], today: string): AdminEvent | undefined {
  const byDate = [...events].sort((a, b) => a.event_date.localeCompare(b.event_date));
  return byDate.find(event => event.event_date >= today) ?? byDate.at(-1);
}
