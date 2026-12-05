import React, { useCallback, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, Camera, ChevronLeft, ChevronRight, Expand, MapPin, X } from 'lucide-react';
import type { HomeHeroMoment } from '../../types/database';
import { SkidArrow } from './Decor';
import { formatMomentDate } from './heroMomentsStore';

type Tone = 'sun' | 'leaf' | 'mint';
type Offset = 'left' | 'right';

const PLATE: Record<Tone, string> = { sun: 'bg-sun', leaf: 'bg-leaf', mint: 'bg-mint' };

// Written out in full so Tailwind sees every class. The colour plate sits behind the photograph
// and slides further out on hover, as if the snapshot lifts off it.
const PLATE_SHIFT: Record<Offset, string> = {
  left: 'translate-x-[-5%] translate-y-[8%] group-hover:translate-x-[-7%] group-hover:translate-y-[12%] group-focus-visible:translate-x-[-7%] group-focus-visible:translate-y-[12%]',
  right: 'translate-x-[5%] translate-y-[8%] group-hover:translate-x-[7%] group-hover:translate-y-[12%] group-focus-visible:translate-x-[7%] group-focus-visible:translate-y-[12%]',
};

/**
 * One event photograph on the hero: the whole 16:9 frame (never cropped) on a colour plate, with
 * the event's name on a tag. Hovering lifts the snapshot, slides the plate out, zooms the photo
 * a touch inside its frame and raises a "See the moment" chip. A click opens the moment's story.
 */
