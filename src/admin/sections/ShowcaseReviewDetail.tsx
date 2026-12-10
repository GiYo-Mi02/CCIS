import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye } from 'lucide-react';
import AuthorAvatar from '../../components/showcase/AuthorAvatar';
import PostExtras from '../../components/showcase/PostExtras';
import ShowcaseImage from '../../components/showcase/ShowcaseImage';
import { fetchShowcaseAuthorDetails, showcaseKeys } from '../../lib/showcase/api';
import { QUICK_REASONS, addQuickReason } from '../../lib/showcase/draft';
import { relativeTime } from '../../lib/showcase/format';
import { showcaseMediaUrl } from '../../lib/showcase/media';
import { SHOWCASE_LIMITS, SHOWCASE_TYPE_LABELS, type ShowcasePost } from '../../lib/showcase/types';
import Button from '../ui/Button';
import { Field, controlClass } from '../ui/Field';
import { classLabel } from '../ui/format';
import Tag, { type TagTone } from '../ui/Tag';

export type ReviewDecision = 'approved' | 'rejected' | 'hidden';

interface ReviewDetailProps {
  post: ShowcasePost;
  busy: boolean;
  /** Turns the keyboard shortcuts on: J and K move through the list. */
  onStep?: (by: 1 | -1) => void;
  onDecide: (decision: ReviewDecision, note: string | null) => void;
  onPreview: (photoIndex: number) => void;
}

const PROFILE_TAGS: Record<string, { tone: TagTone; label: string }> = {
  approved: { tone: 'good', label: 'Verified' },
  pending: { tone: 'attention', label: 'Not verified yet' },
  rejected: { tone: 'danger', label: 'Verification rejected' },
};

