import React from 'react';
import { HeartHandshake, Users } from 'lucide-react';
import { FloatingDecor, TextLink, type FloatItem } from './Decor';
import { HOME_MEDIA } from './media';

// Beside the heading (lg and up) and in the side gutters (1400px and up).
const COMMUNITY_DECOR: readonly FloatItem[] = [
  { kind: 'logo', tool: 'github', className: 'right-[14%] top-[7%]', delay: '0.4s', from: 'lg' },
  { kind: 'doodle', icon: HeartHandshake, size: 34, rotate: 10, className: 'right-[30%] top-[9%]', motion: 'float', from: 'lg' },
  { kind: 'doodle', icon: Users, size: 34, rotate: -12, className: 'left-[2.5%] bottom-[18%]', motion: 'float', from: 'wide' },
];

interface CommunityCardsProps {
  onOpenOrgs: () => void;
}

// Where each round photograph or logo floats inside its card (percent of the card's art area).
const COUNCIL_SPOTS = [
  'left-[2%] top-[34%] h-24 w-24 sm:h-28 sm:w-28',
  'left-[22%] top-[2%] h-20 w-20 sm:h-24 sm:w-24',
  'left-[39%] top-[30%] h-28 w-28 sm:h-36 sm:w-36',
  'left-[62%] top-[0%] h-20 w-20 sm:h-24 sm:w-24',
  'left-[74%] top-[42%] h-24 w-24 sm:h-28 sm:w-28',
];
const ORG_SPOTS = [
  'left-[6%] top-[26%] h-28 w-28 sm:h-32 sm:w-32',
  'left-[38%] top-[0%] h-24 w-24 sm:h-28 sm:w-28',
  'left-[66%] top-[34%] h-28 w-28 sm:h-32 sm:w-32',
];

// Each bubble floats on its own timing so they drift out of step. The negative delay starts each
// one part-way through its motion, so none of them sit still on first sight.
const floatStyle = (index: number): React.CSSProperties => ({
  ['--float-dur' as string]: `${4.2 + ((index * 0.9) % 2)}s`,
  ['--float-delay' as string]: `${-index * 0.7}s`,
  ['--float-y' as string]: `${-(6 + ((index * 3) % 5))}px`,
});

/** Two light cards: the council's officers, and the student organizations of the college. */
export default function CommunityCards({ onOpenOrgs }: CommunityCardsProps) {
  return (
    <section className="relative isolate overflow-hidden bg-paper px-4 py-14 sm:px-6 sm:py-20 lg:px-8" id="community" aria-labelledby="community-title">
      <FloatingDecor items={COMMUNITY_DECOR} />
      <div className="relative mx-auto max-w-7xl">
        <h2 id="community-title" className="max-w-2xl font-display text-[2.125rem] font-bold leading-tight text-ink sm:text-[2.75rem]">
          The people behind CCIS Student Council
        </h2>

        <div className="mt-9 grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Officers */}
          <article className="flex flex-col overflow-hidden rounded-blob bg-mint p-7 sm:p-9">
            <h3 className="font-display text-2xl font-bold text-ink sm:text-[1.75rem]">Officers and working committees</h3>
            <p className="mt-2 max-w-md text-[0.9375rem] leading-relaxed text-ink-soft">
              Meet the student council of the college, listed by academic year on the About page.
            </p>
            <TextLink onClick={onOpenOrgs} className="mt-3 self-start text-forest">
              Meet the officers
            </TextLink>
            <div aria-hidden="true" className="relative mt-6 h-48 sm:h-56">
              {HOME_MEDIA.council.map((src, index) => (
                <span
                  key={src}
                  className={`animate-float absolute overflow-hidden rounded-full border-4 border-card bg-card shadow-soft ${COUNCIL_SPOTS[index]}`}
                  style={floatStyle(index)}
                >
                  <img src={src} alt="" width={240} height={240} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                </span>
              ))}
            </div>
          </article>

          {/* Organizations */}
          <article className="flex flex-col overflow-hidden rounded-blob bg-sun-soft p-7 sm:p-9">
            <h3 className="font-display text-2xl font-bold text-ink sm:text-[1.75rem]">Student organizations</h3>
            <p className="mt-2 max-w-md text-[0.9375rem] leading-relaxed text-ink-soft">
              Choose an official CCIS organization and see what it runs for its members.
            </p>
            <TextLink onClick={onOpenOrgs} className="mt-3 self-start text-forest">
              Explore organizations
            </TextLink>
            <ul className="relative mt-6 h-48 sm:h-56">
              {HOME_MEDIA.orgs.map((org, index) => (
                <li
                  key={org.src}
                  className={`animate-float absolute flex items-center justify-center rounded-full bg-card p-3 shadow-soft ${ORG_SPOTS[index]}`}
                  style={floatStyle(index + COUNCIL_SPOTS.length)}
                >
                  <img src={org.src} alt={org.name} width={192} height={192} loading="lazy" decoding="async" className="h-full w-full rounded-full object-contain" />
                </li>
              ))}
            </ul>
          </article>
        </div>
      </div>
    </section>
  );
}
