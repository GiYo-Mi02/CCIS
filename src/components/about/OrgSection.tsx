import React from 'react';
import { Rocket, Users } from 'lucide-react';
import type { FloatItem } from '../home/Decor';
import { AboutSection } from './parts';
import type { StudentOrgMeta } from './orgs';

// Top-right items sit beside a section's heading (lg and up); gutter items wait for 1400px.
const PROFILE_DECOR: readonly FloatItem[] = [
  { kind: 'doodle', icon: Users, size: 36, rotate: 10, className: 'right-[12%] top-[6%]', motion: 'float', from: 'lg' },
  { kind: 'logo', tool: 'python', size: 'sm', className: 'left-[2.5%] bottom-[16%]', delay: '0.7s', from: 'wide' },
];
const FUNCTIONS_DECOR: readonly FloatItem[] = [
  { kind: 'logo', tool: 'javascript', className: 'right-[12%] top-[8%]', delay: '0.4s', from: 'lg' },
  { kind: 'doodle', icon: Rocket, size: 34, rotate: 18, className: 'left-[2.5%] bottom-[14%]', motion: 'float', from: 'wide' },
];

/** One student organization: who it is, its mission in its own words, and what it does. */
export default function OrgSection({ org }: { org: StudentOrgMeta }) {
  return (
    <>
      <AboutSection id="org-profile" title="Organization profile" decor={PROFILE_DECOR}>
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-16">
          <div className="space-y-4">
            <p className="font-display text-[1.25rem] font-bold leading-snug text-ink sm:text-[1.5rem]">{org.description}</p>
            <p className="text-[0.9375rem] leading-relaxed text-ink-soft sm:text-base">{org.overview}</p>
          </div>
          <figure className="relative rounded-blob p-7 shadow-soft sm:p-9" style={{ backgroundColor: org.theme.primary, color: org.theme.onPrimary }}>
            <span
              aria-hidden="true"
              className="absolute -top-5 left-7 flex h-11 w-11 items-center justify-center rounded-full font-display text-[2rem] font-bold leading-none"
              style={{ backgroundColor: org.theme.accent, color: org.theme.heading }}
            >
              “
            </span>
            <blockquote className="font-display text-[1.375rem] font-bold leading-snug sm:text-[1.75rem]">{org.missionQuote}</blockquote>
            <figcaption className="mt-5 text-sm font-semibold opacity-80">{org.shortName} mission</figcaption>
          </figure>
        </div>
      </AboutSection>

      <AboutSection id="org-functions" title={org.functionsHeading} decor={FUNCTIONS_DECOR}>
        <ol className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${org.functions.length > 4 ? 'lg:grid-cols-3' : ''}`}>
          {org.functions.map((fn, index) => (
            <li key={fn.title} className="flex gap-4 rounded-[1.75rem] bg-card p-6 shadow-soft ring-1 ring-line">
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-display text-base font-bold"
                style={{ backgroundColor: org.theme.accent, color: org.theme.heading }}
              >
                {index + 1}
              </span>
              <span>
                <strong className="block font-display text-[1.125rem] font-bold text-ink">{fn.title}</strong>
                <span className="mt-1.5 block text-[0.9375rem] leading-relaxed text-ink-soft">{fn.desc}</span>
              </span>
            </li>
          ))}
        </ol>
      </AboutSection>
    </>
  );
}
