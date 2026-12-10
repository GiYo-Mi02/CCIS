import type { SupabaseClient } from '@supabase/supabase-js';
import { Buffer } from 'node:buffer';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  COMMITTEE_MEMBER_ID, COMMITTEE_PHOTO_KEY, MAX_COMMITTEE_PHOTO_UPLOAD_BYTES, newCommitteePhotoKey, prepareCommitteePhoto,
} from '../_lib/committee-photos.js';
import { MediaRequestError } from '../_lib/media-policy.js';
import { createR2Store, readR2Object } from '../_lib/r2.js';
import { createUserClient, getBearerToken, requireActiveProfile, sendError, sendJson } from '../_lib/request-auth.js';

/**
 * Committee member photos in the private R2 bucket.
 *
 *   GET    /committee-photos/<member id>/<file>.webp   anyone, while the Committees page photos are switched on
 *   POST   /api/committee-photos/photo?member=<id>     body: the photo; DevCom Head only; replaces the old one
 *   DELETE /api/committee-photos/photo?member=<id>     DevCom Head only
 *
 * Photos are served from this site (and cached by its CDN), never from Supabase, so they cannot use up
 * Supabase egress. Reading is allowed only for the photo a member currently has, and only while the
 * "committee_photos" switch is on.
 */

interface RequestWithBody extends IncomingMessage { body?: unknown }

const tooLarge = () => new MediaRequestError('Photos must be 3 MB or smaller.', 413, 'IMAGE_TOO_LARGE');

