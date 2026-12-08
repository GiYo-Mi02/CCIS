import assert from 'node:assert/strict';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import activity from '../api/activity';
import { createDevActivity } from '../api/_lib/dev-activity';

const AUTH_ID = '12345678-1234-4234-8234-123456789012';

async function serve(handler: RequestListener) {
  const server = createServer(handler);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    url: 'http://127.0.0.1:' + (server.address() as AddressInfo).port,
    close: () => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}

test('activity uses a signed browser cookie, verified account, and same-origin requests', async () => {
  const records: Array<{ p_browser_id: string; p_account_id: string | null; p_new_ip_key: string | null }> = [];
  const head = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: AUTH_ID, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  const signature = Buffer.from('fixture-signature').toString('base64url');
  const token = [head, payload, signature].join('.');
  let rateLimited = false;
  const backend = await serve(async (request, response) => {
    response.setHeader('Content-Type', 'application/json');
    if (request.url === '/auth/v1/user' && request.headers.authorization === 'Bearer ' + token) {
      response.end(JSON.stringify({ id: AUTH_ID }));
    } else if (request.url === '/rest/v1/rpc/record_site_activity') {
      const body: Buffer[] = [];
      for await (const chunk of request) body.push(chunk);
      records.push(JSON.parse(Buffer.concat(body).toString()));
      response.end(JSON.stringify(rateLimited ? 40 : 0));
    } else {
      response.statusCode = 401;
      response.end(JSON.stringify({ message: 'Unauthorized' }));
    }
  });
  const site = await serve(activity);
  const values = {
    CCIS_ACTIVITY_COOKIE_SECRET: 'a fixture-only secret long enough for validation',
    SUPABASE_URL: backend.url,
    SUPABASE_SECRET_KEY: 'fixture-server-token',
    SUPABASE_PUBLISHABLE_KEY: 'fixture-client-token',
    VERCEL: '0',
  };
  const previous = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  Object.assign(process.env, values);

  function heartbeat(headers: Record<string, string> = {}) {
    return fetch(site.url + '/api/activity', { method: 'POST', headers: { Origin: site.url, ...headers } });
  }

  try {
    assert.equal((await heartbeat({ Origin: 'https://different.example' })).status, 403);
    assert.equal((await heartbeat({ Authorization: 'Bearer a-malformed-authorization' })).status, 401);
    assert.equal(records.length, 0);

    const guest = await heartbeat();
    assert.equal(guest.status, 204);
    const setCookie = guest.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /HttpOnly; SameSite=Strict/);
    const cookie = setCookie.split(';')[0];
    assert.equal(records[0].p_account_id, null);
    assert.match(records[0].p_new_ip_key ?? '', /^[a-f0-9]{64}$/);

    assert.equal((await heartbeat({ Cookie: cookie, Authorization: 'Bearer ' + token })).status, 204);
    assert.equal(records[1].p_browser_id, records[0].p_browser_id);
    assert.equal(records[1].p_account_id, AUTH_ID);
    assert.equal(records[1].p_new_ip_key, null);

    const invalidCookie = cookie.slice(0, -1) + (cookie.endsWith('a') ? 'b' : 'a');
    assert.equal((await heartbeat({ Cookie: invalidCookie })).status, 204);
    assert.notEqual(records[2].p_browser_id, records[0].p_browser_id);

    rateLimited = true;
    const limited = await heartbeat();
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get('retry-after'), '40');
    assert.equal(limited.headers.get('set-cookie'), null);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await Promise.all([site.close(), backend.close()]);
  }
});

test('the Showcase preview counts real local heartbeats without the activity migration', async () => {
  let now = Date.now();
  const dev = createDevActivity(() => now);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: AUTH_ID, exp: Math.floor(now / 1000) + 3600 })).toString('base64url');
  const token = `${header}.${payload}.${Buffer.from('local-test-signature').toString('base64url')}`;
  const backend = await serve((request, response) => {
    const admin = request.headers.authorization === `Bearer ${token}`;
    response.setHeader('content-type', 'application/json');
    if (request.url === '/auth/v1/user' && admin) response.end(JSON.stringify({ id: AUTH_ID }));
    else if (request.url === '/rest/v1/rpc/get_user_role') response.end(JSON.stringify(admin ? 'devcom_head' : 'student'));
    else {
      response.statusCode = 404;
      response.end(JSON.stringify({ code: 'PGRST202' }));
    }
  });
  const site = await serve((request, response) => {
    void (request.url?.endsWith('/admin') ? dev.summary(request, response) : dev.heartbeat(request, response));
  });
  const values = { SUPABASE_URL: backend.url, SUPABASE_PUBLISHABLE_KEY: 'preview-fixture-key', VERCEL: '0' };
  const previous = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
  Object.assign(process.env, values);

  function request(path: string, headers: Record<string, string> = {}) {
    return fetch(site.url + '/api/activity' + path, { method: 'POST', headers: { Origin: site.url, ...headers } });
  }

  try {
    const auth = { Authorization: 'Bearer ' + token };
    assert.equal((await request('/admin')).status, 401);
    assert.equal((await request('/admin', { Authorization: 'Bearer non-admin-fixture-token' })).status, 403);
    const guest = await request('');
    const cookie = guest.headers.get('set-cookie')?.split(';')[0] ?? '';
    assert.equal(guest.status, 204);
    assert.deepEqual(await (await request('/admin', auth)).json(), { active: 1 });

    assert.equal((await request('', { ...auth, Cookie: cookie })).status, 204);
    assert.equal((await request('', auth)).status, 204);
    assert.deepEqual(await (await request('/admin', auth)).json(), { active: 1 });

    assert.equal((await request('')).status, 204);
    assert.deepEqual(await (await request('/admin', auth)).json(), { active: 2 });
    now += 120_001;
    assert.deepEqual(await (await request('/admin', auth)).json(), { active: 0 });
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await Promise.all([site.close(), backend.close()]);
  }
});
