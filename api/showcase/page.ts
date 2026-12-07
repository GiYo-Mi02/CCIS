import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  buildFallbackSharePage,
  buildShowcaseSharePage,
  loadSharePagePost,
} from '../_lib/showcase-share-page.ts';
import { isShowcasePostId } from '../../src/lib/showcase/share.ts';

/**
 * /showcase/<id> with link-preview tags (development only until the showcase is released).
 *
 * Wiring it up in production needs, with the owner's approval, a vercel.json rewrite
 *   { "source": "/showcase/:id", "destination": "/api/showcase/page?id=:id" }
 * plus { "source": "/showcase", "destination": "/" }, and SHOWCASE_SITE_URL set to the site's
 * public address. Off (404) unless SHOWCASE_ENABLED=true.
 */

function siteOrigin(env: NodeJS.ProcessEnv): string | null {
  // Never the request's Host header: a forged one could end up in a cached page.
  const configured = env.SHOWCASE_SITE_URL ?? (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined);
  if (!configured) return null;
  try {
    const url = new URL(configured);
    return url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

function send(response: ServerResponse, status: number, html: string, cache: string): void {
  response.statusCode = status;
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  response.setHeader('Cache-Control', cache);
  response.end(html);
}

export default async function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (process.env.SHOWCASE_ENABLED !== 'true') {
    send(response, 404, 'Not found.', 'no-store');
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    send(response, 405, 'Method not allowed.', 'no-store');
    return;
  }
  const id = new URL(request.url ?? '/', 'http://localhost').searchParams.get('id');
  const origin = siteOrigin(process.env);
  if (!isShowcasePostId(id) || !origin) {
    send(response, 404, 'Not found.', 'no-store');
    return;
  }

  const options = { origin, mediaBase: process.env.VITE_SHOWCASE_MEDIA_BASE_URL };
  const post = await loadSharePagePost(id.toLowerCase(), process.env);
  // Ten minutes at the CDN, so repeat visits and crawlers do not run this function again.
  const cache = 'public, max-age=0, s-maxage=600, stale-while-revalidate=86400';
  try {
    const index = await fetch(`${origin}/index.html`, { signal: AbortSignal.timeout(4000) });
    if (!index.ok) throw new Error(`index ${index.status}`);
    send(response, 200, buildShowcaseSharePage(await index.text(), post, options), cache);
  } catch {
    send(response, 200, buildFallbackSharePage(post, options), 'public, max-age=0, s-maxage=60');
  }
}
