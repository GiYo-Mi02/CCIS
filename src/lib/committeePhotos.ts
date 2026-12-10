import { supabase } from './supabase';

/**
 * Committee member photos. The files live in private Cloudflare R2 and are shown from this site's own
 * /committee-photos route (cached, never from Supabase). Staff upload through api/committee-photos/photo.ts.
 */
export const MAX_COMMITTEE_PHOTO_FILE_BYTES = 12 * 1024 * 1024;
export const COMMITTEE_PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';
/** Sent to the server already small; it makes the final ~90 KB version. */
const SEND_LONG_EDGE = 900;
const MAX_SEND_BYTES = 3 * 1024 * 1024;

/** The address a stored photo is shown from. */
export const committeePhotoUrl = (key: string): string => `/${key}`;

async function authorization(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Your session has ended. Sign in again.');
  return { Authorization: `Bearer ${data.session.access_token}` };
}

async function failure(response: Response, fallback: string): Promise<Error> {
  const body = await response.json().catch(() => null) as { error?: { message?: string } } | null;
  return new Error(body?.error?.message ?? fallback);
}

/** Phone photos are many MB; this makes one small enough to send (the server then makes the final copy). */
export async function shrinkPhoto(file: File): Promise<Blob> {
  if (!COMMITTEE_PHOTO_ACCEPT.split(',').includes(file.type)) throw new Error('Use a JPG, PNG or WebP photo.');
  if (file.size > MAX_COMMITTEE_PHOTO_FILE_BYTES) throw new Error('This photo is larger than 12 MB. Choose a smaller one.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This photo could not be read. Try a JPG or PNG.');
  }
  try {
    const scale = Math.min(1, SEND_LONG_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = Object.assign(document.createElement('canvas'), {
      width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)),
    });
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot prepare photos for upload.');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.85));
    const result = blob && blob.type === 'image/webp' ? blob : await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!result || result.size > MAX_SEND_BYTES) throw new Error('This photo is still too large. Choose a smaller one.');
    return result;
  } finally {
    bitmap.close();
  }
}

/** Saves a member's photo (replacing the old one) and returns its stored key. DevCom Head only. */
export async function uploadCommitteePhoto(memberId: string, file: File): Promise<string> {
  const body = await shrinkPhoto(file);
  const response = await fetch(`/api/committee-photos/photo?member=${encodeURIComponent(memberId)}`, {
    method: 'POST',
    headers: { ...await authorization(), 'Content-Type': 'application/octet-stream' },
    body,
  }).catch(() => { throw new Error('The photo was not uploaded. Check your connection and try again.'); });
  if (!response.ok) throw await failure(response, 'The photo was not uploaded. Try again.');
  const { data } = await response.json() as { data: { key: string } };
  return data.key;
}

export async function removeCommitteePhoto(memberId: string): Promise<void> {
  const response = await fetch(`/api/committee-photos/photo?member=${encodeURIComponent(memberId)}`, {
    method: 'DELETE', headers: await authorization(),
  }).catch(() => { throw new Error('The photo was not removed. Check your connection and try again.'); });
  if (!response.ok) throw await failure(response, 'The photo was not removed. Try again.');
}

/** Whether the Committees page should show photos. Defaults to on if the setting cannot be read. */
export async function fetchCommitteePhotosEnabled(): Promise<boolean> {
  const { data, error } = await supabase.from('site_feature_flags').select('enabled').eq('key', 'committee_photos').maybeSingle();
  return error || !data ? true : data.enabled !== false;
}
