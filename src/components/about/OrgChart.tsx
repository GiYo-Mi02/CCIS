import React from 'react';
import { initialsOf } from './orgs';

export interface ChartPerson {
  id: string;
  name: string;
  /** Shown under the name; left out for plain members. */
  role?: string;
  photoUrl?: string | null;
}

const SIZES = {
  xl: { box: 'h-32 w-32 sm:h-40 sm:w-40', item: 'w-44 sm:w-52', initials: 'text-4xl' },
  lg: { box: 'h-28 w-28 sm:h-32 sm:w-32', item: 'w-40 sm:w-44', initials: 'text-3xl' },
  md: { box: 'h-24 w-24 sm:h-28 sm:w-28', item: 'w-28 sm:w-36', initials: 'text-2xl' },
} as const;
export type ChartSize = keyof typeof SIZES;

const DISC_TONES = ['bg-sun', 'bg-mint', 'bg-leaf'] as const;

/** One person: a round photograph on an offset colour disc, with the name and role below. */
export function ChartAvatar({ person, size, index }: { person: ChartPerson; size: ChartSize; index: number }) {
  const look = SIZES[size];
  return (
    <li className={`flex flex-col items-center text-center ${look.item}`}>
      <div className={`relative shrink-0 ${look.box}`}>
        <span
          aria-hidden="true"
          className={`absolute inset-0 rounded-full ${DISC_TONES[index % DISC_TONES.length]}`}
          style={{ transform: `translate(${index % 2 === 0 ? '-8%' : '8%'}, 7%)` }}
        />
        <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full border-[5px] border-card bg-mint shadow-soft">
          {person.photoUrl ? (
            // Photos are small WebP files; the face is at the top, so the round crop keeps the top.
            <img src={person.photoUrl} alt={person.name} width={400} height={400} loading="lazy" decoding="async" className="h-full w-full object-cover object-top" />
          ) : (
            <span aria-hidden="true" className={`font-display font-bold text-forest ${look.initials}`}>{initialsOf(person.name.replace(/\./g, ''))}</span>
          )}
        </div>
      </div>
      <p className="mt-4 font-display text-[0.9375rem] font-bold leading-tight text-ink sm:text-base">{person.name}</p>
      {person.role && <p className="mt-1 text-[0.8125rem] font-semibold leading-snug text-ink-soft">{person.role}</p>}
    </li>
  );
}

/** A short vertical line that joins one level of the chart to the next. */
export function ChartConnector() {
  return <div aria-hidden="true" className="mx-auto h-8 w-0.5 rounded-full bg-line sm:h-10" />;
}

/** One level of the chart: a centred row of people under a small label. */
export function ChartTier({ label, people, size }: { label: string; people: ChartPerson[]; size: ChartSize }) {
  if (people.length === 0) return null;
  return (
    <section aria-label={label} className="flex flex-col items-center">
      <span className="rounded-full bg-sun px-3 py-1 text-xs font-bold text-forest-deep">{label}</span>
      <ul className="mt-5 flex flex-wrap justify-center gap-x-4 gap-y-8 sm:gap-x-6">
        {people.map((person, index) => <ChartAvatar key={person.id} person={person} size={size} index={index} />)}
      </ul>
    </section>
  );
}
