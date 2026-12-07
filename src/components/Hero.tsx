import React, { useCallback, useState } from 'react';
import { Braces, Code2, Cpu, GraduationCap, Landmark, Orbit, Rocket, Satellite, Wifi, type LucideIcon } from 'lucide-react';
import { CurlyArrow, Doodle, FloatingDecor, IconDisc, PillButton, Swash, TextLink, type FloatItem } from './home/Decor';
import { MomentFrame, MomentModal } from './home/HeroMoments';
import { useHeroMoments } from './home/heroMomentsStore';
import { SeasonalGreeting, SeasonalHeroDecor } from './seasonal/SeasonalLayer';

interface HeroProps {
  onLearnMoreClick: () => void;
  onAnnouncementsClick: () => void;
}

/** One real fact beside the photographs: a big figure and the line that explains it. */
function HeroFact({ icon, value, label, className = '' }: { icon: LucideIcon; value: string; label: string; className?: string }) {
  return (
    <div className={`flex max-w-68 items-start gap-3 text-left ${className}`}>
      <IconDisc icon={icon} tone="mint" size="sm" className="mt-1" />
      <div>
        <p className="font-display text-[2rem] font-bold leading-none text-ink">{value}</p>
        <p className="mt-1.5 text-sm leading-snug text-ink-soft">{label}</p>
      </div>
    </div>
  );
}

/** A small white icon chip that floats against a photograph. */
function FloatChip({ icon: Icon, className = '', delay = '0s' }: { icon: LucideIcon; className?: string; delay?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`animate-bob absolute z-10 flex h-11 w-11 items-center justify-center rounded-full bg-card text-forest shadow-soft ${className}`}
      style={{ animationDelay: delay }}
    >
      <Icon size={20} strokeWidth={2} />
    </span>
  );
}

const FACTS = {
  programs: { icon: GraduationCap, value: '5', label: 'Program offerings, from B.S. tracks to diplomas' },
  founded: { icon: Landmark, value: 'Est. 1972', label: 'Public University of the City of Makati' },
};

const HERO_CHIPS: readonly FloatItem[] = [
  { kind: 'logo', tool: 'python', className: 'left-[2.5%] top-[28%]', delay: '0.2s', from: 'wide' },
  { kind: 'logo', tool: 'github', className: 'right-[2.5%] top-[40%]', delay: '1s', from: 'wide' },
  { kind: 'logo', tool: 'javascript', size: 'sm', className: 'left-[2.5%] bottom-[14%]', delay: '1.6s', from: 'wide' },
  { kind: 'logo', tool: 'vscode', size: 'sm', className: 'right-[9%] top-[17%]', delay: '0.7s', from: 'md' },
];

const COMPACT_TONES = ['sun', 'mint', 'leaf', 'sun'] as const;
const COMPACT_ANGLES = [-2, 1.5, 1.5, -2];

/**
 * The home hero: the tagline, the college, the two actions, and four event photographs (edited in
 * the admin console's Home Hero Moments) that each open the story of the moment.
 */
