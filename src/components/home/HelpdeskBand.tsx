import React from 'react';
import { Mail, MapPin } from 'lucide-react';
import { PillButton } from './Decor';
import { HOME_MEDIA } from './media';

interface HelpdeskBandProps {
  onMessage: () => void;
}

/** The closing band: the officer helpdesk on gold beside CCIS students at work. */
export default function HelpdeskBand({ onMessage }: HelpdeskBandProps) {
  return (
    <section className="bg-paper px-4 pb-14 pt-4 sm:px-6 sm:pb-20 lg:px-8" id="helpdesk" aria-labelledby="helpdesk-title">
      <div className="mx-auto grid max-w-7xl grid-cols-1 overflow-hidden rounded-blob bg-sun shadow-lift lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="flex flex-col justify-center gap-5 p-7 sm:p-10 lg:p-14">
          <h2 id="helpdesk-title" className="font-display text-[2.125rem] font-bold leading-tight text-forest-deep sm:text-[2.75rem]">
            Officer Helpdesk
          </h2>
          <ul className="space-y-2.5 text-[0.9375rem] font-medium text-forest-deep/85">
            <li className="flex items-center gap-2.5">
              <Mail size={17} aria-hidden="true" className="shrink-0" />
              umakccissc@umak.edu.ph
            </li>
            <li className="flex items-start gap-2.5">
              <MapPin size={17} aria-hidden="true" className="mt-0.5 shrink-0" />
              CCIS Student Council, Admin Building, 5th Floor
            </li>
          </ul>
          <div>
            <PillButton onClick={onMessage} tone="forest">
              Message Support
            </PillButton>
          </div>
        </div>
        <div className="group relative min-h-60 overflow-hidden sm:min-h-76">
          <img
            src={HOME_MEDIA.hackathonTeam.src}
            width={HOME_MEDIA.hackathonTeam.width}
            height={HOME_MEDIA.hackathonTeam.height}
            alt="CCIS students giving a thumbs up in front of a UMak CCIS Student Council slide"
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
          />
        </div>
      </div>
    </section>
  );
}
