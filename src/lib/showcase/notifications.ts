/**
 * Students Showcase like notifications. They are not stored separately: the database reads the
 * likes on the caller's approved posts (get_showcase_notifications), so an unlike removes its
 * notification by itself. Self-likes are never included. The requests live in api.ts; this file
 * holds only the types and pure helpers.
 */

/** One like on one of the caller's posts. */
export interface ShowcaseNotification {
  post_id: string;
  post_title: string;
  actor_id: string;
  actor_name: string;
  /** A Google profile photo or null; the database passes nothing else on. */
  actor_avatar_url: string | null;
  liked_at: string;
  /** Liked after the caller last opened their notifications. */
  unread: boolean;
}

/** The likes of one post, newest liker first. */
export interface ShowcaseNotificationGroup {
  postId: string;
  postTitle: string;
  actors: Array<{ id: string; name: string; avatarUrl: string | null }>;
  latest: string;
  unread: boolean;
}

export const NOTIFICATION_LIST_LIMIT = 30;

/** Folds the likes into one row per post, ordered by each post's latest like. */
export function groupShowcaseNotifications(items: ShowcaseNotification[]): ShowcaseNotificationGroup[] {
  const groups = new Map<string, ShowcaseNotificationGroup>();
  const sorted = [...items].sort((a, b) => Date.parse(b.liked_at) - Date.parse(a.liked_at));
  for (const item of sorted) {
    let group = groups.get(item.post_id);
    if (!group) {
      group = { postId: item.post_id, postTitle: item.post_title, actors: [], latest: item.liked_at, unread: false };
      groups.set(item.post_id, group);
    }
    if (!group.actors.some(actor => actor.id === item.actor_id)) {
      group.actors.push({ id: item.actor_id, name: item.actor_name, avatarUrl: item.actor_avatar_url });
    }
    group.unread ||= item.unread;
  }
  return [...groups.values()];
}

/** "Ana Reyes", "Ana Reyes and Ben Cruz", "Ana Reyes and 3 others". */
export function likersLabel(names: string[]): string {
  if (names.length <= 1) return names[0] ?? 'Someone';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  const others = names.length - 1;
  return `${names[0]} and ${others} others`;
}

/** The bell's badge: 1-9, then "9+". */
export function badgeLabel(count: number): string {
  return count > 9 ? '9+' : String(count);
}
