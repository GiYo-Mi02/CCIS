import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildStudentClass,
  buildStudentObject,
  classId,
  createSaveUrl,
  createWalletClient,
  GOOGLE_TOKEN_URL,
  objectId,
  resolveWalletConfig,
  signRs256Jwt,
  WALLET_API_BASE,
  WALLET_LOGO_PATH,
  WALLET_SAVE_URL,
  WalletError,
  type FetchLike,
  type WalletConfig,
  type WalletProfile,
} from '../supabase/functions/_shared/google-wallet.ts';
import { parseAttendancePass } from '../src/lib/attendancePass';
import { GOOGLE_WALLET_BUTTON, isAppleMobile, isGoogleWalletSaveUrl } from '../src/lib/googleWallet';

const ISSUER = '3388000000012345678';
const PROFILE_ID = '12345678-1234-4321-8765-0123456789AB';
const ORIGIN = 'https://ccis.example';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const reader = (values: Record<string, string | undefined>) => (name: string) => values[name];

function toPem(der: ArrayBuffer, label: string): string {
  const base64 = Buffer.from(der).toString('base64').match(/.{1,64}/g)!.join('\n');
  return `-----BEGIN ${label}-----\n${base64}\n-----END ${label}-----\n`;
}

const keys = crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true,
  ['sign', 'verify'],
);

async function testConfig(): Promise<WalletConfig> {
  const { privateKey } = await keys;
  return {
    issuerId: ISSUER,
    serviceEmail: 'wallet@ccis-test.iam.gserviceaccount.com',
    privateKey: toPem(await crypto.subtle.exportKey('pkcs8', privateKey), 'PRIVATE KEY'),
    origin: ORIGIN,
  };
}

function decodeSegment(segment: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as Record<string, unknown>;
}

async function verifies(jwt: string): Promise<boolean> {
  const [header, payload, signature] = jwt.split('.');
  return crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    (await keys).publicKey,
    Buffer.from(signature, 'base64url'),
    new TextEncoder().encode(`${header}.${payload}`),
  );
}

const profile: WalletProfile = {
  id: PROFILE_ID,
  full_name: '  Juan Dela Cruz ',
  student_number: 'K12345678',
  program: 'BSCS',
  year_level: 2,
  section: 'II-ACSAD',
  attendance_qr_code: 'CCIS-PASS-87654321-4321-1234-5678-ba9876543210',
};

test('wallet config reports each missing or malformed secret by name only', () => {
  const result = resolveWalletConfig(reader({
    GOOGLE_WALLET_ISSUER_ID: 'not-a-number',
    GOOGLE_WALLET_SERVICE_ACCOUNT_JSON: '{"client_email":"x@y.z"}',
    APP_ORIGIN: 'http://ccis.example',
  }));
  assert.deepEqual(result, { ok: false, missing: ['GOOGLE_WALLET_ISSUER_ID', 'GOOGLE_WALLET_SERVICE_ACCOUNT_JSON', 'APP_ORIGIN'] });
  assert.deepEqual(resolveWalletConfig(reader({})), { ok: false, missing: ['GOOGLE_WALLET_ISSUER_ID', 'GOOGLE_WALLET_SERVICE_ACCOUNT_JSON', 'APP_ORIGIN'] });
});

test('wallet config reads a pasted service-account key file and normalizes the origin', async () => {
  const { privateKey } = await testConfig();
  const keyFile = JSON.stringify({ type: 'service_account', client_email: 'wallet@p.iam.gserviceaccount.com', private_key: privateKey });
  const result = resolveWalletConfig(reader({
    GOOGLE_WALLET_ISSUER_ID: ` ${ISSUER} `,
    GOOGLE_WALLET_SERVICE_ACCOUNT_JSON: keyFile,
    APP_ORIGIN: 'https://ccis.example/account',
  }));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.config.issuerId, ISSUER);
  assert.equal(result.config.origin, ORIGIN);
  assert.equal(result.config.privateKey, privateKey);

  // A key whose newlines arrived still escaped is repaired.
  const escaped = resolveWalletConfig(reader({
    GOOGLE_WALLET_ISSUER_ID: ISSUER,
    GOOGLE_WALLET_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: 'a@b.c', private_key: privateKey.replace(/\n/g, '\\n') }),
    APP_ORIGIN: 'http://localhost:5173',
  }));
  assert.equal(escaped.ok && escaped.config.privateKey, privateKey);
});

test('pass ids use only the characters Google allows, and refuse a non-uuid profile', () => {
  const allowed = /^[A-Za-z0-9._-]+$/;
  assert.match(classId(ISSUER), allowed);
  assert.equal(objectId(ISSUER, PROFILE_ID), `${ISSUER}.student_${PROFILE_ID.toLowerCase()}`);
  assert.match(objectId(ISSUER, PROFILE_ID), allowed);
  assert.throws(() => objectId(ISSUER, '../other'), /INVALID_PROFILE_ID/);
  assert.equal(buildStudentClass(ISSUER).id, classId(ISSUER));
});

