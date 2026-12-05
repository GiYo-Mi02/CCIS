import React from 'react';
import { ArrowRight, type LucideIcon } from 'lucide-react';

/** Round pictogram on a sign: a lucide icon on a lit gold disc. */
export function PictogramDisc({
  icon: Icon,
  size = 'md',
  className = '',
}: {
  icon: LucideIcon;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const box = size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-14 w-14' : 'h-11 w-11';
  const glyph = size === 'sm' ? 17 : size === 'lg' ? 28 : 22;
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-lettering text-enamel-deep ${box} ${className}`}
    >
      <Icon size={glyph} strokeWidth={2.25} />
    </span>
  );
}

interface SignProps {
  icon: LucideIcon;
  label: string;
  /** One line of the destination's own existing description. */
  note?: string;
  onClick: () => void;
  id?: string;
}

/**
 * A destination sign: pictogram, name, a line of description and an arrow.
 * Enamel panel with a full lettering-coloured frame; hover lights the panel and
 * moves the arrow. State (open, full, closed) is read from illumination elsewhere,
 * never from a coloured badge on the sign.
 */
export function Sign({ icon, label, note, onClick, id }: SignProps) {
  return (
    <button
      type="button"
      id={id}
      onClick={onClick}
      className="group flex w-full items-center gap-3.5 rounded-md border-2 border-lettering/80 bg-enamel px-4 py-4 text-left text-plate shadow-[0_14px_26px_-16px_rgba(0,0,0,0.7)] transition-[background-color,border-color,transform] duration-200 ease-out hover:border-lettering hover:bg-enamel-raised active:scale-[0.985] sm:px-5"
    >
      <PictogramDisc icon={icon} size="md" />
      <span className="min-w-0 flex-1">
        <span className="block font-sign text-[1.5rem] font-bold uppercase leading-none tracking-[0.04em] text-plate lg:text-[1.75rem]">
          {label}
        </span>
        {note && (
          <span className="mt-1.5 block line-clamp-2 text-[0.9375rem] leading-snug text-plate/80">{note}</span>
        )}
      </span>
      <ArrowRight
        aria-hidden="true"
        size={26}
        strokeWidth={2.5}
        className="shrink-0 text-lettering transition-transform duration-200 ease-out group-hover:translate-x-1"
      />
    </button>
  );
}
