import React, { useCallback, useState, useSyncExternalStore } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, ImageIcon, Lightbulb, Loader2 } from 'lucide-react';
import { useAdmin } from '../AdminContext';
import { refreshAdminActivity } from '../adminActivity';
import Modal from '../components/Modal';
import Pagination from '../components/Pagination';
import EmptyState from '../components/EmptyState';
import AuthorAvatar from '../../components/showcase/AuthorAvatar';
import PostModal from '../../components/showcase/PostModal';
import ReviewDetail, { type ReviewDecision } from './ShowcaseReviewDetail';
import {
  fetchShowcaseReviewCounts,
  fetchShowcaseReviewPage,
  reviewShowcasePost,
  showcaseKeys,
  SHOWCASE_REVIEW_PAGE_SIZE,
} from '../../lib/showcase/api';
import { describeShowcaseError } from '../../lib/showcase/draft';
import { relativeTime, waitedFor } from '../../lib/showcase/format';
import { ShowcaseQueryProvider } from '../../lib/showcase/query';
import { SHOWCASE_TYPE_LABELS, type ShowcasePost, type ShowcasePostStatus } from '../../lib/showcase/types';

const TABS: Array<{ status: ShowcasePostStatus; label: string }> = [
  { status: 'pending', label: 'Waiting for review' },
  { status: 'approved', label: 'Published' },
  { status: 'rejected', label: 'Changes requested' },
  { status: 'hidden', label: 'Hidden' },
];

/** A post waiting longer than this is marked in amber. */
const LONG_WAIT_MS = 48 * 60 * 60 * 1000;

const WIDE_QUERY = '(min-width: 1024px)';

function subscribeWide(onChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => undefined;
  const list = window.matchMedia(WIDE_QUERY);
  list.addEventListener('change', onChange);
  return () => list.removeEventListener('change', onChange);
}

function readWide(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.(WIDE_QUERY).matches);
}

/** Students Showcase review queue for the DevCom Head and officers (development only). */
export default function ShowcaseReview() {
  return (
    <ShowcaseQueryProvider>
      <ReviewQueue />
    </ShowcaseQueryProvider>
  );
}

