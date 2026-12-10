import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import type { IncomingMessage, ServerResponse } from 'node:http';
import test from 'node:test';
import sharp from 'sharp';

import photoHandler from '../api/showcase/photo.ts';
import { MediaRequestError } from '../api/_lib/media-policy.ts';
import { createR2Store, SHOWCASE_OBJECT_KEY, type ObjectStore } from '../api/_lib/r2.ts';
import { serveShowcaseDevMedia } from '../api/_lib/showcase-dev-media.ts';
import { isActivelyBanned } from '../api/_lib/request-auth.ts';
import {
  discardShowcasePhoto,
  MAX_SHOWCASE_UPLOAD_BYTES,
  SHOWCASE_CACHE_CONTROL,
  storeShowcasePhoto,
  sweepShowcasePhotos,
  type ShowcaseMediaRegistry,
} from '../api/_lib/showcase-upload.ts';
import mediaHandler from '../api/showcase/media.ts';
import sweepHandler from '../api/showcase/sweep.ts';

const FOLDER = '33333333-3333-4333-8333-333333333333';
const MEDIA_ID = '44444444-4444-4444-8444-444444444444';

class FakeStore implements ObjectStore {
  objects = new Map<string, { body: Uint8Array; contentType: string; cacheControl: string }>();
  deleted: string[] = [];
  failPutOn?: string;
  failDeleteOn?: string;

  async put(key: string, body: Uint8Array, contentType: string, cacheControl: string) {
    if (key === this.failPutOn) throw new MediaRequestError('A photo could not be stored.', 502, 'STORAGE_UPLOAD_FAILED');
    this.objects.set(key, { body, contentType, cacheControl });
  }

  async delete(key: string) {
    if (key === this.failDeleteOn) throw new MediaRequestError('A photo could not be removed.', 502, 'STORAGE_CLEANUP_FAILED');
    this.deleted.push(key);
    this.objects.delete(key);
  }
}

function registry(overrides: Partial<ShowcaseMediaRegistry> = {}): ShowcaseMediaRegistry & { registered: unknown[] } {
  const registered: unknown[] = [];
  return {
    registered,
    async reserve() { return FOLDER; },
    async register(photo) {
      registered.push(photo);
      return MEDIA_ID;
    },
    async discard() {
      return null;
    },
    ...overrides,
  };
}

async function photo(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 255, g: 188, b: 0 } } })
    .composite([{
      input: Buffer.from(`<svg width="${width}" height="${height}"><circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) / 3}" fill="#123524"/></svg>`),
    }])
    .withMetadata({ orientation: 6 })
    .jpeg({ quality: 92 })
    .toBuffer();
}

test('a showcase photo is stored as a full and a small WebP with a one-year cache, then registered', async () => {
  const store = new FakeStore();
  const reg = registry();
  const result = await storeShowcasePhoto(await photo(1350, 1080), store, reg);

  assert.equal(result.id, MEDIA_ID);
  assert.equal(result.objectKey, `posts/${FOLDER}/main.webp`);
  assert.equal(result.thumbKey, `posts/${FOLDER}/thumb.webp`);
  assert.match(result.objectKey, SHOWCASE_OBJECT_KEY);
  assert.match(result.thumbKey, SHOWCASE_OBJECT_KEY);

  const main = store.objects.get(result.objectKey);
  const thumb = store.objects.get(result.thumbKey);
  assert.ok(main && thumb);
  for (const object of [main, thumb]) {
    assert.equal(object.contentType, 'image/webp');
    assert.equal(object.cacheControl, SHOWCASE_CACHE_CONTROL);
  }
  const mainMeta = await sharp(main.body).metadata();
  const thumbMeta = await sharp(thumb.body).metadata();
  assert.equal(mainMeta.format, 'webp');
  // EXIF orientation 6 is applied before the server accepts the portrait frame.
  assert.deepEqual([mainMeta.width, mainMeta.height], [1080, 1350]);
  assert.deepEqual([thumbMeta.width, thumbMeta.height], [384, 480]);
  assert.equal(mainMeta.exif, undefined, 'metadata is stripped');
  assert.ok(result.bytes <= 450 * 1024 && result.thumbBytes <= 120 * 1024);
  assert.deepEqual(reg.registered, [{
    objectKey: result.objectKey, thumbKey: result.thumbKey,
    width: result.width, height: result.height, bytes: result.bytes, thumbBytes: result.thumbBytes,
  }]);
});

test('the stored square and landscape photos keep the selected frame', async () => {
  for (const [width, height] of [[1080, 1080], [1600, 900]]) {
    const stored = await storeShowcasePhoto(await photo(height, width), new FakeStore(), registry());
    assert.deepEqual([stored.width, stored.height], [width, height]);
  }
});

