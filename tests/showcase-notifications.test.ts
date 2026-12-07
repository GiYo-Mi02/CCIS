import assert from 'node:assert/strict';
import test from 'node:test';
import {
  badgeLabel,
  groupShowcaseNotifications,
  likersLabel,
  type ShowcaseNotification,
} from '../src/lib/showcase/notifications';

const like = (post: string, actor: string, minutesAgo: number, unread = false): ShowcaseNotification => ({
  post_id: post,
  post_title: `Project ${post}`,
  actor_id: actor,
  actor_name: `Student ${actor.toUpperCase()}`,
  actor_avatar_url: null,
  liked_at: new Date(Date.UTC(2026, 11, 7, 12, 0) - minutesAgo * 60_000).toISOString(),
  unread,
});

test('notifications fold into one row per post, newest post activity first', () => {
  const groups = groupShowcaseNotifications([
    like('p1', 'a', 30),
    like('p2', 'b', 5, true),
    like('p1', 'c', 2, true),
    like('p1', 'a', 1),
  ]);
  assert.deepEqual(groups.map(group => group.postId), ['p1', 'p2']);
  // Newest liker first, each liker once.
  assert.deepEqual(groups[0].actors.map(actor => actor.id), ['a', 'c']);
  assert.equal(groups[0].latest, like('p1', 'a', 1).liked_at);
  assert.equal(groups[0].unread, true);
  assert.equal(groups[1].unread, true);
  assert.deepEqual(groupShowcaseNotifications([]), []);
});

test('the likers line names one or two people, then counts the rest', () => {
  assert.equal(likersLabel([]), 'Someone');
  assert.equal(likersLabel(['Ana Reyes']), 'Ana Reyes');
  assert.equal(likersLabel(['Ana Reyes', 'Ben Cruz']), 'Ana Reyes and Ben Cruz');
  assert.equal(likersLabel(['Ana Reyes', 'Ben Cruz', 'Cara Lim']), 'Ana Reyes and 2 others');
});

test('the badge shows up to 9, then 9+', () => {
  assert.equal(badgeLabel(1), '1');
  assert.equal(badgeLabel(9), '9');
  assert.equal(badgeLabel(10), '9+');
  assert.equal(badgeLabel(99), '9+');
});
