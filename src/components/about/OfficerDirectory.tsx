import React from 'react';
import { ChevronDown, Crown, Mail, Users } from 'lucide-react';
import type { Officer } from '../../types';
import OptimizedImage from '../OptimizedImage';
import type { FloatItem } from '../home/Decor';
import { AboutSection } from './parts';
import { tierExecBoard } from '../../lib/committeeTiers';
import { ACADEMIC_YEARS, STUDENT_ORGS, groupOfficers, initialsOf, type StudentOrgMeta } from './orgs';

const DIRECTORY_DECOR: readonly FloatItem[] = [
  { kind: 'doodle', icon: Crown, size: 36, rotate: -10, className: 'right-[12%] top-[3%]', motion: 'float', from: 'lg' },
  { kind: 'logo', tool: 'vscode', size: 'sm', className: 'left-[2.5%] top-[30%]', delay: '0.5s', from: 'wide' },
  { kind: 'doodle', icon: Users, size: 32, rotate: 12, className: 'right-[2.5%] bottom-[10%]', from: 'wide' },
];

const DISC_TONES = ['bg-sun', 'bg-mint', 'bg-leaf'] as const;

/**
 * One officer: a round photograph on an offset colour disc, then the name, the position, the quote
 * and the email, all always visible (nothing waits for a hover a keyboard cannot give).
 * Photographs load lazily at their display size.
 */
function OfficerCard({ officer, index, large }: { officer: Officer; index: number; large: boolean }) {
  const disc = DISC_TONES[index % DISC_TONES.length];
  // Two to a row on a phone, so a board of twelve is not twelve screens long.
  const box = large ? 'h-32 w-32 sm:h-44 sm:w-44' : 'h-28 w-28 sm:h-36 sm:w-36';
  const photoSize = large ? 352 : 288;
  return (
    <li className="group flex w-[calc(50%-0.5rem)] flex-col items-center text-center sm:w-56 sm:max-w-full" id={`officer-card-${officer.id}`}>
      <div className={`relative shrink-0 transition-transform duration-300 ease-out group-hover:-translate-y-0.5 ${box}`}>
        <span
          aria-hidden="true"
          className={`absolute inset-0 rounded-full ${disc}`}
          style={{ transform: `translate(${index % 2 === 0 ? '-8%' : '8%'}, 7%)` }}
        />
        <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full border-[5px] border-card bg-mint shadow-soft">
          {officer.photoUrl ? (
            <OptimizedImage
              src={officer.photoUrl}
              alt={officer.name}
              width={photoSize}
              height={photoSize}
              className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            />
          ) : (
            <span aria-hidden="true" className="font-display text-3xl font-bold text-forest">{initialsOf(officer.name)}</span>
          )}
        </div>
      </div>
      <h4 className="mt-5 font-display text-base font-bold leading-tight text-ink sm:text-[1.125rem]">{officer.name}</h4>
      <p className="mt-1 text-[0.8125rem] font-semibold text-ink-soft">{officer.position}</p>
      {officer.quote && <p className="mt-2 line-clamp-2 text-[0.8125rem] italic leading-snug text-ink-soft">“{officer.quote}”</p>}
      {officer.email && (
        <a
          href={`mailto:${officer.email}`}
          className="mt-2 inline-flex min-h-11 max-w-full items-center gap-1.5 text-[0.8125rem] font-semibold text-forest underline-offset-4 hover:underline"
        >
          <Mail size={14} aria-hidden="true" className="shrink-0" />
          <span className="truncate">{officer.email}</span>
        </a>
      )}
    </li>
  );
}

function OfficerGroup({ title, officers, large = false }: { title?: React.ReactNode; officers: Officer[]; large?: boolean }) {
  if (officers.length === 0) return null;
  return (
    <div>
      {title && <h3 className="font-display text-[1.375rem] font-bold text-ink">{title}</h3>}
      <ul className={`${title ? 'mt-8' : ''} flex flex-wrap justify-center gap-x-4 gap-y-10 sm:gap-x-8 sm:gap-y-12`}>
        {officers.map((officer, index) => (
          <OfficerCard key={officer.id} officer={officer} index={index} large={large} />
        ))}
      </ul>
    </div>
  );
}

