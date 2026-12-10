import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageIcon, Lightbulb } from 'lucide-react';
import { useAdmin } from '../AdminContext';
import { refreshAdminActivity } from '../adminActivity';
import Pagination from '../components/Pagination';
import AuthorAvatar from '../../components/showcase/AuthorAvatar';
import PostModal from '../../components/showcase/PostModal';
import Dialog from '../ui/Dialog';
import { EmptyNote, LoadError, SkeletonRows } from '../ui/Feedback';
import { SearchField, SelectField } from '../ui/Field';
import Tabs from '../ui/Tabs';
import Tag from '../ui/Tag';
import ReviewDetail, { type ReviewDecision } from './ShowcaseReviewDetail';
import {
  fetchShowcaseReviewCounts,
  fetchShowcaseReviewPage,
  reviewShowcasePost,
  showcaseKeys,
  SHOWCASE_REVIEW_PAGE_SIZE,
  type ShowcaseReviewFilters,
} from '../../lib/showcase/api';
import { describeShowcaseError } from '../../lib/showcase/draft';
import { relativeTime, waitedFor } from '../../lib/showcase/format';
import { ShowcaseQueryProvider } from '../../lib/showcase/query';
import { SHOWCASE_PROJECT_TYPES, SHOWCASE_TYPE_LABELS, type ShowcasePost, type ShowcasePostStatus, type ShowcaseProjectType } from '../../lib/showcase/types';

const TABS: Array<{ status: ShowcasePostStatus; label: string }> = [
  { status: 'pending', label: 'Waiting' },
  { status: 'approved', label: 'Published' },
  { status: 'rejected', label: 'Changes requested' },
  { status: 'hidden', label: 'Hidden' },
];