export default function Hero({ onLearnMoreClick, onAnnouncementsClick }: HeroProps) {
  const moments = useHeroMoments();
  const [open, setOpen] = useState<{ index: number; trigger: HTMLElement } | null>(null);
  const openMoment = useCallback((index: number, trigger: HTMLElement) => setOpen({ index, trigger }), []);
  const closeMoment = useCallback(() => setOpen(null), []);

  return (
    <section
      className="relative isolate flex w-full items-center overflow-hidden bg-paper"
      id="hero-section"
      style={{ minHeight: 'clamp(36rem, calc(100svh - 4rem), 56rem)' }}
    >
      {/* Seasonal moment (snowman, parol, Santa's sleigh at Christmas), behind everything else */}
      <SeasonalHeroDecor />

      {/* Line doodles on the ground */}
      <Doodle icon={Braces} size={40} rotate={-14} className="left-[6%] top-[9%] hidden sm:block" />
      <Doodle icon={Satellite} size={40} rotate={18} className="right-[7%] top-[8%] hidden sm:block" />
      <Doodle icon={Orbit} size={46} rotate={-8} className="right-[30%] bottom-[7%] hidden xl:block" />
      <Doodle icon={Cpu} size={34} rotate={10} className="left-[33%] top-[12%] hidden xl:block" />
      <Doodle icon={Rocket} size={36} rotate={24} className="right-[4%] bottom-[5%] hidden md:block" />
      <Doodle icon={Wifi} size={30} rotate={-20} className="left-[3%] top-[48%] hidden md:block" />

      {/* Real tools of the trade, bobbing in the gutters (clear of the seasonal parol and snowman) */}
      <FloatingDecor items={HERO_CHIPS} />

      <div
        className="relative mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-y-10 px-4 sm:px-6 lg:px-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,36rem)_minmax(0,1fr)] xl:gap-x-8"
        style={{ paddingBlock: 'clamp(2.5rem, 7svh, 5rem)' }}
      >
        {/* Words and actions */}
        <div className="flex flex-col items-center text-center xl:col-start-2 xl:row-start-1">
          <SeasonalGreeting className="animate-rise mb-5" />
          <h1
            className="animate-rise font-display font-bold leading-[0.98] tracking-[-0.02em] text-ink"
            style={{ fontSize: 'clamp(3rem, 6.4vw, 5.75rem)' }}
          >
            Code. Create.<br />
            <span className="relative inline-block text-forest">
              Connect.
              <Swash className="-bottom-2 left-[2%] h-[0.22em] w-[96%] -z-10" />
            </span>
          </h1>

          <p
            className="animate-rise mt-6 rounded-full bg-card px-4 py-2 text-[0.8125rem] font-semibold text-ink shadow-soft sm:text-sm"
            style={{ animationDelay: '120ms' }}
          >
            College of Computing and Information Sciences
          </p>

          <div
            className="animate-rise mt-7 flex flex-col items-center gap-2 sm:flex-row sm:gap-5"
            style={{ animationDelay: '220ms' }}
          >
            <PillButton onClick={onAnnouncementsClick} id="hero-cta-announcements">
              Explore bulletins
            </PillButton>
            <TextLink onClick={onLearnMoreClick} id="hero-cta-learn-more" className="text-forest">
              About the Council
            </TextLink>
          </div>

          <p
            className="animate-rise mt-6 max-w-md text-[0.9375rem] leading-relaxed text-ink-soft sm:text-base"
            style={{ animationDelay: '320ms' }}
          >
            The central platform for all College of Computing and Information Sciences student initiatives, announcements, events, and dynamic representative helpdesks.
          </p>
        </div>

        {/* Left side (xl): moment 1 large and high, moment 2 smaller and lower, then a fact */}
        <div className="relative hidden h-136 xl:col-start-1 xl:row-start-1 xl:block">
          <div className="animate-pop absolute left-0 top-0 w-full" style={{ animationDelay: '160ms' }}>
            <MomentFrame moment={moments[0]} tone="sun" offset="left" rotate={-2} onOpen={trigger => openMoment(0, trigger)} />
          </div>
          <div className="animate-pop absolute right-0 top-54 w-[80%]" style={{ animationDelay: '300ms' }}>
            <MomentFrame moment={moments[1]} tone="mint" offset="right" rotate={2} onOpen={trigger => openMoment(1, trigger)} />
          </div>
          <div className="absolute bottom-0 left-0">
            <CurlyArrow className="-top-10 left-24 h-10 w-20 rotate-12" />
            <HeroFact {...FACTS.programs} />
          </div>
        </div>

        {/* Right side (xl): moment 3 smaller and high, moment 4 large and lower, then a fact */}
        <div className="relative hidden h-136 xl:col-start-3 xl:row-start-1 xl:block">
          <div className="animate-pop absolute left-0 top-2 w-[80%]" style={{ animationDelay: '380ms' }}>
            <MomentFrame moment={moments[2]} tone="sun" offset="left" rotate={-1.5} onOpen={trigger => openMoment(2, trigger)} />
          </div>
          <div className="animate-pop absolute right-0 top-44 w-full" style={{ animationDelay: '240ms' }}>
            <MomentFrame moment={moments[3]} tone="leaf" offset="right" rotate={1.5} onOpen={trigger => openMoment(3, trigger)} />
            <FloatChip icon={Code2} className="-left-4 -top-4" delay="0.8s" />
          </div>
          <div className="absolute bottom-0 right-0">
            <CurlyArrow flip className="-top-10 right-28 h-10 w-20" />
            <HeroFact {...FACTS.founded} />
          </div>
        </div>

        {/* Below xl: the four moments in a staggered two-by-two, then both facts */}
        <div className="flex flex-col items-center gap-10 xl:hidden">
          <div className="grid w-full max-w-xl grid-cols-2 gap-x-5 gap-y-9 sm:gap-x-8">
            {moments.map((moment, index) => (
              <div
                key={moment.slot}
                className={`animate-pop ${index % 2 === 1 ? 'mt-7 sm:mt-10' : ''}`}
                style={{ animationDelay: `${160 + index * 80}ms` }}
              >
                <MomentFrame
                  moment={moment}
                  tone={COMPACT_TONES[index]}
                  offset={index % 2 === 0 ? 'left' : 'right'}
                  rotate={COMPACT_ANGLES[index]}
                  onOpen={trigger => openMoment(index, trigger)}
                />
              </div>
            ))}
          </div>
          <div className="grid w-full max-w-md grid-cols-1 gap-5 min-[420px]:grid-cols-2">
            <HeroFact {...FACTS.programs} />
            <HeroFact {...FACTS.founded} />
          </div>
        </div>

        {open && (
          <MomentModal
            moments={moments}
            index={open.index}
            onIndexChange={index => setOpen(current => (current ? { ...current, index } : current))}
            onClose={closeMoment}
            returnFocusTo={open.trigger}
          />
        )}
      </div>
    </section>
  );
}
