/**
 * Google Wallet helpers for the CCIS Student ID pass.
 *
 * Pure TypeScript on Web Crypto and fetch only (no Deno globals, no dependencies), so the
 * google-wallet-pass Edge Function and the Node test runner share the same code.
 *
 * Flow: the Edge Function writes the student's pass object through the Wallet REST API, then
 * signs a short "save" JWT that only names the object id. The browser opens
 * https://pay.google.com/gp/v/save/<jwt> and the student taps Save.
 */

export const WALLET_SCOPE = 'https://www.googleapis.com/auth/wallet_object.issuer';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const WALLET_API_BASE = 'https://walletobjects.googleapis.com/walletobjects/v1';
export const WALLET_SAVE_URL = 'https://pay.google.com/gp/v/save/';
/** Served from the site (public/images/wallet). Google fetches and caches it. */
export const WALLET_LOGO_PATH = '/images/wallet/ccis-sc-logo.74ab2003.png';
/** Bump the suffix to start a new class if the layout ever has to change incompatibly. */
export const STUDENT_CLASS_SUFFIX = 'ccis_student_id_v1';
export const PASS_COLOR = '#123524';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISSUER_RE = /^\d{6,25}$/;

export interface WalletConfig {
  issuerId: string;
  serviceEmail: string;
  privateKey: string;
  /** The site origin: allowed to open the save link, and the host of the pass logo. */
  origin: string;
}

export type WalletConfigResult = { ok: true; config: WalletConfig } | { ok: false; missing: string[] };

/** Reads the secrets. Names in `missing` are safe to log; values never are. */
export function resolveWalletConfig(readEnv: (name: string) => string | undefined): WalletConfigResult {
  const missing: string[] = [];

  const issuerId = readEnv('GOOGLE_WALLET_ISSUER_ID')?.trim() ?? '';
  if (!ISSUER_RE.test(issuerId)) missing.push('GOOGLE_WALLET_ISSUER_ID');

  let serviceEmail = '';
  let privateKey = '';
  try {
    const parsed = JSON.parse(readEnv('GOOGLE_WALLET_SERVICE_ACCOUNT_JSON') ?? '') as { client_email?: unknown; private_key?: unknown };
    if (typeof parsed.client_email === 'string' && parsed.client_email.includes('@')) serviceEmail = parsed.client_email.trim();
    // A key pasted with its newlines still escaped is repaired; anything else is rejected.
    if (typeof parsed.private_key === 'string') privateKey = parsed.private_key.replace(/\\n/g, '\n');
  } catch {
    // Reported below as missing.
  }
  if (!serviceEmail || !privateKey.includes('-----BEGIN PRIVATE KEY-----')) missing.push('GOOGLE_WALLET_SERVICE_ACCOUNT_JSON');

  let origin = '';
  try {
    const url = new URL(readEnv('APP_ORIGIN')?.trim() ?? '');
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol === 'https:' || (url.protocol === 'http:' && local)) origin = url.origin;
  } catch {
    // Reported below as missing.
  }
  if (!origin) missing.push('APP_ORIGIN');

  if (missing.length > 0) return { ok: false, missing };
  return { ok: true, config: { issuerId, serviceEmail, privateKey, origin } };
}

// ---------------------------------------------------------------- JWT signing

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const encodeSegment = (value: unknown) => base64Url(new TextEncoder().encode(JSON.stringify(value)));

function pemToDer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const binary = atob(body);
  const der = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) der[index] = binary.charCodeAt(index);
  return der.buffer;
}

