import React from 'react';
import { GraduationCap, QrCode, Ticket, Trophy } from 'lucide-react';
import { FloatingDecor, IconDisc, PillButton, type FloatItem } from './Decor';
import { HOME_MEDIA } from './media';

// In the side gutters, beside the split card.
const EVENTS_DECOR: readonly FloatItem[] = [
  { kind: 'doodle', icon: Trophy, size: 36, rotate: -12, className: 'left-[2.5%] top-[18%]', motion: 'float', from: 'wide' },
  { kind: 'logo', tool: 'figma', className: 'right-[2.5%] top-[46%]', delay: '0.9s', from: 'wide' },
];

interface EventsFeatureProps {
  onOpenEvents: () => void;
}

/** Our Events as one split card: the AI-TECH 2.0 audience on the gold side, how entry works on the green side. */
export default function EventsFeature({ onOpenEvents }: EventsFeatureProps) {
  return (
    <section className="relative isolate overflow-hidden bg-paper px-4 pb-14 sm:px-6 sm:pb-20 lg:px-8" id="events-feature" aria-labelledby="events-feature-title">
      <FloatingDecor items={EVENTS_DECOR} />
      <div className="relative mx-auto grid max-w-7xl grid-cols-1 overflow-hidden rounded-blob shadow-lift lg:grid-cols-2">
        {/* Photograph on a gold ground */}
        <div className="group relative min-h-64 overflow-hidden bg-sun sm:min-h-80 lg:min-h-104">
          <img
            src={HOME_MEDIA.aitechAudience.src}
            width={HOME_MEDIA.aitechAudience.width}
            height={HOME_MEDIA.aitechAudience.height}
            alt="A full auditorium of CCIS students and council officers at AI-TECH 2.0 2026"
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
          />
        </div>

        {/* Seam chips, as on the reference composition */}
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-8 left-1/2 z-10 hidden -translate-x-1/2 flex-col justify-between lg:flex">
          <IconDisc icon={Ticket} tone="card" size="lg" />
          <IconDisc icon={QrCode} tone="sun" size="lg" />
        </span>

        {/* Words on deep green */}
        <div className="relative flex flex-col justify-center gap-6 bg-forest p-7 text-paper sm:p-10 lg:p-14">
          <h2 id="events-feature-title" className="font-display text-[2.125rem] font-bold leading-tight sm:text-[2.75rem]">
            Our Events
          </h2>
          <p className="max-w-md text-[0.9375rem] leading-relaxed text-paper/80 sm:text-base">
            Secure entry slots and claim official printable seat-tickets
          </p>
          <ul className="grid gap-3 text-[0.9375rem] font-semibold sm:grid-cols-2">
            <li className="flex items-center gap-3 rounded-2xl bg-forest-raised/45 p-3 ring-1 ring-paper/10">
              <IconDisc icon={Trophy} tone="sun" size="sm" />
              Competition
            </li>
            <li className="flex items-center gap-3 rounded-2xl bg-forest-raised/45 p-3 ring-1 ring-paper/10">
              <IconDisc icon={GraduationCap} tone="leaf" size="sm" />
              General Event
            </li>
          </ul>
          <div>
            <PillButton onClick={onOpenEvents} tone="sun">
              See our events
            </PillButton>
          </div>
        </div>
      </div>
    </section>
  );
}
