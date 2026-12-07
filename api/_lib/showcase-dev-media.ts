import { Buffer } from 'node:buffer';
import type { ServerResponse } from 'node:http';
import { readR2Object, SHOWCASE_OBJECT_KEY } from './r2.ts';
import { SHOWCASE_CACHE_CONTROL } from './showcase-upload.ts';

/**
 * Serves showcase photos through the site itself, at /showcase-media/<key>, for networks that
 * cannot reach the bucket's r2.dev link and because the site has no domain on Cloudflare.
 * Used by the dev server (vite.config.ts) and in production by api/showcase/photo.ts, with
 *   VITE_SHOWCASE_MEDIA_BASE_URL=<site origin>/showcase-media
 * It reads with the server-side R2 credentials, only keys of the showcase shape, and answers 404
 * unless SHOWCASE_ENABLED=true. Keys are unique per upload, so a year-long cache is safe; the CDN
 * headers let Vercel's CDN keep each photo, so R2 is read about once per photo per deployment.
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
    response.setHeader('CDN-Cache-Control', 'max-age=31536000');
    response.setHeader('Vercel-CDN-Cache-Control', 'max-age=31536000');
    response.end(Buffer.from(await object.arrayBuffer()));
  } catch {
    fail(502);
  }
}