function ReviewQueue() {
  const { showToast } = useAdmin();
  const queryClient = useQueryClient();
  const wide = useSyncExternalStore(subscribeWide, readWide, () => true);
  const [status, setStatus] = useState<ShowcasePostStatus>('pending');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ id: string; photo: number } | null>(null);

  const queue = useQuery({
    queryKey: showcaseKeys.review(status, page),
    queryFn: () => fetchShowcaseReviewPage(status, page),
    placeholderData: keepPreviousData,
  });
  const counts = useQuery({
    queryKey: showcaseKeys.reviewCounts,
    queryFn: fetchShowcaseReviewCounts,
  });

  const posts = queue.isPlaceholderData ? [] : queue.data?.posts ?? [];
  // On a wide screen the first post is open by default; on a phone nothing opens until tapped.
  const selected = posts.find(post => post.id === selectedId) ?? (wide ? posts[0] : undefined);

  const review = useMutation({
    mutationFn: ({ post, decision, note }: { post: ShowcasePost; decision: ReviewDecision; note: string | null }) =>
      reviewShowcasePost(post.id, decision, note),
    onSuccess: async (_data, { post, decision }) => {
      refreshAdminActivity();
      showToast(
        decision === 'approved' ? 'Post published to the showcase.' : decision === 'rejected' ? 'Changes requested from the student.' : 'Post hidden from the showcase.',
        'success',
      );
      // Every decision moves the post to another tab, so open its neighbour next.
      const index = posts.findIndex(item => item.id === post.id);
      const next = posts[index + 1] ?? posts[index - 1] ?? null;
      setSelectedId(next?.id ?? null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: showcaseKeys.reviewPrefix }),
        queryClient.invalidateQueries({ queryKey: showcaseKeys.feeds }),
        queryClient.invalidateQueries({ queryKey: ['showcase', 'author-details'] }),
        queryClient.invalidateQueries({ queryKey: showcaseKeys.post(post.id) }),
      ]);
    },
    onError: error => showToast(describeShowcaseError(error, 'The decision could not be saved.'), 'error'),
  });

  const total = queue.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / SHOWCASE_REVIEW_PAGE_SIZE));

  const chooseTab = (next: ShowcasePostStatus) => {
    setStatus(next);
    setPage(1);
    setSelectedId(null);
  };

  const openPreview = useCallback((post: ShowcasePost, photo: number) => {
    // The pop-up reads the same cache entry, so it opens without a second download.
    queryClient.setQueryData(showcaseKeys.post(post.id), post);
    setPreview({ id: post.id, photo });
  }, [queryClient]);
  const closePreview = useCallback(() => setPreview(null), []);

  const detail = selected ? (
    <ReviewDetail
      key={selected.id}
      post={selected}
      busy={review.isPending}
      onDecide={(decision, note) => review.mutate({ post: selected, decision, note })}
      onPreview={photo => openPreview(selected, photo)}
    />
  ) : null;

  const now = Date.now();

  return (
    <div className="space-y-5" id="admin-showcase-review">
      <div>
        <h1 className="font-sans text-xl font-bold text-admin-text">Showcase Review</h1>
        <p className="mt-1 text-sm text-gray-500">
          Students' project posts appear in the Students Showcase only after you publish them.
        </p>
      </div>

      <div role="tablist" aria-label="Post status" className="flex flex-wrap gap-2">
        {TABS.map(tab => {
          const active = status === tab.status;
          const count = counts.data?.[tab.status];
          return (
            <button
              key={tab.status}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => chooseTab(tab.status)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-xs font-bold uppercase tracking-wider transition-colors ${
                active ? 'border-[#1A3C2E] bg-[#1A3C2E] text-white' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              {tab.label}
              {typeof count === 'number' && (
                <span className={`min-w-6 rounded-full px-1.5 py-0.5 text-center text-[0.6875rem] tabular-nums ${
                  active ? 'bg-white/20 text-white' : tab.status === 'pending' && count > 0 ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-600'
                }`}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {queue.isPending && (
        <div className="flex items-center gap-2 rounded-xl bg-white p-6 text-sm text-gray-500">
          <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Loading posts…
        </div>
      )}

      {queue.isError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
          The posts could not be loaded.{' '}
          <button type="button" onClick={() => void queue.refetch()} className="font-bold underline">Try again</button>
        </div>
      )}

      {queue.isSuccess && !queue.isPlaceholderData && posts.length === 0 && (
        <div className="rounded-xl bg-white">
          <EmptyState
            icon={Lightbulb}
            title={status === 'pending' ? 'Nothing waiting for review' : 'No posts here'}
            description={status === 'pending' ? 'New project posts from students will appear here.' : undefined}
          />
        </div>
      )}

      {(posts.length > 0 || queue.isPlaceholderData) && (
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <div className="w-full shrink-0 lg:w-[24rem]">
            <ul className={`overflow-hidden rounded-xl border border-gray-200 bg-white ${queue.isPlaceholderData ? 'opacity-60' : ''}`} aria-label="Posts">
              {posts.map(post => {
                const active = selected?.id === post.id;
                const waitedMs = now - new Date(post.updated_at).getTime();
                const late = status === 'pending' && waitedMs > LONG_WAIT_MS;
                return (
                  <li key={post.id} className="border-b border-gray-100 last:border-b-0">
                    <button
                      type="button"
                      aria-current={active ? 'true' : undefined}
                      onClick={() => setSelectedId(post.id)}
                      className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors ${
                        active ? 'bg-[#1A3C2E]/[0.06] shadow-[inset_3px_0_0_#1A3C2E]' : 'hover:bg-gray-50'
                      }`}
                    >
                      <AuthorAvatar name={post.author_name} url={post.author_avatar_url} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-gray-500">{post.author_name}</span>
                        <span className="mt-0.5 line-clamp-2 block text-sm font-bold leading-snug text-admin-text">{post.title}</span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                          <span className="font-semibold text-gray-600">{SHOWCASE_TYPE_LABELS[post.project_type]}</span>
                          <span className="inline-flex items-center gap-1">
                            <ImageIcon size={12} aria-hidden="true" />
                            {post.showcase_media.length}<span className="sr-only"> photos</span>
                          </span>
                          {status === 'pending' ? (
                            <span className={`inline-flex items-center gap-1 ${late ? 'rounded-full bg-amber-100 px-1.5 font-bold text-amber-800' : ''}`}>
                              <Clock size={12} aria-hidden="true" /> waiting {waitedFor(post.updated_at, now)}
                            </span>
                          ) : (
                            <span>{relativeTime(post.updated_at, now)}</span>
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {totalPages > 1 && (
              <div className="mt-3">
                <Pagination currentPage={page} totalPages={totalPages} onPageChange={next => { setPage(next); setSelectedId(null); }} />
              </div>
            )}
          </div>

          {wide && (
            <div className="sticky top-0 max-h-[calc(100dvh-8rem)] min-w-0 flex-1 overflow-y-auto overscroll-contain rounded-xl border border-gray-200 bg-white admin-scrollbar">
              {detail ?? <p className="p-8 text-center text-sm text-gray-500">Choose a post to review it.</p>}
            </div>
          )}
        </div>
      )}

      {!wide && (
        <Modal isOpen={Boolean(selected)} onClose={() => setSelectedId(null)} title={selected ? `Review: ${selected.title}` : 'Review'} mode="slideOver" maxWidth="max-w-xl h-full">
          {/* The slide-over pads its content; the pane brings its own padding and pinned actions. */}
          <div className="-m-6">{detail}</div>
        </Modal>
      )}

      {preview && <PostModal postId={preview.id} initialPhoto={preview.photo} onClose={closePreview} />}
    </div>
  );
}
