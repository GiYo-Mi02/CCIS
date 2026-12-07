import React from 'react';
import { ArrowUp } from 'lucide-react';
import AuthorAvatar from './AuthorAvatar';
import type { ShowcaseFeedPost } from '../../lib/showcase/types';

interface NewPostsPillProps {
  /** Approved posts newer than the top of the feed, newest first. */
  posts: ShowcaseFeedPost[];
  onShow: () => void;
}

/**
 * "See 3 new projects": floats over the top of the feed when projects were approved after the page
 * loaded. Shows up to three authors' photos. Takes no space in the layout.
 */
export default function NewPostsPill({ posts, onShow }: NewPostsPillProps) {
  const authors = [...new Map(posts.map(post => [post.author_id, post])).values()].slice(0, 3);
  const label = `See ${posts.length} new ${posts.length === 1 ? 'project' : 'projects'}`;
  return (
    // The negative margin cancels its own height and the column's 1rem gap, so it never pushes the feed down.
    <div className="pointer-events-none sticky top-28 z-30 -mb-[3.75rem] flex h-11 justify-center" aria-live="polite">
      {posts.length > 0 && (
        <button
          type="button"
          onClick={onShow}
          className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full bg-card py-1.5 pl-2 pr-4 text-sm font-bold text-ink shadow-lift ring-1 ring-line transition-transform hover:-translate-y-0.5 active:scale-[0.97] motion-safe:animate-rise"
        >
          <span aria-hidden="true" className="flex items-center">
            {authors.map((post, index) => (
              <AuthorAvatar
                key={post.author_id}
                name={post.author_name}
                url={post.author_avatar_url}
                size="xs"
                className={`ring-2 ring-card ${index > 0 ? '-ml-2' : ''}`}
              />
            ))}
            <span className={`flex h-6 w-6 items-center justify-center rounded-full bg-forest text-sun ring-2 ring-card ${authors.length ? '-ml-2' : ''}`}>
              <ArrowUp size={13} strokeWidth={2.75} />
            </span>
          </span>
          {label}
        </button>
      )}
    </div>
  );
}
