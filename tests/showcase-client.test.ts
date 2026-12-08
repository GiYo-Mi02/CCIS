import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { QUICK_REASONS, addQuickReason, cleanLinks, cleanTags, describeShowcaseError, validateShowcaseDraft } from '../src/lib/showcase/draft';
import { initialsOf, relativeTime, waitedFor, yearLabel } from '../src/lib/showcase/format';
import { buildShowcaseMediaUrl, showcaseMediaBase } from '../src/lib/showcase/mediaUrl';
import { DEFAULT_SHOWCASE_CROP, getShowcaseCropFrame, moveShowcaseCrop } from '../src/lib/media/compressInBrowser';
import type { ShowcaseDraft } from '../src/lib/showcase/types';

const draft = (change: Partial<ShowcaseDraft> = {}): ShowcaseDraft => ({
  title: 'Smart attendance',
  body: 'A QR attendance system built for org events.',
  projectType: 'thesis',
  tags: ['react'],
  teamMembers: '',
  links: [],
  mediaIds: [],
  mediaAlts: [],
  ...change,
});

test('the Showcase crop fills a fixed portrait frame and pans without stretching', () => {
  const source = { width: 1600, height: 900 };
  const centered = getShowcaseCropFrame(source, DEFAULT_SHOWCASE_CROP);
  assert.deepEqual(centered, { width: 2400, height: 1350, centerX: 540, centerY: 675, angle: 0, overflowX: 1320, overflowY: 0 });
  assert.equal(getShowcaseCropFrame(source, { ...DEFAULT_SHOWCASE_CROP, horizontal: 0 }).centerX, 1200);
  assert.equal(getShowcaseCropFrame(source, { ...DEFAULT_SHOWCASE_CROP, horizontal: 100 }).centerX, -120);
  assert.deepEqual(getShowcaseCropFrame(source, { ...DEFAULT_SHOWCASE_CROP, turns: 1, zoom: 2 }), {
    width: 3840, height: 2160, centerX: 540, centerY: 675, angle: 90, overflowX: 1080, overflowY: 2490,
  });
});

test('drag moves the image by the frame-relative distance and clamps to the available crop in every format', () => {
  const source = { width: 1000, height: 2000 };
  for (const ratio of ['1:1', '4:5', '16:9'] as const) {
    const crop = { ...DEFAULT_SHOWCASE_CROP, ratio };
    const frame = getShowcaseCropFrame(source, crop);
    const moved = moveShowcaseCrop(source, crop, 0.2, 0.1);
    const repositioned = getShowcaseCropFrame(source, moved);
    assert.equal(repositioned.centerX, frame.centerX);
    assert.ok(Math.abs(repositioned.centerY - frame.centerY * 1.2) < 0.01);
    assert.equal(moveShowcaseCrop(source, crop, 0, 5).vertical, 0);
    assert.equal(moveShowcaseCrop(source, crop, 0, -5).vertical, 100);
  }
});

test('tags are cleaned the way the database cleans them', () => {
  assert.deepEqual(cleanTags(' #React, react,  Machine Learning ,,#iot '), ['react', 'machine learning', 'iot']);
  assert.deepEqual(cleanTags(''), []);
});

test('empty links are dropped and labels trimmed', () => {
  assert.deepEqual(
    cleanLinks([{ url: ' https://example.com/demo ', label: '  Demo ' }, { url: '   ', label: 'x' }, { url: 'https://a.dev', label: '  ' }]),
    [{ url: 'https://example.com/demo', label: 'Demo' }, { url: 'https://a.dev', label: null }],
  );
});

test('the draft check mirrors the database limits', () => {
  assert.equal(validateShowcaseDraft(draft()), null);
  assert.match(validateShowcaseDraft(draft({ title: 'ab' })) ?? '', /title/);
  assert.match(validateShowcaseDraft(draft({ body: 'too short' })) ?? '', /description/);
  assert.match(validateShowcaseDraft(draft({ body: 'x'.repeat(4001) })) ?? '', /description/);
  assert.match(validateShowcaseDraft(draft({ tags: ['a', 'b', 'c', 'd', 'e', 'f'] })) ?? '', /5 tags/);
  assert.match(validateShowcaseDraft(draft({ tags: ['no<script>'] })) ?? '', /Tags/);
  assert.match(validateShowcaseDraft(draft({ links: [{ url: 'http://insecure.example', label: null }] })) ?? '', /https/);
  assert.match(validateShowcaseDraft(draft({ links: [{ url: 'javascript:alert(1)', label: null }] })) ?? '', /https/);
  assert.match(validateShowcaseDraft(draft({ mediaIds: ['1', '2', '3', '4', '5'] })) ?? '', /4 photos/);
  assert.match(validateShowcaseDraft(draft({ projectType: 'essay' as ShowcaseDraft['projectType'] })) ?? '', /kind/);
});