test('the pass carries the attendance QR the Ticket Scanner accepts, and no email or photo', () => {
  const pass = buildStudentObject(ISSUER, profile, ORIGIN);
  assert.equal(pass.classId, classId(ISSUER));
  assert.equal(pass.state, 'ACTIVE');
  assert.equal(pass.header.defaultValue.value, 'Juan Dela Cruz');
  assert.equal(pass.logo.sourceUri.uri, `${ORIGIN}${WALLET_LOGO_PATH}`);
  assert.deepEqual(pass.barcode, { type: 'QR_CODE', value: profile.attendance_qr_code, alternateText: 'K12345678' });
  assert.deepEqual(parseAttendancePass(pass.barcode.value), { kind: 'audience', token: profile.attendance_qr_code });
  assert.deepEqual(pass.textModulesData.map(module => [module.id, module.body]), [
    ['student_number', 'K12345678'],
    ['program', 'BSCS'],
    ['class', 'Year 2 · II-ACSAD'],
  ]);
  const serialized = JSON.stringify(pass);
  assert.doesNotMatch(serialized, /email|avatar|heroImage|@/i);

  const sparse = buildStudentObject(ISSUER, { ...profile, full_name: null, student_number: null, program: null, year_level: null, section: null }, ORIGIN);
  assert.equal(sparse.header.defaultValue.value, 'CCIS Student');
  assert.equal('alternateText' in sparse.barcode, false);
  assert.ok(sparse.textModulesData.every(module => module.body === '—'));
});