async function readBody(request: RequestWithBody): Promise<Buffer> {
  if (Number(request.headers['content-length']) > MAX_COMMITTEE_PHOTO_UPLOAD_BYTES) throw tooLarge();
  if (Buffer.isBuffer(request.body)) {
    if (request.body.byteLength > MAX_COMMITTEE_PHOTO_UPLOAD_BYTES) throw tooLarge();
    return request.body;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.byteLength;
    if (total > MAX_COMMITTEE_PHOTO_UPLOAD_BYTES) throw tooLarge();
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function memberParam(params: URLSearchParams): string {
  const value = params.get('member') ?? '';
  if (!COMMITTEE_MEMBER_ID.test(value)) throw new MediaRequestError('Invalid request.', 400, 'INVALID_REQUEST');
  return value.toLowerCase();
}

async function requireDevcom(request: IncomingMessage): Promise<SupabaseClient> {
  const token = getBearerToken(request);
  const client = createUserClient(token);
  const { role } = await requireActiveProfile(client, token, 'staff');
  if (role !== 'devcom_head') throw new MediaRequestError('Only the DevCom Head can change committee photos.', 403, 'FORBIDDEN');
  return client;
}

async function currentKey(client: SupabaseClient, memberId: string): Promise<string | null> {
  const { data, error } = await client.from('committee_members').select('photo_key').eq('id', memberId).maybeSingle();
  if (error) throw new MediaRequestError('The member could not be checked.', 502, 'METADATA_SAVE_FAILED');
  if (!data) throw new MediaRequestError('This member does not exist.', 404, 'NOT_FOUND');
  return typeof data.photo_key === 'string' ? data.photo_key : null;
}

async function saveKey(client: SupabaseClient, memberId: string, key: string | null): Promise<void> {
  const { data, error } = await client.from('committee_members').update({ photo_key: key }).eq('id', memberId).select('id');
  if (error || !data?.length) throw new MediaRequestError('The photo could not be saved.', 502, 'METADATA_SAVE_FAILED');
}

async function upload(request: RequestWithBody, params: URLSearchParams): Promise<{ key: string }> {
  const client = await requireDevcom(request);
  const memberId = memberParam(params);
  const type = (request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/octet-stream') throw new MediaRequestError('Send the photo as application/octet-stream.', 415, 'UNSUPPORTED_MEDIA_TYPE');

  const photo = await prepareCommitteePhoto(await readBody(request));
  const previous = await currentKey(client, memberId);
  const store = createR2Store(process.env, COMMITTEE_PHOTO_KEY);
  const key = newCommitteePhotoKey(memberId);
  await store.put(key, photo.body, 'image/webp', 'public, max-age=31536000, immutable');
  try {
    await saveKey(client, memberId, key);
  } catch (error) {
    await store.delete(key).catch(() => undefined);
    throw error;
  }
  // The new photo is live; losing the old file only costs a little storage.
  if (previous) await store.delete(previous).catch(() => undefined);
  return { key };
}

async function remove(request: RequestWithBody, params: URLSearchParams): Promise<void> {
  const client = await requireDevcom(request);
  const memberId = memberParam(params);
  const previous = await currentKey(client, memberId);
  if (!previous) return;
  await saveKey(client, memberId, null);
  await createR2Store(process.env, COMMITTEE_PHOTO_KEY).delete(previous).catch(() => undefined);
}

/**
 * True only for a photo a member (or a shown officer, whose photo_url is this route's address) has now,
 * while the switch is on. Reads as the public (anon) role.
 */
async function isShown(key: string, env: NodeJS.ProcessEnv): Promise<boolean> {
  const base = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL;
  const apiKey = env.SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !apiKey) throw new MediaRequestError('Photo storage is not configured.', 503, 'SERVICE_UNAVAILABLE');
  const read = async (path: string, search: Record<string, string>): Promise<unknown> => {
    const url = new URL(path, base);
    url.search = new URLSearchParams(search).toString();
    const result = await fetch(url, { headers: { apikey: apiKey }, cache: 'no-store', redirect: 'error' });
    if (!result.ok) throw new MediaRequestError('Photos are unavailable.', 502, 'UPSTREAM_FAILED');
    return result.json();
  };
  const [flag, member, officer] = await Promise.all([
    read('/rest/v1/site_feature_flags', { select: 'enabled', key: 'eq.committee_photos', limit: '1' }),
    read('/rest/v1/committee_members', { select: 'id', photo_key: `eq.${key}`, limit: '1' }),
    read('/rest/v1/officers', { select: 'id', photo_url: `eq./${key}`, limit: '1' }),
  ]);
  const enabled = Array.isArray(flag) && (flag[0] as { enabled?: boolean } | undefined)?.enabled !== false;
  return enabled && ((Array.isArray(member) && member.length > 0) || (Array.isArray(officer) && officer.length > 0));
}

async function serve(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const fail = (status: number) => {
    response.statusCode = status;
    response.setHeader('Cache-Control', 'no-store');
    response.end();
  };
  const key = new URL(request.url ?? '/', 'http://localhost').searchParams.get('key') ?? '';
  if (!COMMITTEE_PHOTO_KEY.test(key)) return fail(404);
  try {
    if (!(await isShown(key, process.env))) return fail(404);
    const object = await readR2Object(key, process.env, undefined, COMMITTEE_PHOTO_KEY);
    if (!object.ok) return fail(object.status === 404 ? 404 : 502);
    response.statusCode = 200;
    response.setHeader('Content-Type', 'image/webp');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    // A photo's address changes whenever the photo does, so browsers keep it for good and the
    // site's CDN keeps it for an hour (so switching photos off takes effect within the hour).
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    response.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=3600');
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    response.end(Buffer.from(await object.arrayBuffer()));
  } catch (error) {
    fail(error instanceof MediaRequestError ? error.status : 502);
  }
}

export default async function handler(request: RequestWithBody, response: ServerResponse): Promise<void> {
  const method = request.method ?? '';
  if (!['GET', 'HEAD', 'POST', 'DELETE'].includes(method)) {
    response.setHeader('Allow', 'GET, HEAD, POST, DELETE');
    sendJson(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Not supported.' } });
    return;
  }
  if (method === 'GET' || method === 'HEAD') {
    await serve(request, response);
    return;
  }
  try {
    const params = new URL(request.url ?? '', 'http://localhost').searchParams;
    if (method === 'POST') sendJson(response, 201, { data: await upload(request, params) });
    else {
      await remove(request, params);
      sendJson(response, 200, { data: { removed: true } });
    }
  } catch (error) {
    if (error instanceof MediaRequestError) {
      sendError(response, error);
      return;
    }
    console.error('[committee-photo] unexpected failure', error instanceof Error ? error.name : 'UnknownError');
    sendJson(response, 500, { error: { code: 'INTERNAL_ERROR', message: 'The photo could not be handled.' } });
  }
}
