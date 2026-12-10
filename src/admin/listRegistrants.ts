import { supabase } from '../lib/supabase';
import { withSessionRefreshRetry } from '../lib/supabaseRequest';
import type { RegistrantList, RegistrantQuery } from './registrants';

export async function listRegistrants(eventId: string, query: RegistrantQuery, limit: number, offset: number): Promise<RegistrantList> {
  const { data, error } = await withSessionRefreshRetry<RegistrantList>(() => supabase.rpc('list_event_registrants', {
    p_event_id: eventId,
    p_search: query.search || null,
    p_state: query.state || null,
    p_sort: query.sort,
    p_limit: limit,
    p_offset: offset,
  }));
  if (error || !data) throw new Error(error?.message ?? 'No answer');
  return data;
}
