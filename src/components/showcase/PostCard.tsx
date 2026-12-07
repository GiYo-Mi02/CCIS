import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { fetchShowcasePost, showcaseKeys } from '../../lib/showcase/api';
import { relativeTime, yearLabel } from '../../lib/showcase/format';
import { SHOWCASE_TYPE_LABELS, authorOf, type ShowcaseAuthor, type ShowcaseFeedPost } from '../../lib/showcase/types';
import AuthorAvatar from './AuthorAvatar';
import LikeButton, { type LikeAccess } from './LikeButton';
import PhotoGrid from './PhotoGrid';
import PostExtras from './PostExtras';
import ShareMenu from './ShareMenu';

interface PostCardProps {
  post: ShowcaseFeedPost;
  onOpen: (post: ShowcaseFeedPost, photoIndex?: number) => void;
  /** Opens the author's projects; left out inside the author view itself. */
  onAuthor?: (author: ShowcaseAuthor) => void;
  onTag?: (tag: string) => void;
  /** Like and share row; left out where the post is not public. */
  likeAccess?: LikeAccess;
  onSignIn?: () => void;
}

export const TYPE_TONES: Record<ShowcaseFeedPost['project_type'], string> = {
  thesis: 'bg-forest text-sun',
  pbl: 'bg-sun text-forest-deep',
  capstone: 'bg-leaf text-white',
  other: 'bg-mint text-forest',
};

/** Clicks on these keep their own meaning instead of opening the pop-up. */
const INTERACTIVE = 'a, button, input, textarea, select, [role="button"]';

/**
 * One project in the feed. A click anywhere on the card opens the pop-up; "Read more" expands the
 * write-up in place, loading the whole post (the pop-up reuses the same cached copy).
 */
export default function PostCard({ post, onOpen, onAuthor, onTag, likeAccess, onSignIn }: PostCardProps) {
  const [expanded, setExpanded] = useState(false);
  const headingId = `showcase-post-${post.id}-title`;
  const bodyId = `showcase-post-${post.id}-body`;
  const full = useQuery({
    queryKey: showcaseKeys.post(post.id),
    queryFn: () => fetchShowcasePost(post.id),
    enabled: expanded,
  });
  const whole = expanded ? full.data : null;
  const meta = [post.author_program, yearLabel(post.author_year_level)].filter(Boolean).join(' · ');

  const openFromCard = (event: React.MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest(INTERACTIVE)) return;
    // Selecting text to copy it should not open the pop-up.
    if (window.getSelection()?.toString()) return;
    onOpen(post);
  };

  const author = authorOf(post);

  return (
    <article
      aria-labelledby={headingId}
      onClick={openFromCard}
      className="group/card cursor-pointer rounded-[1.75rem] bg-card p-4 shadow-soft ring-1 ring-line transition-[translate,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-lift motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:p-5"
    >
      <header className="flex items-start gap-3">
        {onAuthor ? (
          <button
            type="button"
            onClick={() => onAuthor(author)}
            aria-label={`See projects by ${post.author_name}`}
            className="shrink-0 rounded-full outline-offset-2 transition-transform hover:scale-105 motion-reduce:hover:scale-100"
          >
            <AuthorAvatar name={post.author_name} url={post.author_avatar_url} />
          </button>
        ) : (
          <AuthorAvatar name={post.author_name} url={post.author_avatar_url} />
        )}
        <div className="min-w-0 flex-1">
          {onAuthor ? (
            <button
              type="button"
              onClick={() => onAuthor(author)}
              className="max-w-full truncate text-left text-[0.9375rem] font-bold text-ink underline-offset-4 hover:text-forest hover:underline"
            >
              {post.author_name}
            </button>
          ) : (
            <p className="truncate text-[0.9375rem] font-bold text-ink">{post.author_name}</p>
          )}
          <p className="text-sm leading-snug text-ink-soft">
            {meta ? `${meta} · ` : ''}
            <time dateTime={post.published_at}>{relativeTime(post.published_at)}</time>
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${TYPE_TONES[post.project_type]}`}>
          {SHOWCASE_TYPE_LABELS[post.project_type]}
        </span>
      </header>

      <h3 id={headingId} className="mt-3 font-display text-xl font-bold leading-snug text-ink sm:text-[1.375rem]">
        <button
          type="button"
          onClick={() => onOpen(post)}
          className="text-left outline-offset-4 transition-colors group-hover/card:text-forest"
        >
          {post.title}
        </button>
      </h3>

      <div id={bodyId}>
        <p className="mt-1.5 whitespace-pre-line text-[0.9375rem] leading-relaxed text-ink-soft">
          {whole ? whole.body : post.excerpt}
        </p>
        {whole && <PostExtras teamMembers={whole.team_members} links={whole.links} />}
        {expanded && full.isError && (
          <p className="mt-2 text-sm text-ink-soft" role="alert">The rest of this post could not be loaded.</p>
        )}
      </div>

      {post.has_more && (
        <button
          type="button"
          aria-expanded={expanded && Boolean(whole)}
          aria-controls={bodyId}
          onClick={() => setExpanded(open => !open)}
          className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-full text-sm font-bold text-forest underline-offset-4 hover:underline"
        >
          {expanded && full.isFetching && !whole && <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {expanded ? (whole || full.isError ? 'Show less' : 'Loading…') : 'Read more'}
        </button>
      )}

      {post.photos.length > 0 && (
        <div className="mt-3 overflow-hidden rounded-[1.25rem] [&_img]:transition-transform [&_img]:duration-300 [&_img]:ease-out group-hover/card:[&_img]:scale-[1.02] motion-reduce:[&_img]:transition-none motion-reduce:group-hover/card:[&_img]:scale-100">
          <PhotoGrid
            title={post.title}
            photos={post.photos.map(photo => ({ key: photo.thumb_key, width: photo.width, height: photo.height, alt: photo.alt }))}
            onOpen={index => onOpen(post, index)}
          />
        </div>
      )}

      {post.tags.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Tags">
          {post.tags.map(tag => (
            <li key={tag}>
              {onTag ? (
                <button
                  type="button"
                  onClick={() => onTag(tag)}
                  className="rounded-full bg-paper px-2.5 py-1 text-xs font-semibold text-ink-soft ring-1 ring-line transition-colors hover:bg-mint hover:text-forest"
                >
                  #{tag}
                </button>
              ) : (
                <span className="rounded-full bg-paper px-2.5 py-1 text-xs font-semibold text-ink-soft ring-1 ring-line">#{tag}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      {likeAccess && (
        <div className="-mx-1 mt-3 flex items-center gap-1 border-t border-line pt-2">
          <LikeButton
            postId={post.id}
            liked={post.liked_by_me}
            count={post.like_count}
            access={likeAccess}
            onSignIn={onSignIn ?? (() => undefined)}
          />
          <ShareMenu postId={post.id} title={post.title} />
        </div>
      )}
    </article>
  );
}
