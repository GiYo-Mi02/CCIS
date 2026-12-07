import React, { useEffect, useRef, useState } from 'react';
import { Award, Braces, Check, ChevronDown, Cpu, Network, Users } from 'lucide-react';
import { FloatingDecor, type FloatItem } from '../home/Decor';
import { HOME_MEDIA } from '../home/media';
import { LogoDisc } from './parts';
import { STUDENT_ORGS, type AboutSubTab, type StudentOrgMeta } from './orgs';

const HEADER_DECOR: Record<AboutSubTab, readonly FloatItem[]> = {
  umak: [
    { kind: 'doodle', icon: Award, size: 38, rotate: -12, className: 'left-[2.5%] top-[40%]', motion: 'float', from: 'wide' },
    { kind: 'logo', tool: 'github', className: 'left-[46%] top-[6%]', delay: '0.4s', from: 'lg' },
    { kind: 'doodle', icon: Network, size: 34, rotate: 14, className: 'right-[2.5%] bottom-[14%]', motion: 'float', from: 'wide' },
  ],
  college: [
    { kind: 'doodle', icon: Braces, size: 40, rotate: -14, className: 'left-[2.5%] top-[40%]', motion: 'float', from: 'wide' },
    { kind: 'logo', tool: 'python', className: 'left-[46%] top-[6%]', delay: '0.2s', from: 'lg' },
    { kind: 'logo', tool: 'java', size: 'sm', className: 'right-[2.5%] bottom-[14%]', delay: '1.1s', from: 'wide' },
    { kind: 'doodle', icon: Cpu, size: 32, rotate: 10, className: 'left-[40%] bottom-[5%]', motion: 'float', from: 'lg' },
  ],
  org: [
    { kind: 'doodle', icon: Users, size: 38, rotate: -10, className: 'left-[2.5%] top-[40%]', motion: 'float', from: 'wide' },
    { kind: 'logo', tool: 'vscode', className: 'left-[46%] top-[6%]', delay: '0.3s', from: 'lg' },
    { kind: 'logo', tool: 'figma', size: 'sm', className: 'right-[2.5%] bottom-[14%]', delay: '1.4s', from: 'wide' },
  ],
};

/** The heading of each sub-tab: the official name, the line under it and one fact. */
function headingFor(tab: AboutSubTab, org: StudentOrgMeta) {
  if (tab === 'umak') {
    return {
      title: 'University of Makati',
      line: 'Public University of the City of Makati • Established 1972',
    };
  }
  if (tab === 'college') {
    return {
      title: 'College of Computing and Information Sciences',
      line: '(formerly College of Computer Science)',
    };
  }
  return { title: org.name, line: org.tagline ?? org.description };
}

const tabButton = (active: boolean) =>
  `flex min-h-12 items-center gap-2 rounded-full py-1.5 pl-1.5 pr-4 text-left transition-[background-color,color,transform] duration-200 ease-out active:scale-[0.97] ${
    active ? 'bg-forest text-paper shadow-soft' : 'text-ink hover:bg-paper'
  }`;

