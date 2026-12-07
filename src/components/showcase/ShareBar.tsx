import React from 'react';
import { UserRound } from 'lucide-react';
import AuthorAvatar from './AuthorAvatar';

/** Who is looking: signed out, allowed to post, waiting for approval, or not allowed right now. */
export type ShareBarState = 'signin' | 'ok' | 'pending' | 'banned';

interface ShareBarProps {
  state: ShareBarState;
  name: string;
  avatarUrl: string | null;
  /** Opens the composer, or sign-in for a signed-out visitor. */
  onStart: () => void;
}

const PROMPTS: Record<ShareBarState, string> = {
  signin: 'Share what you built',
  ok: 'What did you build?',
  pending: 'You can post once your student profile is approved',
  banned: 'Your account cannot post right now',
};

/**
 * The top of the feed: the visitor's photo, a prompt and a Post button, in place of a separate
 * "Share your project" button. The whole bar opens the composer; only the button takes focus, so
 * keyboard users meet one control.
 */
export default function ShareBar({ state, name, avatarUrl, onStart }: ShareBarProps) {
  const open = state === 'ok' || state === 'signin';
  return (
    <div
      id="showcase-share"
      className="flex items-center gap-3 rounded-[1.75rem] bg-card p-3 pl-4 shadow-soft ring-1 ring-line sm:p-4 sm:pl-5"
    >
      {state === 'signin' ? (
        <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-mint text-forest">
          <UserRound size={20} />
        </span>
      ) : (
        <AuthorAvatar name={name} url={avatarUrl} />
      )}
      {open ? (
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onClick={onStart}
          className="min-h-11 min-w-0 flex-1 truncate text-left text-[0.9375rem] text-ink-soft transition-colors hover:text-ink"
        >
          {PROMPTS[state]}
        </button>
      ) : (
        <p className="min-w-0 flex-1 text-sm leading-snug text-ink-soft">{PROMPTS[state]}</p>
      )}
      <button
        type="button"
        onClick={open ? onStart : undefined}
        disabled={!open}
        aria-label={state === 'signin' ? 'Sign in to share a project' : 'Share a project'}
        className="min-h-11 shrink-0 rounded-full bg-card px-5 text-sm font-bold text-ink ring-1 ring-line transition-[background-color,transform] hover:bg-mint active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-card"
      >
        {state === 'signin' ? 'Sign in' : 'Post'}
      </button>
    </div>
  );
}
