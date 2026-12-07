import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { ArrowUp, FlaskConical, Lightbulb, Loader2, PenLine, Rocket, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Doodle, FloatingDecor, type FloatItem } from '../components/home/Decor';
import PostCard from '../components/showcase/PostCard';
import ShareBar, { type ShareBarState } from '../components/showcase/ShareBar';
import NewPostsPill from '../components/showcase/NewPostsPill';
import PostModal from '../components/showcase/PostModal';
import Composer from '../components/showcase/Composer';
import AuthorCard from '../components/showcase/AuthorCard';
import SidePanel, { TypeFilters } from '../components/showcase/SidePanel';
import type { LikeAccess } from '../components/showcase/LikeButton';
import { fetchShowcaseFeed, nextFeedCursor, showcaseKeys } from '../lib/showcase/api';
import { SHOWCASE_PATH, showcasePostPath } from '../lib/showcase/share';
import { ShowcaseQueryProvider } from '../lib/showcase/query';
import {
  SHOWCASE_TYPE_LABELS,
  authorOf,
  type ShowcaseAuthor,
  type ShowcaseFeedCursor,
  type ShowcaseFeedPost,
  type ShowcaseProjectType,
} from '../lib/showcase/types';

// Real tool chips beside the centred heading, next to the two line doodles (xl and up).
const SHOWCASE_DECOR: readonly FloatItem[] = [
  { kind: 'logo', tool: 'python', className: 'left-[14%] top-48', delay: '0.3s', from: 'xl' },
  { kind: 'logo', tool: 'figma', size: 'sm', className: 'right-[15%] top-52', delay: '1s', from: 'xl' },
  { kind: 'logo', tool: 'github', size: 'sm', className: 'left-[3%] top-60', delay: '1.6s', from: 'wide' },
];

interface ShowcasePageProps {
  onNavigate: (tab: string) => void;
  /** A post to open on arrival, from a /showcase/<id> link. */
  initialPostId?: string | null;
}

/** The address bar follows the open post, so it can be copied as well. */
function showAddress(path: string): void {
  if (window.location.pathname !== path) window.history.replaceState(null, '', path);
}

/** Students Showcase (development only). The query cache lives inside this lazily loaded page. */
export default function ShowcasePage(props: ShowcasePageProps) {
  return (
    <ShowcaseQueryProvider>
      <ShowcaseFeed {...props} />
    </ShowcaseQueryProvider>
  );
}

/** How often an open, visible showcase checks for newly approved projects (one small request). */
const NEW_POSTS_CHECK_MS = 3 * 60 * 1000;

/** True when `post` sits above `top` in the feed (newest first, then by id, as the feed orders). */
function isNewer(post: ShowcaseFeedPost, top: ShowcaseFeedPost): boolean {
  const a = Date.parse(post.published_at);
  const b = Date.parse(top.published_at);
  return a > b || (a === b && post.id > top.id);
}

/** The most used tags among the posts already loaded (no extra request). */
function popularTags(posts: ShowcaseFeedPost[], limit = 12): string[] {
  const counts = new Map<string, number>();
  for (const post of posts) for (const tag of post.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([tag]) => tag);
}

