import { createClient } from '@supabase/supabase-js';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Buffer } from 'node:buffer';
import { timingSafeEqual } from 'node:crypto';
import { MediaRequestError } from '../_lib/media-policy.ts';
import { createR2Store } from '../_lib/r2.ts';
import { sendError, sendJson } from '../_lib/request-auth.ts';
import { sweepShowcasePhotos, type ShowcaseSweepSource } from '../_lib/showcase-upload.ts';

/**
 * Daily clean-up for Students Showcase photos (development only until the showcase is released).
 *
 * Run once a day by a Vercel cron job, which sends `Authorization: Bearer <CRON_SECRET>`. It
 * deletes rejected posts reviewed more than 30 days ago, then removes from R2 the files of photos
 * that have been on no post for more than a day, and forgets them.
 *
 * Off (404) unless SHOWCASE_ENABLED=true. Needs CRON_SECRET, SUPABASE_URL, SUPABASE_SECRET_KEY
 * (server-side only: this is the one showcase path that uses it, for the two service-role-only
 * clean-up functions) and the R2_* variables.
 */

function isCronRequest(request: IncomingMessage): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.authorization ?? '';
  if (!secret || secret.length < 16) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(header);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

function createSweepSource(): ShowcaseSweepSource {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    throw new MediaRequestError('The clean-up is not configured.', 503, 'SERVICE_UNAVAILABLE');
  }
  const client = createClient(url, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  return {
    async candidates(limit) {
      const { data, error } = await client.rpc('showcase_sweep_candidates', { p_limit: limit });
      if (error) throw new MediaRequestError('The clean-up could not list photos.', 502, 'SWEEP_FAILED');
      return ((data ?? []) as Array<{ id: string; object_key: string; thumb_key: string }>)
        .map(row => ({ id: row.id, objectKey: row.object_key, thumbKey: row.thumb_key }));
    },
    async forget(ids) {
      const { data, error } = await client.rpc('showcase_forget_media', { p_ids: ids });
      if (error) throw new MediaRequestError('The clean-up could not forget photos.', 502, 'SWEEP_FAILED');
      return typeof data === 'number' ? data : 0;
    },
  };
}

export default async function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (process.env.SHOWCASE_ENABLED !== 'true') {
    sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'Not found.' } });
    return;
  }
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    sendJson(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Only GET is supported.' } });
    return;
  }
  if (!isCronRequest(request)) {
    sendJson(response, 401, { error: { code: 'UNAUTHORIZED', message: 'Not allowed.' } });
    return;
  }

  try {
    const result = await sweepShowcasePhotos(createR2Store(), createSweepSource());
    sendJson(response, 200, { data: result });
  } catch (error) {
    if (error instanceof MediaRequestError) {
      sendError(response, error);
      return;
    }
    console.error('[showcase-sweep] unexpected failure', error instanceof Error ? error.name : 'UnknownError');
    sendJson(response, 500, { error: { code: 'INTERNAL_ERROR', message: 'The clean-up failed.' } });
  }
}
