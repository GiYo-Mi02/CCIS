import React from 'react';
import { ExternalLink, Users } from 'lucide-react';
import type { ShowcaseLink } from '../../lib/showcase/types';

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

interface PostExtrasProps {
  teamMembers: string | null;
  links: ShowcaseLink[];
}

/** The team and the project links, shared by the expanded card, the pop-up and the review pane. */
export default function PostExtras({ teamMembers, links }: PostExtrasProps) {
  if (!teamMembers && links.length === 0) return null;
  return (
    <>
      {teamMembers && (
        <div className="mt-4 flex gap-2 rounded-2xl bg-mint p-3 text-sm text-ink">
          <Users size={17} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" />
          <p><span className="font-bold">Team: </span>{teamMembers}</p>
        </div>
      )}
      {links.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {links.map(link => (
            <li key={link.url} className="max-w-full">
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer nofollow ugc"
                className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full bg-card px-4 py-2 text-sm font-bold text-forest shadow-soft ring-1 ring-line transition-colors hover:bg-sun-soft"
              >
                <ExternalLink size={15} aria-hidden="true" className="shrink-0" />
                <span className="truncate">{link.label || hostOf(link.url)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
