import React, { useState } from 'react';
import { ArrowRight, Archive, ClipboardList, Code, Coins, Cpu, Globe, Heart, Megaphone, Shield, type LucideIcon } from 'lucide-react';
import type { Committee, Officer } from '../../types';
import OptimizedImage from '../OptimizedImage';
import { IconDisc, type FloatItem } from '../home/Decor';
import { committeeHeads } from '../../lib/committeeTiers';
import { AboutSection, NumberedList } from './parts';
import { initialsOf } from './orgs';

const COMMITTEE_ICONS: Record<string, LucideIcon> = {
  logistics: ClipboardList,
  finance: Coins,
  inventory: Archive,
  technical: Cpu,
  'external-affairs': Globe,
  advertising: Megaphone,
  developers: Code,
  welfare: Heart,
};
const iconFor = (slug?: string) => (slug && COMMITTEE_ICONS[slug]) || Shield;

const COMMITTEES_DECOR: readonly FloatItem[] = [
  { kind: 'logo', tool: 'github', className: 'right-[12%] top-[6%]', delay: '0.6s', from: 'lg' },
  { kind: 'doodle', icon: Megaphone, size: 34, rotate: -12, className: 'left-[2.5%] bottom-[14%]', motion: 'float', from: 'wide' },
];

/** Opens the Committees page (App listens for popstate), while a middle-click or copied link still works. */
function openCommitteesPage(event: React.MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.history.pushState(null, '', '/committees');
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0 });
}

/** The Student Council's working committees: pick one to read its head, purpose, duties and members. */
export default function CommitteesPanel({ committees, officers }: { committees: Committee[]; officers: Officer[] }) {
  const [activeId, setActiveId] = useState<string>(committees[0]?.id ?? '');
  const com = committees.find(c => c.id === activeId) ?? committees[0];
  if (!com) return null;

  // An executive can head a committee, and the Welfare Committee is led by every Year Level Representative.
  const heads = committeeHeads({ slug: com.slug, name: com.name, head: com.head }, officers.map(officer => ({ ...officer, committee: officer.committee })));
  const teams = com.teams ?? [];
  const members = com.members ?? [];
  const withoutTeam = members.filter(member => !teams.some(team => team.id === member.teamId));

  return (
    <AboutSection id="committees-directory" title="Committees" decor={COMMITTEES_DECOR}>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:gap-8">
        <div role="group" aria-label="Committees" className="flex flex-wrap gap-2 lg:flex-col lg:flex-nowrap">
          {committees.map(committee => {
            const active = committee.id === com.id;
            const Icon = iconFor(committee.slug);
            return (
              <button
                key={committee.id}
                type="button"
                onClick={() => setActiveId(committee.id)}
                aria-pressed={active}
                className={`flex min-h-12 items-center gap-3 rounded-full py-1.5 pl-1.5 pr-5 text-left text-sm font-bold transition-[background-color,color,transform] duration-200 ease-out active:scale-[0.98] ${
                  active ? 'bg-forest text-paper shadow-soft' : 'bg-card text-ink ring-1 ring-line hover:-translate-y-0.5'
                }`}
              >
                <span aria-hidden="true" className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${active ? 'bg-sun text-forest-deep' : 'bg-mint text-forest'}`}>
                  <Icon size={17} strokeWidth={2.2} />
                </span>
                {committee.name}
              </button>
            );
          })}
        </div>

        <div key={com.id} className="animate-fade-in rounded-blob bg-card p-7 shadow-soft ring-1 ring-line sm:p-10">
          <div className="flex items-center gap-4">
            <IconDisc icon={iconFor(com.slug)} tone="sun" size="lg" />
            <h3 className="font-display text-[1.75rem] font-bold leading-tight text-ink sm:text-[2rem]">{com.name}</h3>
          </div>

          {heads.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-4">
              {heads.map(person => (
                <div key={person.name} className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-mint ring-2 ring-sun">
                    {person.photoUrl ? (
                      <OptimizedImage src={person.photoUrl} alt="" width={88} height={88} className="h-full w-full object-cover" />
                    ) : (
                      <span aria-hidden="true" className="font-display text-sm font-bold text-forest">{initialsOf(person.name)}</span>
                    )}
                  </span>
                  <p className="text-sm text-ink-soft">
                    {person.role ?? "Committee Head"}: <strong className="font-bold text-ink">{person.name}</strong>
                  </p>
                </div>
              ))}
            </div>
          )}

          {com.description && <p className="mt-6 text-[0.9375rem] leading-relaxed text-ink-soft sm:text-base">{com.description}</p>}

          {com.responsibilities.length > 0 && (
            <div className="mt-8">
              <h4 className="font-display text-[1.125rem] font-bold text-ink">Primary Responsibilities</h4>
              <div className="mt-5">
                <NumberedList items={com.responsibilities.map(text => ({ text }))} />
              </div>
            </div>
          )}

          {(teams.length > 0 || members.length > 0) && (
            <div className="mt-8">
              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <h4 className="font-display text-[1.125rem] font-bold text-ink">{members.length > 0 ? 'Members' : 'Teams'}</h4>
                {members.length > 0 && (
                  <a href="/committees" onClick={openCommitteesPage} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-forest underline-offset-4 hover:underline">
                    Meet everyone with photos <ArrowRight size={15} aria-hidden="true" />
                  </a>
                )}
              </div>
              {withoutTeam.length > 0 && <div className="mt-4"><MemberList members={withoutTeam} /></div>}
              {teams.length > 0 && (
                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {teams.map(team => {
                    const people = members.filter(member => member.teamId === team.id);
                    return (
                      <div key={team.id} className="rounded-[1.25rem] bg-paper p-5">
                        <h5 className="font-display text-base font-bold text-ink">{team.name}</h5>
                        {team.description && <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-ink-soft">{team.description}</p>}
                        {people.length > 0 && <div className="mt-4"><MemberList members={people} stacked /></div>}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </AboutSection>
  );
}

/** Names and roles only here, with no contact details. Photos are on the Committees page. */
function MemberList({ members, stacked = false }: { members: NonNullable<Committee['members']>; stacked?: boolean }) {
  return (
    <ul className={`grid grid-cols-1 gap-x-6 gap-y-3 ${stacked ? '' : 'sm:grid-cols-2 xl:grid-cols-3'}`}>
      {members.map(member => (
        <li key={member.id} className="text-[0.9375rem] leading-snug">
          <span className="block font-semibold text-ink">{member.name}</span>
          {member.role.toLowerCase() !== 'member' && <span className="block text-[0.8125rem] text-ink-soft">{member.role}</span>}
        </li>
      ))}
    </ul>
  );
}
