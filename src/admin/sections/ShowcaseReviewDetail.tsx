import ShowcaseImage from '../../components/showcase/ShowcaseImage';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Eye, EyeOff, Loader2, Mail, RotateCcw, XCircle } from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import AuthorAvatar from '../../components/showcase/AuthorAvatar';
import PostExtras from '../../components/showcase/PostExtras';
import { TYPE_TONES } from '../../components/showcase/PostCard';
import { fetchShowcaseAuthorDetails, showcaseKeys } from '../../lib/showcase/api';
import { QUICK_REASONS, addQuickReason } from '../../lib/showcase/draft';
import { relativeTime, yearLabel } from '../../lib/showcase/format';
import { showcaseMediaUrl } from '../../lib/showcase/media';
import { SHOWCASE_LIMITS, SHOWCASE_TYPE_LABELS, type ShowcasePost } from '../../lib/showcase/types';

export type ReviewDecision = 'approved' | 'rejected' | 'hidden';

interface ReviewDetailProps {
  post: ShowcasePost;
  busy: boolean;
  onDecide: (decision: ReviewDecision, note: string | null) => void;
  onPreview: (photoIndex: number) => void;
}

const PROFILE_BADGES: Record<string, { variant: 'warning' | 'success' | 'danger' | 'neutral'; label: string }> = {
  approved: { variant: 'success', label: 'Approved student' },
  pending: { variant: 'warning', label: 'Profile pending' },
  rejected: { variant: 'danger', label: 'Profile rejected' },
};

