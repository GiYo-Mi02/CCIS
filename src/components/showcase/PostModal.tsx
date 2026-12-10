import ShowcaseImage from './ShowcaseImage';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react';
import { fetchLikedByMe, fetchShowcasePost, showcaseKeys } from '../../lib/showcase/api';
import { relativeTime, yearLabel } from '../../lib/showcase/format';
import { showcaseMediaUrl } from '../../lib/showcase/media';
import { SHOWCASE_TYPE_LABELS } from '../../lib/showcase/types';
import AuthorAvatar from './AuthorAvatar';
import LikeButton, { type LikeAccess } from './LikeButton';
import PostExtras from './PostExtras';
import ShareMenu from './ShareMenu';

interface PostModalProps {
  postId: string;
  initialPhoto?: number;
  onClose: () => void;
  /** Closes the pop-up and shows the author's other projects; left out where that makes no sense. */
  onAuthor?: () => void;
  /** Like and share row for the public showcase; left out in the admin preview. */
  social?: {
    access: LikeAccess;
    onSignIn: () => void;
    /** The like state from the loaded feed; when absent (a post opened from a link) it is read. */
    feedLike?: { liked: boolean; count: number };
  };
}

function PostSocial({ postId, title, count, social }: { postId: string; title: string; count: number; social: NonNullable<PostModalProps['social']> }) {
  const signedIn = social.access !== 'signin';
  const liked = useQuery({
    queryKey: showcaseKeys.liked(postId),
    queryFn: () => fetchLikedByMe(postId),
    enabled: signedIn && !social.feedLike,
  });
  const state = social.feedLike ?? { liked: Boolean(liked.data), count };
  return (
    <div className="-mx-1 mt-5 flex items-center gap-1 border-t border-line pt-3">
      <LikeButton postId={postId} liked={state.liked} count={state.count} access={social.access} onSignIn={social.onSignIn} />
      <ShareMenu postId={postId} title={title} />
    </div>
  );
}

/**
 * The whole post. Full-size photos (≈250 KB) are loaded only here, one at a time as the reader
 * moves through them; the strip below uses the small versions the feed already downloaded.
 */
