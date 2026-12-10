import ShowcaseImage from './ShowcaseImage';
import { useRef, useState, type PointerEvent } from 'react';
import { ImagePlus, Minus, Plus, RotateCcw, RotateCw, Trash2 } from 'lucide-react';
import {
  DEFAULT_SHOWCASE_CROP,
  getShowcaseCropFrame,
  moveShowcaseCrop,
  type PhotoDimensions,
  type ShowcaseCrop,
} from '../../lib/media/compressInBrowser';
import { SHOWCASE_PHOTO_FRAMES, type ShowcasePhotoRatio } from '../../lib/media/presets';
import { SHOWCASE_LIMITS } from '../../lib/showcase/types';

export interface ShowcasePhotoDraft {
  localId: string;
  previewUrl: string | null;
  file: File | null;
  dimensions: PhotoDimensions | null;
  crop: ShowcaseCrop;
  uploadedCrop: ShowcaseCrop | null;
  status: 'preparing' | 'uploading' | 'ready' | 'error';
  progress: number;
  mediaId: string | null;
  alt: string;
  error: string | null;
}

interface ShowcasePhotoStepProps {
  mode: 'select' | 'edit';
  photos: ShowcasePhotoDraft[];
  onAdd: (files: FileList) => void;
  onRemove: (photo: ShowcasePhotoDraft) => void;
  onChange: (id: string, change: Pick<Partial<ShowcasePhotoDraft>, 'alt' | 'crop'>) => void;
}

const controlClass = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border border-forest/25 bg-card px-3 text-xs font-bold text-forest hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:opacity-60';
const ratios: { value: ShowcasePhotoRatio; name: string }[] = [
  { value: '1:1', name: 'Square' },
  { value: '4:5', name: 'Portrait' },
  { value: '16:9', name: 'Landscape' },
];

