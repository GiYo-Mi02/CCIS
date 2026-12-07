import React from 'react';
import { FloatingDecor, type FloatItem } from '../home/Decor';

/**
 * The About page's section scaffold, learned once: the homepage's container edges, an h2 first
 * (no label above it, no bar under it), an optional lead, and an optional floating layer.
 */
export function AboutSection({
  id,
  title,
  lead,
  decor,
  decorTone = 'forest',
  className = '',
  children,
}: {
  id: string;
  title: string;
  lead?: React.ReactNode;
  decor?: readonly FloatItem[];
  decorTone?: 'forest' | 'paper';
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={`relative isolate overflow-hidden px-4 py-14 sm:px-6 sm:py-20 lg:px-8 ${className}`}>
      {decor && <FloatingDecor items={decor} tone={decorTone} />}
      <div className="relative mx-auto max-w-7xl">
        <div className="max-w-3xl">
          <h2 id={`${id}-title`} className="font-display text-[2rem] font-bold leading-tight text-ink sm:text-[2.625rem]">
            {title}
          </h2>
          {lead && <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink-soft sm:text-base">{lead}</p>}
        </div>
        <div className="mt-9 sm:mt-11">{children}</div>
      </div>
    </section>
  );
}

/** A logo inside a white circle on an offset colour disc: the logo version of DiscPhoto. */
export function LogoDisc({
  src,
  alt,
  sizeClass,
  discColor,
  offset = 'left',
  round = false,
  className = '',
}: {
  src: string;
  alt: string;
  sizeClass: string;
  /** Clip the logo to a circle (a round logo on a dark square). */
  round?: boolean;
  /** A CSS colour, so an organization's own theme colour can sit behind its logo. */
  discColor: string;
  offset?: 'left' | 'right';
  className?: string;
}) {
  return (
    <div className={`relative shrink-0 ${sizeClass} ${className}`}>
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-full"
        style={{ backgroundColor: discColor, transform: `translate(${offset === 'left' ? '-9%' : '9%'}, 7%)` }}
      />
      <div className={`relative flex h-full w-full items-center justify-center overflow-hidden rounded-full border-[6px] border-card bg-card shadow-soft ${round ? '' : 'p-[14%]'}`}>
        {/* A round logo fills the disc, enlarged just past its dark margin so the circle clips it away */}
        <img src={src} alt={alt} width={240} height={240} decoding="async" className={`h-full w-full ${round ? 'scale-[1.14] object-cover' : 'object-contain'}`} />
      </div>
    </div>
  );
}

/** A numbered list: each item a gold number disc, a bold title (optional) and its line. */
export function NumberedList({
  items,
  columns = 1,
  tone = 'light',
}: {
  items: readonly { title?: string; text: string }[];
  columns?: 1 | 2;
  tone?: 'light' | 'dark';
}) {
  return (
    <ol className={`grid grid-cols-1 gap-x-8 gap-y-5 ${columns === 2 ? 'md:grid-cols-2' : ''}`}>
      {items.map((item, index) => (
        <li key={item.title ?? item.text} className="flex items-start gap-4">
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sun font-display text-[0.9375rem] font-bold text-forest-deep"
          >
            {index + 1}
          </span>
          <span className={`text-[0.9375rem] leading-relaxed sm:text-base ${tone === 'dark' ? 'text-paper/85' : 'text-ink-soft'}`}>
            {item.title && <strong className={`block font-bold ${tone === 'dark' ? 'text-paper' : 'text-ink'}`}>{item.title}</strong>}
            {item.text}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The two statements every institution keeps, set in one rounded band (no pair of cards). */
export function VisionMissionBand({ id, vision, mission, decor }: { id: string; vision: string; mission: string; decor?: readonly FloatItem[] }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div className="relative isolate mx-auto max-w-7xl overflow-hidden rounded-blob bg-forest p-7 shadow-lift sm:p-11 lg:p-14">
        {decor && <FloatingDecor items={decor} tone="paper" />}
        <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-forest-raised/60" />
        <h2 id={`${id}-title`} className="relative font-display text-[2rem] font-bold leading-tight text-paper sm:text-[2.625rem]">
          Vision and mission
        </h2>
        <div className="relative mt-9 grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-14">
          {[
            { label: 'Vision', text: vision },
            { label: 'Mission', text: mission },
          ].map(statement => (
            <div key={statement.label}>
              <h3 className="font-display text-xl font-bold text-sun">{statement.label}</h3>
              <p className="mt-3 font-display text-[1.25rem] leading-snug text-paper sm:text-[1.5rem]">{statement.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
