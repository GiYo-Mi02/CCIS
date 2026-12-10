import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import handler from '../api/committee-photos/photo';
import {
  COMMITTEE_PHOTO_HARD_MAX_BYTES, COMMITTEE_PHOTO_KEY, COMMITTEE_PHOTO_LONG_EDGE, MAX_COMMITTEE_PHOTO_UPLOAD_BYTES,
  newCommitteePhotoKey, prepareCommitteePhoto,
} from '../api/_lib/committee-photos';
import { MediaRequestError } from '../api/_lib/media-policy';
import { createR2Store, readR2Object } from '../api/_lib/r2';
import { committeeHeads, isCoHead, tierCommittee, tierExecBoard } from '../src/lib/committeeTiers';
import { matchPhotos, nameWords } from '../src/lib/committeePhotoMatch';

const root = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const ID = '12345678-1234-4321-8765-012345678901';
const refused = (code: string) => (error: unknown) => error instanceof MediaRequestError && error.code === code;

test('photos are matched to members by file name, and doubtful ones are left for staff', () => {
  const members = [
    { id: 'a', full_name: 'Justin Dhey C. Maulion' },
    { id: 'b', full_name: 'Justin H. Tan' },
    { id: 'c', full_name: 'Dana Gabrielle T. Seña' },
    { id: 'd', full_name: 'Shaun Kendrick C. Duño' },
    { id: 'e', full_name: 'John Kurt M. Tapada' },
    { id: 'f', full_name: 'John Matthew D. Delmon' },
  ];
  assert.deepEqual(nameWords('MA. NERIZ  Laquindanum-Cruz'), ['ma', 'neriz', 'laquindanum', 'cruz']);
  const files = ['Justin Maulion.jpg', 'tan_justin.PNG', 'dana sena.webp', 'Duño, Shaun.jpeg', 'John.jpg', 'Nobody Here.jpg', 'IMG_2231.jpg'].map(name => ({ name }));
  const result = matchPhotos(files, members);
  const status = Object.fromEntries(result.map(item => [item.file.name, item.status === 'matched' ? item.member.id : item.status]));
  assert.deepEqual(status, {
    'Justin Maulion.jpg': 'a',
    'tan_justin.PNG': 'b',
    'dana sena.webp': 'c',
    'Duño, Shaun.jpeg': 'd',
    'John.jpg': 'several',
    'Nobody Here.jpg': 'none',
    'IMG_2231.jpg': 'none',
  });
});

test('every committee photo is re-encoded small, upright and without hidden data', async () => {
  // Random noise is the worst case for size; orientation 6 is how a phone held upright stores a portrait.
  const small = await sharp(randomBytes(700 * 900 * 3), { raw: { width: 700, height: 900, channels: 3 } })
    .withMetadata({ orientation: 6, exif: { IFD0: { Copyright: 'secret' } } }).jpeg({ quality: 85 }).toBuffer();
  assert.ok(small.byteLength < MAX_COMMITTEE_PHOTO_UPLOAD_BYTES);

  const photo = await prepareCommitteePhoto(small);
  const info = await sharp(photo.body).metadata();
  assert.equal(info.format, 'webp');
  assert.equal(info.exif, undefined, 'hidden data is dropped');
  assert.ok(Math.max(info.width ?? 0, info.height ?? 0) <= COMMITTEE_PHOTO_LONG_EDGE);
  assert.ok(photo.body.byteLength <= COMMITTEE_PHOTO_HARD_MAX_BYTES, `${photo.body.byteLength} bytes`);
  assert.ok((info.width ?? 0) > (info.height ?? 0), 'a phone photo stored sideways is turned upright (700x900 with orientation 6 becomes wider than tall)');

  await assert.rejects(prepareCommitteePhoto(Buffer.alloc(0)), refused('EMPTY_IMAGE'));
  await assert.rejects(prepareCommitteePhoto(Buffer.alloc(MAX_COMMITTEE_PHOTO_UPLOAD_BYTES + 1)), refused('IMAGE_TOO_LARGE'));
  for (const text of ['<svg xmlns="http://www.w3.org/2000/svg"/>', '%PDF-1.4 x', '<html></html>']) {
    await assert.rejects(prepareCommitteePhoto(Buffer.from(text)), refused('INVALID_IMAGE'), text);
  }
});

