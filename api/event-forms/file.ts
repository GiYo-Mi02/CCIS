import type { SupabaseClient } from '@supabase/supabase-js';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Buffer } from 'node:buffer';
import { downloadName, EVENT_FORM_OBJECT_KEY, MAX_FORM_FILE_BYTES, prepareFormFile } from '../_lib/event-form-files.js';
import { MediaRequestError } from '../_lib/media-policy.js';
import { createR2Store, readR2Object } from '../_lib/r2.js';
import { createUserClient, getBearerToken, requireActiveProfile, sendError, sendJson } from '../_lib/request-auth.js';

/**
 * Files attached to an event's registration form, kept in the private R2 bucket.
 *
 *   POST   /api/event-forms/file?event=<id>&question=<id>&name=<file name>   body: the file, 4 MB at most
 *   GET    /api/event-forms/file?id=<id>   downloads it; only the student who sent it and event staff
 *   DELETE /api/event-forms/file?id=<id>   removes your own file while it is on no sent form
 *
 * The database decides who may do what (RLS and the functions' own checks), acting as the caller.
 */

interface RequestWithBody extends IncomingMessage { body?: unknown }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tooLarge = () => new MediaRequestError('Files must be 4 MB or smaller.', 413, 'FILE_TOO_LARGE');
const notFound = () => new MediaRequestError('This file is not available.', 404, 'NOT_FOUND');

function uuidParam(params: URLSearchParams, name: string): string {
  const value = params.get(name) ?? '';
  if (!UUID.test(value)) throw new MediaRequestError('Invalid request.', 400, 'INVALID_REQUEST');
  return value.toLowerCase();
}

async function readBody(request: RequestWithBody): Promise<Buffer> {
  if (Number(request.headers['content-length']) > MAX_FORM_FILE_BYTES) throw tooLarge();
  // Vercel may have read the body already (it hands octet-stream bodies over as a Buffer).
  if (Buffer.isBuffer(request.body)) return request.body;
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.byteLength;
    if (total > MAX_FORM_FILE_BYTES) throw tooLarge();
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function refusal(message = ''): MediaRequestError {
  if (message.includes('RATE_LIMITED')) return new MediaRequestError('You have uploaded many files today. Try again tomorrow.', 429, 'RATE_LIMITED');
  if (message.includes('FORM_CLOSED')) return new MediaRequestError('This form is no longer open.', 409, 'FORM_CLOSED');
  if (/APPROVED_PROFILE_REQUIRED|ACCOUNT_BANNED/.test(message)) return new MediaRequestError('An active approved student profile is required.', 403, 'FORBIDDEN');
  return new MediaRequestError('The file could not be saved.', 502, 'METADATA_SAVE_FAILED');
}

async function upload(request: RequestWithBody, params: URLSearchParams, client: SupabaseClient): Promise<{ id: string }> {
  const event = uuidParam(params, 'event');
  const type = (request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/octet-stream') throw new MediaRequestError('Send the file as application/octet-stream.', 415, 'UNSUPPORTED_MEDIA_TYPE');

  const file = await prepareFormFile(await readBody(request));
  const store = createR2Store(process.env, EVENT_FORM_OBJECT_KEY);
  // The database allows it and keeps the record first; a record without a file is cleaned up.
  const { data, error } = await client.rpc('add_event_form_file', {
    p_event_id: event,
    p_question_id: (params.get('question') ?? '').slice(0, 40),
    p_file_name: (params.get('name') ?? '').slice(0, 150),
    p_content_type: file.contentType,
    p_bytes: file.body.byteLength,
  });
  if (error) throw refusal(error.message);
  const saved = data as { id: string; key: string };
  try {
    await store.put(saved.key, file.body, file.contentType, 'private, no-store');
  } catch (storeError) {
    await client.rpc('remove_event_form_file', { p_id: saved.id });
    throw storeError;
  }
  return { id: saved.id };
}

async function download(params: URLSearchParams, client: SupabaseClient, response: ServerResponse): Promise<void> {
  const { data } = await client.from('event_form_files').select('object_key,file_name,content_type').eq('id', uuidParam(params, 'id')).maybeSingle();
  if (!data) throw notFound();
  const object = await readR2Object(data.object_key, process.env, undefined, EVENT_FORM_OBJECT_KEY);
  if (!object.ok) throw notFound();
  response.statusCode = 200;
  response.setHeader('Content-Type', data.content_type);
  response.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(downloadName(data.file_name, data.content_type))}`);
  response.setHeader('Cache-Control', 'private, no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.end(Buffer.from(await object.arrayBuffer()));
}

export default async function handler(request: RequestWithBody, response: ServerResponse): Promise<void> {
  if (!['GET', 'POST', 'DELETE'].includes(request.method ?? '')) {
    response.setHeader('Allow', 'GET, POST, DELETE');
    sendJson(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Not supported.' } });
    return;
  }
  try {
    const token = getBearerToken(request);
    const client = createUserClient(token);
    await requireActiveProfile(client, token, 'student');
    const params = new URL(request.url ?? '', 'http://localhost').searchParams;

    if (request.method === 'GET') {
      await download(params, client, response);
    } else if (request.method === 'POST') {
      sendJson(response, 201, { data: await upload(request, params, client) });
    } else {
      const { data: key, error } = await client.rpc('remove_event_form_file', { p_id: uuidParam(params, 'id') });
      if (error || typeof key !== 'string') throw notFound();
      await createR2Store(process.env, EVENT_FORM_OBJECT_KEY).delete(key);
      sendJson(response, 200, { data: { removed: true } });
    }
  } catch (error) {
    if (error instanceof MediaRequestError) {
      sendError(response, error);
      return;
    }
    console.error('[event-form-file] unexpected failure', error instanceof Error ? error.name : 'UnknownError');
    sendJson(response, 500, { error: { code: 'INTERNAL_ERROR', message: 'The file could not be handled.' } });
  }
}
