import React from 'react';
import { AppWindow, ArrowUpRight, Binary, BrainCircuit, Code2, Network, Router, Terminal, type LucideIcon } from 'lucide-react';
import { FloatingDecor, TextLink, type FloatItem } from './Decor';

// Faint cream doodles in the band's padding, clear of the program cards.
const BAND_DECOR: readonly FloatItem[] = [
  { kind: 'doodle', icon: Binary, size: 26, rotate: 12, className: 'left-[42%] top-[2.5%]', motion: 'float', from: 'xl' },
  { kind: 'doodle', icon: Terminal, size: 26, rotate: -10, className: 'left-[72%] bottom-[2.5%]', motion: 'float', from: 'xl' },
];

interface ProgramsBandProps {
  onOpenCollege: () => void;
}

// The college's program offerings, exactly as the About page lists them.
const PROGRAMS: Array<{ name: string; track: string; icon: LucideIcon; tone: string }> = [
  { name: 'B.S. in Information Technology', track: 'INS Track', icon: Network, tone: 'bg-sun text-forest-deep' },
  { name: 'B.S. in Information Systems', track: 'IS Track', icon: BrainCircuit, tone: 'bg-leaf text-white' },
  { name: 'B.S. in Computer Science', track: 'CSAD Track', icon: Code2, tone: 'bg-paper text-forest' },
  { name: 'Diploma in Application Development', track: 'Non-Baccalaureate', icon: AppWindow, tone: 'bg-sun text-forest-deep' },
  { name: 'Diploma in Computer Network Administration', track: 'Non-Baccalaureate', icon: Router, tone: 'bg-leaf text-white' },
];

/** The deep-green band of the college's programs; every card opens the college page. */
export default function ProgramsBand({ onOpenCollege }: ProgramsBandProps) {
  return (
    <section className="bg-paper px-4 py-10 sm:px-6 sm:py-14 lg:px-8" id="program-offerings" aria-labelledby="program-offerings-title">
      <div className="relative mx-auto grid max-w-7xl grid-cols-1 gap-8 overflow-hidden rounded-blob bg-forest p-6 shadow-lift sm:p-9 lg:p-11 xl:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] xl:items-center xl:gap-10">
        {/* A raised disc in the corner, echoing the hero discs */}
        <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-forest-raised/60" />
        <FloatingDecor items={BAND_DECOR} tone="paper" />

        <div className="relative">
          <h2 id="program-offerings-title" className="font-display text-[2rem] font-bold leading-tight text-paper sm:text-[2.375rem]">
            Program Offerings
          </h2>
          <p className="mt-3 text-[0.9375rem] leading-relaxed text-paper/75">
            Baccalaureate and non-baccalaureate programs of the College of Computing and Information Sciences.
          </p>
          <TextLink onClick={onOpenCollege} className="mt-4 text-sun">
            About the college
          </TextLink>
        </div>

        <ul className="relative grid grid-cols-1 gap-2.5 min-[480px]:grid-cols-2 lg:grid-cols-5">
          {PROGRAMS.map((program) => (
            <li key={`${program.name}-${program.track}`} className="min-[480px]:last:col-span-2 lg:last:col-span-1">
              <button
                type="button"
                onClick={onOpenCollege}
                className="group flex h-full w-full flex-row items-center gap-4 rounded-3xl min-[480px]:min-h-44 min-[480px]:flex-col min-[480px]:items-stretch min-[480px]:justify-between min-[480px]:gap-5 bg-forest-raised/45 p-5 text-left text-paper ring-1 ring-paper/10 transition-[background-color,color,transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:bg-sun hover:text-forest-deep hover:shadow-lift active:scale-[0.98]"
              >
                <span className="flex shrink-0 items-start justify-between gap-3">
                  <span aria-hidden="true" className={`flex h-12 w-12 items-center justify-center rounded-2xl transition-colors duration-200 group-hover:bg-forest group-hover:text-sun ${program.tone}`}>
                    <program.icon size={24} strokeWidth={2} />
                  </span>
                  <ArrowUpRight aria-hidden="true" size={20} className="hidden opacity-50 transition-[opacity,transform] min-[480px]:block duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:opacity-100" />
                </span>
                <span>
                  <span className="block text-[0.9375rem] font-bold leading-snug">{program.name}</span>
                  <span className="mt-1 block text-[0.8125rem] font-medium opacity-70">{program.track}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
