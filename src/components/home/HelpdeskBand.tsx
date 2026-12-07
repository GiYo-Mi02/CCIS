import React from 'react';
import { Mail, MapPin } from 'lucide-react';
import { PillButton } from './Decor';
import { HOME_MEDIA } from './media';

interface HelpdeskBandProps {
  onMessage: () => void;
}

/** The officer helpdesk: its details and button over a darkened photograph of CCIS students. */
export default function HelpdeskBand({ onMessage }: HelpdeskBandProps) {
  return (
    <section
      className="group relative isolate flex min-h-120 flex-col justify-end overflow-hidden rounded-blob bg-forest-deep shadow-lift lg:max-h-176"
      id="helpdesk"
      aria-labelledby="helpdesk-title"
    >
      <img
        src={HOME_MEDIA.hackathonTeam.src}
        width={HOME_MEDIA.hackathonTeam.width}
        height={HOME_MEDIA.hackathonTeam.height}
        alt="CCIS students giving a thumbs up in front of a UMak CCIS Student Council slide"
        loading="lazy"
        decoding="async"
        className="absolute inset-x-0 top-0 -z-20 h-[82%] w-full object-cover object-[32%_center] transition-transform duration-700 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
      />
      {/* Darkens the photograph, most at the bottom where the text sits. */}
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-linear-to-t from-forest-deep from-18% via-forest-deep/70 via-48% to-forest-deep/20" />
      <div className="flex flex-col gap-5 p-7 sm:p-10">
        <h2 id="helpdesk-title" className="font-display text-[2.125rem] font-bold leading-tight text-white sm:text-[2.75rem]">
          Officer Helpdesk
        </h2>
        <ul className="space-y-2.5 text-[0.9375rem] font-medium text-white/90">
          <li className="flex items-center gap-2.5">
            <Mail size={17} aria-hidden="true" className="shrink-0 text-sun" />
            <span className="min-w-0 wrap-anywhere">umakccissc@umak.edu.ph</span>
          </li>
          <li className="flex items-start gap-2.5">
            <MapPin size={17} aria-hidden="true" className="mt-0.5 shrink-0 text-sun" />
            CCIS Student Council, Admin Building, 5th Floor
          </li>
        </ul>
        <div>
          <PillButton onClick={onMessage} tone="sun">
            Message Support
          </PillButton>
        </div>
      </div>
    </section>
  );
}