function ShowcaseFeed({ onNavigate, initialPostId = null }: ShowcasePageProps) {
  const { user, profile, isApproved } = useAuth();
  const [type, setType] = useState<ShowcaseProjectType | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [author, setAuthor] = useState<ShowcaseAuthor | null>(null);
  // author is null for a post opened from a link: it is not in the loaded feed yet.
  const [opened, setOpened] = useState<{ id: string; photo: number; author: ShowcaseAuthor | null } | null>(
    () => (initialPostId ? { id: initialPostId, photo: 0, author: null } : null),
  );
  const [composing, setComposing] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const feedTopRef = useRef<HTMLDivElement>(null);

  const banned = Boolean(profile?.banned && (!profile.banned_until || new Date(profile.banned_until) > new Date()));
  const canPost = Boolean(user && profile && isApproved && !banned);

  const filters = useMemo(() => ({ tag, author: author?.id ?? null }), [tag, author]);
  const feed = useInfiniteQuery({
    queryKey: showcaseKeys.feed(type, filters),
    queryFn: ({ pageParam }) => fetchShowcaseFeed(type, pageParam, filters),
    initialPageParam: null as ShowcaseFeedCursor | null,
    getNextPageParam: lastPage => nextFeedCursor(lastPage),
  });
  const { fetchNextPage, hasNextPage, isFetchingNextPage } = feed;
  const posts = useMemo(() => feed.data?.pages.flat() ?? [], [feed.data]);
  const tags = useMemo(() => popularTags(posts), [posts]);
  const queryClient = useQueryClient();

  // Newly approved projects: every few minutes, while the tab is visible, fetch the first page
  // again and offer what is above the top of the feed. No Realtime connection, no polling while hidden.
  const [fresh, setFresh] = useState<ShowcaseFeedPost[]>([]);
  const feedReady = feed.isSuccess;
  useEffect(() => {
    setFresh([]);
    if (!feedReady) return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      fetchShowcaseFeed(type, null, filters)
        .then(page => { if (!cancelled) setFresh(page); })
        .catch(() => { /* a failed check simply waits for the next one */ });
    }, NEW_POSTS_CHECK_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [feedReady, type, filters]);
  const newPosts = useMemo(() => {
    if (fresh.length === 0) return [];
    const loaded = new Set(posts.map(post => post.id));
    const top = posts[0];
    return fresh.filter(post => !loaded.has(post.id) && (!top || isNewer(post, top)));
  }, [fresh, posts]);

  // Load the next page when the reader nears the end of the list.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasNextPage || typeof IntersectionObserver !== 'function') return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
    }, { rootMargin: '600px 0px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  // "Back to top" appears only once the reader is well down a long page.
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setShowTop(window.scrollY > 1600));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  const scrollToFeed = useCallback(() => {
    const top = feedTopRef.current;
    if (!top || top.getBoundingClientRect().top >= 0) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    top.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, []);

  // Back and forward between /showcase/<id> addresses open and close the pop-up.
  useEffect(() => {
    setOpened(current => {
      if (!initialPostId) return null;
      return current?.id === initialPostId ? current : { id: initialPostId, photo: 0, author: null };
    });
  }, [initialPostId]);

  const closePost = useCallback(() => {
    setOpened(null);
    showAddress(SHOWCASE_PATH);
  }, []);
  const closeComposer = useCallback(() => setComposing(false), []);
  const openPost = useCallback((post: ShowcaseFeedPost, photo = 0) => {
    setOpened({ id: post.id, photo, author: authorOf(post) });
    showAddress(showcasePostPath(post.id));
  }, []);

  /** Sign in, then come back to the showcase. */
  const signIn = useCallback(() => {
    localStorage.setItem('ccis_auth_redirect_tab', 'showcase');
    onNavigate('login');
  }, [onNavigate]);
  const likeAccess: LikeAccess = !user ? 'signin' : banned ? 'banned' : canPost ? 'ok' : 'pending';
  const openedFeedPost = opened ? posts.find(post => post.id === opened.id) : undefined;
  const showAuthor = useCallback((next: ShowcaseAuthor) => {
    setAuthor(next);
    setTag(null);
    setType(null);
    scrollToFeed();
  }, [scrollToFeed]);
  const chooseTag = useCallback((next: string | null) => {
    setTag(next);
    scrollToFeed();
  }, [scrollToFeed]);
  const chooseType = useCallback((next: ShowcaseProjectType | null) => {
    setType(next);
    scrollToFeed();
  }, [scrollToFeed]);

  const startPost = () => {
    if (!user) {
      signIn();
      return;
    }
    setComposing(true);
  };
  const shareState: ShareBarState = !user ? 'signin' : banned ? 'banned' : canPost ? 'ok' : 'pending';

  /** Put the new projects on top of the loaded feed: they are already fetched, so no request. */
  const showNewPosts = () => {
    queryClient.setQueryData<InfiniteData<ShowcaseFeedPost[], ShowcaseFeedCursor | null>>(
      showcaseKeys.feed(type, filters),
      old => old && { ...old, pages: [[...newPosts, ...(old.pages[0] ?? [])], ...old.pages.slice(1)] },
    );
    setFresh([]);
    scrollToFeed();
  };

  const emptyTitle = author
    ? `${author.name} has no ${type ? `${SHOWCASE_TYPE_LABELS[type]} ` : ''}projects here yet`
    : tag
      ? `No projects tagged #${tag}${type ? ` in ${SHOWCASE_TYPE_LABELS[type]}` : ''}`
      : type
        ? `No ${SHOWCASE_TYPE_LABELS[type]} projects yet`
        : 'No projects yet';

  return (
    <div className="relative min-h-screen overflow-hidden bg-paper" id="showcase-page">
      <section className="relative px-4 pb-8 pt-28 sm:px-6 sm:pt-32 lg:px-8">
        <Doodle icon={Lightbulb} size={34} rotate={-10} className="left-[6%] top-32 hidden md:block" />
        <Doodle icon={Rocket} size={36} rotate={12} className="right-[7%] top-36 hidden md:block" />
        <FloatingDecor items={SHOWCASE_DECOR} />
        <div className="relative mx-auto max-w-2xl text-center">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-leaf">Made by CCIS students</p>
          <h1 className="mt-2 font-display text-[2.5rem] font-bold leading-[1.05] text-ink sm:text-[3.25rem]">Students Showcase</h1>
          <p className="mx-auto mt-3 max-w-xl text-base leading-relaxed text-ink-soft">
            Theses, PBL work and capstone projects from the college, in the students' own words.
          </p>
        </div>
      </section>

      <div ref={feedTopRef} className="mx-auto grid max-w-3xl scroll-mt-28 gap-8 px-4 pb-24 sm:px-6 lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_19rem] lg:px-8">
        <div className="flex min-w-0 flex-col gap-4">
          <ShareBar
            state={shareState}
            name={profile?.full_name || user?.email || 'You'}
            avatarUrl={profile?.avatar_url ?? null}
            onStart={startPost}
          />
          <NewPostsPill posts={newPosts} onShow={showNewPosts} />

          <div className="lg:hidden">
            <TypeFilters type={type} onType={chooseType} layout="row" />
            {tag && (
              <button
                type="button"
                onClick={() => chooseTag(null)}
                className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-sun px-4 text-sm font-bold text-forest-deep"
              >
                #{tag} <X size={14} aria-hidden="true" /><span className="sr-only">Clear tag filter</span>
              </button>
            )}
          </div>

          {author && (
            <AuthorCard
              author={author}
              projectCount={feed.isSuccess && !hasNextPage ? posts.length : null}
              onBack={() => setAuthor(null)}
            />
          )}

          {tag && (
            <p className="hidden text-sm text-ink-soft lg:block">
              Showing projects tagged <span className="font-bold text-ink">#{tag}</span>
            </p>
          )}

          <div className="space-y-4" aria-busy={feed.isPending}>
            {feed.isPending && Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="rounded-[1.75rem] bg-card p-5 shadow-soft ring-1 ring-line">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 animate-pulse rounded-full bg-mint motion-reduce:animate-none" />
                  <div className="h-4 w-40 animate-pulse rounded-full bg-mint motion-reduce:animate-none" />
                </div>
                <div className="mt-4 h-5 w-3/4 animate-pulse rounded-full bg-mint motion-reduce:animate-none" />
                <div className="mt-2 h-4 w-full animate-pulse rounded-full bg-mint motion-reduce:animate-none" />
                <div className="mt-4 aspect-[4/3] w-full animate-pulse rounded-[1.25rem] bg-mint motion-reduce:animate-none" />
              </div>
            ))}

            {feed.isError && (
              <div className="rounded-[1.75rem] bg-card p-8 text-center shadow-soft ring-1 ring-line" role="alert">
                <p className="font-display text-xl font-bold text-ink">The showcase could not be loaded</p>
                <p className="mt-1 text-sm text-ink-soft">Check your connection and try again.</p>
                <button type="button" onClick={() => void feed.refetch()} className="mt-4 min-h-11 rounded-full bg-forest px-5 text-sm font-bold text-paper hover:bg-forest-raised">
                  Try again
                </button>
              </div>
            )}

            {feed.isSuccess && posts.length === 0 && (
              <div className="rounded-[1.75rem] bg-card p-10 text-center shadow-soft ring-1 ring-line">
                <FlaskConical size={36} className="mx-auto text-leaf" aria-hidden="true" />
                <p className="mt-3 font-display text-xl font-bold text-ink">{emptyTitle}</p>
                <p className="mt-1 text-sm text-ink-soft">Approved posts will appear here.</p>
                {(tag || type) && (
                  <button
                    type="button"
                    onClick={() => { setTag(null); setType(null); }}
                    className="mt-4 min-h-11 rounded-full bg-card px-5 text-sm font-bold text-forest ring-1 ring-line hover:bg-mint"
                  >
                    Clear filters
                  </button>
                )}
                {canPost && !author && !tag && !type && (
                  <button type="button" onClick={startPost} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-sun px-5 text-sm font-bold text-forest-deep hover:bg-sun-hover">
                    <PenLine size={15} aria-hidden="true" /> Be the first to share one
                  </button>
                )}
              </div>
            )}

            {posts.map(post => (
              <PostCard
                key={post.id}
                post={post}
                onOpen={openPost}
                onAuthor={author?.id === post.author_id ? undefined : showAuthor}
                onTag={chooseTag}
                likeAccess={likeAccess}
                onSignIn={signIn}
              />
            ))}

            <div ref={sentinelRef} aria-hidden="true" />
            {hasNextPage && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => void fetchNextPage()}
                  disabled={isFetchingNextPage}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-card px-5 text-sm font-bold text-forest shadow-soft ring-1 ring-line hover:bg-mint disabled:opacity-60"
                >
                  {isFetchingNextPage && <Loader2 size={15} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                  {isFetchingNextPage ? 'Loading…' : 'Show more projects'}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="hidden lg:block">
          {/* Scrolls on its own when it is taller than the screen; the padding keeps card shadows unclipped. */}
          <div className="sticky top-28 -mx-3 max-h-[calc(100dvh-8rem)] overflow-y-auto overscroll-contain px-3 pb-6 [scrollbar-width:thin]">
            <SidePanel
              type={type}
              onType={chooseType}
              tags={tags}
              activeTag={tag}
              onTag={chooseTag}
              onShare={canPost || !user ? startPost : null}
              signedIn={Boolean(user)}
            />
          </div>
        </div>
      </div>

      {showTop && (
        <button
          type="button"
          onClick={() => {
            const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
          }}
          className="fixed bottom-6 left-1/2 z-40 inline-flex min-h-11 -translate-x-1/2 items-center gap-2 rounded-full bg-forest px-5 text-sm font-bold text-sun shadow-lift transition-colors hover:bg-forest-raised"
        >
          <ArrowUp size={15} aria-hidden="true" /> Back to top
        </button>
      )}

      {opened && (
        <PostModal
          postId={opened.id}
          initialPhoto={opened.photo}
          onClose={closePost}
          onAuthor={!opened.author || author?.id === opened.author.id ? undefined : () => {
            const next = opened.author;
            if (!next) return;
            closePost();
            showAuthor(next);
          }}
          social={{
            access: likeAccess,
            onSignIn: signIn,
            feedLike: openedFeedPost ? { liked: openedFeedPost.liked_by_me, count: openedFeedPost.like_count } : undefined,
          }}
        />
      )}
      {composing && <Composer onClose={closeComposer} />}
    </div>
  );
}