/** One post under review: who sent it, everything they wrote, the photos, and the decision. */
export default function ReviewDetail({ post, busy, onDecide, onPreview }: ReviewDetailProps) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const author = useQuery({
    queryKey: showcaseKeys.authorDetails(post.id),
    queryFn: () => fetchShowcaseAuthorDetails(post.id),
    staleTime: 60_000,
  });
  const details = author.data;
  const noteId = `showcase-note-${post.id}`;

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex-1 space-y-5 p-5">
        {/* Who sent it */}
        <section aria-label="Author" className="rounded-xl border border-gray-200 bg-gray-50 p-4">
          {author.isPending ? (
            <div className="flex items-center gap-3" aria-busy="true">
              <div className="h-11 w-11 animate-pulse rounded-full bg-gray-200 motion-reduce:animate-none" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-40 animate-pulse rounded bg-gray-200 motion-reduce:animate-none" />
                <div className="h-3 w-56 animate-pulse rounded bg-gray-200 motion-reduce:animate-none" />
              </div>
            </div>
          ) : author.isError || !details ? (
            <div className="flex items-center gap-3">
              <AuthorAvatar name={post.author_name} url={post.author_avatar_url} />
              <div className="min-w-0 text-sm">
                <p className="font-bold text-admin-text">{post.author_name}</p>
                <p className="text-gray-500">
                  {author.isError ? 'Author details could not be loaded.' : 'This student’s account no longer exists.'}
                  {author.isError && (
                    <button type="button" onClick={() => void author.refetch()} className="ml-1 font-bold text-[#1A3C2E] underline">Try again</button>
                  )}
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-start gap-3">
                <AuthorAvatar name={details.full_name ?? post.author_name} url={details.avatar_url} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold text-admin-text">{details.full_name ?? post.author_name}</p>
                    {details.profile_status && PROFILE_BADGES[details.profile_status] && (
                      <StatusBadge variant={PROFILE_BADGES[details.profile_status].variant} label={PROFILE_BADGES[details.profile_status].label} />
                    )}
                  </div>
                  {details.email && (
                    <a href={`mailto:${details.email}`} className="mt-0.5 inline-flex max-w-full items-center gap-1 text-sm text-[#105389] hover:underline">
                      <Mail size={13} aria-hidden="true" className="shrink-0" />
                      <span className="truncate">{details.email}</span>
                    </a>
                  )}
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
                <div><dt className="text-xs text-gray-500">Student no.</dt><dd className="font-semibold text-admin-text">{details.student_number || '—'}</dd></div>
                <div><dt className="text-xs text-gray-500">Program</dt><dd className="font-semibold text-admin-text">{details.program || '—'}</dd></div>
                <div><dt className="text-xs text-gray-500">Year</dt><dd className="font-semibold text-admin-text">{yearLabel(details.year_level) || '—'}</dd></div>
                <div><dt className="text-xs text-gray-500">Section</dt><dd className="font-semibold text-admin-text">{details.section || '—'}</dd></div>
              </dl>
              <p className="mt-3 border-t border-gray-200 pt-3 text-xs text-gray-600">
                <span className="font-bold text-admin-text">History: </span>
                {details.published_posts} published · {details.pending_posts} waiting · {details.rejected_posts} sent back for changes
              </p>
            </>
          )}
        </section>

        {/* What they wrote */}
        <section aria-labelledby={`review-title-${post.id}`}>
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
            <span className={`rounded-full px-2.5 py-0.5 font-bold ${TYPE_TONES[post.project_type]}`}>{SHOWCASE_TYPE_LABELS[post.project_type]}</span>
            <span>Sent {relativeTime(post.updated_at)}</span>
          </div>
          <h2 id={`review-title-${post.id}`} className="mt-2 text-xl font-bold leading-snug text-admin-text">{post.title}</h2>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-gray-700">{post.body}</p>
          <PostExtras teamMembers={post.team_members} links={post.links} />
          {post.tags.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Tags">
              {post.tags.map(tag => (
                <li key={tag} className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-600">#{tag}</li>
              ))}
            </ul>
          )}
        </section>

        {post.showcase_media.length > 0 ? (
          <section aria-label="Photos" className={`grid gap-2 ${post.showcase_media.length > 1 ? 'sm:grid-cols-2' : ''}`}>
            {post.showcase_media.map((media, index) => {
              const url = showcaseMediaUrl(media.object_key);
              const alt = media.alt_text?.trim() || `Photo ${index + 1} of ${post.title}`;
              return (
                <button
                  key={media.id}
                  type="button"
                  onClick={() => onPreview(index)}
                  aria-label={`Open ${alt}`}
                  className="group overflow-hidden rounded-xl bg-gray-100"
                >
                  {url && (
                    <ShowcaseImage privatePreview={post.status !== 'approved'}
                      src={url}
                      alt={alt}
                      width={media.width}
                      height={media.height}
                      loading="lazy"
                      decoding="async"
                      className="h-full max-h-80 w-full object-cover transition-transform duration-300 group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                    />
                  )}
                </button>
              );
            })}
          </section>
        ) : (
          <p className="rounded-xl border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500">No photos on this post.</p>
        )}

        {post.status === 'rejected' && post.rejection_reason && (
          <p className="rounded-xl bg-red-50 p-3 text-sm text-red-900"><span className="font-bold">Note sent to the student: </span>{post.rejection_reason}</p>
        )}

        <button
          type="button"
          onClick={() => onPreview(0)}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 text-sm font-bold text-admin-text hover:bg-gray-50"
        >
          <Eye size={16} aria-hidden="true" /> Preview as visitors see it
        </button>
      </div>

      {/* The decision stays in reach while the post scrolls. */}
      {post.status !== 'rejected' && (
        <div className="sticky bottom-0 border-t border-gray-200 bg-white/95 p-4 backdrop-blur">
          {rejecting ? (
            <form
              onSubmit={event => {
                event.preventDefault();
                if (note.trim()) onDecide('rejected', note);
              }}
              className="space-y-3"
            >
              <label htmlFor={noteId} className="block text-xs font-bold uppercase tracking-wider text-gray-600">
                What should {post.author_name} change?
              </label>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_REASONS.map(reason => (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setNote(current => addQuickReason(current, reason))}
                    className="rounded-full border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:border-[#1A3C2E] hover:bg-white"
                  >
                    + {reason.replace(/\.$/, '')}
                  </button>
                ))}
              </div>
              <textarea
                id={noteId}
                value={note}
                onChange={event => setNote(event.target.value)}
                maxLength={SHOWCASE_LIMITS.reasonMax}
                rows={3}
                required
                autoFocus
                className="w-full rounded-lg border border-gray-200 p-3 text-sm focus:border-[#1A3C2E] focus:outline-none focus:ring-2 focus:ring-[#1A3C2E]/20"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-gray-400">{note.length} / {SHOWCASE_LIMITS.reasonMax} · the student sees this note</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setRejecting(false)} className="min-h-11 rounded-lg px-4 text-xs font-bold uppercase tracking-wider text-gray-600 hover:bg-gray-100">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!note.trim() || busy}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-admin-danger px-4 text-xs font-bold uppercase tracking-wider text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {busy && <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                    Send note
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2">
              {(post.status === 'pending' || post.status === 'hidden') && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onDecide('approved', null)}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-admin-success px-4 text-xs font-bold uppercase tracking-wider text-white transition-transform hover:opacity-90 active:scale-[0.98] disabled:opacity-50 sm:flex-none"
                >
                  {busy ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    : post.status === 'hidden' ? <RotateCcw size={14} aria-hidden="true" /> : <CheckCircle2 size={14} aria-hidden="true" />}
                  {post.status === 'hidden' ? 'Publish again' : 'Publish'}
                </button>
              )}
              {post.status === 'pending' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setRejecting(true)}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-red-200 bg-white px-3 text-xs font-bold uppercase tracking-wider text-red-700 transition-transform hover:bg-red-50 active:scale-[0.98] disabled:opacity-50 sm:flex-none"
                >
                  <XCircle size={14} aria-hidden="true" /> Request changes
                </button>
              )}
              {post.status === 'approved' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onDecide('hidden', null)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-4 text-xs font-bold uppercase tracking-wider text-gray-700 transition-transform hover:bg-gray-50 active:scale-[0.98] disabled:opacity-50"
                >
                  <EyeOff size={14} aria-hidden="true" /> Hide from showcase
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
