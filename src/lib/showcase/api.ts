import { supabase } from '../supabase';
import type {
  ShowcaseAuthorDetails,
  ShowcaseDraft,
  ShowcaseFeedCursor,
  ShowcaseFeedFilters,
  ShowcaseFeedPost,
  ShowcasePost,
  ShowcasePostStatus,
  ShowcaseProjectType,
  ShowcaseReviewCounts,
  UploadedShowcasePhoto,
} from './types';
import { NOTIFICATION_LIST_LIMIT, type ShowcaseNotification } from './notifications';

/**
 * Students Showcase data access. Reads use explicit column lists (never select('*')); every write
 * goes through a database function that checks the caller, plus the photo endpoint for uploads.
 */

export const SHOWCASE_FEED_PAGE_SIZE = 10;
export const SHOWCASE_REVIEW_PAGE_SIZE = 8;

const POST_COLUMNS = [
  'id', 'author_name', 'author_program', 'author_avatar_url', 'author_year_level', 'title',
  'body', 'project_type', 'tags', 'team_members', 'links', 'status', 'rejection_reason',
  'reviewed_at', 'published_at', 'created_at', 'updated_at', 'like_count',
  'showcase_media(id, object_key, thumb_key, width, height, alt_text, position)',
].join(', ');

const NO_FILTERS: ShowcaseFeedFilters = { tag: null, author: null };

export interface ShowcaseReviewFilters {
  type: ShowcaseProjectType | '';
  sort: 'oldest' | 'newest';
  /** Part of a title or of the student's name. */
  search: string;
}

export const NO_REVIEW_FILTERS: ShowcaseReviewFilters = { type: '', sort: 'oldest', search: '' };

