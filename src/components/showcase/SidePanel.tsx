import React from 'react';
import { X } from 'lucide-react';
import { SHOWCASE_PROJECT_TYPES, SHOWCASE_TYPE_LABELS, type ShowcaseProjectType } from '../../lib/showcase/types';

interface TypeFiltersProps {
  type: ShowcaseProjectType | null;
  onType: (type: ShowcaseProjectType | null) => void;
  /** "row": the chips above the feed on small screens; "list": the side panel. */
  layout: 'row' | 'list';
}

/** The project-type filters. A row of chips on small screens, a list in the side panel. */
export function TypeFilters({ type, onType, layout }: TypeFiltersProps) {
  const row = layout === 'row';
  return (
    <div
      role="group"
      aria-label="Filter by kind of project"
      className={row ? '-mx-1 flex gap-2 overflow-x-auto px-1 py-2' : 'flex flex-col gap-1'}
    >
      {[null, ...SHOWCASE_PROJECT_TYPES].map(option => {
        const active = type === option;
        const label = option ? SHOWCASE_TYPE_LABELS[option] : 'All projects';
        return (
          <button
            key={option ?? 'all'}
            type="button"
            aria-pressed={active}
            onClick={() => onType(option)}
            className={row
              ? `min-h-11 shrink-0 rounded-full px-4 text-sm font-bold ring-1 transition-colors ${active ? 'bg-forest text-sun ring-forest' : 'bg-card text-ink ring-line hover:bg-mint'}`
              : `flex min-h-11 items-center rounded-2xl px-4 text-left text-[0.9375rem] font-bold transition-colors ${active ? 'bg-forest text-sun' : 'text-ink hover:bg-mint'}`}
          >
            {label}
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
      <section aria-labelledby="showcase-browse" className="rounded-[1.75rem] bg-card p-4 shadow-soft ring-1 ring-line">
        <h2 id="showcase-browse" className="px-2 pb-2 font-display text-lg font-bold text-ink">Browse</h2>
        <TypeFilters type={type} onType={onType} layout="list" />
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
