import React from 'react';
import { ArrowRight, type LucideIcon } from 'lucide-react';

/** A line doodle scattered on the page ground: a lucide outline, decorative only. */
export function Doodle({
  icon: Icon,
  className = '',
  size = 34,
  rotate = 0,
  tone = 'forest',
  positioned = true,
}: {
  icon: LucideIcon;
  className?: string;
  size?: number;
  rotate?: number;
  /** forest on the cream ground, paper on a green band. */
  tone?: 'forest' | 'paper';
  /** False when a wrapper (FloatingDecor) places and moves it. */
  positioned?: boolean;
}) {
  return (
    <Icon
      aria-hidden="true"
      focusable="false"
      size={size}
      strokeWidth={1.4}
      className={`pointer-events-none select-none ${positioned ? 'absolute' : 'block'} ${tone === 'paper' ? 'text-paper/25' : 'text-forest/30'} ${className}`}
      style={{ transform: `rotate(${rotate}deg)` }}
    />
  );
}

/**
 * Real logos of tools CCIS students work with, for the floating chips. The files are the CC0
 * "logos" set fetched once into public/icons/tools (credits in icons-credits.json there); width and
 * height are each file's drawn box at a 40px height. Edit this list to change which tools float.
 */
export const TOOL_LOGOS = {
  python: { file: 'python.svg', name: 'Python', w: 40, h: 40 },
  java: { file: 'java.svg', name: 'Java', w: 30, h: 40 },
  cplusplus: { file: 'c-plusplus.svg', name: 'C++', w: 36, h: 40 },
  javascript: { file: 'javascript.svg', name: 'JavaScript', w: 40, h: 40 },
  html: { file: 'html-5.svg', name: 'HTML5', w: 28, h: 40 },
  mysql: { file: 'mysql.svg', name: 'MySQL', w: 40, h: 39 },
  vscode: { file: 'visual-studio-code.svg', name: 'VS Code', w: 40, h: 40 },
  github: { file: 'github.svg', name: 'GitHub', w: 40, h: 39 },
  figma: { file: 'figma.svg', name: 'Figma', w: 27, h: 40 },
  linux: { file: 'linux-tux.svg', name: 'Linux', w: 34, h: 40 },
} as const;

export type ToolId = keyof typeof TOOL_LOGOS;

/** A white round chip that holds one real tool logo in its own colours. */
export function ToolChip({ tool, size = 'md' }: { tool: ToolId; size?: 'sm' | 'md' }) {
  const logo = TOOL_LOGOS[tool];
  const glyph = size === 'sm' ? 20 : 24;
  return (
    <span className={`flex items-center justify-center rounded-full bg-card shadow-soft ring-1 ring-line ${size === 'sm' ? 'h-10 w-10' : 'h-12 w-12'}`}>
      <img
        src={`/icons/tools/${logo.file}`}
        alt=""
        width={Math.round((logo.w / logo.h) * glyph)}
        height={glyph}
        loading="lazy"
        decoding="async"
        draggable={false}
      />
    </span>
  );
}

type FloatPlacement = {
  /** Position utilities in percentages, e.g. "left-[6%] top-[12%]". */
  className: string;
  motion?: 'still' | 'bob' | 'float';
  /** Animation delay, so neighbours never move in step. */
  delay?: string;
  /** Shown on phones too; most items wait for the sm breakpoint. At most two a section. */
  phone?: boolean;
  /**
   * Wait for a wider screen. 'wide' (1400px) is for items in the side gutters: from there the
   * margin beside the 80rem container is wide enough to hold a chip without touching content.
   */
  from?: 'md' | 'lg' | 'xl' | 'wide';
};

const SHOW_FROM = {
  phone: 'block',
  sm: 'hidden sm:block',
  md: 'hidden md:block',
  lg: 'hidden lg:block',
  xl: 'hidden xl:block',
  wide: 'hidden min-[1400px]:block',
} as const;

export type FloatItem = FloatPlacement &
  (
    | { kind: 'doodle'; icon: LucideIcon; size?: number; rotate?: number }
    | { kind: 'logo'; tool: ToolId; size?: 'sm' | 'md' }
  );

/**
 * The floating layer of a section: faint line doodles and white chips with real tool logos, in the
 * gutters around the content. Decorative only: hidden from assistive technology and the pointer.
 * The section must be `relative` (with `isolate` or `overflow-hidden`), and its content `relative`
 * after this layer so it paints above it. Motion rests under reduced motion, while the splash is
 * up, and when the visitor turns the moving effects off (index.css, .float-decor rules).
 */