export function MomentFrame({
  moment,
  tone,
  offset = 'left',
  rotate = 0,
  onOpen,
  className = '',
}: {
  moment: HomeHeroMoment;
  tone: Tone;
  offset?: Offset;
  /** A small resting angle in degrees, so the four photos read as scattered snapshots. */
  rotate?: number;
  onOpen: (trigger: HTMLButtonElement) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={event => onOpen(event.currentTarget)}
      aria-haspopup="dialog"
      aria-label={`See the moment: ${moment.title}`}
      className={`group relative block w-full cursor-pointer rounded-[1.25rem] text-left outline-none ${className}`}
      style={rotate ? { rotate: `${rotate}deg` } : undefined}
    >
      <span
        aria-hidden="true"
        className={`absolute inset-0 rounded-[1.25rem] transition-[translate] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${PLATE[tone]} ${PLATE_SHIFT[offset]}`}
      />
      <span className="relative block overflow-hidden rounded-[1.25rem] border-[5px] border-card bg-forest shadow-soft transition-[translate,box-shadow] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-1.5 group-focus-visible:-translate-y-1.5 group-focus-visible:ring-4 group-focus-visible:ring-sun motion-reduce:transition-none motion-reduce:group-hover:translate-y-0">
        <img
          src={moment.image_thumb_url}
          alt={moment.image_alt}
          width={640}
          height={360}
          loading="lazy"
          decoding="async"
          className="block aspect-video w-full object-contain transition-[scale] duration-700 ease-out group-hover:scale-[1.03] group-focus-visible:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        />

        {/* Always there, so touch screens know the photo opens */}
        <span
          aria-hidden="true"
          className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-card/95 text-forest shadow-soft transition-[scale,opacity] duration-300 group-hover:scale-0 group-hover:opacity-0 group-focus-visible:scale-0 group-focus-visible:opacity-0 motion-reduce:transition-none"
        >
          <Expand size={14} strokeWidth={2.5} />
        </span>

        {/* Rises in on hover */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center opacity-0 transition-[opacity,translate] duration-300 ease-out translate-y-3 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100 motion-reduce:transition-none"
        >
          <span className="flex items-center gap-1.5 rounded-full bg-sun py-1 pl-3.5 pr-1 text-xs font-bold text-ink shadow-soft">
            See the moment
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-forest text-paper">
              <SkidArrow size={13} />
            </span>
          </span>
        </span>
      </span>

      <span className="absolute -bottom-3 left-3 z-10 flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full bg-card px-3 py-1 text-[0.6875rem] font-bold text-ink shadow-soft sm:text-xs">
        <Camera aria-hidden="true" size={12} strokeWidth={2.5} className="shrink-0 text-forest" />
        <span className="truncate">{moment.event_name}</span>
      </span>
    </button>
  );
}

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * The story behind one hero photograph: the whole picture, large and uncropped, and what moment
 * it was. Arrow keys or the buttons step through the four; Escape, the close button or a click
 * on the backdrop closes it, and focus returns to the photo that opened it.
 */
export function MomentModal({
  moments,
  index,
  onIndexChange,
  onClose,
  returnFocusTo,
}: {
  moments: readonly HomeHeroMoment[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  returnFocusTo: HTMLElement | null;
}) {
  const moment = moments[index];
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const count = moments.length;

  const step = useCallback(
    (delta: number) => onIndexChange((index + delta + count) % count),
    [count, index, onIndexChange],
  );

  // Lock the page behind, focus the close button, and give focus back on the way out.
  useEffect(() => {
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      returnFocusTo?.focus();
    };
  }, [returnFocusTo]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowRight') {
        step(1);
      } else if (event.key === 'ArrowLeft') {
        step(-1);
      } else if (event.key === 'Tab' && dialogRef.current) {
        const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, step]);

  if (!moment) return null;
  const date = formatMomentDate(moment.taken_on);

  return createPortal(
    <div className="fixed inset-0 z-9999 flex items-center justify-center p-3 sm:p-6" id="hero-moment-modal">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close"
        onClick={onClose}
        className="animate-fade-in absolute inset-0 cursor-default bg-forest/75 backdrop-blur-sm"
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="animate-pop relative flex max-h-[94svh] w-full max-w-6xl flex-col overflow-hidden rounded-4xl bg-paper shadow-2xl lg:grid lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]"
      >
        {/* The whole photograph, never cropped */}
        <div className="relative flex shrink-0 items-center justify-center bg-forest">
          <img
            key={moment.image_url}
            src={moment.image_url}
            alt={moment.image_alt}
            width={1600}
            height={900}
            decoding="async"
            className="animate-fade-in block max-h-[52svh] w-full object-contain lg:max-h-[86svh]"
          />
        </div>

        <div className="flex min-h-0 flex-col overflow-y-auto p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mint px-3 py-1 text-xs font-bold text-forest">
              <Camera aria-hidden="true" size={13} strokeWidth={2.5} />
              {moment.event_name}
            </span>
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close the moment"
              className="-mr-2 -mt-2 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-card text-ink shadow-soft transition-colors hover:bg-sun focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sun"
            >
              <X size={18} strokeWidth={2.5} />
            </button>
          </div>

          <h2 id={titleId} className="mt-4 font-display text-2xl font-bold leading-tight text-ink sm:text-3xl">
            {moment.title}
          </h2>

          {(date || moment.location) && (
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-ink-soft">
              {date && (
                <li className="flex items-center gap-1.5">
                  <CalendarDays aria-hidden="true" size={15} className="text-forest" />
                  <time dateTime={moment.taken_on ?? undefined}>{date}</time>
                </li>
              )}
              {moment.location && (
                <li className="flex items-center gap-1.5">
                  <MapPin aria-hidden="true" size={15} className="text-forest" />
                  {moment.location}
                </li>
              )}
            </ul>
          )}

          {moment.description && (
            <p className="mt-5 whitespace-pre-line text-[0.9375rem] leading-relaxed text-ink-soft">{moment.description}</p>
          )}

          {moment.photo_credit && (
            <p className="mt-5 text-xs font-semibold text-ink-soft">Photo by {moment.photo_credit}</p>
          )}

          <div className="mt-auto flex items-center justify-between gap-3 pt-8">
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Previous moment"
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-2 border-forest text-forest transition-colors hover:bg-forest hover:text-paper focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sun"
            >
              <ChevronLeft size={20} strokeWidth={2.5} />
            </button>
            <p className="text-sm font-bold text-ink" aria-live="polite">
              {index + 1} <span className="font-semibold text-ink-soft">of {count}</span>
            </p>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Next moment"
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-2 border-forest text-forest transition-colors hover:bg-forest hover:text-paper focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sun"
            >
              <ChevronRight size={20} strokeWidth={2.5} />
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
