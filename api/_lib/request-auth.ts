import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Buffer } from 'node:buffer';
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { MediaRequestError } from './media-policy.js';

/**
 * Request helpers shared by the Vercel functions: JSON responses, the caller's bearer token, a
 * Supabase client that acts as the caller (so RLS stays authoritative), and the caller's active,
 * approved profile. No service-role key is used here.
 */

export interface ActiveProfile {
  userId: string;
  role: string;
}

interface ProfileAuthorization {
  role: string;
  status: string;
  banned: boolean;
  banned_until: string | null;
}

export function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.end(JSON.stringify(body));
}

export function sendError(response: ServerResponse, error: MediaRequestError): void {
  sendJson(response, error.status, { error: { code: error.code, message: error.message } });
}

export function getBearerToken(request: IncomingMessage): string {
  const authorization = request.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) {
    throw new MediaRequestError('Authentication is required.', 401, 'UNAUTHORIZED');
  }
  const token = authorization.slice('Bearer '.length);
  if (token.length < 20 || token.length > 8192) {
    throw new MediaRequestError('Invalid authentication token.', 401, 'UNAUTHORIZED');
  }
  return token;
}

/** A Vercel cron job, which sends `Authorization: Bearer <CRON_SECRET>`. */
export function isCronRequest(request: IncomingMessage): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.authorization ?? '';
  if (!secret || secret.length < 16) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(header);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

function readSupabaseConfig(): { url: string; publishableKey: string } {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new MediaRequestError('The image service is not configured.', 503, 'SERVICE_UNAVAILABLE');
  }
  return { url, publishableKey };
}

/** A Supabase client that acts as the caller. */
export function createUserClient(token: string): SupabaseClient {
  const { url, publishableKey } = readSupabaseConfig();
  return createClient(url, publishableKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

export function isActivelyBanned(profile: Pick<ProfileAuthorization, 'banned' | 'banned_until'>): boolean {
  return profile.banned && (!profile.banned_until || new Date(profile.banned_until).getTime() > Date.now());
}

/**
 * Confirms the token belongs to a signed-in user whose profile is approved and not banned.
 * `who` names the kind of profile in the 403 message ("staff" or "student").
 */
export async function requireActiveProfile(client: SupabaseClient, token: string, who: string): Promise<ActiveProfile> {
  const { data: authData, error: authError } = await client.auth.getUser(token);
  if (authError || !authData.user) {
    throw new MediaRequestError('Your session is no longer valid.', 401, 'UNAUTHORIZED');
  }

  const { data: profileData, error: profileError } = await client
    .from('profiles')
    .select('role,status,banned,banned_until')
    .eq('id', authData.user.id)
    .single();
  if (profileError || !profileData) {
    throw new MediaRequestError(`An approved ${who} profile is required.`, 403, 'FORBIDDEN');
  }

  const profile = profileData as ProfileAuthorization;
  if (profile.status !== 'approved' || isActivelyBanned(profile)) {
    throw new MediaRequestError(`An active approved ${who} profile is required.`, 403, 'FORBIDDEN');
  }
  return { userId: authData.user.id, role: profile.role };
}
