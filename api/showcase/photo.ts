import type { IncomingMessage, ServerResponse } from 'node:http';
import { serveShowcaseDevMedia } from '../_lib/showcase-dev-media.js';

/** Serve a moderated photo through the same-origin image route. */
export default async function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    response.statusCode = 405;
    response.end();
    return;
  }
  const key = new URL(request.url ?? '/', 'http://localhost').searchParams.get('key') ?? '';
  await serveShowcaseDevMedia(key, response, process.env, request.headers.authorization);
}
