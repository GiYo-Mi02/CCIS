import { Buffer } from 'node:buffer';
import sharp from 'sharp';
import { MAX_IMAGE_DIMENSION, MAX_IMAGE_INPUT_PIXELS, MediaRequestError } from './media-policy.js';

/**
 * Files students attach to a registration form: PDFs as they are, and pictures re-encoded as WebP
 * (which drops location and other hidden data). What a file is comes from its content, never from
 * its name or from what the browser says.
 */
export const MAX_FORM_FILE_BYTES = 4 * 1024 * 1024;

/** Keys in the private bucket: event-forms/{uuid}.pdf or .webp, nothing else. */
export const EVENT_FORM_OBJECT_KEY = /^event-forms\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:pdf|webp)$/;

export interface PreparedFile { body: Buffer; contentType: 'application/pdf' | 'image/webp' }

const tooLarge = () => new MediaRequestError('Files must be 4 MB or smaller.', 413, 'FILE_TOO_LARGE');

export async function prepareFormFile(input: Buffer): Promise<PreparedFile> {
  if (input.byteLength === 0) throw new MediaRequestError('The file is empty.', 400, 'EMPTY_FILE');
  if (input.byteLength > MAX_FORM_FILE_BYTES) throw tooLarge();

  if (input.subarray(0, 5).toString('latin1') === '%PDF-') {
    if (!input.subarray(-2048).includes('%%EOF')) throw new MediaRequestError('This PDF is damaged or incomplete.', 422, 'INVALID_FILE');
    return { body: input, contentType: 'application/pdf' };
  }

  try {
    const options = { animated: false, limitInputPixels: MAX_IMAGE_INPUT_PIXELS, sequentialRead: true } as const;
    const metadata = await sharp(input, options).metadata();
    if (!['jpeg', 'png', 'webp'].includes(metadata.format ?? '')
        || Math.max(metadata.width ?? Infinity, metadata.height ?? Infinity) > MAX_IMAGE_DIMENSION) {
      throw new Error('unsupported');
    }
    const body = await sharp(input, options).rotate()
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 }).toBuffer();
    if (body.byteLength > MAX_FORM_FILE_BYTES) throw tooLarge();
    return { body, contentType: 'image/webp' };
  } catch (error) {
    if (error instanceof MediaRequestError) throw error;
    throw new MediaRequestError('Choose a PDF, JPG, PNG or WebP file.', 422, 'INVALID_FILE');
  }
}

/** The name a downloaded file is saved under: the student's, with the extension it really has. */
export function downloadName(fileName: string, contentType: string): string {
  const base = fileName.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[^\p{L}\p{N} ._()-]/gu, '_').trim().slice(0, 100) || 'file';
  return `${base}.${contentType === 'application/pdf' ? 'pdf' : 'webp'}`;
}
