import React from 'react';

interface SkeletonProps {
  className?: string;
  variant?: 'rectangular' | 'rounded' | 'circular';
  style?: React.CSSProperties;
}

export function Skeleton({ className = '', variant = 'rounded', style }: SkeletonProps) {
  const variantClass =
    variant === 'circular'
      ? 'rounded-full'
      : variant === 'rectangular'
      ? 'rounded-none'
      : 'rounded-xl';

  return (
    <div
      // The default tint applies only when the caller gives none, so a given colour always wins.
      className={`animate-pulse motion-reduce:animate-none ${/(^|\s)bg-/.test(className) ? '' : 'bg-stone-200/80'} ${variantClass} ${className}`}
      style={style}
      aria-hidden="true"
    />
  );
}

/** One announcement card as drawn on the page: picture on the left (on top on phones), details on the right. */
function AnnouncementCardSkeleton() {
  return (
    <div className="flex min-h-55 flex-col overflow-hidden rounded-3xl border border-[#1A3C2E]/15 bg-white shadow-xs md:flex-row">
      <Skeleton className="min-h-50 w-full shrink-0 rounded-none bg-stone-200 md:min-h-full md:w-2/5" />
      <div className="flex w-full flex-col justify-between p-6 md:w-3/5 md:p-8">
        <div>
          <div className="mb-3 flex items-center gap-3">
            <Skeleton variant="circular" className="h-9 w-9 shrink-0 bg-stone-200" />
            <div className="space-y-1.5">
              <Skeleton className="h-3 w-28 bg-stone-200" />
              <Skeleton className="h-2.5 w-20 bg-stone-100" />
            </div>
          </div>
          <Skeleton className="mb-3 h-6 w-4/5 bg-stone-300/80" />
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-full bg-stone-100" />
            <Skeleton className="h-3 w-full bg-stone-100" />
            <Skeleton className="h-3 w-3/5 bg-stone-100" />
          </div>
        </div>
        <div className="mt-5 flex items-center justify-between border-t border-zinc-100 pt-4">
          <Skeleton className="h-5 w-20 rounded-full bg-amber-100/70" />
          <Skeleton className="h-3.5 w-16 bg-stone-200" />
        </div>
      </div>
    </div>
  );
}