/** One project under review: who sent it, everything they wrote, the photos, and the decision. */
export default function ReviewDetail({ post, busy, onStep, onDecide, onPreview }: ReviewDetailProps) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const pane = useRef<HTMLDivElement>(null);
  const author = useQuery({
    queryKey: showcaseKeys.authorDetails(post.id),
    queryFn: () => fetchShowcaseAuthorDetails(post.id),
    staleTime: 60_000,
  });
  const details = author.data;
  const profileTag = details?.profile_status ? PROFILE_TAGS[details.profile_status] : undefined;
  const canPublish = post.status === 'pending' || post.status === 'hidden';

  useEffect(() => {
    if (!onStep) return;
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, select');
      if (typing || event.ctrlKey || event.metaKey || event.altKey || event.repeat || document.querySelector('dialog[open]')) return;
      const key = event.key.toLowerCase();
      if (key === 'j') onStep(1);
      else if (key === 'k') onStep(-1);
      else if (key === 'p' && canPublish && !busy) onDecide('approved', null);
      else if (key === 'c' && post.status === 'pending' && !busy) {
        event.preventDefault();
        setRejecting(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  // A project opened from far down the list starts at its top.
  useEffect(() => {
    if (onStep && pane.current && pane.current.getBoundingClientRect().top < 0) pane.current.scrollIntoView({ block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={pane} className="scroll-mt-20">
      <div className="space-y-6 p-5">
        <div className="flex flex-wrap items-start gap-3">
          <AuthorAvatar name={details?.full_name ?? post.author_name} url={details?.avatar_url ?? post.author_avatar_url} />
          <div className="min-w-0 flex-1 text-sm">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-bold">{details?.full_name ?? post.author_name}</span>
              {profileTag && <Tag tone={profileTag.tone}>{profileTag.label}</Tag>}
            </p>
            {author.isPending ? <p className="text-ink-soft">Loading the student’s details…</p> : author.isError ? (
              <p className="text-ink-soft">The student’s details could not load. <button type="button" onClick={() => void author.refetch()} className="font-semibold text-forest underline">Try again</button></p>
            ) : !details ? <p className="text-ink-soft">This student’s account no longer exists.</p> : <>
              <p className="break-words text-ink-soft">{[details.student_number, classLabel(details)].filter(Boolean).join(', ')}</p>
              {details.email && <p><a href={`mailto:${details.email}`} className="break-all text-forest underline-offset-2 hover:underline">{details.email}</a></p>}
              <p className="pt-1 text-ink-soft">{details.published_posts} published, {details.pending_posts} waiting, {details.rejected_posts} sent back</p>
            </>}
          </div>
        </div>

        <section aria-labelledby={`review-title-${post.id}`} className="border-t border-line pt-5">
          <p className="text-sm text-ink-soft">{SHOWCASE_TYPE_LABELS[post.project_type]}, sent {relativeTime(post.updated_at)}</p>
          <h2 id={`review-title-${post.id}`} className="pt-1 text-xl leading-snug font-bold break-words">{post.title}</h2>
          <p className="max-w-[70ch] pt-2 text-sm leading-relaxed break-words whitespace-pre-line">{post.body}</p>
          <PostExtras teamMembers={post.team_members} links={post.links} />
          {post.tags.length > 0 && (
            <ul aria-label="Tags" className="flex flex-wrap gap-1.5 pt-3">
              {post.tags.map(tag => <li key={tag} className="rounded-full bg-forest/8 px-2.5 py-1 text-xs font-semibold text-ink-soft">#{tag}</li>)}
            </ul>
          )}
        </section>

        {post.showcase_media.length > 0 ? (
          <section aria-label="Photos" className="space-y-3">
            {post.showcase_media.map((media, index) => {
              const url = showcaseMediaUrl(media.object_key);
              const alt = media.alt_text?.trim() || `Photo ${index + 1} of ${post.title}`;
              return (
                <button key={media.id} type="button" onClick={() => onPreview(index)} aria-label={`Open ${alt}`} className="block w-full overflow-hidden rounded-xl bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest">
                  {url && (
                    <ShowcaseImage
                      privatePreview={post.status !== 'approved'}
                      src={url}
                      alt={alt}
                      width={media.width}
                      height={media.height}
                      loading="lazy"
                      decoding="async"
                      className="mx-auto max-h-[36rem] w-full object-contain"
                    />
                  )}
                </button>
              );
            })}
          </section>
        ) : <p className="rounded-xl border border-dashed border-forest/30 p-4 text-sm text-ink-soft">This project has no photos.</p>}

        {post.status === 'rejected' && post.rejection_reason && (
          <p className="rounded-lg bg-admin-danger/8 px-3 py-2.5 text-sm"><strong>Note sent to the student: </strong>{post.rejection_reason}</p>
        )}
        <Button onClick={() => onPreview(0)}><Eye size={16} aria-hidden="true" />See it as visitors do</Button>
      </div>

      {/* The decision stays in reach while the project scrolls. */}
      {post.status !== 'rejected' && (
        <div className="sticky bottom-0 rounded-b-xl border-t border-line bg-card px-5 py-3">
          {rejecting ? (
            <form className="space-y-3" onSubmit={event => { event.preventDefault(); if (note.trim()) onDecide('rejected', note); }}>
              <Field label={`What should ${post.author_name} change?`} hint={`The student sees this note. ${note.length} of ${SHOWCASE_LIMITS.reasonMax} characters.`}>
                {id => <textarea id={id} autoFocus required rows={3} maxLength={SHOWCASE_LIMITS.reasonMax} value={note} onChange={event => setNote(event.target.value)} className={`${controlClass} py-2`} />}
              </Field>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_REASONS.map(reason => (
                  <button key={reason} type="button" onClick={() => setNote(current => addQuickReason(current, reason))} className="min-h-11 rounded-full border border-forest/25 px-3 text-left text-sm hover:border-forest/50 hover:bg-admin-bg focus-visible:outline-2 focus-visible:outline-forest md:min-h-9">
                    {reason.replace(/\.$/, '')}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button onClick={() => setRejecting(false)} disabled={busy}>Cancel</Button>
                <Button type="submit" variant="primary" loading={busy} disabled={!note.trim()}>Send back</Button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {onStep && post.status === 'pending' && <p className="mr-auto text-xs text-ink-soft">Keys: J next, K back, P publish, C ask for changes</p>}
              <div className="ml-auto flex flex-wrap gap-2">
                {post.status === 'pending' && <Button disabled={busy} onClick={() => setRejecting(true)}>Ask for changes</Button>}
                {post.status === 'approved' && <Button disabled={busy} onClick={() => onDecide('hidden', null)}>Hide from the showcase</Button>}
                {canPublish && <Button variant="primary" loading={busy} onClick={() => onDecide('approved', null)}>{post.status === 'hidden' ? 'Publish again' : 'Publish'}</Button>}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
