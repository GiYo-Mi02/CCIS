import type { IncomingMessage, ServerResponse } from 'node:http';
import { serveShowcaseDevMedia } from '../_lib/showcase-dev-media.js';

/**
 * GET /showcase-media/posts/<uuid>/<main|thumb>.webp (vercel.json rewrites it to
 * /api/showcase/photo?key=...). Serves one Students Showcase photo from R2 through the site, with
 * a year-long cache, so photos load where r2.dev is blocked and need no extra domain.
 * Off (404) unless SHOWCASE_ENABLED=true; only keys of the showcase shape reach R2.
 */
export default async function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    response.statusCode = 405;
    response.end();
    return;
  }
  const key = new URL(request.url ?? '/', 'http://localhost').searchParams.get('key') ?? '';
  await serveShowcaseDevMedia(key, response);
}