/** The Executive Board as a chart: the chairperson (or president) on top, then the vice chairpersons, then the rest. */
function ExecBoardTiers({ officers }: { officers: Officer[] }) {
  const { head, vice, rest } = tierExecBoard(officers);
  const levels = [{ id: 'head', people: head, large: true }, { id: 'vice', people: vice, large: true }, { id: 'rest', people: rest, large: false }].filter(level => level.people.length > 0);
  if (levels.length === 0) return null;
  return (
    <div>
      <h3 className="font-display text-[1.375rem] font-bold text-ink">Executive Board</h3>
      <div className="mt-8">
        {levels.map((level, position) => (
          <React.Fragment key={level.id}>
            {position > 0 && <div aria-hidden="true" className="mx-auto my-6 h-8 w-0.5 rounded-full bg-line sm:h-10" />}
            <OfficerGroup officers={level.people} large={level.large} />
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

export default function OfficerDirectory({
  officers,
  selectedOrg,
  onSelectOrg,
  selectedTerm,
  onSelectTerm,
}: {
  officers: Officer[];
  selectedOrg: StudentOrgMeta;
  onSelectOrg: (orgId: string) => void;
  selectedTerm: string;
  onSelectTerm: (term: string) => void;
}) {
  const filteredOfficers = officers.filter(o =>
    o.term === selectedTerm &&
    (selectedOrg.id === 'council'
      ? (o.organization === 'Student Council' || !o.organization)
      : o.organization === selectedOrg.dbOrgName)
  );
  const { execBoard, yearReps, execom } = groupOfficers(filteredOfficers);

  return (
    <AboutSection id="officer-directory" title={`${selectedOrg.name} Officers`} decor={DIRECTORY_DECOR} className="bg-card">
      {/* Organization and academic year */}
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="flex flex-wrap items-center gap-1 rounded-[1.75rem] bg-paper p-1.5 ring-1 ring-line sm:rounded-full">
          {STUDENT_ORGS.map(org => {
            const active = selectedOrg.id === org.id;
            return (
              <button
                key={org.id}
                type="button"
                onClick={() => onSelectOrg(org.id)}
                aria-pressed={active}
                className={`flex min-h-11 items-center gap-2 rounded-full py-1 pl-1 pr-4 text-sm font-bold transition-[background-color,color] duration-200 ${active ? 'shadow-soft' : 'text-ink hover:bg-card'}`}
                style={active ? { backgroundColor: org.theme.primary, color: org.theme.onPrimary } : undefined}
              >
                <img src={org.logo} alt="" width={32} height={32} className="h-8 w-8 rounded-full bg-card object-contain" />
                {org.shortName}
              </button>
            );
          })}
        </div>
        <div className="relative inline-flex items-center">
          <select
            aria-label="Officer academic year"
            value={selectedTerm}
            onChange={event => onSelectTerm(event.target.value)}
            className="min-h-12 cursor-pointer appearance-none rounded-full bg-paper py-2 pl-5 pr-10 text-sm font-bold text-ink ring-1 ring-line transition-colors hover:bg-card"
            id="officer-year-select"
          >
            {ACADEMIC_YEARS.map(term => (
              <option key={term} value={term}>AY {term}</option>
            ))}
          </select>
          <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-ink" />
        </div>
      </div>

      {filteredOfficers.length === 0 ? (
        <div className="mt-12 flex max-w-lg flex-col items-start gap-3 rounded-blob bg-paper p-8 ring-1 ring-line">
          <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-mint text-forest">
            <Users size={22} />
          </span>
          <h3 className="font-display text-xl font-bold text-ink">No Officer Records</h3>
          <p className="text-[0.9375rem] leading-relaxed text-ink-soft">No officers have been registered for {selectedOrg.name} in AY {selectedTerm} yet.</p>
        </div>
      ) : (
        <div className="mt-14 space-y-16">
          <ExecBoardTiers officers={execBoard} />
          <OfficerGroup title="Year Level Representatives" officers={yearReps} />
          <OfficerGroup
            title={(
              <span className="inline-flex flex-wrap items-center gap-3">
                Executive Committee
                <span className="rounded-full bg-sun px-3 py-1 font-sans text-xs font-bold text-forest-deep">ExeCom</span>
              </span>
            )}
            officers={execom}
          />
        </div>
      )}
    </AboutSection>
  );
}
