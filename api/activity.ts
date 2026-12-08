import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { MediaRequestError } from './_lib/media-policy.js';
import { createUserClient, getBearerToken, sendError, sendJson } from './_lib/request-auth.js';

const COOKIE_NAME = 'ccis_activity';
const COOKIE_SECONDS = 1800;
const COOKIE_VALUE = /^([0-9a-f-]{36})\.(\d{10})\.([a-f0-9]{64})$/;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

interface ActivityVisit {
  p_browser_id: string;
  p_account_id: string | null;
  p_new_ip_key: string | null;
}

interface ActivityWriter {
  secret: string;
  record: (visit: ActivityVisit) => Promise<number> | number;
}

function hmac(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('hex');
}

function readVisit(header: string | undefined, secret: string, now: number) {
  const value = header?.split(';').map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith(COOKIE_NAME + '='))?.slice(COOKIE_NAME.length + 1);
  const match = value?.match(COOKIE_VALUE);
  if (!match) return null;
  const [, id, expiry, signature] = match;
  if (!UUID.test(id) || Number(expiry) <= now) return null;
  const expected = hmac(secret, `visit:${id}.${expiry}`);
  return timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex'))
    ? { id, expiresAt: Number(expiry) }
    : null;
}

function secureRequest(request: IncomingMessage) {
  return process.env.VERCEL === '1' || ('encrypted' in request.socket && request.socket.encrypted === true);
}

export function sameOriginActivityRequest(request: IncomingMessage): boolean {
  const origin = `${secureRequest(request) ? 'https' : 'http'}://${request.headers.host}`;
  const fetchSite = request.headers['sec-fetch-site'];
  return request.headers.origin === origin && (!fetchSite || fetchSite === 'same-origin');
}

function databaseWriter(): ActivityWriter | null {
  const secret = process.env.CCIS_ACTIVITY_COOKIE_SECRET;
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const serverKey = process.env.SUPABASE_SECRET_KEY;
  if (!secret || secret.length < 32 || !url || !serverKey) return null;
  return {
    secret,
    async record(visit) {
      const admin = createClient(url, serverKey, { auth: { autoRefreshToken: false, persistSession: false } });
      const { data, error } = await admin.rpc('record_site_activity', visit);
      if (error || typeof data !== 'number') throw new Error('Could not record site activity');
      return data;
    },
  };
}

export default function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  return handleActivity(request, response, databaseWriter());
}

export async function handleActivity(request: IncomingMessage, response: ServerResponse, writer: ActivityWriter | null): Promise<void> {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    sendJson(response, 405, { error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  if (!sameOriginActivityRequest(request)) {
    sendJson(response, 403, { error: 'ORIGIN_REQUIRED' });
    return;
  }

  if (!writer) {
    sendJson(response, 503, { error: 'ACTIVITY_UNAVAILABLE' });
    return;
  }
  const { secret } = writer;

  try {
    let accountId: string | null = null;
    if (request.headers.authorization !== undefined) {
      const token = getBearerToken(request);
      const { data, error } = await createUserClient(token).auth.getClaims(token);
      if (error || !data?.claims.sub || data.claims.is_anonymous === true) {
        sendJson(response, 401, { error: 'INVALID_SESSION' });
        return;
      }
      accountId = data.claims.sub;
    }

    const now = Math.floor(Date.now() / 1000);
    const visit = readVisit(request.headers.cookie, secret, now);
    const id = visit?.id ?? randomUUID();
    const forwardedIp = request.headers['x-vercel-forwarded-for'];
    const ip = process.env.VERCEL === '1' && typeof forwardedIp === 'string' && isIP(forwardedIp)
      ? forwardedIp : request.socket.remoteAddress;
    const retry = await writer.record({
      p_browser_id: id,
      p_account_id: accountId,
      p_new_ip_key: visit ? null : hmac(secret, `issuance:${Math.floor(now / 86400)}:${ip ?? 'unknown'}`),
    });
    if (retry > 0) {
      response.setHeader('Retry-After', retry);
      sendJson(response, 429, { error: 'RATE_LIMITED' });
      return;
    }

    if (!visit || visit.expiresAt - now <= 180) {
      const value = `${id}.${now + COOKIE_SECONDS}`;
      response.setHeader('Set-Cookie', `${COOKIE_NAME}=${value}.${hmac(secret, 'visit:' + value)}; Max-Age=${COOKIE_SECONDS}; Path=/api/activity; HttpOnly; SameSite=Strict${secureRequest(request) ? '; Secure' : ''}`);
    }
    response.statusCode = 204;
    response.setHeader('Cache-Control', 'no-store');
    response.end();
  } catch (error) {
    if (error instanceof MediaRequestError) sendError(response, error);
    else sendJson(response, 503, { error: 'ACTIVITY_UNAVAILABLE' });
  }
}
