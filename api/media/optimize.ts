import type { SupabaseClient } from '@supabase/supabase-js';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Buffer } from 'node:buffer';
import { processStagedImage, type MediaAssetInsert, type MediaPipelineGateway } from '../_lib/media-pipeline.ts';
import {
  assertAuthorizedMediaRequest,
  MediaRequestError,
  parseOptimizeMediaRequest,
} from '../_lib/media-policy.ts';
import { createUserClient, getBearerToken, requireActiveProfile, sendJson } from '../_lib/request-auth.ts';

interface RequestWithBody extends IncomingMessage {
  body?: unknown;
}

const MAX_JSON_BODY_BYTES = 16 * 1024;

async function readJsonBody(request: RequestWithBody): Promise<unknown> {
  if (request.body !== undefined) {
    if (typeof request.body === 'string') {
      if (Buffer.byteLength(request.body) > MAX_JSON_BODY_BYTES) {
        throw new MediaRequestError('The request body is too large.', 413, 'REQUEST_TOO_LARGE');
      }
      return JSON.parse(request.body) as unknown;
    }
    return request.body;
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.byteLength;
    if (total > MAX_JSON_BODY_BYTES) {
      throw new MediaRequestError('The request body is too large.', 413, 'REQUEST_TOO_LARGE');
    }
    chunks.push(buffer);
  }
  if (chunks.length === 0) {
    throw new MediaRequestError('A JSON request body is required.', 400, 'INVALID_REQUEST');
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}

function createGateway(client: SupabaseClient): MediaPipelineGateway {
  return {
    async download(bucket, path) {
      const { data, error } = await client.storage.from(bucket).download(path);
      if (error || !data) throw new MediaRequestError('The staged image could not be read.', 422, 'STAGED_IMAGE_UNAVAILABLE');
      return Buffer.from(await data.arrayBuffer());
    },
    async upload(bucket, path, content, options) {
      const { error } = await client.storage.from(bucket).upload(path, content, options);
      if (error) throw new MediaRequestError('An optimized image could not be stored.', 502, 'STORAGE_UPLOAD_FAILED');
    },
    async remove(bucket, paths) {
      const { error } = await client.storage.from(bucket).remove(paths);
      if (error) throw new MediaRequestError('Temporary image cleanup failed.', 502, 'STORAGE_CLEANUP_FAILED');
    },
    getPublicUrl(bucket, path) {
      return client.storage.from(bucket).getPublicUrl(path).data.publicUrl;
    },
    async insertMediaAsset(metadata: MediaAssetInsert) {
      const { error } = await client.from('media_assets').insert(metadata);
      if (error) throw new MediaRequestError('Image metadata could not be saved.', 502, 'METADATA_SAVE_FAILED');
    },
  };
}

export default async function handler(request: RequestWithBody, response: ServerResponse): Promise<void> {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    sendJson(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Only POST is supported.' } });
    return;
  }

  try {
    const contentType = request.headers['content-type'];
    if (!contentType?.toLowerCase().startsWith('application/json')) {
      throw new MediaRequestError('Content-Type must be application/json.', 415, 'UNSUPPORTED_MEDIA_TYPE');
    }

    const token = getBearerToken(request);
    const body = parseOptimizeMediaRequest(await readJsonBody(request));
    const client = createUserClient(token);
    const profile = await requireActiveProfile(client, token, 'staff');
    assertAuthorizedMediaRequest(body, profile.userId, profile.role);

    const result = await processStagedImage(body, createGateway(client));
    sendJson(response, 200, { data: result });
  } catch (error) {
    if (error instanceof SyntaxError) {
      sendJson(response, 400, { error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' } });
      return;
    }
    if (error instanceof MediaRequestError) {
      sendJson(response, error.status, { error: { code: error.code, message: error.message } });
      return;
    }
    console.error('[media-optimize] unexpected failure', error instanceof Error ? error.name : 'UnknownError');
    sendJson(response, 500, { error: { code: 'INTERNAL_ERROR', message: 'The image could not be processed.' } });
  }
}