function CropEditor({ src, dimensions, crop, disabled, onCrop }: {
  src: string;
  dimensions: PhotoDimensions;
  crop: ShowcaseCrop;
  disabled: boolean;
  onCrop: (crop: ShowcaseCrop) => void;
}) {
  const drag = useRef<{ pointer: number; x: number; y: number; crop: ShowcaseCrop } | null>(null);
  const frame = getShowcaseCropFrame(dimensions, crop);
  const { width, height } = SHOWCASE_PHOTO_FRAMES[crop.ratio];

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (disabled || event.button !== 0 || drag.current) return;
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, crop };
  }

  function dragImage(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (disabled || start?.pointer !== event.pointerId) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    onCrop(moveShowcaseCrop(dimensions, start.crop, (event.clientX - start.x) / bounds.width, (event.clientY - start.y) / bounds.height));
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-center rounded-2xl bg-forest-deep px-3 py-4">
        <div
          role="group"
          aria-label="Crop frame. Drag the image or use the arrow keys."
          aria-disabled={disabled}
          tabIndex={disabled ? -1 : 0}
          className="relative touch-none cursor-grab overflow-hidden bg-paper ring-1 ring-paper/50 outline-offset-4 focus-visible:outline-2 focus-visible:outline-sun active:cursor-grabbing"
          style={{ aspectRatio: `${width} / ${height}`, width: `min(100%, ${42 * width / height}dvh)` }}
          onPointerDown={startDrag}
          onPointerMove={dragImage}
          onLostPointerCapture={() => { drag.current = null; }}
          onKeyDown={event => {
            const delta = event.shiftKey ? 0.06 : 0.015;
            const movement: Record<string, [number, number]> = {
              ArrowLeft: [-delta, 0], ArrowRight: [delta, 0], ArrowUp: [0, -delta], ArrowDown: [0, delta],
            };
            const direction = movement[event.key];
            if (disabled || !direction) return;
            event.preventDefault();
            onCrop(moveShowcaseCrop(dimensions, crop, ...direction));
          }}
        >
          <img
            src={src}
            alt=""
            draggable={false}
            className="pointer-events-none absolute h-auto max-w-none select-none"
            style={{
              width: `${frame.width / width * 100}%`,
              left: `${frame.centerX / width * 100}%`,
              top: `${frame.centerY / height * 100}%`,
              transform: `translate(-50%, -50%) rotate(${frame.angle}deg)`,
            }}
          />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
            {Array.from({ length: 9 }, (_, index) => (
              <span key={index} className={`${index % 3 < 2 ? 'border-r' : ''} ${index < 6 ? 'border-b' : ''} border-white/75`} />
            ))}
          </div>
        </div>
      </div>
      <fieldset disabled={disabled} className="flex flex-wrap gap-2">
        <legend className="mb-2 text-xs font-bold text-ink">Photo format</legend>
        {ratios.map(({ value, name }) => (
          <button key={value} type="button" aria-pressed={crop.ratio === value} onClick={() => onCrop({ ...crop, ratio: value })}
            className={`${controlClass} ${crop.ratio === value ? 'bg-forest! text-paper!' : ''}`}>
            {value} {name}
          </button>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-label="Zoom out" disabled={disabled || crop.zoom <= 1} onClick={() => onCrop({ ...crop, zoom: Math.max(1, crop.zoom - 0.25) })} className={controlClass}>
          <Minus size={16} aria-hidden="true" />
        </button>
        <button type="button" aria-label="Zoom in" disabled={disabled || crop.zoom >= 3} onClick={() => onCrop({ ...crop, zoom: Math.min(3, crop.zoom + 0.25) })} className={controlClass}>
          <Plus size={16} aria-hidden="true" />
        </button>
        <button type="button" aria-label="Rotate left" disabled={disabled} onClick={() => onCrop({ ...crop, turns: (crop.turns + 3) % 4 })} className={controlClass}>
          <RotateCcw size={16} aria-hidden="true" />
        </button>
        <button type="button" aria-label="Rotate right" disabled={disabled} onClick={() => onCrop({ ...crop, turns: (crop.turns + 1) % 4 })} className={controlClass}>
          <RotateCw size={16} aria-hidden="true" />
        </button>
        <button type="button" disabled={disabled} onClick={() => onCrop({ ...DEFAULT_SHOWCASE_CROP, ratio: crop.ratio })} className={controlClass}>Reset crop</button>
      </div>
    </div>
  );
}

export default function ShowcasePhotoStep({ mode, photos, onAdd, onRemove, onChange }: ShowcasePhotoStepProps) {
  const [selectedId, setSelectedId] = useState<string>();
  const selected = photos.find(photo => photo.localId === selectedId) ?? photos[0];
  const index = selected ? photos.indexOf(selected) : -1;
  const uploading = photos.some(photo => photo.status === 'uploading');

  return (
    <div className="space-y-4">
      {mode === 'select' && (
        <p className="text-sm text-ink-soft">Choose up to {SHOWCASE_LIMITS.photos} photos, or continue without photos.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {photos.map((photo, photoIndex) => (
          <button key={photo.localId} type="button" aria-pressed={selected?.localId === photo.localId}
            onClick={() => setSelectedId(photo.localId)}
            className={`${controlClass} ${selected?.localId === photo.localId ? 'bg-forest! text-paper!' : ''}`}>
            Photo {photoIndex + 1}{photo.status === 'error' ? ' (needs attention)' : ''}
          </button>
        ))}
        {mode === 'select' && photos.length < SHOWCASE_LIMITS.photos && (
          <label className={`${controlClass} cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-forest`}>
            <ImagePlus size={16} aria-hidden="true" /> Add photos
            <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple className="sr-only"
              onChange={event => {
                const files = event.currentTarget.files;
                if (files?.length) onAdd(files);
                event.currentTarget.value = '';
              }} />
          </label>
        )}
      </div>
      {mode === 'edit' && !selected && <p className="text-sm text-ink-soft">There are no photos to edit. Continue to project details.</p>}
      {selected && (
        <div className="min-w-0 space-y-3">
          {mode === 'edit' && selected.dimensions && selected.previewUrl ? (
            <CropEditor key={selected.localId} src={selected.previewUrl} dimensions={selected.dimensions} crop={selected.crop}
              disabled={uploading} onCrop={crop => onChange(selected.localId, { crop })} />
          ) : selected.previewUrl ? (
            <ShowcaseImage privatePreview={!selected.file} src={selected.previewUrl} alt={`Selected upload ${index + 1}`}
              className="max-h-56 max-w-full rounded-2xl bg-mint object-contain" />
          ) : (
            <p className="text-sm text-ink-soft">{selected.status === 'preparing' ? 'Preparing photo…' : 'Preview unavailable'}</p>
          )}
          {selected.status === 'uploading' && (
            <progress max={1} value={selected.progress} aria-label={`Photo ${index + 1} upload progress`} className="w-full accent-forest" />
          )}
          {selected.error && <p role="alert" className="text-sm text-rose-800">{selected.error}</p>}
          {mode === 'edit' && (
            <label className="block text-xs font-bold text-ink">
              Describe photo {index + 1}
              <input value={selected.alt} onChange={event => onChange(selected.localId, { alt: event.currentTarget.value })}
                maxLength={SHOWCASE_LIMITS.altMax} placeholder="Describe the photo"
                className="mt-1 block min-h-10 w-full rounded-xl bg-card px-3 text-sm text-ink ring-1 ring-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest" />
            </label>
          )}
          <button type="button" onClick={() => onRemove(selected)} disabled={uploading} className={controlClass}>
            <Trash2 size={15} aria-hidden="true" /> Remove photo {index + 1}
          </button>
        </div>
      )}
    </div>
  );
}
