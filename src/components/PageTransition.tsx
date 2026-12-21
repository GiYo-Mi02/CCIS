import React, { useState } from 'react';

/**
 * The page-change slide: the new page slides in like the next slide of a slideshow, from the
 * right when moving forward through the navigation order and from the left when moving back.
 *
 * To turn it off, set this to false. Nothing else needs to change.
 */
export const PAGE_TRANSITIONS_ENABLED = true;

/** The navigation order the slide direction follows. Pages not listed count as last. */
const PAGE_ORDER = [
  'home',
  'info',
  'announcements',
  'registration',
  'gallery',
  'showcase',
  'patch',
  'messages',
  'account',
  'privacy',
  'terms',
];

const positionOf = (page: string) => {
  const index = PAGE_ORDER.indexOf(page);
  return index === -1 ? PAGE_ORDER.length : index;
};

type Direction = 'left' | 'right' | null;

export default function PageTransition({ page, children }: { page: string; children: React.ReactNode }) {
  // The first page of the visit enters without a slide: the splash and the hero handle that.
  const [shown, setShown] = useState<{ page: string; direction: Direction }>({ page, direction: null });

  if (shown.page !== page) {
    setShown({ page, direction: positionOf(page) >= positionOf(shown.page) ? 'right' : 'left' });
  }

  // Switched off, pages keep the site's earlier plain fade.
  const slideClass = !shown.direction
    ? ''
    : !PAGE_TRANSITIONS_ENABLED
      ? 'animate-fade-in'
      : shown.direction === 'right'
        ? 'page-slide-right'
        : 'page-slide-left';

  return (
    <div key={page} className={slideClass}>
      {children}
    </div>
  );
}