test('the logo the pass points to exists and stays within the media budget', () => {
  const logo = readFileSync(new URL(`../public${WALLET_LOGO_PATH}`, import.meta.url));
  assert.ok(logo.byteLength < 100 * 1024);
  // PNG signature, then a 660 x 660 IHDR.
  assert.equal(logo.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(logo.readUInt32BE(16), 660);
  assert.equal(logo.readUInt32BE(20), 660);
});

test('JWTs are RS256 and verify with the matching public key', async () => {
  const config = await testConfig();
  const jwt = await signRs256Jwt({ hello: 'wallet' }, config.privateKey);
  assert.deepEqual(decodeSegment(jwt.split('.')[0]), { alg: 'RS256', typ: 'JWT' });
  assert.equal(await verifies(jwt), true);
  assert.equal(await verifies(jwt.replace(/\.[^.]+\./, `.${Buffer.from('{"hello":"tampered"}').toString('base64url')}.`)), false);
});

test('the save link only names the object and is limited to the site origin', async () => {
  const config = await testConfig();
  const url = await createSaveUrl(config, objectId(ISSUER, PROFILE_ID), 1_700_000_000_000);
  assert.ok(url.startsWith(WALLET_SAVE_URL));
  assert.equal(isGoogleWalletSaveUrl(url), true);
  const jwt = url.slice(WALLET_SAVE_URL.length);
  assert.equal(await verifies(jwt), true);
  assert.deepEqual(decodeSegment(jwt.split('.')[1]), {
    iss: config.serviceEmail,
    aud: 'google',
    typ: 'savetowallet',
    iat: 1_700_000_000,
    origins: [ORIGIN],
    payload: { genericObjects: [{ id: objectId(ISSUER, PROFILE_ID) }] },
  });
  // Short enough for every browser's address bar.
  assert.ok(url.length < 2000);
});

interface Call { url: string; method: string; body?: string; auth?: string }

function fakeGoogle(answers: Array<(call: Call) => Response>) {
  const calls: Call[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const call = { url, method: init?.method ?? 'GET', body: init?.body as string | undefined, auth: headers.Authorization };
    calls.push(call);
    const answer = answers.shift();
    assert.ok(answer, `unexpected call ${call.method} ${url}`);
    return answer(call);
  };
  return { calls, fetchImpl };
}

const tokenAnswer = () => Response.json({ access_token: 'token-1', expires_in: 3600 });
const status = (code: number) => () => new Response(code === 204 ? null : '{}', { status: code });

test('first save: gets a token, creates the class and the object; later calls reuse both', async () => {
  const config = await testConfig();
  const google = fakeGoogle([tokenAnswer, status(404), status(200), status(404), status(200), status(200)]);
  const client = createWalletClient(config, google.fetchImpl, () => 1_700_000_000_000);
  const pass = buildStudentObject(ISSUER, profile, ORIGIN);

  await client.ensureClass();
  assert.equal(await client.upsertObject(pass, true), 'created');
  await client.ensureClass();
  assert.equal(await client.upsertObject(pass, true), 'updated');

  assert.deepEqual(google.calls.map(call => `${call.method} ${call.url.replace(WALLET_API_BASE, '')}`), [
    `POST ${GOOGLE_TOKEN_URL}`,
    `GET /genericClass/${classId(ISSUER)}`,
    'POST /genericClass',
    `PUT /genericObject/${pass.id}`,
    'POST /genericObject',
    `PUT /genericObject/${pass.id}`,
  ]);
  const tokenRequest = new URLSearchParams(google.calls[0].body);
  assert.equal(tokenRequest.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
  const assertion = decodeSegment(tokenRequest.get('assertion')!.split('.')[1]);
  assert.equal(assertion.scope, 'https://www.googleapis.com/auth/wallet_object.issuer');
  assert.equal(assertion.aud, GOOGLE_TOKEN_URL);
  assert.ok(google.calls.slice(1).every(call => call.auth === 'Bearer token-1'));
  assert.equal(JSON.parse(google.calls[4].body!).barcode.value, profile.attendance_qr_code);
});

test('sync never creates a pass the student did not save', async () => {
  const config = await testConfig();
  const google = fakeGoogle([tokenAnswer, status(404)]);
  const client = createWalletClient(config, google.fetchImpl);
  assert.equal(await client.upsertObject(buildStudentObject(ISSUER, profile, ORIGIN), false), 'missing');
  assert.equal(google.calls.length, 2);
});

test('Google failures surface as safe codes, and an expired token is replaced', async () => {
  const config = await testConfig();
  const denied = fakeGoogle([status(401)]);
  await assert.rejects(createWalletClient(config, denied.fetchImpl).ensureClass(), (error: unknown) =>
    error instanceof WalletError && error.code === 'GOOGLE_AUTH_FAILED' && error.status === 401);

  const broken = fakeGoogle([tokenAnswer, status(500)]);
  await assert.rejects(createWalletClient(config, broken.fetchImpl).upsertObject(buildStudentObject(ISSUER, profile, ORIGIN), true), (error: unknown) =>
    error instanceof WalletError && error.code === 'GOOGLE_OBJECT_FAILED' && error.status === 500);

  let now = 1_700_000_000_000;
  const expiring = fakeGoogle([tokenAnswer, status(200), tokenAnswer, status(200)]);
  const client = createWalletClient(config, expiring.fetchImpl, () => now);
  const pass = buildStudentObject(ISSUER, profile, ORIGIN);
  await client.upsertObject(pass, true);
  now += 3_600_000;
  await client.upsertObject(pass, true);
  assert.equal(expiring.calls.filter(call => call.url === GOOGLE_TOKEN_URL).length, 2);
});

test('the button is not offered on iPhone or iPad and only opens Google save links', () => {
  assert.equal(isAppleMobile('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5), true);
  assert.equal(isAppleMobile('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), true);
  assert.equal(isAppleMobile('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), false);
  assert.equal(isAppleMobile('Mozilla/5.0 (Linux; Android 15; Pixel 9)', 5), false);
  assert.equal(isGoogleWalletSaveUrl('https://pay.google.com/gp/v/save/abc.def.ghi'), true);
  assert.equal(isGoogleWalletSaveUrl('https://evil.example/?https://pay.google.com/gp/v/save/x'), false);
  assert.equal(isGoogleWalletSaveUrl(WALLET_SAVE_URL), false);
  assert.equal(isGoogleWalletSaveUrl(undefined), false);
  const artwork = readFileSync(new URL(`../public${GOOGLE_WALLET_BUTTON.src}`, import.meta.url), 'utf8');
  assert.match(artwork, new RegExp(`viewBox="0 0 ${GOOGLE_WALLET_BUTTON.width} ${GOOGLE_WALLET_BUTTON.height}"`));
  assert.doesNotMatch(artwork, /<script|javascript:|on\w+=/i);
});

test('the Edge Function only ever acts for the signed-in, approved caller', () => {
  const source = read('../supabase/functions/google-wallet-pass/index.ts');
  assert.match(source, /callerClient\.auth\.getUser\(\)/);
  assert.match(source, /\.eq\("id", userId\)/);
  assert.match(source, /profile\.status !== "approved" \|\| banned/);
  assert.match(source, /p_operation: "google_wallet"/);
  assert.match(source, /MAX_BODY_BYTES = 2_048/);
  assert.match(source, /upsertObject\(object, action === "save"\)/);
  // The request names no profile: nothing from the body selects whose pass is written.
  assert.doesNotMatch(source, /body\.(profileId|userId|id)\b/);
  assert.doesNotMatch(source, /console\.(log|error)\([^)]*(saveUrl|privateKey|attendance_qr_code|full_name)/);

  assert.match(read('../supabase/config.toml'), /\[functions\.google-wallet-pass\]\s*\nverify_jwt = true/);
  assert.match(JSON.parse(read('../package.json')).scripts['lint:edge'], /supabase\/functions\/google-wallet-pass\/index\.ts/);
});

test('the account pass offers the button only behind its flag and refreshes Wallet after a QR change', () => {
  const passes = read('../src/components/account/AccountPasses.tsx');
  assert.match(passes, /<GoogleWalletButton \/>/);
  assert.match(passes, /if \(GOOGLE_WALLET_ENABLED\) syncGoogleWalletPass\(\);/);
  const button = read('../src/components/account/GoogleWalletButton.tsx');
  assert.match(button, /GOOGLE_WALLET_ENABLED && !isAppleMobile/);
  assert.match(button, /aria-label=/);
  assert.match(read('../src/lib/features.ts'), /VITE_GOOGLE_WALLET_ENABLED === 'true'/);
});
