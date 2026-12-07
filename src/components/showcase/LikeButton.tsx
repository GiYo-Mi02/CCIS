import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { showcaseKeys, toggleShowcaseLike } from '../../lib/showcase/api';
import { describeLikeError } from '../../lib/showcase/draft';
import { formatCount } from '../../lib/showcase/share';
import type { ShowcaseFeedPost, ShowcasePost } from '../../lib/showcase/types';

/** Who is looking: may like, must sign in first, or cannot like yet. */
export type LikeAccess = 'ok' | 'signin' | 'pending' | 'banned';

interface LikeButtonProps {
  postId: string;
  liked: boolean;
  count: number;
  access: LikeAccess;
  onSignIn: () => void;
}

/** Writes one post's like state into every cached copy: each feed page, the post, the "liked" flag. */
export function applyLikeToCache(client: QueryClient, postId: string, liked: boolean, count: number): void {
  client.setQueriesData<InfiniteData<ShowcaseFeedPost[]>>({ queryKey: showcaseKeys.feeds }, data => data && {
    ...data,
    pages: data.pages.map(page => page.map(post => (post.id === postId ? { ...post, liked_by_me: liked, like_count: count } : post))),
  });
  client.setQueryData<ShowcasePost | null>(showcaseKeys.post(postId), post => (post ? { ...post, like_count: count } : post));
  client.setQueryData<boolean>(showcaseKeys.liked(postId), liked);
}

/** A heart and the number of likes. The count updates at once and is corrected by the server. */
export default function LikeButton({ postId, liked, count, access, onSignIn }: LikeButtonProps) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const toggle = useMutation({
    mutationFn: (like: boolean) => toggleShowcaseLike(postId, like),
    onMutate: async like => {
      await queryClient.cancelQueries({ queryKey: showcaseKeys.feeds });
      const before = { liked, count };
      applyLikeToCache(queryClient, postId, like, Math.max(0, count + (like ? 1 : -1)));
      return before;
    },
    onSuccess: result => applyLikeToCache(queryClient, postId, result.liked, result.like_count),
    onError: (error, _like, before) => {
      if (before) applyLikeToCache(queryClient, postId, before.liked, before.count);
      setNotice(describeLikeError(error));
    },
  });

  const onClick = () => {
    if (access === 'signin') {
      onSignIn();
      return;
    }
    if (access === 'pending') {
      setNotice('You can like posts once your profile is approved.');
      return;
    }
    if (access === 'banned') {
      setNotice('Your account cannot like posts right now.');
      return;
    }
    if (toggle.isPending) return;
    toggle.mutate(!liked);
  };

  const label = liked ? `Unlike this project (${count} likes)` : `Like this project (${count} likes)`;

  return (
    // Clicks never reach the card underneath (which would open the pop-up).
    <div className="relative" onClick={event => event.stopPropagation()}>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={liked}
        aria-label={access === 'signin' ? `Sign in to like this project (${count} likes)` : label}
        className={`group/like inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-bold transition-colors active:scale-[0.97] motion-reduce:active:scale-100 ${
          liked ? 'text-rose-600 hover:bg-rose-50' : 'text-ink-soft hover:bg-mint hover:text-forest'
        } ${access === 'pending' || access === 'banned' ? 'opacity-70' : ''}`}
      >
        <Heart
          size={18}
          aria-hidden="true"
          className={`transition-transform duration-200 ease-out group-active/like:scale-125 motion-reduce:transition-none motion-reduce:group-active/like:scale-100 ${liked ? 'fill-rose-600' : ''}`}
        />
        <span className="tabular-nums">{formatCount(count)}</span>
      </button>
      <span role="status" aria-live="polite" className={notice ? 'absolute bottom-full left-0 z-30 mb-2 w-max max-w-64 rounded-xl bg-forest px-3 py-2 text-xs font-semibold text-paper shadow-lift' : 'sr-only'}>
        {notice ?? ''}
      </span>
    </div>
  );
}
