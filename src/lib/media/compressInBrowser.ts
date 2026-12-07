import { validateImageFile } from './fileValidation';

/**
 * Shrinks a photo in the browser before it is uploaded (Students Showcase): a 3-8 MB phone photo
 * becomes roughly 300-500 KB, which saves the student's mobile data and the server's time. The
 * server still re-encodes it with Sharp, so nothing here is trusted for security.
 *
 * createImageBitmap applies the photo's EXIF rotation, and drawing to a canvas drops its metadata
 * (including GPS location).
 */

export const BROWSER_MAX_LONG_EDGE = 1600;
export const BROWSER_MAX_OUTPUT_BYTES = 2 * 1024 * 1024;
const QUALITY_STEPS = [0.8, 0.7, 0.6];

/** The size that fits inside a square of `maxEdge`, keeping the aspect ratio and never enlarging. */
export function fitWithin(width: number, height: number, maxEdge = BROWSER_MAX_LONG_EDGE): { width: number; height: number } {
  if (width <= 0 || height <= 0) throw new Error('The image has no size.');
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function canvasToBlob(canvas: HTMLCanvasElement | OffscreenCanvas, type: string, quality: number): Promise<Blob | null> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality }).catch(() => null);
  return new Promise(resolve => canvas.toBlob(resolve, type, quality));
}

export async function compressImageInBrowser(file: File): Promise<Blob> {
  await validateImageFile(file);

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This photo could not be read. Try a JPEG or PNG.');
  }

  try {
    const size = fitWithin(bitmap.width, bitmap.height);
    const canvas: HTMLCanvasElement | OffscreenCanvas = typeof OffscreenCanvas === 'function'
      ? new OffscreenCanvas(size.width, size.height)
      : Object.assign(document.createElement('canvas'), size);
    const context = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!context) throw new Error('This browser cannot prepare photos for upload.');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, size.width, size.height);

    for (const quality of QUALITY_STEPS) {
      // WebP where the browser can encode it, JPEG otherwise (some older Safari versions).
      let blob = await canvasToBlob(canvas, 'image/webp', quality);
      if (!blob || blob.type !== 'image/webp') blob = await canvasToBlob(canvas, 'image/jpeg', quality);
      if (blob && blob.size <= BROWSER_MAX_OUTPUT_BYTES) return blob;
    }
    throw new Error('This photo is still too large after compression.');
  } finally {
    bitmap.close();
  }
}