export function FloatingDecor({ items, tone = 'forest' }: { items: readonly FloatItem[]; tone?: 'forest' | 'paper' }) {
  return (
    <div aria-hidden="true" className="float-decor pointer-events-none absolute inset-0 select-none overflow-hidden">
      {items.map((item, index) => {
        const motion = item.motion === 'still' ? '' : item.motion === 'float' ? 'animate-float' : 'animate-bob';
        const style = {
          animationDelay: item.motion === 'float' ? undefined : item.delay,
          '--float-delay': item.delay ?? `${index * -1.3}s`,
          '--float-dur': `${5.5 + (index % 3) * 0.9}s`,
        } as React.CSSProperties;
        return (
          <span
            key={index}
            className={`absolute ${SHOW_FROM[item.from ?? (item.phone ? 'phone' : 'sm')]} ${motion} ${item.className}`}
            style={style}
          >
            {item.kind === 'doodle' ? (
              <Doodle icon={item.icon} size={item.size} rotate={item.rotate} tone={tone} positioned={false} />
            ) : (
              <ToolChip tool={item.tool} size={item.size} />
            )}
          </span>
        );
      })}
    </div>
  );
}

/** A hand-drawn looping arrow that points from a photograph to its fact. */
export function CurlyArrow({ className = '', flip = false }: { className?: string; flip?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 96 48"
      fill="none"
      className={`pointer-events-none absolute text-forest/45 ${className}`}
      style={flip ? { transform: 'scaleX(-1)' } : undefined}
    >
      <path
        d="M4 10c14 22 30 30 44 22 9-5 6-17-3-13-10 5-2 24 22 22 9-1 16-5 21-11"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M80 22l8 7-10 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The gold brush stroke under a headline word; it draws itself once on load. */
export function Swash({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 300 24"
      preserveAspectRatio="none"
      fill="none"
      className={`pointer-events-none absolute ${className}`}
    >
      <path
        className="animate-draw"
        pathLength={1}
        d="M4 16C70 6 160 4 296 12"
        stroke="var(--color-sun)"
        strokeWidth="9"
        strokeLinecap="round"
      />
    </svg>
  );
}

type PillTone = 'forest' | 'sun' | 'paper';

/**
 * Each tone and the colours it swaps to on hover: the body and the disc trade places, so the
 * change reads clearly after the arrow has skidded through.
 */
const PILL_TONES: Record<PillTone, { body: string; disc: string }> = {
  forest: {
    body: 'bg-forest text-paper hover:bg-sun hover:text-forest-deep focus-visible:bg-sun focus-visible:text-forest-deep',
    disc: 'bg-sun text-forest-deep group-hover:bg-forest group-hover:text-sun group-focus-visible:bg-forest group-focus-visible:text-sun',
  },
  sun: {
    body: 'bg-sun text-forest-deep hover:bg-forest hover:text-paper focus-visible:bg-forest focus-visible:text-paper',
    disc: 'bg-forest text-sun group-hover:bg-sun group-hover:text-forest-deep group-focus-visible:bg-sun group-focus-visible:text-forest-deep',
  },
  paper: {
    body: 'bg-card text-forest hover:bg-forest hover:text-paper focus-visible:bg-forest focus-visible:text-paper',
    disc: 'bg-sun text-forest-deep',
  },
};

/**
 * The arrow inside a round disc: on hover it skids out to the right and a second arrow slides in
 * from the left. Reduced motion keeps one still arrow.
 */
export function SkidArrow({ size = 17, strokeWidth = 2.5 }: { size?: number; strokeWidth?: number }) {
  return (
    <span aria-hidden="true" className="relative flex h-full w-full items-center justify-center overflow-hidden">
      <ArrowRight
        size={size}
        strokeWidth={strokeWidth}
        className="transition-transform duration-300 ease-[cubic-bezier(0.65,0,0.35,1)] group-hover:translate-x-[180%] group-focus-visible:translate-x-[180%] motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-focus-visible:translate-x-0"
      />
      <ArrowRight
        size={size}
        strokeWidth={strokeWidth}
        className="absolute translate-x-[-180%] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-0 group-hover:delay-150 group-focus-visible:translate-x-0 group-focus-visible:delay-150 motion-reduce:hidden"
      />
    </span>
  );
}

/** The one button shape: a pill whose arrow skids through its disc on hover, then the colours swap. */
export function PillButton({
  children,
  onClick,
  tone = 'forest',
  id,
  className = '',
}: {
  children: React.ReactNode;
  onClick: () => void;
  tone?: PillTone;
  id?: string;
  className?: string;
}) {
  const t = PILL_TONES[tone];
  return (
    <button
      type="button"
      id={id}
      onClick={onClick}
      className={`group inline-flex min-h-12 items-center gap-3 rounded-full py-1.5 pl-6 pr-1.5 text-[0.9375rem] font-bold shadow-soft outline-offset-4 transition-[background-color,color,transform,box-shadow] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-lift active:translate-y-0 active:scale-[0.97] delay-[0ms] hover:delay-[180ms,180ms,0ms,0ms] focus-visible:delay-[180ms,180ms,0ms,0ms] motion-reduce:hover:delay-[0ms] ${t.body} ${className}`}
    >
      <span>{children}</span>
      <span
        aria-hidden="true"
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-300 ease-out delay-[0ms] group-hover:delay-180 group-focus-visible:delay-180 motion-reduce:group-hover:delay-[0ms] ${t.disc}`}
      >
        <SkidArrow />
      </span>
    </button>
  );
}

/** The same pill as PillButton, as a link to another site (opens in a new tab). */
export function PillLink({
  children,
  href,
  tone = 'forest',
  className = '',
}: {
  children: React.ReactNode;
  href: string;
  tone?: PillTone;
  className?: string;
}) {
  const t = PILL_TONES[tone];
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`group inline-flex min-h-12 items-center gap-3 rounded-full py-1.5 pl-6 pr-1.5 text-[0.9375rem] font-bold shadow-soft outline-offset-4 transition-[background-color,color,transform,box-shadow] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-lift active:translate-y-0 active:scale-[0.97] delay-[0ms] hover:delay-[180ms,180ms,0ms,0ms] focus-visible:delay-[180ms,180ms,0ms,0ms] motion-reduce:hover:delay-[0ms] ${t.body} ${className}`}
    >
      <span>{children}</span>
      <span
        aria-hidden="true"
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-300 ease-out delay-[0ms] group-hover:delay-180 group-focus-visible:delay-180 motion-reduce:group-hover:delay-[0ms] ${t.disc}`}
      >
        <SkidArrow />
      </span>
    </a>
  );
}

/** A text action whose underline draws in on hover. */
export function TextLink({
  children,
  onClick,
  id,
  className = '',
}: {
  children: React.ReactNode;
  onClick: () => void;
  id?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      id={id}
      onClick={onClick}
      className={`group inline-flex min-h-11 items-center gap-1.5 text-[0.9375rem] font-bold ${className}`}
    >
      <span className="bg-[linear-gradient(currentColor,currentColor)] bg-size-[0%_2px] bg-bottom-left bg-no-repeat pb-0.5 transition-[background-size] duration-300 ease-out group-hover:bg-size-[100%_2px]">
        {children}
      </span>
      <span aria-hidden="true" className="h-4 w-4 shrink-0">
        <SkidArrow size={16} />
      </span>
    </button>
  );
}

/** A round icon chip in one of the page's colours. */
export function IconDisc({
  icon: Icon,
  tone = 'sun',
  size = 'md',
  className = '',
}: {
  icon: LucideIcon;
  tone?: 'sun' | 'leaf' | 'forest' | 'mint' | 'card';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const tones = {
    sun: 'bg-sun text-forest-deep',
    leaf: 'bg-leaf text-white',
    forest: 'bg-forest text-sun',
    mint: 'bg-mint text-forest',
    card: 'bg-card text-forest shadow-soft',
  } as const;
  const box = size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-14 w-14' : 'h-11 w-11';
  const glyph = size === 'sm' ? 17 : size === 'lg' ? 26 : 21;
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full ${tones[tone]} ${box} ${className}`}>
      <Icon size={glyph} strokeWidth={2.2} />
    </span>
  );
}

/** A circular photograph sitting on an offset colour disc. */
export function DiscPhoto({
  src,
  alt,
  sizeClass,
  tone,
  offset = 'left',
  className = '',
  eager = false,
  size = 560,
  tag,
}: {
  src: string;
  alt: string;
  /** The file's intrinsic square size in pixels. */
  size?: number;
  /** Width and height utilities, e.g. "h-36 w-36 lg:h-64 lg:w-64". */
  sizeClass: string;
  tone: 'sun' | 'leaf' | 'mint';
  offset?: 'left' | 'right';
  className?: string;
  eager?: boolean;
  /** A short role label in a pill that overlaps the bottom of the circle. */
  tag?: string;
}) {
  const disc = tone === 'sun' ? 'bg-sun' : tone === 'leaf' ? 'bg-leaf' : 'bg-mint';
  return (
    <div className={`relative shrink-0 ${sizeClass} ${className}`}>
      <span
        aria-hidden="true"
        className={`absolute inset-0 rounded-full ${disc}`}
        style={{ transform: `translate(${offset === 'left' ? '-9%' : '9%'}, 7%)` }}
      />
      <div className="group relative h-full w-full overflow-hidden rounded-full border-[6px] border-card bg-mint shadow-soft">
        <img
          src={src}
          alt={alt}
          width={size}
          height={size}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={eager ? 'high' : undefined}
          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
      </div>
      {tag && (
        <span className="absolute -bottom-2.5 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-card px-3 py-1 text-[0.6875rem] font-bold text-ink shadow-soft sm:text-xs">
          {tag}
        </span>
      )}
    </div>
  );
}
