import type { ReactNode } from 'react';

const TONES = {
  neutral: 'bg-forest/8 text-ink-soft',
  good: 'bg-mint text-forest',
  strong: 'bg-forest text-white',
  attention: 'bg-sun text-ink',
  danger: 'bg-admin-danger/10 text-admin-danger',
} as const;

export type TagTone = keyof typeof TONES;

/** A short state beside a name. Gold is only for something that needs attention. */
export default function Tag({ tone = 'neutral', children }: { tone?: TagTone; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${TONES[tone]}`}>{children}</span>;
}
