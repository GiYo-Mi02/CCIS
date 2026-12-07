import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Bell, Heart, Loader2 } from 'lucide-react';
import AuthorAvatar from './AuthorAvatar';
import { relativeTime } from '../../lib/showcase/format';
import { showcasePostPath } from '../../lib/showcase/share';
import {
  fetchShowcaseNotificationCount,
  fetchShowcaseNotifications,
  markShowcaseNotificationsSeen,
} from '../../lib/showcase/api';
import {
  badgeLabel,
  groupShowcaseNotifications,
  likersLabel,
  type ShowcaseNotificationGroup,
} from '../../lib/showcase/notifications';

/** How often a visible page refreshes the badge; a focused tab refreshes at most once a minute. */
const COUNT_REFRESH_MS = 3 * 60 * 1000;
const FOCUS_REFRESH_MS = 60 * 1000;

interface NotificationBellProps {
  /** Colour classes for the button, matching the bar it sits on (light or dark). */
  className?: string;
}

/** Opens a showcase post through the app's own /showcase/<id> route handling. */
function openPost(postId: string): void {
  window.history.pushState(null, '', showcasePostPath(postId));
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/**
 * Students Showcase notifications for signed-in students: who liked their projects. The badge
 * is one small request on load and every few minutes while the page is visible (no Realtime);
 * the list loads only when the bell is opened, which also marks everything as seen.
 */
export default function NotificationBell({ className = '' }: NotificationBellProps) {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<ShowcaseNotificationGroup[] | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  // The badge.
  useEffect(() => {
    let active = true;
    let lastChecked = 0;
    const refresh = (force = false) => {
      if (document.visibilityState !== 'visible') return;
      if (!force && Date.now() - lastChecked < FOCUS_REFRESH_MS) return;
      lastChecked = Date.now();
      fetchShowcaseNotificationCount()
        .then(next => { if (active) setCount(next); })
        .catch(() => { /* the badge simply waits for the next check */ });
    };
    refresh(true);
    const timer = window.setInterval(() => refresh(true), COUNT_REFRESH_MS);
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const items = await fetchShowcaseNotifications();
      setGroups(groupShowcaseNotifications(items));
      setState('idle');
      if (items.some(item => item.unread)) {
        setCount(0);
        markShowcaseNotificationsSeen().catch(() => { /* shown as new again next time */ });
      }
    } catch {
      setState('error');
    }
  }, []);

  const close = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }, []);

  const toggle = () => {
    if (open) {
      close();
      return;
    }
    setOpen(true);
    void load();
  };

  // Outside click and Escape close the panel; focus moves into it when it opens.
  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(true);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);

  const label = count > 0 ? `Notifications, ${count} new` : 'Notifications';

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors ${className}`}
        id="nav-notifications"
      >
        <Bell size={21} aria-hidden="true" />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-500 px-1 text-[0.625rem] font-bold leading-none text-white ring-2 ring-paper"
          >
            {badgeLabel(count)}
          </span>
        )}
      </button>

      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label="Notifications"
          tabIndex={-1}
          // Phones: across the screen under the bar. Wider screens: below the bell, right-aligned.
          className="animate-fade-in fixed inset-x-3 top-[4.25rem] z-50 overflow-hidden sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-88 rounded-3xl bg-card text-ink shadow-lift ring-1 ring-line focus:outline-none"
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="font-display text-base font-bold">Notifications</p>
            {state === 'loading' && groups && <Loader2 size={15} className="animate-spin text-ink-soft motion-reduce:animate-none" aria-hidden="true" />}
          </div>

          <div className="max-h-[min(26rem,70dvh)] overflow-y-auto overscroll-contain p-1.5" aria-live="polite">
            {state === 'loading' && !groups && (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-soft">
                <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Loading…
              </div>
            )}

            {state === 'error' && (
              <div className="px-4 py-8 text-center">
                <p className="text-sm text-ink-soft">Notifications could not be loaded.</p>
                <button type="button" onClick={() => void load()} className="mt-3 min-h-11 rounded-full bg-forest px-5 text-sm font-bold text-paper hover:bg-forest-raised">
                  Try again
                </button>
              </div>
            )}

            {state !== 'error' && groups?.length === 0 && (
              <div className="px-6 py-10 text-center">
                <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-mint text-forest">
                  <Heart size={22} />
                </span>
                <p className="mt-3 text-sm font-bold">No likes yet</p>
                <p className="mt-1 text-sm leading-snug text-ink-soft">When someone likes one of your projects, you will see who it was here.</p>
              </div>
            )}

            {state !== 'error' && groups && groups.length > 0 && (
              <ul className="flex flex-col gap-0.5">
                {groups.map(group => (
                  <li key={group.postId}>
                    <button
                      type="button"
                      onClick={() => { close(); openPost(group.postId); }}
                      className={`flex w-full items-start gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-mint ${group.unread ? 'bg-sun-soft/60' : ''}`}
                    >
                      <span aria-hidden="true" className="relative mt-0.5 flex shrink-0">
                        <AuthorAvatar name={group.actors[0].name} url={group.actors[0].avatarUrl} size="sm" />
                        <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-white ring-2 ring-card">
                          <Heart size={11} fill="currentColor" strokeWidth={0} />
                        </span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm leading-snug">
                          <span className="font-bold">{likersLabel(group.actors.map(actor => actor.name))}</span>
                          {' liked your project '}
                          <span className="font-bold">“{group.postTitle}”</span>
                        </span>
                        <span className="mt-0.5 block text-xs text-ink-soft">{relativeTime(group.latest)}</span>
                      </span>
                      {group.unread && (
                        <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-rose-500"><span className="sr-only">New</span></span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
