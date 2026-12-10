import ShowcaseImage from './ShowcaseImage';
import React from 'react';
import { ImageOff } from 'lucide-react';
import { isShowcasePhotoSize } from '../../lib/media/presets';
import { showcaseMediaUrl } from '../../lib/showcase/media';

export interface GridPhoto {
  key: string;
  width: number;
  height: number;
  alt: string | null;
}

interface PhotoGridProps {
  photos: GridPhoto[];
  title: string;
  privatePreview?: boolean;
  onOpen?: (index: number) => void;
}

/**
 * A post's small photos (≈35 KB each) in a 1–4 tile grid. Every image has its size and loads
 * lazily, so a long feed downloads only the photos that come into view.
 */
export default function PhotoGrid({ photos, title, onOpen, privatePreview }: PhotoGridProps) {
  if (photos.length === 0) return null;
  const framed = isShowcasePhotoSize(photos[0].width, photos[0].height);
  const shown = photos.slice(0, framed && onOpen ? 1 : 4);
  const single = shown.length === 1;

  const layout = single
    ? 'grid-cols-1'
    : shown.length === 3
      ? 'grid-cols-2 grid-rows-2 aspect-[4/3]'
      : 'grid-cols-2 aspect-[4/3]';

  return (
    <div className={`grid gap-1.5 overflow-hidden rounded-[1.25rem] ${layout} ${shown.length === 4 ? 'grid-rows-2' : ''}`}>
      {shown.map((photo, index) => {
        const url = showcaseMediaUrl(photo.key);
        const alt = photo.alt?.trim() || `Photo ${index + 1} of ${title}`;
        const tall = shown.length === 3 && index === 0;
        const tileClass = single ? '' : tall ? 'row-span-2' : '';
        const content = url ? (
          <ShowcaseImage privatePreview={privatePreview}
            src={url}
            alt={alt}
            width={photo.width}
            height={photo.height}
            loading="lazy"
            decoding="async"
            className={`h-full w-full bg-mint object-cover ${single && !framed ? 'max-h-[28rem]' : ''}`}
            style={single ? { aspectRatio: `${photo.width} / ${photo.height}` } : undefined}
          />
        ) : (
          <span className="flex h-full min-h-32 w-full items-center justify-center bg-mint text-forest/50">
            <ImageOff size={28} aria-hidden="true" />
            <span className="sr-only">{alt} (unavailable)</span>
          </span>
        );

        return onOpen ? (
          <button
            key={photo.key}
            type="button"
            onClick={() => onOpen(index)}
            aria-label={`Open ${alt}${single && photos.length > 1 ? ` and ${photos.length - 1} more photos` : ''}`}
            className={`group relative block h-full w-full overflow-hidden outline-offset-[-3px] ${tileClass}`}
          >
            {content}
            {single && photos.length > 1 && (
              <span aria-hidden="true" className="absolute right-3 top-3 rounded-full bg-forest-deep/85 px-3 py-1 text-xs font-bold text-paper">
                1 / {photos.length}
              </span>
            )}
            <span aria-hidden="true" className="absolute inset-0 bg-forest-deep/0 transition-colors duration-200 group-hover:bg-forest-deep/10" />
          </button>
        ) : (
          <div key={photo.key} className={`relative h-full w-full overflow-hidden ${tileClass}`}>{content}</div>
        );
      })}
    </div>
  );
}