export default function AboutHeader({
  activeTab,
  selectedOrg,
  onSelectTab,
  onSelectOrg,
}: {
  activeTab: AboutSubTab;
  selectedOrg: StudentOrgMeta;
  onSelectTab: (tab: AboutSubTab) => void;
  onSelectOrg: (orgId: string) => void;
}) {
  const [isOrgMenuOpen, setIsOrgMenuOpen] = useState(false);
  const orgMenuRef = useRef<HTMLDivElement>(null);
  const heading = headingFor(activeTab, selectedOrg);

  useEffect(() => {
    if (!isOrgMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!orgMenuRef.current?.contains(event.target as Node)) setIsOrgMenuOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOrgMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOrgMenuOpen]);

  return (
    <section className="relative isolate overflow-hidden bg-paper px-4 sm:px-6 lg:px-8" id="about-mission" aria-labelledby="about-title">
      <FloatingDecor items={HEADER_DECOR[activeTab]} />

      <div
        className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16"
        style={{ paddingBlock: 'clamp(2.5rem, 7svh, 5rem)' }}
      >
        <div className="flex flex-col items-start">
          {/* The three ways into About: the university, the college, and the student organizations */}
          {/* z-20: the heading below also animates (its own stacking context) and would cover the menu */}
          <div ref={orgMenuRef} className="animate-rise relative z-20 w-full max-w-full">
            <div className="w-fit flex max-w-full flex-wrap items-center gap-1 rounded-[1.75rem] bg-card p-1.5 shadow-soft ring-1 ring-line sm:rounded-full">
              <button
                type="button"
                onClick={() => onSelectTab('umak')}
                className={tabButton(activeTab === 'umak')}
                id="pagination-btn-umak"
                aria-pressed={activeTab === 'umak'}
              >
                <img src={HOME_MEDIA.sealUmak} alt="" width={36} height={36} className="h-9 w-9 rounded-full bg-card object-contain" />
                <span className="text-sm font-bold">UMak</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectTab('college')}
                className={tabButton(activeTab === 'college')}
                id="pagination-btn-college"
                aria-pressed={activeTab === 'college'}
              >
                <img src={HOME_MEDIA.sealCcis} alt="" width={36} height={36} className="h-9 w-9 rounded-full bg-card object-contain" />
                <span className="text-sm font-bold">CCIS</span>
              </button>
              <button
                type="button"
                onClick={() => setIsOrgMenuOpen(open => !open)}
                className={tabButton(activeTab === 'org')}
                id="pagination-btn-org"
                aria-haspopup="menu"
                aria-expanded={isOrgMenuOpen}
                aria-controls="student-org-menu"
              >
                <span className="flex -space-x-2.5" aria-hidden="true">
                  {STUDENT_ORGS.map(org => (
                    <img
                      key={org.id}
                      src={org.logo}
                      alt=""
                      width={36}
                      height={36}
                      className="h-9 w-9 rounded-full border-2 border-card bg-card object-contain"
                    />
                  ))}
                </span>
                <span className="text-sm font-bold">More Orgs</span>
                <ChevronDown size={16} aria-hidden="true" className={`shrink-0 transition-transform duration-200 ${isOrgMenuOpen ? 'rotate-180' : ''}`} />
              </button>
            </div>

            {isOrgMenuOpen && (
              <div
                id="student-org-menu"
                role="menu"
                aria-label="Student organizations"
                className="animate-fade-in absolute left-0 top-[calc(100%+0.75rem)] z-50 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-[1.75rem] bg-card p-2 shadow-lift ring-1 ring-line"
              >
                <p className="px-3 pb-2 pt-2 text-[0.8125rem] font-semibold text-ink-soft">Choose an official CCIS organization</p>
                {STUDENT_ORGS.map(org => {
                  const isSelected = activeTab === 'org' && selectedOrg.id === org.id;
                  return (
                    <button
                      key={org.id}
                      type="button"
                      role="menuitem"
                      aria-current={isSelected ? 'page' : undefined}
                      onClick={() => {
                        onSelectOrg(org.id);
                        setIsOrgMenuOpen(false);
                      }}
                      className={`flex min-h-16 w-full items-center gap-3 rounded-[1.25rem] p-2.5 text-left transition-colors duration-200 ${isSelected ? 'bg-mint' : 'hover:bg-paper'}`}
                    >
                      <span className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-card ${org.logoRound ? '' : 'p-1'}`} style={{ boxShadow: `0 0 0 2px ${org.theme.accent}` }}>
                        <img src={org.logo} alt={`${org.name} logo`} width={40} height={40} className={`h-full w-full ${org.logoRound ? 'scale-[1.14] object-cover' : 'object-contain'}`} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-display text-[0.9375rem] font-bold leading-tight text-ink">{org.name}</span>
                        <span className="mt-0.5 block truncate text-[0.8125rem] text-ink-soft">{org.tagline ?? org.shortName}</span>
                      </span>
                      {isSelected && <Check size={18} aria-hidden="true" className="shrink-0 text-forest" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <h1
            id="about-title"
            key={heading.title}
            className="animate-rise mt-8 max-w-3xl font-display font-bold leading-[1.02] tracking-[-0.02em] text-ink"
            style={{ fontSize: 'clamp(2.5rem, 5.2vw, 4.5rem)', animationDelay: '100ms' }}
          >
            {heading.title}
          </h1>
          <p
            className="animate-rise mt-5 max-w-xl rounded-full bg-card px-4 py-2 text-[0.8125rem] font-semibold text-ink shadow-soft sm:text-sm"
            style={{ animationDelay: '200ms' }}
          >
            {heading.line}
          </p>
        </div>

        {/* The emblem of the sub-tab, on its colour disc */}
        <div className="animate-pop relative mx-auto lg:mx-0" style={{ animationDelay: '220ms' }}>
          {activeTab === 'umak' && (
            <LogoDisc src={HOME_MEDIA.sealUmak} alt="University of Makati seal" sizeClass="h-48 w-48 sm:h-60 sm:w-60 lg:h-72 lg:w-72" discColor="var(--color-sun)" />
          )}
          {activeTab === 'college' && (
            <LogoDisc src={HOME_MEDIA.sealCcis} alt="College of Computing and Information Sciences seal" sizeClass="h-48 w-48 sm:h-60 sm:w-60 lg:h-72 lg:w-72" discColor="var(--color-sun)" />
          )}
          {activeTab === 'org' && (
            <LogoDisc src={selectedOrg.logo} alt={`${selectedOrg.name} logo`} sizeClass="h-48 w-48 sm:h-60 sm:w-60 lg:h-72 lg:w-72" discColor={selectedOrg.theme.accent} offset="right" round={selectedOrg.logoRound} />
          )}
        </div>
      </div>
    </section>
  );
}
