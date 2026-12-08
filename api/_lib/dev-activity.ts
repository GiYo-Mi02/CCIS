import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleActivity, sameOriginActivityRequest } from '../activity.js';
import { createUserClient, getBearerToken, sendJson } from './request-auth.js';
import { ADMIN_ROLES, type UserRole } from '../../src/types/database.js';

const ACTIVE_MS = 120_000;
const ISSUANCE_MS = 60_000;

/** In-memory activity for one Vite preview, separate from Supabase activity. */
export function createDevActivity(clock = Date.now) {
  const visits = new Map<string, { seen: number; account: string | null }>();
  const issuance = new Map<string, { until: number; uses: number }>();
  let pruneAfter = 0;

  function prune(now: number) {
    if (now < pruneAfter) return;
    pruneAfter = now + ISSUANCE_MS;
    for (const [id, visit] of visits) if (now - visit.seen > ACTIVE_MS) visits.delete(id);
    for (const [key, rate] of issuance) if (rate.until <= now) issuance.delete(key);
  }

  const writer: Parameters<typeof handleActivity>[2] = {
    secret: randomBytes(32).toString('hex'),
    record({ p_browser_id, p_account_id, p_new_ip_key }) {
      const now = clock();
      prune(now);
      if (p_new_ip_key) {
        const prior = issuance.get(p_new_ip_key);
        const rate = prior && prior.until > now ? prior : { until: now + ISSUANCE_MS, uses: 0 };
        if (rate.uses >= 1200) return Math.ceil((rate.until - now) / 1000);
        rate.uses += 1;
        issuance.set(p_new_ip_key, rate);
      }
      visits.set(p_browser_id, { seen: now, account: p_account_id });
      return 0;
    },
  };

  return {
    heartbeat(request: IncomingMessage, response: ServerResponse) {
      return handleActivity(request, response, writer);
    },

    async summary(request: IncomingMessage, response: ServerResponse) {
      if (request.method !== 'POST') {
        response.setHeader('Allow', 'POST');
        sendJson(response, 405, { error: 'METHOD_NOT_ALLOWED' });
        return;
      }
      if (!sameOriginActivityRequest(request)) {
        sendJson(response, 403, { error: 'ORIGIN_REQUIRED' });
        return;
      }
      try {
        const { data: role, error } = await createUserClient(getBearerToken(request)).rpc('get_user_role');
        if (error || !ADMIN_ROLES.includes(role as UserRole)) {
          sendJson(response, 403, { error: 'FORBIDDEN' });
          return;
        }
        const now = clock();
        let guests = 0;
        const accounts = new Set<string>();
        for (const visit of visits.values()) {
          if (now - visit.seen > ACTIVE_MS) continue;
          if (visit.account) accounts.add(visit.account);
          else guests += 1;
        }
        sendJson(response, 200, { active: guests + accounts.size });
      } catch {
        sendJson(response, 401, { error: 'UNAUTHORIZED' });
      }
    },
  };
}
