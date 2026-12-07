import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { yearLabel } from '../../lib/showcase/format';
import type { ShowcaseAuthor } from '../../lib/showcase/types';
import AuthorAvatar from './AuthorAvatar';

interface AuthorCardProps {
  author: ShowcaseAuthor;
  /** Shown once every page of the author's projects is loaded; null while more may follow. */
  projectCount: number | null;
  onBack: () => void;
}

/** The head of the author view: who the student is, and the way back to every project. */
export default function AuthorCard({ author, projectCount, onBack }: AuthorCardProps) {
  const meta = [author.program, yearLabel(author.yearLevel)].filter(Boolean).join(' · ');
  return (
    <section aria-labelledby="showcase-author-name" className="rounded-[1.75rem] bg-forest p-5 text-paper shadow-soft sm:p-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-paper/10 px-4 text-sm font-bold text-paper transition-colors hover:bg-paper/20"
      >
        <ArrowLeft size={16} aria-hidden="true" /> Back to all projects
      </button>
      <div className="mt-4 flex items-center gap-4">
        <AuthorAvatar name={author.name} url={author.avatarUrl} size="lg" tone="sun" />
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-sun">Projects by</p>
          <h2 id="showcase-author-name" className="mt-0.5 truncate font-display text-2xl font-bold leading-tight sm:text-[1.75rem]">
            {author.name}
          </h2>
          {meta && <p className="mt-1 text-sm text-paper/80">{meta}</p>}
          {projectCount !== null && (
            <p className="mt-1 text-sm font-semibold text-paper">
              {projectCount === 1 ? '1 published project' : `${projectCount} published projects`}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
