import type { SupabaseClient } from '@supabase/supabase-js';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Buffer } from 'node:buffer';
import { MediaRequestError } from '../_lib/media-policy.js';
import { createR2Store } from '../_lib/r2.js';
import { createUserClient, getBearerToken, requireActiveProfile, sendError, sendJson } from '../_lib/request-auth.js';
import {
  discardShowcasePhoto,
  MAX_SHOWCASE_UPLOAD_BYTES,
  storeShowcasePhoto,
  type ShowcaseMediaRegistry,
} from '../_lib/showcase-upload.js';

/**
 * Students Showcase photos (development only until the showcase is released).
 *
 *   POST   /api/showcase/media          body: the photo bytes (application/octet-stream, ≤ 2 MB)
 *   DELETE /api/showcase/media?id=<id>  removes one of your photos that is not on a post
 *
 * Off (404) unless the server sets SHOWCASE_ENABLED=true. Needs the R2_* variables (see r2.ts).
 */

interface RequestWithBody extends IncomingMessage {
  body?: unknown;
}

const ACCEPTED_CONTENT_TYPES = ['application/octet-stream', 'image/webp', 'image/jpeg', 'image/png', 'image/avif'];

async function readImageBody(request: RequestWithBody): Promise<Buffer> {
  const declared = Number(request.headers['content-length']);
  if (Number.isFinite(declared) && declared > MAX_SHOWCASE_UPLOAD_BYTES) {
    throw new MediaRequestError('Photos must be 2 MB or smaller after compression.', 413, 'IMAGE_TOO_LARGE');
  }
  // Vercel may have read the body already (it hands octet-stream bodies over as a Buffer).
  if (Buffer.isBuffer(request.body)) return request.body;

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.byteLength;
    if (total > MAX_SHOWCASE_UPLOAD_BYTES) {
      throw new MediaRequestError('Photos must be 2 MB or smaller after compression.', 413, 'IMAGE_TOO_LARGE');
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

/** Turns the database's error codes into answers the composer can show. */
function translateRpcError(message: string | undefined): MediaRequestError {
  if (message?.includes('RATE_LIMITED')) {
    return new MediaRequestError('You have reached today\'s photo upload limit. Try again tomorrow.', 429, 'RATE_LIMITED');
  }
  if (message?.includes('APPROVED_PROFILE_REQUIRED') || message?.includes('ACCOUNT_BANNED')) {
    return new MediaRequestError('An active approved student profile is required.', 403, 'FORBIDDEN');
  }
  return new MediaRequestError('The photo could not be saved.', 502, 'METADATA_SAVE_FAILED');
}

function createRegistry(client: SupabaseClient): ShowcaseMediaRegistry {
  return {
    async reserve() {
      const { data, error } = await client.rpc('reserve_showcase_upload');
      if (error || typeof data !== 'string') throw translateRpcError(error?.message);
      return data;
    },
    async register(photo) {
      const { data, error } = await client.rpc('register_showcase_media', {
        p_object_key: photo.objectKey,
        p_thumb_key: photo.thumbKey,
        p_width: photo.width,
        p_height: photo.height,
        p_bytes: photo.bytes,
        p_thumb_bytes: photo.thumbBytes,
      });
      if (error || typeof data !== 'string') throw translateRpcError(error?.message);
      return data;
    },
    async discard(mediaId) {
      const { data, error } = await client.rpc('discard_showcase_media', { p_media_id: mediaId });
      if (error) throw new MediaRequestError('The photo could not be removed.', 502, 'METADATA_SAVE_FAILED');
      const row = (data as Array<{ object_key: string; thumb_key: string }> | null)?.[0];
      return row ? { objectKey: row.object_key, thumbKey: row.thumb_key } : null;
    },
  };
}

export default async function handler(request: RequestWithBody, response: ServerResponse): Promise<void> {
  if (process.env.SHOWCASE_ENABLED !== 'true') {
    sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'Not found.' } });
    return;
  }
  if (request.method !== 'POST' && request.method !== 'DELETE') {
    response.setHeader('Allow', 'POST, DELETE');
    sendJson(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Only POST and DELETE are supported.' } });
    return;
  }

  try {
    const token = getBearerToken(request);
    const client = createUserClient(token);
    await requireActiveProfile(client, token, 'student');
    const store = createR2Store();
    const registry = createRegistry(client);

    if (request.method === 'DELETE') {
      const mediaId = new URL(request.url ?? '', 'http://localhost').searchParams.get('id') ?? '';
      const removed = await discardShowcasePhoto(mediaId, store, registry);
      sendJson(response, removed ? 200 : 404, removed
        ? { data: { removed: true } }
        : { error: { code: 'NOT_FOUND', message: 'That photo is not yours or is already on a post.' } });
      return;
    }

    const contentType = (request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (!ACCEPTED_CONTENT_TYPES.includes(contentType)) {
      throw new MediaRequestError('Send the photo as application/octet-stream.', 415, 'UNSUPPORTED_MEDIA_TYPE');
    }
    const photo = await storeShowcasePhoto(await readImageBody(request), store, registry);
    sendJson(response, 201, { data: photo });
  } catch (error) {
    if (error instanceof MediaRequestError) {
      sendError(response, error);
      return;
    }
    console.error('[showcase-media] unexpected failure', error instanceof Error ? error.name : 'UnknownError');
    sendJson(response, 500, { error: { code: 'INTERNAL_ERROR', message: 'The photo could not be processed.' } });
  }
}
