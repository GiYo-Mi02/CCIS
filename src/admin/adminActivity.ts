import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { SHOWCASE_ENABLED } from '../lib/features';
import { SITE_ACTIVITY_RECORDED } from '../lib/siteActivity';

export interface AdminActivitySummary {
  messages: number | null;
  account_help: number | null;
  showcase: number | null;
  verification: number | null;
  active: number | null;
}

const REFRESH_EVENT = 'ccis-admin-activity-changed';
export const LOCAL_ACTIVITY = import.meta.env.DEV;

async function getLocalActiveCount(token: string, signal: AbortSignal): Promise<number> {
  const response = await fetch('/api/activity/admin', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  if (!response.ok) throw new Error('Unable to read local activity');
  const data: { active: number } = await response.json();
  return data.active;
}

export function refreshAdminActivity() {
  window.dispatchEvent(new Event(REFRESH_EVENT));
}

export function useAdminActivity(accountId: string | null, includeActive: boolean, token?: string) {
  const localToken = LOCAL_ACTIVITY && includeActive ? token : undefined;
  const [snapshot, setSnapshot] = useState<{
    accountId: string;
    data: AdminActivitySummary | null;
    failed: boolean;
  } | null>(null);

  useEffect(() => {
    if (!accountId) return;
    const controller = new AbortController();
    let loading = false;
    let rerun = false;

    async function refresh() {
      if (controller.signal.aborted || document.visibilityState !== 'visible') return;
      if (loading) {
        rerun = true;
        return;
      }
      loading = true;
      try {
        const [result, local] = await Promise.allSettled([
          supabase.rpc('get_admin_activity_summary', {
            p_include_showcase: SHOWCASE_ENABLED,
            p_include_active: includeActive && !LOCAL_ACTIVITY,
          }).abortSignal(controller.signal),
          localToken ? getLocalActiveCount(localToken, controller.signal) : Promise.resolve(null),
        ]);
        const summary = result.status === 'fulfilled' && !result.value.error ? result.value.data as AdminActivitySummary : null;
        const localCount = local.status === 'fulfilled' ? local.value : null;
        if (!summary && localCount === null) throw new Error('Unable to read admin activity');
        const data = LOCAL_ACTIVITY
          ? { messages: summary?.messages ?? null, account_help: summary?.account_help ?? null, showcase: summary?.showcase ?? null, verification: summary?.verification ?? null, active: localCount }
          : summary;
        if (!controller.signal.aborted) setSnapshot({ accountId, data, failed: Boolean(localToken && localCount === null) });
      } catch {
        if (!controller.signal.aborted) setSnapshot(previous => ({
          accountId, data: previous?.accountId === accountId ? previous.data : null, failed: true,
        }));
      } finally {
        loading = false;
        if (rerun) {
          rerun = false;
          void refresh();
        }
      }
    }

    void refresh();
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener(REFRESH_EVENT, refresh);
    if (includeActive) window.addEventListener(SITE_ACTIVITY_RECORDED, refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener(REFRESH_EVENT, refresh);
      window.removeEventListener(SITE_ACTIVITY_RECORDED, refresh);
    };
  }, [accountId, includeActive, localToken]);

  return snapshot?.accountId === accountId ? snapshot : null;
}
