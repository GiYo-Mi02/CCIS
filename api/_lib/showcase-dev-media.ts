import { Buffer } from 'node:buffer';
import type { ServerResponse } from 'node:http';
import { readR2Object, SHOWCASE_OBJECT_KEY } from './r2.ts';
import { SHOWCASE_CACHE_CONTROL } from './showcase-upload.ts';

/**
 * LOCAL DEVELOPMENT ONLY (wired in vite.config.ts, never deployed): serves showcase photos through
 * the dev server for networks that cannot reach the bucket's r2.dev link. Use it by setting
 *   VITE_SHOWCASE_MEDIA_BASE_URL=http://localhost:3000/showcase-media
 * in .env.showcase-dev. It reads with the server-side R2 credentials, only keys of the showcase
 * shape, and answers 404 unless SHOWCASE_ENABLED=true.
 */
export async function serveShowcaseDevMedia(
  key: string,
  response: ServerResponse,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const fail = (status: number) => {
    response.statusCode = status;
    response.end();
  };
  if (env.SHOWCASE_ENABLED !== 'true' || !SHOWCASE_OBJECT_KEY.test(key)) {
    fail(404);
    return;
  }
  try {
    const object = await readR2Object(key, env);
    if (!object.ok) {
      fail(object.status === 404 ? 404 : 502);
      return;
    }
    response.setHeader('Content-Type', 'image/webp');
    response.setHeader('Cache-Control', SHOWCASE_CACHE_CONTROL);
    response.end(Buffer.from(await object.arrayBuffer()));
  } catch {
    fail(502);
  }
}
