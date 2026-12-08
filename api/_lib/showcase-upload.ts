import { randomUUID } from 'node:crypto';
import type { Buffer } from 'node:buffer';
import { isShowcasePhotoSize } from '../../src/lib/media/presets.js';
import { optimizeImageBuffer } from './image-optimizer.js';
import { MediaRequestError } from './media-policy.js';
import type { ObjectStore } from './r2.js';

/**
 * Students Showcase photos: the browser has already shrunk the photo; this re-encodes it with
 * Sharp (EXIF rotation applied, metadata stripped, WebP), stores a full and a small version in R2
 * under a fresh folder, and records them in the database as the student. If anything fails after
 * a file was stored, the stored files are removed again.
 */

/** Photos arrive already compressed in the browser, so 2 MB is generous. */
export const MAX_SHOWCASE_UPLOAD_BYTES = 2 * 1024 * 1024;
export const SHOWCASE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface ShowcasePhoto {
  id: string;
  objectKey: string;
  thumbKey: string;
  width: number;
  height: number;
  bytes: number;
  thumbBytes: number;
}

export interface ShowcaseMediaRegistry {
  /** register_showcase_media(), as the student: returns the new photo id. */
  register(photo: Omit<ShowcasePhoto, 'id'>): Promise<string>;
  /** discard_showcase_media(), as the student: the keys of the removed photo, or null. */
  discard(mediaId: string): Promise<{ objectKey: string; thumbKey: string } | null>;
}

export interface ShowcaseSweepSource {
  /** showcase_sweep_candidates(): photos on no post for more than a day. */
  candidates(limit: number): Promise<Array<{ id: string; objectKey: string; thumbKey: string }>>;
  /** showcase_forget_media(): forgets the photos whose files were removed. */
  forget(ids: string[]): Promise<number>;
}

export async function storeShowcasePhoto(
  input: Buffer,
  store: ObjectStore,
  registry: ShowcaseMediaRegistry,
  newFolderId: () => string = randomUUID,
): Promise<ShowcasePhoto> {
  if (input.byteLength === 0) {
    throw new MediaRequestError('The photo is empty.', 400, 'EMPTY_IMAGE');
  }
  if (input.byteLength > MAX_SHOWCASE_UPLOAD_BYTES) {
    throw new MediaRequestError('Photos must be 2 MB or smaller after compression.', 413, 'IMAGE_TOO_LARGE');
  }

  const optimized = await optimizeImageBuffer(input, 'showcase');
  const main = optimized.variants.find(variant => variant.label === 'main');
  if (!main) {
    throw new MediaRequestError('The photo could not be processed.', 422, 'INVALID_IMAGE');
  }
  const preservesSize = (main.width === optimized.originalWidth && main.height === optimized.originalHeight)
    || (main.width === optimized.originalHeight && main.height === optimized.originalWidth);
  if (!preservesSize || !isShowcasePhotoSize(main.width, main.height)) {
    throw new MediaRequestError('Use the Showcase photo editor to prepare a square, portrait, or landscape photo within the upload limit.', 422, 'INVALID_SHOWCASE_FRAME');
  }
  // A photo already smaller than the small version's size is used for both.
  const thumb = optimized.variants.find(variant => variant.label === 'thumbnail') ?? main;

  const folder = `posts/${newFolderId()}`;
  const objectKey = `${folder}/main.webp`;
  const thumbKey = `${folder}/thumb.webp`;
  const stored: string[] = [];

  try {
    await store.put(objectKey, main.buffer, 'image/webp', SHOWCASE_CACHE_CONTROL);
    stored.push(objectKey);
    await store.put(thumbKey, thumb.buffer, 'image/webp', SHOWCASE_CACHE_CONTROL);
    stored.push(thumbKey);

    const photo = {
      objectKey,
      thumbKey,
      width: main.width,
      height: main.height,
      bytes: main.sizeBytes,
      thumbBytes: thumb.sizeBytes,
    };
    const id = await registry.register(photo);
    return { id, ...photo };
  } catch (error) {
    await Promise.allSettled(stored.map(key => store.delete(key)));
    throw error;
  }
}

/** Removes one of the student's photos that is not on a post. False when there was none to remove. */
export async function discardShowcasePhoto(
  mediaId: string,
  store: ObjectStore,
  registry: ShowcaseMediaRegistry,
): Promise<boolean> {
  if (!UUID_PATTERN.test(mediaId)) {
    throw new MediaRequestError('Invalid photo ID.', 400, 'INVALID_REQUEST');
  }
  // The database row goes first: it is the ownership check, and a file left behind by a failed
  // R2 delete costs a little storage, while deleting files of a photo that is on a post would
  // break the post.
  const keys = await registry.discard(mediaId);
  if (!keys) return false;
  await Promise.all([store.delete(keys.objectKey), store.delete(keys.thumbKey)]);
  return true;
}

/** The daily clean-up: removes the files of photos on no post, then forgets those photos. */
export async function sweepShowcasePhotos(
  store: ObjectStore,
  source: ShowcaseSweepSource,
  limit = 200,
): Promise<{ checked: number; removed: number; failed: number }> {
  const candidates = await source.candidates(limit);
  const removedIds: string[] = [];
  let failed = 0;

  for (let start = 0; start < candidates.length; start += 8) {
    const batch = candidates.slice(start, start + 8);
    const results = await Promise.allSettled(batch.map(async candidate => {
      await store.delete(candidate.objectKey);
      await store.delete(candidate.thumbKey);
      return candidate.id;
    }));
    for (const result of results) {
      if (result.status === 'fulfilled') removedIds.push(result.value);
      else failed += 1;
    }
  }

  const removed = removedIds.length > 0 ? await source.forget(removedIds) : 0;
  return { checked: candidates.length, removed, failed };
}