test('committee photos use their own keys and no other feature can reach them', async () => {
  const key = newCommitteePhotoKey(ID.toUpperCase());
  assert.match(key, COMMITTEE_PHOTO_KEY);
  assert.notEqual(key, newCommitteePhotoKey(ID), 'a new file name each time');
  for (const bad of [`committee-photos/${ID}/x.webp`, `committee-photos/${ID}/0123456789abcdef.png`, `committee-photos/../${ID}/0123456789abcdef.webp`,
    `posts/${ID}/main.webp`, `event-forms/${ID}.pdf`, `committee-photos/${ID}/0123456789abcdef.webp/x`]) {
    assert.doesNotMatch(bad, COMMITTEE_PHOTO_KEY, bad);
  }
  const env = { R2_ACCOUNT_ID: 'a'.repeat(32), R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'secret', R2_PRIVATE_BUCKET: 'test-bucket', R2_BUCKET: 'test-bucket' };
  await assert.rejects(async () => createR2Store(env, COMMITTEE_PHOTO_KEY).delete(`posts/${ID}/main.webp`));
  await assert.rejects(async () => createR2Store(env, COMMITTEE_PHOTO_KEY).delete(`event-forms/${ID}.pdf`));
  await assert.rejects(async () => readR2Object(key, env), 'showcase reads never reach committee photos');
});

function fakeResponse() {
  const headers: Record<string, string> = {};
  const response = {
    statusCode: 0, body: '' as unknown,
    setHeader(name: string, value: string) { headers[name.toLowerCase()] = value; },
    end(chunk?: unknown) { this.body = chunk ?? ''; },
  };
  return { response, headers };
}

test('the photo route answers only what it should', async () => {
  const request = (method: string, url: string, extra: Record<string, unknown> = {}) => ({ method, url, headers: {}, ...extra }) as never;

  let reply = fakeResponse();
  await handler(request('PUT', '/api/committee-photos/photo'), reply.response as never);
  assert.equal(reply.response.statusCode, 405);

  for (const method of ['POST', 'DELETE']) {
    reply = fakeResponse();
    await handler(request(method, `/api/committee-photos/photo?member=${ID}`), reply.response as never);
    assert.equal(reply.response.statusCode, 401, `${method} needs a signed-in user`);
  }

  // A key that is not a committee photo never reaches the database or storage.
  for (const key of ['posts/' + ID + '/main.webp', 'committee-photos/../x', '']) {
    reply = fakeResponse();
    await handler(request('GET', `/api/committee-photos/photo?key=${encodeURIComponent(key)}`), reply.response as never);
    assert.equal(reply.response.statusCode, 404, key);
    assert.equal(reply.headers['cache-control'], 'no-store');
  }
});

test('the photo route is wired in, public and cached for good, and uses no Supabase storage', () => {
  const vercel = JSON.parse(read('vercel.json')) as { rewrites: Array<{ source: string; destination: string }> };
  assert.ok(vercel.rewrites.some(item => item.source === '/committee-photos/:member/:file' && item.destination.startsWith('/api/committee-photos/photo?key=committee-photos/')));
  assert.ok(vercel.rewrites.some(item => item.source === '/committees' && item.destination === '/'));

  const route = read('api/committee-photos/photo.ts');
  assert.match(route, /public, max-age=31536000, immutable/);
  assert.match(route, /role !== 'devcom_head'/, 'only the DevCom Head changes photos');
  assert.match(route, /\/rest\/v1\/officers/, 'a photo kept on an officer is served too');
  assert.doesNotMatch(route, /storage\.from|SERVICE_ROLE/i);

  const page = read('src/pages/CommitteesPage.tsx');
  assert.doesNotMatch(page, /storage|getPublicUrl/i, 'photos never come from Supabase storage');
  const chart = read('src/components/about/OrgChart.tsx');
  assert.match(chart, /loading="lazy"/);
  assert.match(chart, /width=\{400\} height=\{400\}/);
  assert.match(chart, /object-top/, 'the round crop keeps the face');
});

