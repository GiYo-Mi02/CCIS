import { Buffer } from 'node:buffer';
import type { ServerResponse } from 'node:http';
import { readR2Object, SHOWCASE_OBJECT_KEY } from './r2.js';
import { SHOWCASE_CACHE_CONTROL } from './showcase-upload.js';
import { MediaRequestError } from './media-policy.js';

// RLS checks the viewer's access before any signed request to private R2.
export async function serveShowcaseDevMedia(
  key: string,
  response: ServerResponse,
  env: NodeJS.ProcessEnv = process.env,
  authorization?: string,
  localReadBucket?: string,
): Promise<void> {
  response.setHeader('Cache-Control', SHOWCASE_CACHE_CONTROL);
  response.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  const fail = (status: number) => {
    response.statusCode = status;
    response.end();
  };
  if (env.SHOWCASE_ENABLED !== 'true' || !SHOWCASE_OBJECT_KEY.test(key)) {
    fail(404);
    return;
  }
  try {
    const base = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL;
    const apiKey = env.SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!base || !apiKey) return fail(503);
    const query = new URL('/rest/v1/showcase_media', base);
    const column = key.endsWith('/thumb.webp') ? 'thumb_key' : 'object_key';
    query.search = new URLSearchParams({ select: 'id', [column]: 'eq.' + key, limit: '1' }).toString();
    const headers: Record<string, string> = { apikey: apiKey };
    if (authorization) headers.Authorization = authorization;
    const visible = await fetch(query, { headers, cache: 'no-store', redirect: 'error' });
    if (!visible.ok) return fail(visible.status === 401 || visible.status === 403 ? 404 : 502);
    const rows: unknown = await visible.json();
    if (!Array.isArray(rows) || !rows.length) return fail(404);

    const object = await readR2Object(key, env, localReadBucket);
    if (!object.ok) {
      fail(object.status === 404 ? 404 : 502);
      return;
    }
    response.setHeader('Content-Type', 'image/webp');
    response.end(Buffer.from(await object.arrayBuffer()));
  } catch (error) {
    fail(error instanceof MediaRequestError ? error.status : 502);
  }
}