/** The characters that mean something in a PostgREST filter or a LIKE pattern become spaces. */
export const searchPattern = (text: string): string => text.replace(/[%_*,()"\\:]/g, ' ').trim().slice(0, 60);

export const showcaseKeys = {
  all: ['showcase'] as const,
  feed: (type: ShowcaseProjectType | null, filters: ShowcaseFeedFilters = NO_FILTERS) =>
    ['showcase', 'feed', type ?? 'all', filters.tag ?? '', filters.author ?? ''] as const,
  feeds: ['showcase', 'feed'] as const,
  post: (id: string) => ['showcase', 'post', id] as const,
  mine: (profileId: string) => ['showcase', 'mine', profileId] as const,
  minePrefix: ['showcase', 'mine'] as const,
  review: (status: ShowcasePostStatus, page: number, filters: ShowcaseReviewFilters = NO_REVIEW_FILTERS) =>
    ['showcase', 'review', status, page, filters.type, filters.sort, filters.search] as const,
  reviewCounts: ['showcase', 'review', 'counts'] as const,
  reviewPrefix: ['showcase', 'review'] as const,
  authorDetails: (postId: string) => ['showcase', 'author-details', postId] as const,
  liked: (postId: string) => ['showcase', 'liked', postId] as const,
};

function sortMedia(post: ShowcasePost): ShowcasePost {
  return {
    ...post,
    links: Array.isArray(post.links) ? post.links : [],
    showcase_media: [...(post.showcase_media ?? [])].sort((a, b) => (a.position ?? 9) - (b.position ?? 9)),
  };
}

export async function fetchShowcaseFeed(
  type: ShowcaseProjectType | null,
  cursor: ShowcaseFeedCursor | null,
  filters: ShowcaseFeedFilters = NO_FILTERS,
): Promise<ShowcaseFeedPost[]> {
  const { data, error } = await supabase.rpc('get_showcase_feed', {
    p_before_published_at: cursor?.publishedAt ?? null,
    p_before_id: cursor?.id ?? null,
    p_project_type: type,
    p_limit: SHOWCASE_FEED_PAGE_SIZE,
    p_author: filters.author,
    p_tag: filters.tag,
  });
  if (error) throw error;
  return (data ?? []) as ShowcaseFeedPost[];
}

export function nextFeedCursor(page: ShowcaseFeedPost[]): ShowcaseFeedCursor | undefined {
  if (page.length < SHOWCASE_FEED_PAGE_SIZE) return undefined;
  const last = page[page.length - 1];
  return { publishedAt: last.published_at, id: last.id };
}

/** One whole post. Signed-out visitors can read it only once it is approved (row security). */
export async function fetchShowcasePost(id: string): Promise<ShowcasePost | null> {
  const { data, error } = await supabase
    .from('showcase_posts')
    .select(POST_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data ? sortMedia(data as unknown as ShowcasePost) : null;
}

/** The signed-in student's own posts, newest first. */
export async function fetchMyShowcasePosts(profileId: string): Promise<ShowcasePost[]> {
  const { data, error } = await supabase
    .from('showcase_posts')
    .select(POST_COLUMNS)
    .eq('profile_id', profileId)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throw error;
  return ((data ?? []) as unknown as ShowcasePost[]).map(sortMedia);
}

/** The review queue for officers: one page of posts with the given status. */
export async function fetchShowcaseReviewPage(
  status: ShowcasePostStatus,
  page: number,
  filters: ShowcaseReviewFilters = NO_REVIEW_FILTERS,
): Promise<{ posts: ShowcasePost[]; total: number }> {
  const from = (page - 1) * SHOWCASE_REVIEW_PAGE_SIZE;
  let query = supabase.from('showcase_posts').select(POST_COLUMNS, { count: 'exact' }).eq('status', status);
  if (filters.type) query = query.eq('project_type', filters.type);
  const words = searchPattern(filters.search);
  if (words) query = query.or(`title.ilike.%${words}%,author_name.ilike.%${words}%`);
  const { data, error, count } = await query
    .order(status === 'pending' ? 'created_at' : 'updated_at', { ascending: filters.sort === 'oldest' })
    .range(from, from + SHOWCASE_REVIEW_PAGE_SIZE - 1);
  if (error) throw error;
  return { posts: ((data ?? []) as unknown as ShowcasePost[]).map(sortMedia), total: count ?? 0 };
}

const REVIEW_STATUSES: ShowcasePostStatus[] = ['pending', 'approved', 'rejected', 'hidden'];

/** How many posts each review tab holds: four head-only counts, no rows downloaded. */
export async function fetchShowcaseReviewCounts(): Promise<ShowcaseReviewCounts> {
  const results = await Promise.all(REVIEW_STATUSES.map(status =>
    supabase.from('showcase_posts').select('id', { count: 'exact', head: true }).eq('status', status)));
  const counts = { pending: 0, approved: 0, rejected: 0, hidden: 0 } as ShowcaseReviewCounts;
  results.forEach((result, index) => {
    if (result.error) throw result.error;
    counts[REVIEW_STATUSES[index]] = result.count ?? 0;
  });
  return counts;
}

/** The author of one post, for reviewers only (the database refuses everyone else). */
export async function fetchShowcaseAuthorDetails(postId: string): Promise<ShowcaseAuthorDetails | null> {
  const { data, error } = await supabase.rpc('get_showcase_author_details', { p_post_id: postId });
  if (error) throw error;
  const rows = (data ?? []) as ShowcaseAuthorDetails[];
  return rows[0] ?? null;
}

function draftParams(draft: ShowcaseDraft) {
  return {
    p_title: draft.title.trim(),
    p_body: draft.body.trim(),
    p_project_type: draft.projectType,
    p_tags: draft.tags,
    p_team_members: draft.teamMembers.trim() || null,
    p_links: draft.links,
    p_media_ids: draft.mediaIds,
    p_media_alts: draft.mediaAlts,
  };
}

export async function submitShowcasePost(draft: ShowcaseDraft): Promise<string> {
  const { data, error } = await supabase.rpc('submit_showcase_post', draftParams(draft));
  if (error) throw error;
  return data as string;
}

export async function updateOwnShowcasePost(postId: string, draft: ShowcaseDraft): Promise<string> {
  const { data, error } = await supabase.rpc('update_own_showcase_post', { p_post_id: postId, ...draftParams(draft) });
  if (error) throw error;
  return data as string;
}

export async function deleteOwnShowcasePost(postId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_own_showcase_post', { p_post_id: postId });
  if (error) throw error;
}

/**
 * Whether the signed-in user liked one post, for a post opened from a link that is not in the
 * loaded feed. Row security returns only the caller's own like.
 */
export async function fetchLikedByMe(postId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('showcase_likes')
    .select('post_id')
    .eq('post_id', postId)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

/** Likes (true) or unlikes (false) an approved post; returns the new state and count. */
export async function toggleShowcaseLike(postId: string, like: boolean): Promise<{ liked: boolean; like_count: number }> {
  const { data, error } = await supabase.rpc('toggle_showcase_like', { p_post_id: postId, p_like: like });
  if (error) throw error;
  const row = ((data ?? []) as Array<{ liked: boolean; like_count: number }>)[0];
  if (!row) throw new Error('SHOWCASE_POST_NOT_FOUND');
  return row;
}

/** Likes on the caller's posts since they last opened their notifications (0-99). */
export async function fetchShowcaseNotificationCount(): Promise<number> {
  const { data, error } = await supabase.rpc('get_showcase_notification_count');
  if (error) throw error;
  return typeof data === 'number' ? data : 0;
}

/** The latest likes on the caller's approved posts, with who liked them. */
export async function fetchShowcaseNotifications(): Promise<ShowcaseNotification[]> {
  const { data, error } = await supabase.rpc('get_showcase_notifications', { p_limit: NOTIFICATION_LIST_LIMIT });
  if (error) throw error;
  return (data ?? []) as ShowcaseNotification[];
}

export async function markShowcaseNotificationsSeen(): Promise<void> {
  const { error } = await supabase.rpc('mark_showcase_notifications_seen');
  if (error) throw error;
}

export async function reviewShowcasePost(
  postId: string,
  decision: 'approved' | 'rejected' | 'hidden',
  reason: string | null,
): Promise<void> {
  const { error } = await supabase.rpc('review_showcase_post', {
    p_post_id: postId,
    p_decision: decision,
    p_reason: reason?.trim() || null,
  });
  if (error) throw error;
}

async function accessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sign in again to upload photos.');
  return token;
}

function serverMessage(responseText: string, fallback: string): string {
  try {
    const parsed = JSON.parse(responseText) as { error?: { message?: unknown } };
    return typeof parsed.error?.message === 'string' ? parsed.error.message : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Uploads one photo that the browser has already compressed. XMLHttpRequest rather than fetch,
 * because only it reports upload progress for the composer's progress bars.
 */
export async function uploadShowcasePhoto(
  photo: Blob,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<UploadedShowcasePhoto> {
  const token = await accessToken();
  if (signal?.aborted) throw new DOMException('Upload cancelled', 'AbortError');
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', '/api/showcase/media');
    request.setRequestHeader('Authorization', `Bearer ${token}`);
    request.setRequestHeader('Content-Type', 'application/octet-stream');
    request.responseType = 'text';
    request.upload.onprogress = event => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      if (request.status === 201) {
        try {
          resolve((JSON.parse(request.responseText) as { data: UploadedShowcasePhoto }).data);
        } catch {
          reject(new Error('The server sent an unexpected answer.'));
        }
        return;
      }
      reject(new Error(serverMessage(request.responseText, 'The photo could not be uploaded.')));
    };
    request.onerror = () => reject(new Error('The upload failed. Check your connection and try again.'));
    request.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    signal?.addEventListener('abort', () => request.abort(), { once: true });
    request.send(photo);
  });
}

/**
 * Removes a photo uploaded in this session that is not on a post. Failures are ignored: the daily
 * clean-up removes photos left on no post.
 */
export async function discardShowcasePhoto(mediaId: string): Promise<void> {
  try {
    const token = await accessToken();
    await fetch(`/api/showcase/media?id=${encodeURIComponent(mediaId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      keepalive: true,
    });
  } catch {
    // Left for the daily clean-up.
  }
}
