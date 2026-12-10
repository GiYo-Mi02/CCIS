import { Buffer } from 'node:buffer';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { MAX_IMAGE_DIMENSION, MAX_IMAGE_INPUT_PIXELS, MediaRequestError } from './media-policy.js';

/**
 * Committee member photos: stored in the private R2 bucket under committee-photos/{member id}/{random}.webp
 * and shown through the site's own /committee-photos route. Every photo is re-encoded here (rotation
 * applied, hidden data dropped, WebP) and kept small, because the photos are what could use up
 * bandwidth: about 90 KB each, never more than 150 KB, at most 600 px on the long side.
 */

/** The browser has already shrunk the photo, so a few MB is generous (Vercel itself stops bodies at 4.5 MB). */
export const MAX_COMMITTEE_PHOTO_UPLOAD_BYTES = 3 * 1024 * 1024;
export const COMMITTEE_PHOTO_TARGET_BYTES = 90 * 1024;
export const COMMITTEE_PHOTO_HARD_MAX_BYTES = 150 * 1024;
export const COMMITTEE_PHOTO_LONG_EDGE = 600;

const MEMBER_ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** Keys in the private bucket: committee-photos/{member id}/{16 hex}.webp, nothing else. */
export const COMMITTEE_PHOTO_KEY = new RegExp(`^committee-photos/${MEMBER_ID}/[0-9a-f]{16}\\.webp$`);
export const COMMITTEE_MEMBER_ID = new RegExp(`^${MEMBER_ID}$`, 'i');

/** A new file name for each upload, so a replaced photo is a new address and caches never go stale. */
export function newCommitteePhotoKey(memberId: string): string {
  return `committee-photos/${memberId.toLowerCase()}/${randomBytes(8).toString('hex')}.webp`;
}

export interface PreparedCommitteePhoto { body: Buffer; width: number; height: number }

export async function prepareCommitteePhoto(input: Buffer): Promise<PreparedCommitteePhoto> {
  if (input.byteLength === 0) throw new MediaRequestError('The photo is empty.', 400, 'EMPTY_IMAGE');
  if (input.byteLength > MAX_COMMITTEE_PHOTO_UPLOAD_BYTES) {
    throw new MediaRequestError('Photos must be 3 MB or smaller.', 413, 'IMAGE_TOO_LARGE');
  }
  const options = { animated: false, failOn: 'warning', limitInputPixels: MAX_IMAGE_INPUT_PIXELS, sequentialRead: true } as const;
  try {
    const metadata = await sharp(input, options).metadata();
    if (!['jpeg', 'png', 'webp', 'avif'].includes(metadata.format ?? '') || (metadata.pages ?? 1) !== 1
        || Math.max(metadata.width ?? Infinity, metadata.height ?? Infinity) > MAX_IMAGE_DIMENSION) {
      throw new Error('unsupported');
    }
  } catch {
    throw new MediaRequestError('Choose a JPG, PNG or WebP photo.', 422, 'INVALID_IMAGE');
  }

  const source = sharp(input, options).rotate();
  let edge = COMMITTEE_PHOTO_LONG_EDGE;
  let quality = 80;
  for (let attempt = 0; attempt < 14; attempt += 1) {
    const { data, info } = await source.clone()
      .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
      .webp({ quality, effort: 4, smartSubsample: true })
      .toBuffer({ resolveWithObject: true });
    if (data.byteLength <= COMMITTEE_PHOTO_TARGET_BYTES || (quality <= 58 && data.byteLength <= COMMITTEE_PHOTO_HARD_MAX_BYTES)) {
      return { body: data, width: info.width, height: info.height };
    }
    if (quality > 58) quality -= 6;
    else if (edge > 320) edge = Math.max(320, Math.floor(edge * 0.88));
    else break;
  }
  throw new MediaRequestError('This photo cannot be made small enough. Try a simpler picture.', 422, 'IMAGE_TOO_LARGE');
}

/** What the admin shows and the site serves for a stored key. */
export function committeePhotoPath(key: string): string {
  return `/${key}`;
}