test('an upload outside the prepared frame sizes is rejected before storage', async () => {
  const store = new FakeStore();
  const reg = registry();
  await assert.rejects(storeShowcasePhoto(await photo(320, 200), store, reg), { code: 'INVALID_SHOWCASE_FRAME' });
  assert.equal(store.objects.size, 0);
  assert.equal(reg.registered.length, 0);
});

test('stored files are removed again when registering the photo fails', async () => {
  const store = new FakeStore();
  const failing = registry({
    async register() {
      throw new MediaRequestError('You have reached today\'s photo upload limit.', 429, 'RATE_LIMITED');
    },
  });
  await assert.rejects(storeShowcasePhoto(await photo(1350, 1080), store, failing), { code: 'RATE_LIMITED' });
  assert.equal(store.objects.size, 0);
  assert.deepEqual(store.deleted.sort(), [`posts/${FOLDER}/main.webp`, `posts/${FOLDER}/thumb.webp`]);
});

test('exhausted quota rejects before decoding even invalid bytes or writing storage', async () => {
  const store = new FakeStore();
  const limited = registry({ async reserve() { throw new MediaRequestError('Quota exhausted', 429, 'RATE_LIMITED'); } });
  await assert.rejects(storeShowcasePhoto(Buffer.from('invalid image'), store, limited), { code: 'RATE_LIMITED' });
  assert.equal(store.objects.size, 0);
  assert.equal(limited.registered.length, 0);
});

test('the full version is removed again when the small version cannot be stored', async () => {
  const store = new FakeStore();
  store.failPutOn = `posts/${FOLDER}/thumb.webp`;
  await assert.rejects(storeShowcasePhoto(await photo(1350, 1080), store, registry()), { code: 'STORAGE_UPLOAD_FAILED' });
  assert.equal(store.objects.size, 0);
  assert.deepEqual(store.deleted, [`posts/${FOLDER}/main.webp`]);
});

test('oversized, empty and non-image uploads are refused before anything is stored', async () => {
  const store = new FakeStore();
  await assert.rejects(storeShowcasePhoto(Buffer.alloc(MAX_SHOWCASE_UPLOAD_BYTES + 1), store, registry()), { status: 413 });
  await assert.rejects(storeShowcasePhoto(Buffer.alloc(0), store, registry()), { code: 'EMPTY_IMAGE' });
  await assert.rejects(storeShowcasePhoto(Buffer.from('<?php echo "not an image"; ?>'), store, registry()), { code: 'INVALID_IMAGE' });
  assert.equal(store.objects.size, 0);
});

test('discarding a photo checks the id, removes the row first, then both files', async () => {
  const store = new FakeStore();
  await assert.rejects(discardShowcasePhoto('../../etc/passwd', store, registry()), { code: 'INVALID_REQUEST' });
  assert.equal(await discardShowcasePhoto(MEDIA_ID, store, registry()), false);
  assert.deepEqual(store.deleted, []);

  const owned = registry({
    async discard() {
      return { objectKey: `posts/${FOLDER}/main.webp`, thumbKey: `posts/${FOLDER}/thumb.webp` };
    },
  });
  assert.equal(await discardShowcasePhoto(MEDIA_ID, store, owned), true);
  assert.deepEqual(store.deleted.sort(), [`posts/${FOLDER}/main.webp`, `posts/${FOLDER}/thumb.webp`]);
});

test('the clean-up forgets only the photos whose files were removed', async () => {
  const store = new FakeStore();
  const candidates = Array.from({ length: 10 }, (_, index) => {
    const folder = `55555555-5555-4555-8555-${String(index).padStart(12, '0')}`;
    return { id: `id-${index}`, objectKey: `posts/${folder}/main.webp`, thumbKey: `posts/${folder}/thumb.webp` };
  });
  store.failDeleteOn = candidates[3].objectKey;
  let forgotten: string[] = [];
  const result = await sweepShowcasePhotos(store, {
    async candidates(limit) {
      assert.equal(limit, 200);
      return candidates;
    },
    async forget(ids) {
      forgotten = ids;
      return ids.length;
    },
  });
  assert.deepEqual(result, { checked: 10, removed: 9, failed: 1 });
  assert.equal(forgotten.includes('id-3'), false);
  assert.equal(forgotten.length, 9);
});