export default function PostModal({ postId, initialPhoto = 0, onClose, onAuthor, social }: PostModalProps) {
  const { data: post, isPending, isError, refetch } = useQuery({
    queryKey: showcaseKeys.post(postId),
    queryFn: () => fetchShowcasePost(postId),
  });
  const [photoIndex, setPhotoIndex] = useState(initialPhoto);
  const closeRef = useRef<HTMLButtonElement>(null);
  const photos = post?.showcase_media ?? [];
  const current = photos[Math.min(photoIndex, Math.max(photos.length - 1, 0))];

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [onClose]);

  const step = (delta: number) => {
    if (photos.length < 2) return;
    setPhotoIndex(index => (index + delta + photos.length) % photos.length);
  };

  const fullUrl = current ? showcaseMediaUrl(current.object_key) : null;

  return createPortal(
    <div className="fixed inset-0 z-9999 flex items-center justify-center p-3 sm:p-6" id="showcase-post-modal">
      <button type="button" aria-label="Close post" tabIndex={-1} className="absolute inset-0 bg-forest-deep/60 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="showcase-modal-title"
        className="relative z-10 w-full max-w-5xl animate-modal-zoom motion-reduce:animate-none"
      >
        {/* Outside the scrolling panel, so it stays in reach on a phone while the post scrolls. */}
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close post"
          className="absolute right-3 top-3 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-card text-ink shadow-soft ring-1 ring-line transition-colors hover:bg-sun"
        >
          <X size={18} />
        </button>

        <div className="flex max-h-[94vh] flex-col overflow-y-auto overscroll-contain rounded-[1.75rem] bg-paper shadow-lift md:flex-row md:overflow-hidden" data-scroll-panel>

        {isPending && (
          <div className="flex w-full flex-col gap-3 p-8" aria-busy="true">
            <span className="sr-only" id="showcase-modal-title">Loading post</span>
            <div className="h-6 w-2/3 animate-pulse rounded-full bg-mint" />
            <div className="h-4 w-full animate-pulse rounded-full bg-mint" />
            <div className="h-4 w-5/6 animate-pulse rounded-full bg-mint" />
            <div className="mt-4 aspect-[4/3] w-full animate-pulse rounded-2xl bg-mint" />
          </div>
        )}

        {!isPending && (isError || !post) && (
          <div className="flex w-full flex-col items-center gap-3 p-10 text-center">
            <h2 id="showcase-modal-title" className="font-display text-xl font-bold text-ink">
              {isError ? 'This post could not be loaded' : 'This post is no longer available'}
            </h2>
            {isError && (
              <button type="button" onClick={() => refetch()} className="rounded-full bg-forest px-5 py-2 text-sm font-bold text-paper">
                Try again
              </button>
            )}
          </div>
        )}

        {post && (
          <>
            {photos.length > 0 && (
              <div className="flex w-full shrink-0 flex-col gap-3 bg-forest-deep p-3 sm:p-4 md:w-[58%] md:shrink">
                <div className="relative flex min-h-56 flex-1 items-center justify-center overflow-hidden rounded-2xl bg-black/30 md:min-h-[26rem]">
                  {fullUrl && current ? (
                    <ShowcaseImage privatePreview={post.status !== 'approved'}
                      key={current.id}
                      src={fullUrl}
                      alt={current.alt_text?.trim() || `Photo ${photoIndex + 1} of ${post.title}`}
                      width={current.width}
                      height={current.height}
                      decoding="async"
                      className="max-h-[42vh] max-w-full object-contain md:max-h-[70vh]"
                    />
                  ) : (
                    <ImageOff size={36} className="text-paper/50" aria-label="Photo unavailable" />
                  )}
                  {photos.length > 1 && (
                    <>
                      <button type="button" onClick={() => step(-1)} aria-label="Previous photo" className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-paper/90 text-ink shadow-soft hover:bg-sun">
                        <ChevronLeft size={20} />
                      </button>
                      <button type="button" onClick={() => step(1)} aria-label="Next photo" className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-paper/90 text-ink shadow-soft hover:bg-sun">
                        <ChevronRight size={20} />
                      </button>
                      <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-2.5 py-0.5 text-xs font-semibold text-white">
                        {photoIndex + 1} / {photos.length}
                      </span>
                    </>
                  )}
                </div>
                {photos.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {photos.map((photo, index) => {
                      const thumb = showcaseMediaUrl(photo.thumb_key);
                      return (
                        <button
                          key={photo.id}
                          type="button"
                          onClick={() => setPhotoIndex(index)}
                          aria-label={`Show photo ${index + 1}`}
                          aria-current={index === photoIndex}
                          className={`h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 transition-opacity ${index === photoIndex ? 'border-sun' : 'border-transparent opacity-70 hover:opacity-100'}`}
                        >
                          {thumb && <ShowcaseImage privatePreview={post.status !== 'approved'} src={thumb} alt="" width={56} height={56} loading="lazy" decoding="async" className="h-full w-full object-cover" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className={`flex w-full shrink-0 flex-col p-5 sm:p-7 md:shrink md:overflow-y-auto ${photos.length > 0 ? 'md:w-[42%]' : ''}`}>
              <div className="flex items-center gap-3 pr-10">
                {onAuthor ? (
                  <button type="button" onClick={onAuthor} aria-label={`See projects by ${post.author_name}`} className="shrink-0 rounded-full outline-offset-2">
                    <AuthorAvatar name={post.author_name} url={post.author_avatar_url} />
                  </button>
                ) : (
                  <AuthorAvatar name={post.author_name} url={post.author_avatar_url} />
                )}
                <div className="min-w-0">
                  {onAuthor ? (
                    <button type="button" onClick={onAuthor} className="max-w-full truncate text-left font-bold text-ink underline-offset-4 hover:text-forest hover:underline">
                      {post.author_name}
                    </button>
                  ) : (
                    <p className="truncate font-bold text-ink">{post.author_name}</p>
                  )}
                  <p className="text-sm text-ink-soft">
                    {[post.author_program, yearLabel(post.author_year_level), SHOWCASE_TYPE_LABELS[post.project_type]].filter(Boolean).join(' · ')}
                    {post.published_at ? <> · <time dateTime={post.published_at}>{relativeTime(post.published_at)}</time></> : null}
                  </p>
                </div>
              </div>

              <h2 id="showcase-modal-title" className="mt-4 font-display text-2xl font-bold leading-tight text-ink sm:text-[1.75rem]">{post.title}</h2>
              <p className="mt-3 whitespace-pre-line text-[0.9375rem] leading-relaxed text-ink-soft">{post.body}</p>

              <PostExtras teamMembers={post.team_members} links={post.links} />

              {post.tags.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Tags">
                  {post.tags.map(tag => (
                    <li key={tag} className="rounded-full bg-card px-2.5 py-1 text-xs font-semibold text-ink-soft ring-1 ring-line">#{tag}</li>
                  ))}
                </ul>
              )}

              {social && post.status === 'approved' && (
                <PostSocial postId={post.id} title={post.title} count={post.like_count} social={social} />
              )}
            </div>
          </>
        )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