/** Signs `claims` as an RS256 JWT with a PKCS#8 PEM key (the format of service-account keys). */
export async function signRs256Jwt(claims: Record<string, unknown>, pemKey: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(pemKey),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signingInput = `${encodeSegment({ alg: 'RS256', typ: 'JWT' })}.${encodeSegment(claims)}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(signingInput));
  return `${signingInput}.${base64Url(new Uint8Array(signature))}`;
}

// ---------------------------------------------------------------- pass content

export interface WalletProfile {
  id: string;
  full_name: string | null;
  student_number: string | null;
  program: string | null;
  year_level: number | null;
  section: string | null;
  attendance_qr_code: string;
}

export const classId = (issuerId: string) => `${issuerId}.${STUDENT_CLASS_SUFFIX}`;

export function objectId(issuerId: string, profileId: string): string {
  if (!UUID_RE.test(profileId)) throw new Error('INVALID_PROFILE_ID');
  return `${issuerId}.student_${profileId.toLowerCase()}`;
}

const text = (value: string) => ({ defaultValue: { language: 'en-US', value } });
const rowField = (id: string) => ({ firstValue: { fields: [{ fieldPath: `object.textModulesData['${id}']` }] } });

export function buildStudentClass(issuerId: string) {
  return {
    id: classId(issuerId),
    multipleDevicesAndHoldersAllowedStatus: 'ONE_USER_ALL_DEVICES',
    classTemplateInfo: {
      cardTemplateOverride: {
        cardRowTemplateInfos: [
          { twoItems: { startItem: rowField('student_number'), endItem: rowField('program') } },
          { oneItem: { item: rowField('class') } },
        ],
      },
    },
  };
}

function classLine(profile: WalletProfile): string {
  const parts = [profile.year_level ? `Year ${profile.year_level}` : '', profile.section?.trim() ?? ''].filter(Boolean);
  return parts.join(' · ') || '—';
}

/**
 * The student's pass. The QR holds the same attendance code as the site's pass, so the
 * existing Ticket Scanner accepts it. No email and no photo: Google can only show images from
 * public URLs, and students' photos must not be made public for this.
 */
export function buildStudentObject(issuerId: string, profile: WalletProfile, origin: string) {
  const studentNumber = profile.student_number?.trim() || '—';
  return {
    id: objectId(issuerId, profile.id),
    classId: classId(issuerId),
    state: 'ACTIVE',
    hexBackgroundColor: PASS_COLOR,
    logo: {
      sourceUri: { uri: `${origin}${WALLET_LOGO_PATH}` },
      contentDescription: text('CCIS Student Council seal'),
    },
    cardTitle: text('CCIS Student Council'),
    subheader: text('Student'),
    header: text(profile.full_name?.trim() || 'CCIS Student'),
    textModulesData: [
      { id: 'student_number', header: 'Student number', body: studentNumber },
      { id: 'program', header: 'Program', body: profile.program?.trim() || '—' },
      { id: 'class', header: 'Year and section', body: classLine(profile) },
    ],
    barcode: {
      type: 'QR_CODE',
      value: profile.attendance_qr_code,
      ...(profile.student_number?.trim() ? { alternateText: studentNumber } : {}),
    },
  };
}

export type StudentObject = ReturnType<typeof buildStudentObject>;

/** Claims of the short "save" JWT: it only names an object that already exists. */
export function saveJwtClaims(config: WalletConfig, walletObjectId: string, issuedAt: number) {
  return {
    iss: config.serviceEmail,
    aud: 'google',
    typ: 'savetowallet',
    iat: issuedAt,
    origins: [config.origin],
    payload: { genericObjects: [{ id: walletObjectId }] },
  };
}

export async function createSaveUrl(config: WalletConfig, walletObjectId: string, nowMs = Date.now()): Promise<string> {
  const jwt = await signRs256Jwt(saveJwtClaims(config, walletObjectId, Math.floor(nowMs / 1000)), config.privateKey);
  return WALLET_SAVE_URL + jwt;
}

// ---------------------------------------------------------------- REST client

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** `code` and `status` are safe to log and to return. Google's response bodies are not kept. */
export class WalletError extends Error {
  constructor(public readonly code: string, public readonly status?: number) {
    super(code);
    this.name = 'WalletError';
  }
}

async function discard(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Already consumed.
  }
}

export interface WalletClient {
  ensureClass(): Promise<void>;
  /** PUTs the object; when it does not exist yet, creates it only if `createIfMissing`. */
  upsertObject(object: StudentObject, createIfMissing: boolean): Promise<'created' | 'updated' | 'missing'>;
}

/**
 * Keep one client per isolate: it caches the access token until shortly before it expires and
 * remembers that the class exists, so most requests make a single call to Google.
 */
export function createWalletClient(config: WalletConfig, fetchImpl: FetchLike = fetch, now: () => number = Date.now): WalletClient {
  let token: { value: string; expiresAt: number } | null = null;
  let classReady = false;

  async function accessToken(): Promise<string> {
    if (token && token.expiresAt - 60_000 > now()) return token.value;
    const issuedAt = Math.floor(now() / 1000);
    const assertion = await signRs256Jwt({
      iss: config.serviceEmail,
      scope: WALLET_SCOPE,
      aud: GOOGLE_TOKEN_URL,
      iat: issuedAt,
      exp: issuedAt + 3600,
    }, config.privateKey);
    const response = await fetchImpl(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
    });
    if (!response.ok) {
      await discard(response);
      throw new WalletError('GOOGLE_AUTH_FAILED', response.status);
    }
    const data = await response.json() as { access_token?: unknown; expires_in?: unknown };
    if (typeof data.access_token !== 'string' || !data.access_token) throw new WalletError('GOOGLE_AUTH_FAILED');
    const lifetime = Number(data.expires_in);
    token = { value: data.access_token, expiresAt: now() + (Number.isFinite(lifetime) && lifetime > 0 ? lifetime : 3600) * 1000 };
    return token.value;
  }

  async function call(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<Response> {
    const bearer = await accessToken();
    return fetchImpl(`${WALLET_API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${bearer}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function ensureClass(): Promise<void> {
    if (classReady) return;
    const found = await call('GET', `/genericClass/${encodeURIComponent(classId(config.issuerId))}`);
    await discard(found);
    if (found.status !== 404) {
      if (!found.ok) throw new WalletError('GOOGLE_CLASS_FAILED', found.status);
      classReady = true;
      return;
    }
    const created = await call('POST', '/genericClass', buildStudentClass(config.issuerId));
    await discard(created);
    // 409: another request created it first.
    if (!created.ok && created.status !== 409) throw new WalletError('GOOGLE_CLASS_FAILED', created.status);
    classReady = true;
  }

  async function upsertObject(object: StudentObject, createIfMissing: boolean) {
    const path = `/genericObject/${encodeURIComponent(object.id)}`;
    const updated = await call('PUT', path, object);
    await discard(updated);
    if (updated.ok) return 'updated' as const;
    if (updated.status !== 404) throw new WalletError('GOOGLE_OBJECT_FAILED', updated.status);
    if (!createIfMissing) return 'missing' as const;

    const created = await call('POST', '/genericObject', object);
    await discard(created);
    if (created.ok) return 'created' as const;
    if (created.status === 409) {
      // Created by a parallel request in between: write this version over it.
      const retried = await call('PUT', path, object);
      await discard(retried);
      if (retried.ok) return 'updated' as const;
      throw new WalletError('GOOGLE_OBJECT_FAILED', retried.status);
    }
    throw new WalletError('GOOGLE_OBJECT_FAILED', created.status);
  }

  return { ensureClass, upsertObject };
}
