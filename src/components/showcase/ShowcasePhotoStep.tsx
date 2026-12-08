import { useState } from 'react';
import { ImagePlus, RotateCcw, RotateCw, Trash2 } from 'lucide-react';
import {
  DEFAULT_SHOWCASE_CROP,
  getShowcaseCropFrame,
  type PhotoDimensions,
  type ShowcaseCrop,
} from '../../lib/media/compressInBrowser';
import { SHOWCASE_PHOTO_SIZE } from '../../lib/media/presets';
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
  photos: ShowcasePhotoDraft[];
  onAdd: (files: FileList) => void;
  onRemove: (photo: ShowcasePhotoDraft) => void;
  onChange: (id: string, change: Pick<Partial<ShowcasePhotoDraft>, 'alt' | 'crop'>) => void;
}

const controlClass = 'inline-flex min-h-10 items-center gap-1.5 rounded-full border border-forest/25 bg-card px-3 text-xs font-bold text-forest hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:opacity-60';
const cropControls = [
  { key: 'zoom', label: 'Zoom', min: 1, max: 3, step: 0.05 },
  { key: 'horizontal', label: 'Crop horizontally', min: 0, max: 100, step: 1 },
  { key: 'vertical', label: 'Crop vertically', min: 0, max: 100, step: 1 },
] as const;

function PhotoPreview({ photo }: { photo: ShowcasePhotoDraft }) {
  if (!photo.previewUrl) return <span className="p-2 text-xs text-ink-soft">{photo.status === 'error' ? 'Photo unavailable' : 'Preparing photo…'}</span>;
  if (!photo.dimensions) return <img src={photo.previewUrl} alt="" className="h-full w-full object-contain" />;

  const frame = getShowcaseCropFrame(photo.dimensions, photo.crop);
  const { width, height } = SHOWCASE_PHOTO_SIZE;
  return (
    <img
      src={photo.previewUrl}
      alt=""
      draggable={false}
      className="pointer-events-none absolute h-auto max-w-none"
      style={{
        width: `${frame.width / width * 100}%`,
        left: `${frame.centerX / width * 100}%`,
        top: `${frame.centerY / height * 100}%`,
        transform: `translate(-50%, -50%) rotate(${frame.angle}deg)`,
      }}
    />
  );
}

export default function ShowcasePhotoStep({ photos, onAdd, onRemove, onChange }: ShowcasePhotoStepProps) {
  const [selectedId, setSelectedId] = useState<string>();
  const selected = photos.find(photo => photo.localId === selectedId) ?? photos[0];
  const index = selected ? photos.indexOf(selected) : -1;
  const uploading = photos.some(photo => photo.status === 'uploading');
  const editingAllowed = selected?.dimensions && !uploading;

  function updateCrop(change: Partial<ShowcaseCrop>) {
    if (selected) onChange(selected.localId, { crop: { ...selected.crop, ...change } });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-soft">Add up to {SHOWCASE_LIMITS.photos} photos. New photos use a 1080 × 1350 portrait frame. You can continue without photos.</p>
      <div className="flex flex-wrap items-center gap-2">
        {photos.map((photo, photoIndex) => (
          <button
            key={photo.localId}
            type="button"
            aria-pressed={selected?.localId === photo.localId}
            onClick={() => setSelectedId(photo.localId)}
            className={`${controlClass} ${selected?.localId === photo.localId ? 'bg-forest! text-paper!' : ''}`}
          >
            Photo {photoIndex + 1}{photo.status === 'error' ? ' (needs attention)' : ''}
          </button>
        ))}
        {photos.length < SHOWCASE_LIMITS.photos && !uploading && (
          <label className={`${controlClass} cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-forest`}>
            <ImagePlus size={16} aria-hidden="true" /> Add photos
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              multiple
              className="sr-only"
              onChange={event => {
                const files = event.currentTarget.files;
                if (files?.length) onAdd(files);
                event.currentTarget.value = '';
              }}
            />
          </label>
        )}
      </div>
      {selected && (
        <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,3fr)_minmax(0,4fr)]">
          <div className="relative mx-auto grid aspect-[4/5] w-full max-w-48 place-items-center overflow-hidden rounded-2xl bg-mint ring-1 ring-line sm:max-w-none">
            <PhotoPreview photo={selected} />
          </div>
          <div className="min-w-0 space-y-3">
            {editingAllowed && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => updateCrop({ turns: (selected.crop.turns + 3) % 4 })} className={controlClass}>
                    <RotateCcw size={15} aria-hidden="true" /> Rotate left
                  </button>
                  <button type="button" onClick={() => updateCrop({ turns: (selected.crop.turns + 1) % 4 })} className={controlClass}>
                    <RotateCw size={15} aria-hidden="true" /> Rotate right
                  </button>
                  <button type="button" onClick={() => updateCrop(DEFAULT_SHOWCASE_CROP)} className={controlClass}>Reset crop</button>
                </div>
                <div className="grid gap-1.5">
                  {cropControls.map(({ key, label, min, max, step }) => (
                    <label key={key} className="flex flex-wrap items-center gap-x-2 text-xs font-semibold text-ink">
                      <span className="w-27">{label}</span>
                      <input type="range" min={min} max={max} step={step} value={selected.crop[key]}
                        onChange={event => updateCrop({ [key]: Number(event.currentTarget.value) })}
                        className="min-h-8 min-w-24 flex-1 accent-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest" />
                    </label>
                  ))}
                </div>
              </>
            )}
            {selected.status === 'uploading' && (
              <progress max={1} value={selected.progress} aria-label={`Photo ${index + 1} upload progress`} className="w-full accent-forest" />
            )}
            {selected.error && <p role="alert" className="text-sm text-rose-800">{selected.error}</p>}
            <label className="block text-xs font-bold text-ink">
              Describe photo {index + 1}
              <input
                value={selected.alt}
                onChange={event => onChange(selected.localId, { alt: event.currentTarget.value })}
                maxLength={SHOWCASE_LIMITS.altMax}
                placeholder="Describe the photo"
                className="mt-1 block min-h-10 w-full rounded-xl bg-card px-3 text-sm text-ink ring-1 ring-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              />
            </label>
            <button type="button" onClick={() => onRemove(selected)} className={controlClass}>
              <Trash2 size={15} aria-hidden="true" /> Remove photo {index + 1}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
