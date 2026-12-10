import type { Announcement } from '../types/database';

export type PostCategory = Announcement['category'];
export type PostState = 'live' | 'scheduled' | 'draft' | 'ended';

export const POST_CATEGORIES: { id: PostCategory; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'event', label: 'Event' },
  { id: 'deadline', label: 'Deadline' },
  { id: 'result', label: 'Result' },
];

/** Where a post stands for students. The same rules as the read policy on announcements. */
export function postState(post: Pick<Announcement, 'status' | 'published_at' | 'expires_at'>, now = Date.now()): PostState {
  if (post.status === 'draft') return 'draft';
  if (post.published_at && Date.parse(post.published_at) > now) return 'scheduled';
  if (post.expires_at && Date.parse(post.expires_at) <= now) return 'ended';
  return 'live';
}

/** A moment as a date and time field wants it: "2026-12-10T14:30", on this computer's clock. */
export function toLocalInput(value: string | null): string {
  const date = new Date(value ?? '');
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export interface PostDraft {
  title: string;
  content: string;
  category: PostCategory;
  pinned: boolean;
  banner_url: string | null;
  email_subscribers: boolean;
  /** Empty: it appears as soon as it is posted. */
  startsAt: string;
  /** Empty: it stays up. */
  endsAt: string;
}

export function draftOf(post: Announcement | null, now = Date.now()): PostDraft {
  return {
    title: post?.title ?? '',
    content: post?.content ?? '',
    category: post?.category ?? 'general',
    pinned: post?.pinned ?? false,
    banner_url: post?.banner_url ?? null,
    email_subscribers: post?.email_subscribers ?? true,
    startsAt: post?.published_at && Date.parse(post.published_at) > now ? toLocalInput(post.published_at) : '',
    endsAt: toLocalInput(post?.expires_at ?? null),
  };
}

export type PostProblems = Partial<Record<'title' | 'content' | 'startsAt' | 'endsAt', string>>;

/** What must be fixed before saving. A draft only needs a title. `since`: when the post is already out. */
export function postProblems(draft: PostDraft, publishing: boolean, since: string | null = null, now = Date.now()): PostProblems {
  const problems: PostProblems = {};
  if (!draft.title.trim()) problems.title = 'Write a title.';
  if (!publishing) return problems;
  if (!draft.content.trim()) problems.content = 'Write the message students will read.';
  if (!since && draft.startsAt && Date.parse(draft.startsAt) < now) problems.startsAt = 'Choose a time that has not passed yet.';
  const start = since ? Date.parse(since) : draft.startsAt ? Date.parse(draft.startsAt) : now;
  if (draft.endsAt && Date.parse(draft.endsAt) <= start) problems.endsAt = 'Choose a time after it appears.';
  return problems;
}

/** The columns to save. `keepDate`: the post is already out, so its original date stays. */
export function postValues(draft: PostDraft, publishing: boolean, keepDate: boolean) {
  const moment = (value: string) => (value ? new Date(value).toISOString() : null);
  const start = moment(draft.startsAt);
  const end = moment(draft.endsAt);
  return {
    title: draft.title.trim(),
    content: draft.content.trim(),
    category: draft.category,
    pinned: draft.pinned,
    banner_url: draft.banner_url,
    email_subscribers: draft.email_subscribers,
    status: publishing ? 'published' as const : 'draft' as const,
    // A draft may hold an impossible pair of dates while it is being written; the database may not.
    expires_at: end && start && end <= start ? null : end,
    ...(keepDate ? {} : { published_at: start }),
  };
}
