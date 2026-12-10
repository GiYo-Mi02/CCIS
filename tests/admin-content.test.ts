import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { draftOf, postProblems, postState, postValues, toLocalInput, type PostDraft } from '../src/admin/announcementData';
import type { Announcement } from '../src/types/database';

const NOW = Date.parse('2026-12-10T04:00:00Z');
const hours = (by: number) => new Date(NOW + by * 3_600_000).toISOString();
const post = (change: Partial<Announcement>): Announcement => ({
  id: 'a', title: 'Enlistment', content: 'January 6', category: 'deadline', status: 'published', pinned: false, banner_url: null,
  author_id: null, published_at: hours(-1), expires_at: null, email_subscribers: true, created_at: hours(-2), updated_at: hours(-2), ...change,
});
const draft = (change: Partial<PostDraft> = {}): PostDraft => ({ ...draftOf(null), title: 'Enlistment', content: 'January 6', ...change });

test('an announcement is live only between its two dates', () => {
  assert.equal(postState(post({}), NOW), 'live');
  assert.equal(postState(post({ published_at: hours(1) }), NOW), 'scheduled');
  assert.equal(postState(post({ expires_at: hours(1) }), NOW), 'live');
  assert.equal(postState(post({ expires_at: hours(0) }), NOW), 'ended');
  assert.equal(postState(post({ status: 'draft', published_at: hours(1) }), NOW), 'draft');

  // The public page asks for the same, because content staff may read the rest too.
  const page = readFileSync('src/components/Announcements.tsx', 'utf8');
  assert.match(page, /\.lte\('published_at', now\)/);
  assert.match(page, /expires_at\.is\.null,expires_at\.gt\.\$\{now\}/);
});

test('posting checks the fields, and a draft only needs a title', () => {
  assert.deepEqual(postProblems(draft(), true, null, NOW), {});
  assert.deepEqual(Object.keys(postProblems(draft({ title: ' ', content: '' }), true, null, NOW)), ['title', 'content']);
  assert.deepEqual(Object.keys(postProblems(draft({ title: ' ', content: '' }), false, null, NOW)), ['title']);
  assert.deepEqual(Object.keys(postProblems(draft({ startsAt: toLocalInput(hours(-1)) }), true, null, NOW)), ['startsAt']);
  assert.deepEqual(Object.keys(postProblems(draft({ startsAt: toLocalInput(hours(5)), endsAt: toLocalInput(hours(4)) }), true, null, NOW)), ['endsAt']);
  // A post that is already out may be taken down at once.
  assert.deepEqual(postProblems(draft({ endsAt: toLocalInput(hours(-1)) }), true, hours(-3), NOW), {});
});

test('editing a posted announcement keeps its date, and posting now leaves the date to the server', () => {
  assert.equal('published_at' in postValues(draft(), true, true), false);
  assert.equal(postValues(draft(), true, false).published_at, null);
  assert.equal(postValues(draft({ startsAt: toLocalInput(hours(5)) }), true, false).published_at, hours(5));
  assert.equal(postValues(draft(), false, false).status, 'draft');
  // Opening and saving a scheduled post keeps its time.
  assert.equal(postValues(draftOf(post({ published_at: hours(5) }), NOW), true, false).published_at, hours(5));
  // The database refuses a post that ends before it starts; a half-written draft must still save.
  assert.equal(postValues(draft({ startsAt: toLocalInput(hours(5)), endsAt: toLocalInput(hours(4)) }), false, false).expires_at, null);
});

test('website content pages delete one thing at a time, after asking', () => {
  for (const file of ['sections/AnnouncementsManager', 'sections/FaqManager', 'components/AnnouncementEditor']) {
    const source = readFileSync(`src/admin/${file}.tsx`, 'utf8');
    assert.doesNotMatch(source, /\bconfirm\(|\balert\(|Delete all/i, file);
    for (const call of source.match(/\.delete\(\)[^;]*/g) ?? []) assert.match(call, /\.eq\('id', /, file);
  }
  // The database gives a new question its place.
  assert.doesNotMatch(readFileSync('src/admin/sections/FaqManager.tsx', 'utf8'), /display_order:/);
});

test('a showcase search cannot change the query it is put into', () => {
  const api = readFileSync('src/lib/showcase/api.ts', 'utf8');
  assert.match(api, /const words = searchPattern\(filters\.search\)/);
  assert.match(api, /text\.replace\(\/\[%_\*,\(\)"\\\\:\]\/g, ' '\)/);
});