test('the R2 store signs PUT and DELETE requests and refuses keys outside the showcase folders', async () => {
  assert.throws(() => createR2Store({}), { code: 'SERVICE_UNAVAILABLE' });
  const env = {
    R2_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
    R2_ACCESS_KEY_ID: 'test-access-key',
    R2_SECRET_ACCESS_KEY: 'test-secret-key',
    R2_PRIVATE_BUCKET: 'ccis-showcase-dev',
  };
  const calls: Array<{ url: string; method: string; headers: Headers }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    calls.push({ url: request.url, method: request.method, headers: request.headers });
    return new Response(null, { status: request.method === 'PUT' ? 200 : 204 });
  }) as typeof fetch;
  try {
    const store = createR2Store(env);
    await store.put(`posts/${FOLDER}/main.webp`, new Uint8Array([1, 2, 3]), 'image/webp', SHOWCASE_CACHE_CONTROL);
    await store.delete(`posts/${FOLDER}/main.webp`);
    await assert.rejects(store.put('../secrets.txt', new Uint8Array([1]), 'text/plain', 'no-store'), { code: 'INVALID_REQUEST' });
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/ccis-showcase-dev/posts/${FOLDER}/main.webp`);
  assert.equal(calls[0].method, 'PUT');
  assert.match(calls[0].headers.get('authorization') ?? '', /^AWS4-HMAC-SHA256 Credential=test-access-key\//);
  assert.equal(calls[0].headers.get('cache-control'), SHOWCASE_CACHE_CONTROL);
  assert.equal(calls[1].method, 'DELETE');
});

test('a ban counts while it is open-ended or not yet over', () => {
  assert.equal(isActivelyBanned({ banned: true, banned_until: null }), true);
  assert.equal(isActivelyBanned({ banned: true, banned_until: new Date(Date.now() + 60_000).toISOString() }), true);
  assert.equal(isActivelyBanned({ banned: true, banned_until: new Date(Date.now() - 60_000).toISOString() }), false);
  assert.equal(isActivelyBanned({ banned: false, banned_until: null }), false);
});

function fakeResponse(): ServerResponse & { status?: number; payload?: string } {
  const response = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    setHeader(name: string, value: string) { this.headers[name.toLowerCase()] = value; },
    end(payload: string) { response.status = response.statusCode; response.payload = payload; },
  } as unknown as ServerResponse & { status?: number; payload?: string; headers: Record<string, string> };
  return response;
}

test('the showcase endpoints answer 404 while the showcase is switched off', async () => {
  const previous = process.env.SHOWCASE_ENABLED;
  delete process.env.SHOWCASE_ENABLED;
  try {
    for (const handler of [mediaHandler, sweepHandler]) {
      const response = fakeResponse();
      await handler({ method: 'POST', headers: {} } as never, response);
      assert.equal(response.status, 404);
    }
  } finally {
    if (previous !== undefined) process.env.SHOWCASE_ENABLED = previous;
  }
});

test('the clean-up endpoint refuses callers without the cron secret', async () => {
  const previous = { enabled: process.env.SHOWCASE_ENABLED, secret: process.env.CRON_SECRET };
  process.env.SHOWCASE_ENABLED = 'true';
  process.env.CRON_SECRET = 'a-long-enough-test-cron-secret';
  try {
    for (const authorization of [undefined, 'Bearer wrong-secret', 'Bearer a-long-enough-test-cron-secreT']) {
      const response = fakeResponse();
      await sweepHandler({ method: 'GET', headers: authorization ? { authorization } : {} } as never, response);
      assert.equal(response.status, 401);
    }
  } finally {
    if (previous.enabled === undefined) delete process.env.SHOWCASE_ENABLED; else process.env.SHOWCASE_ENABLED = previous.enabled;
    if (previous.secret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = previous.secret;
  }
});

test('the local photo route serves only showcase keys, and only while the showcase is on', async () => {
  const env = {
    SUPABASE_URL: 'https://database.example', SUPABASE_PUBLISHABLE_KEY: 'test-public',
    SHOWCASE_ENABLED: 'true',
    R2_ACCOUNT_ID: 'a'.repeat(32),
    R2_ACCESS_KEY_ID: 'test-id',
    R2_SECRET_ACCESS_KEY: 'test-secret',
    R2_PRIVATE_BUCKET: 'showcase-test',
  };
  const key = 'posts/0b7c1d2e-3f40-4a5b-8c6d-7e8f90a1b2c3/thumb.webp';
  const ask = async (
    path: string,
    settings: NodeJS.ProcessEnv = env,
    authorization?: string,
    localReadBucket?: string,
  ) => {
    const headers: Record<string, string> = {};
    const response = {
      statusCode: 200,
      setHeader(name: string, value: string) { headers[name] = value; },
      end() {},
    };
    await serveShowcaseDevMedia(path, response as unknown as ServerResponse, settings, authorization, localReadBucket);
    return { status: response.statusCode, headers };
  };

  const requested: string[] = [];
  const realFetch = globalThis.fetch;
  let published = true;
  globalThis.fetch = (async (input: Request | URL, init?: RequestInit) => {
    if (input instanceof URL && input.pathname === '/rest/v1/showcase_media') {
      const allowed = published || new Headers(init?.headers).get('authorization') === 'Bearer fixture-owner';
      return Response.json(allowed ? [{ id: MEDIA_ID }] : []);
    }
    assert.notEqual((input as Request).headers.get('authorization'), 'Bearer fixture-owner');
    requested.push((input as Request).url);
    return new Response('photo', { status: 200 });
  }) as typeof fetch;
  try {
    const found = await ask(key);
    assert.equal(found.status, 200);
    assert.equal(found.headers['Content-Type'], 'image/webp');
    assert.equal((await ask('../secrets.txt')).status, 404);
    assert.equal((await ask('posts/x/main.webp')).status, 404);
    assert.equal((await ask(key, { ...env, SHOWCASE_ENABLED: 'false' })).status, 404);
    assert.equal(requested.length, 1, 'refused requests never reach storage');
    assert.ok(requested[0].endsWith(`/showcase-test/${key}`));
    published = false;
    assert.equal((await ask(key)).status, 404);
    assert.equal(requested.length, 1);
    assert.equal((await ask(key, env, 'Bearer fixture-other')).status, 404);
    assert.equal((await ask(key, env, 'Bearer fixture-owner')).status, 200);
    assert.equal(found.headers['Cache-Control'], 'private, no-store');
    assert.equal(found.headers['Vercel-CDN-Cache-Control'], 'no-store');

    const oldSettings = { ...env, R2_PRIVATE_BUCKET: undefined, R2_BUCKET: 'showcase-legacy' };
    const readsBefore = requested.length;
    assert.equal((await ask(key, oldSettings, undefined, oldSettings.R2_BUCKET)).status, 404);
    assert.equal(requested.length, readsBefore, 'unpublished photos require authorization even on the legacy bucket');

    published = true;
    assert.equal((await ask(key, oldSettings)).status, 503);
    assert.equal((await ask(key, oldSettings, undefined, oldSettings.R2_BUCKET)).status, 200);
    assert.ok(requested.at(-1)?.endsWith(`/showcase-legacy/${key}`));

    assert.equal((await ask(key, env, undefined, oldSettings.R2_BUCKET)).status, 200);
    assert.ok(requested.at(-1)?.endsWith(`/showcase-test/${key}`));
    assert.throws(() => createR2Store(oldSettings), { code: 'SERVICE_UNAVAILABLE' });
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('the production photo route reads the key from the rewrite and refuses other methods', async () => {
  const key = 'posts/0b7c1d2e-3f40-4a5b-8c6d-7e8f90a1b2c3/main.webp';
  const saved = { ...process.env };
  const requested: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: Request | URL) => {
    if (input instanceof URL && input.pathname === '/rest/v1/showcase_media') {
      return Response.json([{ id: MEDIA_ID }]);
    }
    requested.push((input as Request).url);
    return new Response('photo', { status: 200 });
  }) as typeof fetch;
  const call = async (method: string, url: string) => {
    const headers: Record<string, string> = {};
    const response = { statusCode: 200, setHeader(name: string, value: string) { headers[name] = value; }, end() {} };
    await photoHandler({ method, url, headers: {} } as IncomingMessage, response as unknown as ServerResponse);
    return { status: response.statusCode, headers };
  };
  try {
    Object.assign(process.env, {
      SUPABASE_URL: 'https://database.example', SUPABASE_PUBLISHABLE_KEY: 'test-public',
      SHOWCASE_ENABLED: 'true', R2_ACCOUNT_ID: 'a'.repeat(32), R2_ACCESS_KEY_ID: 'test-id',
      R2_SECRET_ACCESS_KEY: 'test-secret', R2_PRIVATE_BUCKET: 'showcase-test',
    });
    const ok = await call('GET', `/api/showcase/photo?key=${encodeURIComponent(key)}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers['Content-Type'], 'image/webp');
    assert.equal((await call('POST', `/api/showcase/photo?key=${encodeURIComponent(key)}`)).status, 405);
    assert.equal((await call('GET', '/api/showcase/photo?key=..%2F.env')).status, 404);
    assert.equal((await call('GET', '/api/showcase/photo')).status, 404);
    process.env.SHOWCASE_ENABLED = 'false';
    assert.equal((await call('GET', `/api/showcase/photo?key=${encodeURIComponent(key)}`)).status, 404);
    assert.equal(requested.length, 1, 'only the valid request reached storage');
  } finally {
    globalThis.fetch = realFetch;
    for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
    Object.assign(process.env, saved);
  }
});
