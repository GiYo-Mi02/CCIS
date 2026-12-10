import { createClient } from '@supabase/supabase-js';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { EVENT_FORM_OBJECT_KEY } from '../_lib/event-form-files.js';
import { MediaRequestError } from '../_lib/media-policy.js';
import { createR2Store } from '../_lib/r2.js';
import { isCronRequest, sendError, sendJson } from '../_lib/request-auth.js';

/**
 * Daily clean-up of registration-form files that were never sent, or whose registration, event or
 * account is gone. Run by a Vercel cron job with `Authorization: Bearer <CRON_SECRET>`. Needs
 * SUPABASE_URL, SUPABASE_SECRET_KEY (server-side only) and the R2_* variables.
 */
export default async function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (request.method !== 'GET' || !isCronRequest(request)) {
    sendJson(response, 401, { error: { code: 'UNAUTHORIZED', message: 'Not allowed.' } });
    return;
  }
  try {
    const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
    const secretKey = process.env.SUPABASE_SECRET_KEY;
    if (!url || !secretKey) throw new MediaRequestError('The clean-up is not configured.', 503, 'SERVICE_UNAVAILABLE');
    const client = createClient(url, secretKey, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
    const store = createR2Store(process.env, EVENT_FORM_OBJECT_KEY);

    const { data, error } = await client.rpc('event_form_sweep_candidates', { p_limit: 200 });
    if (error) throw new MediaRequestError('The clean-up could not list files.', 502, 'SWEEP_FAILED');
    const files = (data ?? []) as { id: string; object_key: string }[];
    const removed: string[] = [];
    for (const file of files) {
      await store.delete(file.object_key).then(() => removed.push(file.id), () => undefined);
    }
    if (removed.length > 0) {
      const { error: forgetError } = await client.rpc('event_form_forget_files', { p_ids: removed });
      if (forgetError) throw new MediaRequestError('The clean-up could not forget files.', 502, 'SWEEP_FAILED');
    }
    sendJson(response, 200, { data: { checked: files.length, removed: removed.length } });
  } catch (error) {
    if (error instanceof MediaRequestError) {
      sendError(response, error);
      return;
    }
    console.error('[event-form-sweep] unexpected failure', error instanceof Error ? error.name : 'UnknownError');
    sendJson(response, 500, { error: { code: 'INTERNAL_ERROR', message: 'The clean-up failed.' } });
  }
}
