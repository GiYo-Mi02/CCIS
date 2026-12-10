import { useCallback, useEffect, useState } from 'react';
import { loadEvents, type AdminEvent } from './eventData';

/** Every event, for the pages that start by choosing one. */
export function useEvents() {
  const [events, setEvents] = useState<AdminEvent[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setEvents(await loadEvents());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return { events, failed, retry: () => void load() };
}
