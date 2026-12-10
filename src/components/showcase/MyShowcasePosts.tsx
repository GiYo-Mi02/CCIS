import React, { useCallback, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart, Loader2, PenLine, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { deleteOwnShowcasePost, fetchMyShowcasePosts, showcaseKeys } from '../../lib/showcase/api';
import { describeShowcaseError } from '../../lib/showcase/draft';
import { relativeTime } from '../../lib/showcase/format';
import { formatCount } from '../../lib/showcase/share';
import { ShowcaseQueryProvider } from '../../lib/showcase/query';
import { SHOWCASE_TYPE_LABELS, type ShowcasePost, type ShowcasePostStatus } from '../../lib/showcase/types';
import Composer from './Composer';
import PhotoGrid from './PhotoGrid';
import ShareMenu from './ShareMenu';

const STATUS_LABELS: Record<ShowcasePostStatus, { label: string; tone: string; note: string }> = {
  pending: { label: 'Waiting for review', tone: 'bg-amber-100 text-amber-900 ring-amber-200', note: 'An officer will review it soon.' },
  approved: { label: 'Published', tone: 'bg-emerald-100 text-emerald-900 ring-emerald-200', note: 'Everyone can see it in the showcase.' },
  rejected: { label: 'Changes requested', tone: 'bg-rose-100 text-rose-900 ring-rose-200', note: 'Edit it and resubmit.' },
  hidden: { label: 'Hidden', tone: 'bg-zinc-200 text-zinc-800 ring-zinc-300', note: 'An officer took it off the showcase.' },
};

/** "My projects" on the account page: the student's own showcase posts and their review status. */
export default function MyShowcasePosts() {
  return (
    <ShowcaseQueryProvider>
      <MyPosts />
    </ShowcaseQueryProvider>
  );
}

function MyPosts() {
  const { user, profile, isApproved } = useAuth();
  const queryClient = useQueryClient();
  const [composer, setComposer] = useState<{ editing?: ShowcasePost } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const profileId = user?.id ?? '';

  const posts = useQuery({
    queryKey: showcaseKeys.mine(profileId),
    queryFn: () => fetchMyShowcasePosts(profileId),
    enabled: Boolean(profileId),
  });

  const remove = useMutation({
    mutationFn: deleteOwnShowcasePost,
    onSuccess: async () => {
      setConfirmDelete(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: showcaseKeys.minePrefix }),
        queryClient.invalidateQueries({ queryKey: showcaseKeys.feeds }),
      ]);
    },
  });

  const closeComposer = useCallback(() => setComposer(null), []);
  const banned = Boolean(profile?.banned && (!profile.banned_until || new Date(profile.banned_until) > new Date()));
  const canPost = isApproved && !banned;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 pb-2">
        <h3 className="font-sans text-xs font-black uppercase tracking-wider text-[#5E6E64]">My Students Showcase posts</h3>
        {canPost && (
          <button
            type="button"
            onClick={() => setComposer({})}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1A3C2E] px-4 py-2 text-xs font-bold text-white hover:bg-[#123524]"
          >
            <Plus size={14} aria-hidden="true" /> Share a project
          </button>
        )}
      </div>

      {posts.isPending && (
        <div className="flex items-center gap-2 py-6 text-sm text-[#5E6E64]">
          <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Loading your posts…
        </div>
      )}

      {posts.isError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900" role="alert">
          Your posts could not be loaded.{' '}
          <button type="button" onClick={() => void posts.refetch()} className="font-bold underline">Try again</button>
        </div>
      )}

      {posts.isSuccess && posts.data.length === 0 && (
        <div className="rounded-2xl border border-[#1A3C2E]/20 bg-white p-6 text-center text-sm text-[#5E6E64]">
          {canPost
            ? 'You have not shared a project yet. Post your thesis, PBL or capstone work for the college to see.'
            : 'You can share projects once your student profile is approved.'}
        </div>
      )}

      {remove.isError && (
        <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-900" role="alert">
          {describeShowcaseError(remove.error, 'The post could not be deleted.')}
        </p>
      )}

      <ul className="space-y-3">
        {posts.data?.map(post => {
          const status = STATUS_LABELS[post.status];
          const editable = post.status === 'pending' || post.status === 'rejected';
          return (
            <li key={post.id} className="rounded-2xl border border-[#1A3C2E]/20 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-sans text-base font-bold text-[#1A3C2E]">{post.title}</p>
                  <p className="text-xs text-[#5E6E64]">
                    {SHOWCASE_TYPE_LABELS[post.project_type]} · updated {relativeTime(post.updated_at)}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${status.tone}`}>{status.label}</span>
              </div>
              <p className="mt-2 text-xs text-[#5E6E64]">{status.note}</p>
              {post.status === 'rejected' && post.rejection_reason && (
                <div className="mt-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-950">
                  <span className="font-bold">Officer's note: </span>
                  <span className="whitespace-pre-line">{post.rejection_reason}</span>
                </div>
              )}
              {post.showcase_media.length > 0 && (
                <div className="mt-3 max-w-xs">
                  <PhotoGrid privatePreview={post.status !== 'approved'}
                    title={post.title}
                    photos={post.showcase_media.map(media => ({ key: media.thumb_key, width: media.width, height: media.height, alt: media.alt_text }))}
                  />
                </div>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {post.status === 'approved' && (
                  <>
                    <ShareMenu postId={post.id} title={post.title} tone="admin" />
                    <span className="inline-flex items-center gap-1 px-1 text-xs font-semibold text-[#5E6E64]">
                      <Heart size={13} aria-hidden="true" className={post.like_count > 0 ? 'fill-rose-500 text-rose-500' : ''} />
                      {post.like_count === 1 ? '1 like' : `${formatCount(post.like_count)} likes`}
                    </span>
                  </>
                )}
                {editable && canPost && (
                  <button
                    type="button"
                    onClick={() => setComposer({ editing: post })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#1A3C2E]/25 px-3.5 py-1.5 text-xs font-bold text-[#1A3C2E] hover:bg-zinc-50"
                  >
                    <PenLine size={13} aria-hidden="true" /> Edit
                  </button>
                )}
                {confirmDelete === post.id ? (
                  <span className="inline-flex items-center gap-2 text-xs">
                    <span className="font-semibold text-rose-900">Delete this post?</span>
                    <button
                      type="button"
                      onClick={() => remove.mutate(post.id)}
                      disabled={remove.isPending}
                      className="rounded-full bg-rose-600 px-3 py-1.5 font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      Delete
                    </button>
                    <button type="button" onClick={() => setConfirmDelete(null)} className="rounded-full px-3 py-1.5 font-bold text-[#1A3C2E] hover:bg-zinc-100">
                      Keep
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(post.id)}
                    className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 size={13} aria-hidden="true" /> Delete
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {composer && <Composer editing={composer.editing} onClose={closeComposer} />}
    </div>
  );
}
