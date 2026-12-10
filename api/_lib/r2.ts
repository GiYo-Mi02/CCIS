import { AwsClient } from 'aws4fetch';
import { MediaRequestError } from './media-policy.js';

/**
 * Cloudflare R2 storage for Students Showcase photos (S3-compatible API, signed with aws4fetch).
 *
 * The credentials are server-side environment variables only and are never sent to the browser:
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PRIVATE_BUCKET (public access disabled)
 * Use an R2 API token limited to the one bucket ("Object Read & Write").
 */

export interface ObjectStore {
  put(key: string, body: Uint8Array, contentType: string, cacheControl: string): Promise<void>;
  delete(key: string): Promise<void>;
}

/** Showcase object keys: posts/{uuid}/main.webp or posts/{uuid}/thumb.webp, nothing else. */
export const SHOWCASE_OBJECT_KEY = /^posts\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(?:main|thumb)\.webp$/;

function assertShowcaseKey(key: string): void {
  if (!SHOWCASE_OBJECT_KEY.test(key)) {
    throw new MediaRequestError('Invalid storage key.', 400, 'INVALID_REQUEST');
  }
}

function connect(env: NodeJS.ProcessEnv, bucketName = env.R2_PRIVATE_BUCKET) {
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = bucketName?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket
      || !/^[0-9a-f]{32}$/i.test(accountId) || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) {
    throw new MediaRequestError('Photo storage is not configured.', 503, 'SERVICE_UNAVAILABLE');
  }

  const client = new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region: 'auto' });
  const objectUrl = (key: string) => `https://${accountId}.r2.cloudflarestorage.com/${bucket}/${key}`;
  return { client, objectUrl };
}

/** Reads one stored photo. Vite may pass the previous bucket during the private-bucket cutover. */
export async function readR2Object(
  key: string,
  env: NodeJS.ProcessEnv = process.env,
  localReadBucket?: string,
): Promise<Response> {
  assertShowcaseKey(key);
  const { client, objectUrl } = connect(env, env.R2_PRIVATE_BUCKET?.trim() || localReadBucket);
  return client.fetch(objectUrl(key));
}

export function createR2Store(env: NodeJS.ProcessEnv = process.env): ObjectStore {
  const { client, objectUrl } = connect(env);

  return {
    async put(key, body, contentType, cacheControl) {
      assertShowcaseKey(key);
      const response = await client.fetch(objectUrl(key), {
        method: 'PUT',
        body,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': cacheControl,
          'Content-Length': String(body.byteLength),
        },
      });
      if (!response.ok) {
        throw new MediaRequestError('A photo could not be stored.', 502, 'STORAGE_UPLOAD_FAILED');
      }
    },
    async delete(key) {
      assertShowcaseKey(key);
      const response = await client.fetch(objectUrl(key), { method: 'DELETE' });
      // R2 answers 204 for a deleted key and also for a key that was already gone.
      if (!response.ok && response.status !== 404) {
        throw new MediaRequestError('A photo could not be removed.', 502, 'STORAGE_CLEANUP_FAILED');
      }
    },
  };
}
