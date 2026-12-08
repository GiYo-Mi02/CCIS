import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';

const HEARTBEAT_MS = 60_000;
const STORAGE_KEY = 'ccis.activity.heartbeat';
export const SITE_ACTIVITY_RECORDED = 'ccis-site-activity-recorded';

function recentlySent(identity: string): boolean {
  try {
    const [key, time] = (localStorage.getItem(STORAGE_KEY) ?? '').split('|');
    return key === identity && Date.now() - Number(time) < HEARTBEAT_MS;
  } catch {
    return false;
  }
}

function markSent(identity: string) {
  try {
    localStorage.setItem(STORAGE_KEY, `${identity}|${Date.now()}`);
  } catch {
    // Browsers can block local storage. The server still deduplicates the cookie.
  }
}

export function useSiteActivity() {
  const { user, session, loading } = useAuth();
  const account = user?.id ?? 'guest';
  const token = session?.access_token;

  useEffect(() => {
    if (loading) return;
    let disposed = false;
    let sending = false;
    // Also suppress rapid same-tab requests if local storage is unavailable.
    let sentAt = 0;

    async function send() {
      if (disposed || document.visibilityState !== 'visible' || !navigator.onLine
        || Date.now() - sentAt < HEARTBEAT_MS || recentlySent(account)) return;
      sentAt = Date.now();
      markSent(account);
      try {
        const response = await fetch('/api/activity', {
          method: 'POST',
          credentials: 'same-origin',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: AbortSignal.timeout(12_000),
        });
        if (response.ok && !disposed) window.dispatchEvent(new Event(SITE_ACTIVITY_RECORDED));
      } catch {
        // Presence is best-effort. The next interval or page visit retries.
      }
    }

    function heartbeat() {
      if (sending || document.visibilityState !== 'visible') return;
      sending = true;
      const job = navigator.locks ? navigator.locks.request('ccis-site-activity', send) : send();
      void job.catch(() => undefined).finally(() => { sending = false; });
    }

    heartbeat();
    const interval = window.setInterval(heartbeat, HEARTBEAT_MS);
    document.addEventListener('visibilitychange', heartbeat);
    window.addEventListener('online', heartbeat);
    return () => {
      disposed = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', heartbeat);
      window.removeEventListener('online', heartbeat);
    };
  }, [account, loading, token]);
}
