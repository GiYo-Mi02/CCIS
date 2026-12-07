import React from 'react';
import { BookOpen, Check, GraduationCap, LayoutGrid, Puzzle, Sparkles, X, type LucideIcon } from 'lucide-react';
import { SHOWCASE_PROJECT_TYPES, SHOWCASE_TYPE_LABELS, type ShowcaseProjectType } from '../../lib/showcase/types';

/** Each filter's icon and one line saying what it holds. */
const TYPE_DETAILS: Record<ShowcaseProjectType | 'all', { icon: LucideIcon; hint: string }> = {
  all: { icon: LayoutGrid, hint: 'Everything, newest first' },
  thesis: { icon: BookOpen, hint: 'Research and studies' },
  pbl: { icon: Puzzle, hint: 'Project-based learning work' },
  capstone: { icon: GraduationCap, hint: 'Final-year projects' },
  other: { icon: Sparkles, hint: 'Side projects and more' },
};

interface TypeOptionProps {
  option: ShowcaseProjectType | null;
  active: boolean;
  onType: (type: ShowcaseProjectType | null) => void;
}

/** One row of the side panel's filter list: icon tile, name and hint. The active one is raised. */
function TypeOption({ option, active, onType }: TypeOptionProps) {
  const { icon: Icon, hint } = TYPE_DETAILS[option ?? 'all'];
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onType(option)}
      className={`group flex min-h-14 w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition-[background-color,box-shadow,transform] ${
        active ? 'bg-forest text-paper shadow-soft' : 'text-ink hover:-translate-y-px hover:bg-mint'
      }`}
    >
      <span
        aria-hidden="true"
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
          active ? 'bg-sun text-forest-deep' : 'bg-mint text-forest ring-1 ring-line group-hover:bg-card'
        }`}
      >
        <Icon size={18} strokeWidth={2.25} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-[0.9375rem] font-bold leading-tight ${active ? 'text-sun' : ''}`}>
          {option ? SHOWCASE_TYPE_LABELS[option] : 'All projects'}
        </span>
        <span className={`block truncate text-xs leading-snug ${active ? 'text-paper/80' : 'text-ink-soft'}`}>{hint}</span>
      </span>
      {active && <Check size={16} strokeWidth={2.75} aria-hidden="true" className="mr-1 shrink-0 text-sun" />}
    </button>
  );
}

interface TypeFiltersProps {
  type: ShowcaseProjectType | null;
  onType: (type: ShowcaseProjectType | null) => void;
  /** "row": the chips above the feed on small screens; "list": the side panel. */
  layout: 'row' | 'list';
}

/** The project-type filters. A row of chips on small screens, a list in the side panel. */
export function TypeFilters({ type, onType, layout }: TypeFiltersProps) {
  if (layout === 'list') {
    return (
      <div role="group" aria-label="Filter by kind of project" className="flex flex-col">
        <TypeOption option={null} active={type === null} onType={onType} />
        <p className="mx-2.5 mb-1 mt-3 border-t border-line pt-3 text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-ink-soft">
          By kind
        </p>
        <div className="flex flex-col gap-1">
          {SHOWCASE_PROJECT_TYPES.map(option => (
            <TypeOption key={option} option={option} active={type === option} onType={onType} />
          ))}
        </div>
      </div>
    );
  }
  return (
    <div role="group" aria-label="Filter by kind of project" className="-mx-1 flex gap-2 overflow-x-auto px-1 py-2">
      {[null, ...SHOWCASE_PROJECT_TYPES].map(option => {
        const active = type === option;
        const { icon: Icon } = TYPE_DETAILS[option ?? 'all'];
        return (
          <button
            key={option ?? 'all'}
            type="button"
            aria-pressed={active}
            onClick={() => onType(option)}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full pl-3 pr-4 text-sm font-bold ring-1 transition-colors ${active ? 'bg-forest text-sun shadow-soft ring-forest' : 'bg-card text-ink ring-line hover:bg-mint'}`}
          >
            <Icon size={15} strokeWidth={2.25} aria-hidden="true" />
            {option ? SHOWCASE_TYPE_LABELS[option] : 'All projects'}
          </button>
        );
      })}
    </div>
  );
}

interface SidePanelProps extends Omit<TypeFiltersProps, 'layout'> {
  tags: string[];
  activeTag: string | null;
  onTag: (tag: string | null) => void;
  /** Hidden when the visitor cannot post (not approved or not allowed). */
  onShare: (() => void) | null;
  signedIn: boolean;
}

const STEPS = [
  { title: 'Share it', text: 'Write what you built and add up to four photos.' },
  { title: 'An officer checks it', text: 'Nothing is public until it is approved. You may be asked for changes.' },
  { title: 'It goes live', text: 'Everyone visiting the site can see it.' },
];

/** Beside the feed on wide screens: filters, popular tags, and how posting works. */
export default function SidePanel({ type, onType, tags, activeTag, onTag, onShare, signedIn }: SidePanelProps) {
  return (
    <aside aria-label="Browse the showcase" className="flex flex-col gap-4">
      <section aria-labelledby="showcase-browse" className="overflow-hidden rounded-[1.75rem] bg-card shadow-lift ring-1 ring-line">
        <div className="border-b border-line bg-mint px-5 pb-3.5 pt-4">
          <p className="text-[0.6875rem] font-bold uppercase tracking-[0.16em] text-leaf">Find projects</p>
          <h2 id="showcase-browse" className="mt-0.5 font-display text-xl font-bold leading-tight text-ink">Browse</h2>
        </div>
        <div className="p-2.5">
          <TypeFilters type={type} onType={onType} layout="list" />
        </div>
      </section>

      {(tags.length > 0 || activeTag) && (
        <section aria-labelledby="showcase-tags" className="rounded-[1.75rem] bg-card p-5 shadow-soft ring-1 ring-line">
          <div className="flex items-center justify-between gap-2">
            <h2 id="showcase-tags" className="font-display text-lg font-bold text-ink">Popular tags</h2>
            {activeTag && (
              <button
                type="button"
                onClick={() => onTag(null)}
                className="inline-flex min-h-9 items-center gap-1 rounded-full px-2 text-sm font-bold text-forest hover:bg-mint"
              >
                <X size={14} aria-hidden="true" /> Clear
              </button>
            )}
          </div>
          <ul className="mt-3 flex flex-wrap gap-2">
            {(activeTag && !tags.includes(activeTag) ? [activeTag, ...tags] : tags).map(tag => {
              const active = tag === activeTag;
              return (
                <li key={tag}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => onTag(active ? null : tag)}
                    className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 transition-colors ${active ? 'bg-sun text-forest-deep ring-sun' : 'bg-paper text-ink-soft ring-line hover:bg-mint hover:text-forest'}`}
                  >
                    #{tag}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="showcase-how" className="rounded-[1.75rem] bg-mint p-5 ring-1 ring-line">
        <h2 id="showcase-how" className="font-display text-lg font-bold text-ink">How posting works</h2>
        <ol className="mt-3 flex flex-col gap-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-3">
              <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-forest font-display text-sm font-bold text-sun">
                {index + 1}
              </span>
              <div>
                <p className="text-sm font-bold text-ink">{step.title}</p>
                <p className="text-sm leading-snug text-ink-soft">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
        {onShare && (
          <button
            type="button"
            onClick={onShare}
            className="mt-4 inline-flex min-h-11 items-center text-sm font-bold text-forest underline decoration-2 underline-offset-4 hover:decoration-sun"
          >
            {signedIn ? 'Share your project' : 'Sign in to share a project'}
          </button>
        )}
      </section>
    </aside>
  );
}
