import { validateImageFile } from './fileValidation';
import { SHOWCASE_PHOTO_FRAMES, type ShowcasePhotoRatio } from './presets';

export const BROWSER_MAX_OUTPUT_BYTES = 2 * 1024 * 1024;
const QUALITY_STEPS = [0.8, 0.7, 0.6];

export interface PhotoDimensions {
  width: number;
  height: number;
}

export interface ShowcaseCrop {
  ratio: ShowcasePhotoRatio;
  turns: number;
  horizontal: number;
  vertical: number;
  zoom: number;
}

export const DEFAULT_SHOWCASE_CROP: Readonly<ShowcaseCrop> = {
  ratio: '4:5',
  turns: 0,
  horizontal: 50,
  vertical: 50,
  zoom: 1,
};

export function sameShowcaseCrop(left: ShowcaseCrop | null, right: ShowcaseCrop): boolean {
  return Boolean(left && left.ratio === right.ratio && left.turns === right.turns && left.zoom === right.zoom
    && left.horizontal === right.horizontal && left.vertical === right.vertical);
}

export function getShowcaseCropFrame({ width, height }: PhotoDimensions, crop: ShowcaseCrop) {
  const { width: outputWidth, height: outputHeight } = SHOWCASE_PHOTO_FRAMES[crop.ratio];
  const rotated = crop.turns % 2 !== 0;
  const orientedWidth = rotated ? height : width;
  const orientedHeight = rotated ? width : height;
  const scale = Math.max(outputWidth / orientedWidth, outputHeight / orientedHeight) * crop.zoom;
  const scaledWidth = orientedWidth * scale;
  const scaledHeight = orientedHeight * scale;

  return {
    width: width * scale,
    height: height * scale,
    centerX: scaledWidth / 2 + (outputWidth - scaledWidth) * (crop.horizontal / 100),
    centerY: scaledHeight / 2 + (outputHeight - scaledHeight) * (crop.vertical / 100),
    overflowX: Math.max(0, scaledWidth - outputWidth),
    overflowY: Math.max(0, scaledHeight - outputHeight),
    angle: crop.turns * 90,
  };
}

export function moveShowcaseCrop(dimensions: PhotoDimensions, crop: ShowcaseCrop, x: number, y: number): ShowcaseCrop {
  const frame = getShowcaseCropFrame(dimensions, crop);
  const { width, height } = SHOWCASE_PHOTO_FRAMES[crop.ratio];
  const clamp = (value: number) => Math.max(0, Math.min(100, value));
  return {
    ...crop,
    horizontal: frame.overflowX > 0.01 ? clamp(crop.horizontal - x * width * 100 / frame.overflowX) : crop.horizontal,
    vertical: frame.overflowY > 0.01 ? clamp(crop.vertical - y * height * 100 / frame.overflowY) : crop.vertical,
  };
}

async function readImage(file: File) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This photo could not be read. Try a JPEG or PNG.');
  }
}

export async function inspectShowcasePhoto(file: File): Promise<PhotoDimensions> {
  await validateImageFile(file);
  const bitmap = await readImage(file);
  const dimensions = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return dimensions;
}

function canvasToBlob(canvas: HTMLCanvasElement | OffscreenCanvas, type: string, quality: number): Promise<Blob | null> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality }).catch(() => null);
  return new Promise(resolve => canvas.toBlob(resolve, type, quality));
}

/** Draw the same EXIF-aware frame the editor displays and strip source metadata. */
export async function compressImageInBrowser(file: File, crop: ShowcaseCrop): Promise<Blob> {
  const bitmap = await readImage(file);
  try {
    const size = SHOWCASE_PHOTO_FRAMES[crop.ratio];
    const frame = getShowcaseCropFrame(bitmap, crop);
    const canvas: HTMLCanvasElement | OffscreenCanvas = typeof OffscreenCanvas === 'function'
      ? new OffscreenCanvas(size.width, size.height)
      : Object.assign(document.createElement('canvas'), size);
    const context = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!context) throw new Error('This browser cannot prepare photos for upload.');
    context.fillStyle = '#FAF7EA';
    context.fillRect(0, 0, size.width, size.height);
    context.imageSmoothingQuality = 'high';
    context.translate(frame.centerX, frame.centerY);
    context.rotate(frame.angle * Math.PI / 180);
    context.drawImage(bitmap, -frame.width / 2, -frame.height / 2, frame.width, frame.height);

    for (const quality of QUALITY_STEPS) {
      let blob = await canvasToBlob(canvas, 'image/webp', quality);
      if (!blob || blob.type !== 'image/webp') blob = await canvasToBlob(canvas, 'image/jpeg', quality);
      if (blob && blob.size <= BROWSER_MAX_OUTPUT_BYTES) return blob;
    }
    throw new Error('This photo is still too large after compression.');
  } finally {
    bitmap.close();
  }
}