/** Skeleton for the announcements: the home preview strip, or the full Bulletin Board page. */
export function AnnouncementsSkeleton({ previewMode = false }: { previewMode?: boolean }) {
  if (previewMode) {
    return (
      <section className="py-16 bg-[#FAF7EA]/50 border-b border-[#1A3C2E]/10" id="announcements-preview" aria-hidden="true">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-10">
            <div>
              <Skeleton className="h-3.5 w-32 mb-2 bg-[#1A3C2E]/10" />
              <Skeleton className="h-10 sm:h-12 w-80 max-w-full mb-3 bg-[#1A3C2E]/15" />
              <Skeleton className="h-1 w-16 bg-[#FFBC00]/40" />
            </div>
            <Skeleton className="h-5 w-40 mt-4 md:mt-0 bg-[#1A3C2E]/10" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <AnnouncementCardSkeleton />
            <AnnouncementCardSkeleton />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="min-h-screen bg-paper px-4 pb-16 pt-8 sm:px-6 sm:pt-12 lg:px-8" aria-hidden="true">
      <div className="mx-auto max-w-6xl">
        <div className="flex min-h-36 items-center justify-between gap-7 rounded-blob border border-forest/25 bg-card px-6 py-7 shadow-soft sm:min-h-54 sm:px-10">
          <div className="w-full max-w-md space-y-4">
            <Skeleton className="h-10 w-4/5 bg-forest/15 sm:h-16" />
            <Skeleton className="h-4 w-full bg-forest/10" />
          </div>
          <Skeleton className="hidden h-34 w-39 shrink-0 -rotate-8 rounded-[1.6rem] bg-sun-soft sm:block" />
        </div>
        <div className="my-7 flex flex-wrap gap-3 rounded-[1.75rem] border border-forest/25 bg-card p-3 shadow-soft">
          <Skeleton className="h-12 w-full max-w-sm rounded-full bg-forest/10" />
          <div className="flex flex-wrap gap-2">
            {[20, 14, 18, 14, 15].map((width, index) => (
              <Skeleton key={index} className="h-11 rounded-full bg-forest/10" style={{ width: width * 4 }} />
            ))}
          </div>
        </div>

        <div className="grid gap-4 rounded-blob border border-forest/25 bg-sun-soft p-4 sm:p-6 md:grid-cols-2">
          {[1, 2].map(i => (
            <div key={i} className="overflow-hidden rounded-[1.5rem] border border-forest/25 bg-paper">
              <Skeleton className="h-20 rounded-none bg-sun/20" />
              <div className="space-y-3 p-5">
                <Skeleton className="h-6 w-24 rounded-full bg-forest/10" />
                <Skeleton className="h-7 w-4/5 bg-forest/15" />
                <Skeleton className="h-4 w-full bg-forest/10" />
                <Skeleton className="h-4 w-3/4 bg-forest/10" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}


/** Skeleton for Upcoming Events Strip */
export function UpcomingEventsSkeleton() {
  return (
    <div className="space-y-3 font-sans">
      <Skeleton className="h-4 w-36 mb-2 bg-[#123524]/10" />
      {[1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-3 p-3 bg-white rounded-2xl border border-zinc-100 shadow-sm">
          <Skeleton className="w-12 h-12 rounded-xl bg-stone-200 shrink-0" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-4 w-4/5 bg-stone-200" />
            <Skeleton className="h-3 w-1/2 bg-stone-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Skeleton for Calendar Grid */
function CalendarGridSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-4">
        <Skeleton className="h-6 w-36 bg-stone-200" />
        <div className="flex gap-2">
          <Skeleton className="h-8 w-8 rounded-lg bg-stone-200" />
          <Skeleton className="h-8 w-8 rounded-lg bg-stone-200" />
        </div>
      </div>
      <div className="grid grid-cols-7 gap-2">
        {['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map(day => (
          <div key={day} className="text-center py-1">
            <Skeleton className="h-3 w-4 mx-auto bg-stone-200" />
          </div>
        ))}
        {Array.from({ length: 35 }).map((_, i) => (
          <Skeleton key={i} className="h-10 rounded-xl bg-stone-100" />
        ))}
      </div>
    </div>
  );
}

/** One placeholder for the date block, event details and ticket action. */
function EventCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-[1.65rem] border border-forest/25 bg-card shadow-soft">
      <div className="flex items-center gap-3 bg-sun-soft p-3.5">
        <Skeleton className="h-[4.25rem] w-[4.25rem] rounded-2xl bg-card" />
        <Skeleton className="h-6 w-26 rounded-full bg-forest/10" />
      </div>
      <div className="space-y-3 p-5">
        <Skeleton className="h-7 w-4/5 bg-forest/15" />
        <Skeleton className="h-4 w-full bg-forest/10" />
        <Skeleton className="h-4 w-4/5 bg-forest/10" />
      </div>
      <div className="border-t border-dashed border-forest/35 p-4">
        <Skeleton className="h-12 w-full rounded-full bg-forest/15" />
      </div>
    </div>
  );
}

export function RegistrationCardsSkeleton() {
  return (
    <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      {[1, 2, 3, 4, 5, 6].map(i => <EventCardSkeleton key={i} />)}
    </div>
  );
}

export function RegistrationGridSkeleton() {
  return (
    <div className="min-h-screen bg-paper px-4 pb-16 pt-8 sm:px-6 sm:pt-12 lg:px-8" aria-hidden="true">
      <div className="mx-auto max-w-6xl">
        <div className="grid overflow-hidden rounded-blob border border-forest/25 bg-forest shadow-lift md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <div className="flex min-h-36 flex-col justify-center gap-4 p-6 sm:p-9 lg:p-12">
            <Skeleton className="h-10 w-3/4 bg-paper/20 sm:h-16" />
            <Skeleton className="h-4 w-full max-w-sm bg-paper/15" />
            <Skeleton className="h-4 w-3/5 max-w-sm bg-paper/15" />
          </div>
          <Skeleton className="min-h-36 rounded-none bg-forest-raised sm:min-h-48 md:min-h-60" />
        </div>

        <div className="my-5 grid gap-3 sm:grid-cols-2">
          {[1, 2].map(i => (
            <div key={i} className="flex items-center gap-3 rounded-3xl border border-forest/25 bg-mint p-4">
              <Skeleton variant="circular" className="h-11 w-11 shrink-0 bg-forest/15" />
              <div className="w-full space-y-2">
                <Skeleton className="h-5 w-28 bg-forest/15" />
                <Skeleton className="h-4 w-4/5 bg-forest/10" />
              </div>
            </div>
          ))}
        </div>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[1.75rem] border border-forest/25 bg-card p-3 shadow-soft">
          <Skeleton className="h-7 w-42 bg-forest/15" />
          <div className="flex gap-2">
            <Skeleton className="h-11 w-14 rounded-full bg-forest/15" />
            <Skeleton className="h-11 w-20 rounded-full bg-forest/10" />
            <Skeleton className="h-11 w-19 rounded-full bg-forest/10" />
          </div>
        </div>
        <RegistrationCardsSkeleton />
      </div>
    </div>
  );
}


/** Skeleton for the FAQ: its heading and the question rows, so nothing shifts when they load. */
export function FaqSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="mb-10 text-center">
        <Skeleton className="mx-auto h-3 w-20 bg-[#5E6E64]/20" />
        <Skeleton className="mx-auto mt-2 h-10 w-96 max-w-full bg-[#1A3C2E]/15 sm:h-12" />
        <Skeleton className="mx-auto mt-3 h-1 w-16 rounded-full bg-[#FFBC00]/40" />
      </div>
      <div className="space-y-3.5">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className="flex min-h-17 items-center justify-between gap-4 rounded-xl border border-[#123524]/10 bg-white px-5 py-4 shadow-sm">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Skeleton variant="circular" className="h-4.5 w-4.5 shrink-0 bg-amber-100" />
              <Skeleton className={`h-4 bg-stone-200 ${i % 2 ? 'w-3/5' : 'w-2/5'}`} />
            </div>
            <Skeleton variant="circular" className="h-7 w-7 shrink-0 bg-stone-100" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Skeleton for the Gallery page: its centred heading, the featured carousel, the filter chips, the grid. */
export function GallerySkeleton() {
  return (
    <div className="min-h-screen bg-[#FAF7EA]" aria-hidden="true">
      <section className="mx-auto max-w-7xl px-4 pt-8 pb-16 md:px-8">
        <div className="text-center">
          <Skeleton className="mx-auto h-6 w-28 rounded-full bg-white" />
          <Skeleton className="mx-auto mt-4 h-12 w-120 max-w-full bg-[#1A3C2E]/20 md:h-14" />
          <div className="mx-auto mt-4 max-w-md space-y-2">
            <Skeleton className="h-3.5 w-full bg-stone-200" />
            <Skeleton className="mx-auto h-3.5 w-3/5 bg-stone-200" />
          </div>
        </div>
        <Skeleton className="mx-auto mt-10 h-65 max-w-5xl rounded-3xl bg-stone-200/70 sm:h-100 md:h-115" />
      </section>
      <section className="border-t border-[#1A3C2E]/10 bg-[#FAF7EA]/50 py-16">
        <div className="mx-auto max-w-7xl px-4 md:px-8">
          <div className="mb-8 flex flex-wrap justify-center gap-2">
            {[12, 40, 28, 32, 32].map((w, i) => (
              <Skeleton key={i} className="h-8 rounded-full bg-white" style={{ width: `${w * 0.25}rem` }} />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {['h-90', 'h-70', 'h-80', 'h-90'].map((h, i) => (
              <div key={i} className={`space-y-4 rounded-2xl border border-stone-200 bg-white p-3 ${h}`}>
                <Skeleton className="h-3/4 w-full rounded-xl bg-stone-100" />
                <Skeleton className="h-4 w-2/3 bg-stone-100" />
                <Skeleton className="h-3 w-1/2 bg-stone-100" />
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

/** Patch's featured-episode banner while it loads: the same frame, on the page's dark ground. */
export function PatchHeroSkeleton() {
  return (
    <section
      aria-hidden="true"
      className="relative flex h-[65vh] min-h-115 w-full items-end overflow-hidden bg-linear-to-b from-white/6 to-[#11241C] md:aspect-video md:h-auto md:max-h-[80vh]"
    >
      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-col items-start gap-4 px-6 pb-20 sm:px-12 sm:pb-28">
        <div className="flex items-center gap-3">
          <Skeleton className="h-5 w-32 rounded-full bg-[#F5B400]/30" />
          <Skeleton className="h-3.5 w-40 bg-white/10" />
        </div>
        <Skeleton className="mt-2 h-10 w-2/3 max-w-xl bg-white/12 sm:h-14" />
        <div className="w-full max-w-2xl space-y-2">
          <Skeleton className="h-3.5 w-full bg-white/8" />
          <Skeleton className="h-3.5 w-4/5 bg-white/8" />
        </div>
        <Skeleton className="mt-6 h-11 w-44 rounded-full bg-[#F5B400]/25" />
      </div>
    </section>
  );
}

/** Patch's category rows of episode cards while they load. */
export function PatchRowsSkeleton() {
  return (
    <div className="space-y-10" aria-hidden="true">
      {[1, 2].map((row) => (
        <div key={row} className="space-y-4">
          <Skeleton className="h-6 w-40 bg-white/10" />
          <div className="flex gap-6 overflow-hidden">
            {[1, 2, 3].map((card) => (
              <Skeleton key={card} className="aspect-video w-80 shrink-0 rounded-2xl bg-white/[0.07]" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Skeleton for the Patch page: dark ground, the featured banner, the episode rows. */
export function PatchSkeleton() {
  return (
    <div className="min-h-screen bg-[#11241C]">
      <PatchHeroSkeleton />
      <section className="mx-auto mt-12 max-w-7xl px-6 sm:px-12">
        <PatchRowsSkeleton />
      </section>
    </div>
  );
}

/** Skeleton for My Account and its default attendance pass. */
export function AccountSkeleton() {
  return (
    <div className="min-h-screen bg-paper px-4 pb-16 pt-7 sm:px-6 sm:pt-12 lg:px-8" aria-hidden="true">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-center gap-3 rounded-[1.5rem] border border-forest/25 bg-card px-3.5 py-3 shadow-soft sm:gap-5 sm:rounded-blob sm:px-6 sm:py-5">
          <Skeleton variant="circular" className="h-12 w-12 shrink-0 bg-sun-soft sm:h-16 sm:w-16" />
          <div className="min-w-0 space-y-2">
            <Skeleton className="h-6 w-36 bg-forest/15 sm:h-9" />
            <Skeleton className="h-4 w-44 max-w-full bg-forest/10" />
          </div>
        </div>
        <div className="my-3 flex flex-wrap gap-1.5 sm:my-5 sm:gap-2">
          <Skeleton className="h-11 w-30 rounded-full bg-forest/15" />
          <Skeleton className="h-11 w-23 rounded-full bg-forest/10" />
          <Skeleton className="h-11 w-19 rounded-full bg-forest/10" />
        </div>
        <div className="grid overflow-hidden rounded-[1.5rem] border border-forest/25 bg-forest shadow-lift sm:rounded-blob md:grid-cols-[minmax(0,1fr)_17rem]">
          <div className="space-y-2 px-4 pb-3 pt-4 sm:px-7 sm:pt-6 md:col-start-1 md:row-start-1">
            <Skeleton className="h-7 w-43 bg-paper/20 sm:h-10" />
            <Skeleton className="h-4 w-61 max-w-full bg-paper/15" />
          </div>
          <div className="grid place-items-center bg-sun-soft p-3 md:col-start-2 md:row-span-2 md:row-start-1 md:p-5">
            <Skeleton className="h-[12.625rem] w-[12.625rem] rounded-2xl bg-card" />
          </div>
          <div className="flex items-center gap-3 px-4 py-3 sm:px-7 sm:py-5 md:col-start-1 md:row-start-2">
            <Skeleton variant="circular" className="h-9 w-9 bg-paper/20" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-32 bg-paper/20" />
              <Skeleton className="h-3 w-26 bg-paper/15" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}


/** Skeleton for Messages: the chat panel with its header, bubbles and composer. */
export function MessagesSkeleton() {
  return (
    <div className="min-h-screen bg-[#FAF7EA] px-4 py-8 sm:px-6 sm:py-12" aria-hidden="true">
      <div className="mx-auto flex h-[75vh] max-w-4xl flex-col overflow-hidden rounded-3xl border border-zinc-100 bg-white shadow-xl">
        <div className="flex items-center gap-3 bg-[#1A3C2E] px-5 py-4">
          <Skeleton variant="circular" className="h-9 w-9 bg-white/15" />
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-40 bg-white/20" />
            <Skeleton className="h-2.5 w-24 bg-white/10" />
          </div>
        </div>
        <div className="flex flex-1 flex-col justify-end gap-3 p-5">
          <Skeleton className="h-12 w-3/5 rounded-2xl bg-stone-100" />
          <Skeleton className="ml-auto h-10 w-2/5 rounded-2xl bg-[#1A3C2E]/10" />
          <Skeleton className="h-16 w-1/2 rounded-2xl bg-stone-100" />
        </div>
        <div className="flex gap-2 border-t border-zinc-100 p-4">
          <Skeleton className="h-11 flex-1 rounded-xl bg-stone-100" />
          <Skeleton className="h-11 w-11 rounded-xl bg-[#1A3C2E]/15" />
        </div>
      </div>
    </div>
  );
}

/** Skeleton for the About page: the left-aligned title with the organization switcher, the banner, the overview. */
export function InfoHubSkeleton() {
  return (
    <div className="min-h-screen bg-[#FAF7EA] font-sans" aria-hidden="true">
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <Skeleton className="h-3 w-56 bg-stone-200" />
            <Skeleton className="h-12 w-104 max-w-full bg-[#1A3C2E]/20 md:h-14" />
            <Skeleton className="h-3 w-64 max-w-full bg-stone-200" />
            <Skeleton className="h-1 w-16 rounded-full bg-[#FFBC00]/40" />
          </div>
          <Skeleton className="h-14 w-full rounded-2xl bg-white lg:w-132" />
        </div>
        <Skeleton className="h-64 w-full rounded-3xl bg-stone-200/80 sm:h-72" />
        <div className="mt-6 space-y-4 rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center justify-between gap-4">
            <Skeleton className="h-8 w-64 max-w-full bg-stone-300/80" />
            <Skeleton className="hidden h-9 w-44 rounded-lg bg-[#1A3C2E]/15 sm:block" />
          </div>
          <Skeleton className="h-3.5 w-full bg-stone-100" />
          <Skeleton className="h-3.5 w-4/5 bg-stone-100" />
          <Skeleton className="h-24 w-full rounded-2xl bg-stone-200/70" />
        </div>
      </section>
    </div>
  );
}

/** Skeleton for a plain content page (privacy, not found): a heading and paragraphs, under the real navigation. */
export function ContentPageSkeleton() {
  return (
    <div className="min-h-screen bg-[#FAF7EA] px-4 py-14 sm:px-6 lg:px-8" aria-hidden="true">
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton className="h-3 w-32 bg-stone-200" />
        <Skeleton className="h-12 w-4/5 bg-[#1A3C2E]/20" />
        <div className="space-y-2 pt-4">
          {[100, 95, 90, 70, 100, 85].map((w, i) => (
            <Skeleton key={i} className="h-3.5 bg-stone-200" style={{ width: `${w}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** The skeleton for a page while its code loads: the same shape as the page that is about to appear. */
export function PageSkeleton({ page }: { page: string }) {
  switch (page) {
    case 'info':
      return <InfoHubSkeleton />;
    case 'announcements':
      return <AnnouncementsSkeleton />;
    case 'registration':
      return <RegistrationGridSkeleton />;
    case 'gallery':
      return <GallerySkeleton />;
    case 'patch':
      return <PatchSkeleton />;
    case 'account':
      return <AccountSkeleton />;
    case 'messages':
      return <MessagesSkeleton />;
    default:
      return <ContentPageSkeleton />;
  }
}

/** Sign-in and onboarding are full-screen on the deep-green ground: a centred card while they load. */
export function AuthSkeleton() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#1A3C2E] p-4" aria-hidden="true">
      <div className="w-full max-w-md space-y-5 rounded-3xl border border-white/10 bg-white/5 p-8">
        <Skeleton variant="circular" className="mx-auto h-16 w-16 bg-white/15" />
        <Skeleton className="mx-auto h-7 w-56 bg-white/15" />
        <Skeleton className="mx-auto h-3.5 w-64 max-w-full bg-white/10" />
        <Skeleton className="h-12 w-full rounded-xl bg-[#F5B400]/25" />
        <Skeleton className="h-12 w-full rounded-xl bg-white/10" />
      </div>
    </div>
  );
}