test('a committee is shown as head, then co-heads, then members; the board as chairperson, vices, then the rest', () => {
  assert.equal(isCoHead('Co-Head'), true);
  assert.equal(isCoHead('Developers Co Head'), true);
  assert.equal(isCoHead('cohead'), true);
  assert.equal(isCoHead('Member'), false);
  assert.equal(isCoHead('Head'), false);
  const { coHeads, others } = tierCommittee([{ role: 'Member', n: 1 }, { role: 'Co-Head', n: 2 }, { role: 'Member', n: 3 }]);
  assert.deepEqual(coHeads.map(item => item.n), [2]);
  assert.deepEqual(others.map(item => item.n), [1, 3]);

  const board = ['SECRETARY', 'VICE CHAIRPERSON', 'CHAIRPERSON', 'TREASURER', 'Vice President - Internal', 'President', 'AUDITOR'].map(position => ({ position }));
  const tiers = tierExecBoard(board);
  assert.deepEqual(tiers.head.map(item => item.position), ['CHAIRPERSON', 'President']);
  assert.deepEqual(tiers.vice.map(item => item.position), ['VICE CHAIRPERSON', 'Vice President - Internal']);
  assert.deepEqual(tiers.rest.map(item => item.position), ['SECRETARY', 'TREASURER', 'AUDITOR']);
  assert.equal(tiers.head.length + tiers.vice.length + tiers.rest.length, board.length, 'nobody is left out or shown twice');
});

test('committee heads are found among the officers by name, and Welfare is led by every year representative', () => {
  const officers = [
    { name: 'JAMES ARNEL M. URBANO', position: 'CHAIRPERSON', photoUrl: '/u.webp', term: '2026-2027', organization: 'Student Council' },
    { name: 'ROHD DANNIEL OWERADA', position: '2nd Year Representative', photoUrl: '/o.webp', term: '2026-2027', organization: 'Student Council' },
    { name: 'KWIN GABRILLE M. TALATTAD', position: '4th Year Representative', photoUrl: null, term: '2026-2027', organization: 'Student Council' },
    { name: 'CRISTOF GABRIEL D. SIRINGAN', position: '3rd Year Representative', photoUrl: '/s.webp', term: '2026-2027', organization: 'Student Council' },
    { name: 'CRISTOF GABRIEL D. SIRINGAN', position: '2nd Year Representative', photoUrl: '/old.webp', term: '2025-2026', organization: 'Student Council' },
    { name: 'MONFORT S. AILES', position: 'Technical Head', photoUrl: '/m.webp', term: '2026-2027', organization: 'Student Council', committee: 'Technical Committee' },
    { name: 'AJ ALCOVENDAS', position: 'Auditor', photoUrl: '/a.webp', term: '2026-2027', organization: 'Computer Society' },
  ];
  // An executive (no committee of their own) can head a committee: the name finds the photo.
  assert.deepEqual(committeeHeads({ slug: 'external-affairs', name: 'external-affairs', head: 'James Arnel M. Urbano' }, officers), [{ name: 'James Arnel M. Urbano', photoUrl: '/u.webp' }]);
  assert.deepEqual(committeeHeads({ slug: 'technical', name: 'technical', head: 'Someone Else' }, officers), [{ name: 'Someone Else', photoUrl: null }]);
  assert.deepEqual(committeeHeads({ slug: 'finance', name: 'Finance Committee', head: null }, officers), []);
  // No head named on the committee: the officer attached to it is the head.
  assert.deepEqual(committeeHeads({ slug: 'technical', name: 'Technical Committee', head: null }, officers), [{ name: 'MONFORT S. AILES', photoUrl: '/m.webp' }]);
  assert.deepEqual(committeeHeads({ slug: 'finance', name: 'finance', head: '  ' }, officers), []);
  // The latest term only, in year order, whatever head name the committee carries.
  const welfare = committeeHeads({ slug: 'welfare', name: 'welfare', head: 'Ignored Name' }, officers);
  assert.deepEqual(welfare.map(head => head.role), ['2nd Year Representative', '3rd Year Representative', '4th Year Representative']);
  assert.deepEqual(welfare.map(head => head.photoUrl), ['/o.webp', '/s.webp', null]);
  assert.equal(welfare.some(head => head.name === 'AJ ALCOVENDAS'), false, 'another organization\'s officers are not welfare heads');
});
