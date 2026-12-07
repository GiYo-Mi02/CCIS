import React from 'react';
import { CalendarDays, Clapperboard, Images, Lightbulb, Megaphone, Sparkles, Code2, type LucideIcon } from 'lucide-react';
import { Doodle, SkidArrow } from './home/Decor';
import { SHOWCASE_ENABLED } from '../lib/features';

interface DirectoryProps {
  onNavigate: (tab: string) => void;
}

// Labels and descriptions are the site's existing copy (navigation labels and each page's own subline).
const DESTINATIONS: Array<{ id: string; label: string; note?: string; icon: LucideIcon; panel: string; glyph: string }> = [
  { id: 'announcements', label: 'Announcements', note: 'Official Bulletin', icon: Megaphone, panel: 'bg-sun', glyph: 'text-forest-deep' },
  { id: 'registration', label: 'Our Events', note: 'Secure entry slots and claim official printable seat-tickets', icon: CalendarDays, panel: 'bg-forest', glyph: 'text-sun' },
  { id: 'gallery', label: 'Gallery', note: 'Take a visual tour through recent hackathons, seminars, student achievements, and college activities.', icon: Images, panel: 'bg-leaf', glyph: 'text-white' },
  // Students Showcase is development only (VITE_ENABLE_SHOWCASE).
  ...(SHOWCASE_ENABLED
    ? [{ id: 'showcase', label: 'Students Showcase', note: 'Theses, PBL work and capstone projects, posted by CCIS students.', icon: Lightbulb, panel: 'bg-forest-raised', glyph: 'text-sun' }]
    : []),
  { id: 'patch', label: 'Patch', note: 'Patch Series', icon: Clapperboard, panel: 'bg-sun-soft', glyph: 'text-forest' },
];

/** Every destination of the portal as a card: a colour panel with its pictogram, its name, its line. */
export default function Directory({ onNavigate }: DirectoryProps) {
  return (
    <nav aria-label="Site sections" className="relative overflow-hidden bg-paper px-4 py-14 sm:px-6 sm:py-20 lg:px-8" id="directory">
      <Doodle icon={Sparkles} size={34} rotate={12} className="left-[5%] top-14 hidden md:block" />
      <Doodle icon={Code2} size={36} rotate={-12} className="right-[6%] top-20 hidden md:block" />

      <div className="mx-auto max-w-7xl">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="font-display text-[2.125rem] font-bold leading-tight text-ink sm:text-[2.75rem]">
            Everything the council runs
          </h2>
          <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink-soft sm:text-base">
            Announcements, events, photographs and the Patch series, under one CCIS account.
          </p>
        </div>

        <ul className={`mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 ${DESTINATIONS.length > 4 ? 'lg:grid-cols-3 xl:grid-cols-5' : 'xl:grid-cols-4'}`}>
          {DESTINATIONS.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                id={`directory-card-${item.id}`}
                onClick={() => onNavigate(item.id)}
                className="group flex h-full w-full flex-row items-center overflow-hidden rounded-[1.75rem] bg-card p-2 xl:flex-col xl:items-stretch text-left shadow-soft ring-1 ring-line transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-lift active:scale-[0.98]"
              >
                <span aria-hidden="true" className={`relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-[1.375rem] xl:h-32 xl:w-auto ${item.panel}`}>
                  <span className="absolute -bottom-8 -right-6 h-24 w-24 rounded-full bg-white/15" />
                  <item.icon size={42} strokeWidth={1.6} className={`relative transition-transform duration-300 ease-out group-hover:scale-[1.06] ${item.glyph}`} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1.5 px-4 py-2 xl:gap-2 xl:px-3 xl:pb-3 xl:pt-4">
                  <span className="flex items-center justify-between gap-3">
                    <span className="min-w-0 font-display text-xl font-bold leading-tight text-ink xl:text-lg 2xl:text-xl">{item.label}</span>
                    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mint text-forest transition-colors duration-300 group-hover:bg-sun group-hover:text-forest-deep group-hover:delay-150">
                      <SkidArrow size={15} />
                    </span>
                  </span>
                  {item.note && <span className="line-clamp-2 text-sm leading-snug text-ink-soft xl:line-clamp-3">{item.note}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
