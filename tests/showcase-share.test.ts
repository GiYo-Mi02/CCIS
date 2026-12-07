import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import test from 'node:test';
import handler from '../api/showcase/page';
import {
  buildFallbackSharePage,
  buildShowcaseSharePage,
  clipText,
  escapeHtml,
  loadSharePagePost,
  type SharePagePost,
} from '../api/_lib/showcase-share-page';
import { formatCount, isShowcasePostId, shareLinks, showcasePostPath, showcasePostUrl } from '../src/lib/showcase/share';

const ID = '3f1c2b4a-5d6e-4f70-8a9b-0c1d2e3f4a5b';
const KEY = `posts/${'1a2b3c4d-1111-4222-8333-444455556666'}/main.webp`;
const INDEX = '<!doctype html><html><head><meta charset="UTF-8" /><title>CCIS Centralized Website</title></head><body><div id="root"></div></body></html>';

const post = (overrides: Partial<SharePagePost> = {}): SharePagePost => ({
  id: ID,
  title: 'Tala: a sign language tutor',
  excerpt: 'Checks hand shapes in real time.',
  authorName: 'Andrea Villanueva',
  photoKey: KEY,
  ...overrides,
});

test('share links are plain addresses with the post link encoded', () => {
  const url = showcasePostUrl('https://ccis.example/', ID);
  assert.equal(url, `https://ccis.example/showcase/${ID}`);
  assert.equal(showcasePostPath(ID), `/showcase/${ID}`);
  const links = shareLinks(url, 'A & B');
  assert.equal(links.facebook, `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`);
  assert.equal(links.linkedin, `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`);
  assert.ok(links.x.startsWith(`https://x.com/intent/post?url=${encodeURIComponent(url)}&text=`));
  assert.ok(links.x.includes(encodeURIComponent('A & B')));
});

test('post ids and like counts', () => {
  assert.ok(isShowcasePostId(ID));
  assert.ok(!isShowcasePostId('../etc/passwd'));
  assert.ok(!isShowcasePostId(null));
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(999), '999');
  assert.equal(formatCount(1000), '1k');
  assert.equal(formatCount(1250), '1.2k');
  assert.equal(formatCount(15400), '15k');
  assert.equal(formatCount(-3), '0');
  assert.equal(formatCount(Number.NaN), '0');
});

test('the preview page carries the post, escaped, in place of the general title', () => {
  const html = buildShowcaseSharePage(INDEX, post({ title: 'Robots <script>alert(1)</script> & "AI"' }), {
    origin: 'https://ccis.example',
    mediaBase: 'https://media.ccis.example',
  });
  assert.equal((html.match(/<title>/g) ?? []).length, 1);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('Robots &lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;AI&quot;'));
  assert.ok(html.includes(`<meta property="og:url" content="https://ccis.example/showcase/${ID}" />`));
  assert.ok(html.includes(`<meta property="og:image" content="https://media.ccis.example/${KEY}" />`));
  assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image" />'));
  assert.ok(html.includes('Andrea Villanueva: Checks hand shapes in real time.'));
  assert.ok(html.includes('<div id="root"></div>'));
});

test('without a photo or a usable photo address the site logo is used', () => {
  const noPhoto = buildShowcaseSharePage(INDEX, post({ photoKey: null }), { origin: 'https://ccis.example', mediaBase: 'https://media.ccis.example' });
  assert.ok(noPhoto.includes('<meta property="og:image" content="https://ccis.example/images/CCIS-Logo.png" />'));
  assert.ok(noPhoto.includes('<meta name="twitter:card" content="summary" />'));
  const badKey = buildShowcaseSharePage(INDEX, post({ photoKey: 'javascript:alert(1)' }), { origin: 'https://ccis.example', mediaBase: 'https://media.ccis.example' });
  assert.ok(badKey.includes('CCIS-Logo.png') && !badKey.includes('javascript:'));
  const httpBase = buildShowcaseSharePage(INDEX, post(), { origin: 'https://ccis.example', mediaBase: 'http://media.example' });
  assert.ok(httpBase.includes('CCIS-Logo.png'));
});