/** A post waiting longer than this is marked in gold. */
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
  const [search, setSearch] = useState('');
  const [type, setType] = useState<ShowcaseProjectType | ''>('');
  // Until chosen: the longest wait first in the queue, the latest first everywhere else.
  const [sort, setSort] = useState<ShowcaseReviewFilters['sort'] | null>(null);
  const filters: ShowcaseReviewFilters = { type, sort: sort ?? (status === 'pending' ? 'oldest' : 'newest'), search: useSettled(search) };
  const [preview, setPreview] = useState<{ id: string; photo: number } | null>(null);

  const queue = useQuery({
    queryKey: showcaseKeys.review(status, page, filters),
    queryFn: () => fetchShowcaseReviewPage(status, page, filters),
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
        decision === 'approved' ? 'Published to the showcase' : decision === 'rejected' ? 'Sent back to the student' : 'Hidden from the showcase',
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

  const startOver = () => {
    setPage(1);
    setSelectedId(null);
  };

  const openPreview = useCallback((post: ShowcasePost, photo: number) => {
    // The pop-up reads the same cache entry, so it opens without a second download.
    queryClient.setQueryData(showcaseKeys.post(post.id), post);
    setPreview({ id: post.id, photo });
  }, [queryClient]);
  const closePreview = useCallback(() => setPreview(null), []);

  const step = (by: 1 | -1) => {
    const next = posts[posts.findIndex(post => post.id === selected?.id) + by];
    if (next) setSelectedId(next.id);
  };

  const detail = selected ? (
    <ReviewDetail
      key={selected.id}
      post={selected}
      onStep={wide ? step : undefined}
      busy={review.isPending}
      onDecide={(decision, note) => review.mutate({ post: selected, decision, note })}
      onPreview={photo => openPreview(selected, photo)}
    />
  ) : null;

  const now = Date.now();
  const filtering = Boolean(search.trim() || type);

  return (
    <div className="space-y-4" id="admin-showcase-review">
      <div className="flex flex-wrap items-center gap-3">
        <SearchField label="Search projects" placeholder="Title or student" value={search} onChange={value => { setSearch(value); startOver(); }} className="min-w-40 flex-1 sm:max-w-72" />
        <SelectField label="Project type" value={type} onChange={value => { setType(value as ShowcaseProjectType | ''); startOver(); }}>
          <option value="">Every type</option>
          {SHOWCASE_PROJECT_TYPES.map(id => <option key={id} value={id}>{SHOWCASE_TYPE_LABELS[id]}</option>)}
        </SelectField>
        <SelectField label="Order" value={filters.sort} onChange={value => { setSort(value as ShowcaseReviewFilters['sort']); startOver(); }}>
          <option value="oldest">Oldest first</option>
          <option value="newest">Newest first</option>
        </SelectField>
      </div>

      <Tabs<ShowcasePostStatus>
        label="Projects"
        value={status}
        onChange={next => { setStatus(next); startOver(); }}
        tabs={TABS.map(tab => ({ id: tab.status, label: tab.label, count: counts.data?.[tab.status], attention: tab.status === 'pending' }))}
      />

      {queue.isPending && <div className="rounded-xl border border-line bg-card"><SkeletonRows label="Loading projects" /></div>}
      {queue.isError && <LoadError onRetry={() => void queue.refetch()}>The projects could not load.</LoadError>}
      {queue.isSuccess && !queue.isPlaceholderData && posts.length === 0 && (
        <div className="rounded-xl border border-line bg-card">
          <EmptyNote icon={Lightbulb} title={filtering ? 'No projects match' : status === 'pending' ? 'Nothing is waiting' : 'No projects here'}>
            {!filtering && status === 'pending' && 'Projects students send appear here first. They go public once you publish them.'}
          </EmptyNote>
        </div>
      )}

      {(posts.length > 0 || queue.isPlaceholderData) && (
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <div className="w-full shrink-0 lg:w-80 xl:w-96">
            <ul aria-label="Projects" className={`divide-y divide-line overflow-hidden rounded-xl border border-line bg-card ${queue.isPlaceholderData ? 'min-h-40 opacity-60' : ''}`}>
              {posts.map(post => {
                const active = selected?.id === post.id;
                const late = status === 'pending' && now - new Date(post.updated_at).getTime() > LONG_WAIT_MS;
                return (
                  <li key={post.id}>
                    <button
                      type="button"
                      aria-current={active ? 'true' : undefined}
                      onClick={() => setSelectedId(post.id)}
                      className={`flex w-full items-start gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest ${active ? 'bg-mint' : 'hover:bg-admin-bg'}`}
                    >
                      <AuthorAvatar name={post.author_name} url={post.author_avatar_url} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-sm font-bold break-words">{post.title}</span>
                        <span className="block truncate pt-0.5 text-sm text-ink-soft">{post.author_name}</span>
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-ink-soft">
                          <span>{SHOWCASE_TYPE_LABELS[post.project_type]}</span>
                          <span className="inline-flex items-center gap-1"><ImageIcon size={13} aria-hidden="true" />{post.showcase_media.length}<span className="sr-only"> photos</span></span>
                          {late ? <Tag tone="attention">Waiting {waitedFor(post.updated_at, now)}</Tag> : <span>{relativeTime(post.updated_at, now)}</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {totalPages > 1 && (
              <div className="pt-3">
                <Pagination currentPage={page} totalPages={totalPages} onPageChange={next => { setPage(next); setSelectedId(null); }} />
              </div>
            )}
          </div>

          {wide && detail && <div className="min-w-0 flex-1 rounded-xl border border-line bg-card">{detail}</div>}
        </div>
      )}

      {!wide && selected && (
        <Dialog title="Review project" side="right" onClose={() => setSelectedId(null)}>
          {/* The pane brings its own padding and its pinned buttons. */}
          <div className="-mx-5 -my-4">{detail}</div>
        </Dialog>
      )}

      {preview && <PostModal postId={preview.id} initialPhoto={preview.photo} onClose={closePreview} />}
    </div>
  );
}

/** The text once typing has stopped, so the list is not asked for at every key. */
function useSettled(text: string): string {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(text), 300);
    return () => window.clearTimeout(timer);
  }, [text]);
  return settled;
}