test('database error codes become sentences', () => {
  assert.match(describeShowcaseError({ message: 'SHOWCASE_PENDING_LIMIT' }), /waiting for review/);
  assert.match(describeShowcaseError(new Error('P0001: APPROVED_PROFILE_REQUIRED')), /approved profile/);
  assert.equal(describeShowcaseError(new Error('boom'), 'fallback'), 'fallback');
  assert.equal(describeShowcaseError(null, 'fallback'), 'fallback');
});

test('photo URLs are built only for our own keys on an https base', () => {
  const base = showcaseMediaBase('https://pub-abc.r2.dev/');
  assert.equal(base, 'https://pub-abc.r2.dev');
  const key = 'posts/0b7c1d2e-3f40-4a5b-8c6d-7e8f90a1b2c3/thumb.webp';
  assert.equal(buildShowcaseMediaUrl(base, key), `https://pub-abc.r2.dev/${key}`);
  assert.equal(buildShowcaseMediaUrl(base, '../secret.txt'), null);
  assert.equal(buildShowcaseMediaUrl(base, 'posts/x/main.webp'), null);
  assert.equal(buildShowcaseMediaUrl(null, key), null);
  assert.equal(showcaseMediaBase('http://pub-abc.r2.dev'), null);
  assert.equal(showcaseMediaBase('not a url'), null);
  assert.equal(showcaseMediaBase(undefined), null);
});

test('relative times and initials', () => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  assert.ok(relativeTime('2026-12-07T09:00:00Z', now).includes('3'));
  assert.equal(relativeTime('not a date', now), '');
  assert.equal(initialsOf('Juan Dela Cruz'), 'JC');
  assert.equal(initialsOf('  maria  '), 'M');
  assert.equal(initialsOf(''), '?');
});

test('quick reasons are added once and stay within the note limit', () => {
  const first = addQuickReason('', QUICK_REASONS[0]);
  assert.equal(first, QUICK_REASONS[0]);
  assert.equal(addQuickReason(first, QUICK_REASONS[0]), first);
  assert.equal(addQuickReason('  Nice work.  ', QUICK_REASONS[1]), `Nice work. ${QUICK_REASONS[1]}`);
  assert.equal(addQuickReason('x'.repeat(498), QUICK_REASONS[2]).length, 500);
});

test('year labels and waiting times', () => {
  assert.equal(yearLabel(1), '1st year');
  assert.equal(yearLabel(2), '2nd year');
  assert.equal(yearLabel(3), '3rd year');
  assert.equal(yearLabel(4), '4th year');
  assert.equal(yearLabel(5), '5th year');
  assert.equal(yearLabel(0), '');
  assert.equal(yearLabel(6), '');
  assert.equal(yearLabel(2.5), '');
  assert.equal(yearLabel(null), '');
  assert.equal(yearLabel(undefined), '');

  const now = Date.parse('2026-12-07T12:00:00Z');
  assert.equal(waitedFor('2026-12-07T11:25:00Z', now), '35 min');
  assert.equal(waitedFor('2026-12-07T07:00:00Z', now), '5 h');
  assert.equal(waitedFor('2026-12-04T12:00:00Z', now), '3 days');
  assert.equal(waitedFor('2026-12-08T12:00:00Z', now), '0 min');
  assert.equal(waitedFor('nope', now), '');
});

test('every showcase entry point is behind the development flag', () => {
  const features = readFileSync('src/lib/features.ts', 'utf8');
  assert.match(features, /import\.meta\.env\.VITE_ENABLE_SHOWCASE === 'true'/);

  const gated: Array<[file: string, pattern: RegExp]> = [
    ['src/App.tsx', /SHOWCASE_ENABLED \? lazy\(\(\) => import\('\.\/pages\/ShowcasePage'\)\) : null/],
    ['src/pages/AccountPage.tsx', /SHOWCASE_ENABLED \? lazy\(\(\) => import\('\.\.\/components\/showcase\/MyShowcasePosts'\)\) : null/],
    ['src/admin/AdminApp.tsx', /SHOWCASE_ENABLED \? lazy\(\(\) => import\('\.\/sections\/ShowcaseReview'\)\) : null/],
    ['src/components/NavBar.tsx', /SHOWCASE_ENABLED \? \[\{ id: 'showcase'/],
    ['src/components/NavBar.tsx', /SHOWCASE_ENABLED \? lazy\(\(\) => import\('\.\/showcase\/NotificationBell'\)\) : null/],
    ['src/components/Directory.tsx', /SHOWCASE_ENABLED\s*\?\s*\[\{ id: 'showcase'/],
    ['src/admin/components/AdminSidebar.tsx', /SHOWCASE_ENABLED \? \[\{ id: 'showcase'/],
  ];
  for (const [file, pattern] of gated) {
    assert.match(readFileSync(file, 'utf8'), pattern, `${file} gates the showcase`);
  }

  // Nothing outside the showcase files imports its modules directly.
  for (const file of ['src/App.tsx', 'src/pages/AccountPage.tsx', 'src/admin/AdminApp.tsx', 'src/components/NavBar.tsx']) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /^import .*showcase/m, `${file} imports showcase code eagerly`);
  }
});