test('a missing post or a bad id leaves the page as it is', () => {
  assert.equal(buildShowcaseSharePage(INDEX, null, { origin: 'https://ccis.example', mediaBase: undefined }), INDEX);
  assert.equal(buildShowcaseSharePage(INDEX, post({ id: 'not-a-uuid' }), { origin: 'https://ccis.example', mediaBase: undefined }), INDEX);
  const fallback = buildFallbackSharePage(post(), { origin: 'https://ccis.example', mediaBase: undefined });
  assert.ok(fallback.includes('og:title') && fallback.includes('href="https://ccis.example/"'));
});

test('text helpers', () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  assert.equal(clipText('  one\n two   three ', 50), 'one two three');
  assert.equal(clipText('abcdefghij', 6), 'abcde…');
});

test('the post is read with the publishable key, approved only, and failures give null', async () => {
  const calls: string[] = [];
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push(String(input));
    assert.equal((init?.headers as Record<string, string>).apikey, 'sb_publishable_test');
    return new Response(JSON.stringify([{
      id: ID,
      title: 'Lab booking',
      body: 'x'.repeat(400),
      author_name: 'Bea Ramos',
      showcase_media: [{ object_key: 'posts/b/main.webp', position: 1 }, { object_key: KEY, position: 0 }],
    }]), { status: 200 });
  }) as typeof fetch;
  const env = { VITE_SUPABASE_URL: 'https://dev.supabase.example/', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' } as NodeJS.ProcessEnv;
  const loaded = await loadSharePagePost(ID, env, fakeFetch);
  assert.equal(loaded?.photoKey, KEY);
  assert.equal(loaded?.excerpt.length, 200);
  assert.ok(calls[0].startsWith('https://dev.supabase.example/rest/v1/showcase_posts?'));
  assert.ok(calls[0].includes('status=eq.approved') && calls[0].includes(`id=eq.${ID}`));

  const failing = (async () => { throw new Error('offline'); }) as typeof fetch;
  assert.equal(await loadSharePagePost(ID, env, failing), null);
  const empty = (async () => new Response('[]', { status: 200 })) as typeof fetch;
  assert.equal(await loadSharePagePost(ID, env, empty), null);
  assert.equal(await loadSharePagePost('bad', env, fakeFetch), null);
  assert.equal(await loadSharePagePost(ID, {} as NodeJS.ProcessEnv, fakeFetch), null);
});

function fakeResponse() {
  const result = { status: 0, headers: {} as Record<string, string>, body: '' };
  const response = {
    set statusCode(value: number) { result.status = value; },
    setHeader(name: string, value: string) { result.headers[name.toLowerCase()] = value; },
    end(body?: string) { result.body = body ?? ''; },
  } as unknown as ServerResponse;
  return { response, result };
}

test('the preview page endpoint is off unless the showcase is enabled, and checks the id', async () => {
  const saved = { enabled: process.env.SHOWCASE_ENABLED, site: process.env.SHOWCASE_SITE_URL };
  try {
    delete process.env.SHOWCASE_ENABLED;
    let call = fakeResponse();
    await handler({ method: 'GET', url: `/api/showcase/page?id=${ID}` } as IncomingMessage, call.response);
    assert.equal(call.result.status, 404);

    process.env.SHOWCASE_ENABLED = 'true';
    process.env.SHOWCASE_SITE_URL = 'https://ccis.example';
    call = fakeResponse();
    await handler({ method: 'GET', url: '/api/showcase/page?id=../../secret' } as IncomingMessage, call.response);
    assert.equal(call.result.status, 404);

    call = fakeResponse();
    await handler({ method: 'POST', url: `/api/showcase/page?id=${ID}` } as IncomingMessage, call.response);
    assert.equal(call.result.status, 405);

    process.env.SHOWCASE_SITE_URL = 'http://not-https.example';
    call = fakeResponse();
    await handler({ method: 'GET', url: `/api/showcase/page?id=${ID}` } as IncomingMessage, call.response);
    assert.equal(call.result.status, 404);
  } finally {
    if (saved.enabled === undefined) delete process.env.SHOWCASE_ENABLED; else process.env.SHOWCASE_ENABLED = saved.enabled;
    if (saved.site === undefined) delete process.env.SHOWCASE_SITE_URL; else process.env.SHOWCASE_SITE_URL = saved.site;
  }
});
