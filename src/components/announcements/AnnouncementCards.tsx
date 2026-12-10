import { useState } from 'react';
import { ArrowRight, CalendarDays, Clock3, Newspaper, Pin, Trophy } from 'lucide-react';
import type { Announcement } from '../../types/database';
import { IconDisc } from '../home/Decor';

const categoryDetails = {
  event: { label: 'Event', icon: CalendarDays },
  deadline: { label: 'Deadline', icon: Clock3 },
  result: { label: 'Result', icon: Trophy },
  general: { label: 'General', icon: Newspaper },
};

const shortDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' });
const longDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' });

export function getCategoryColor(cat: string) {
  switch (cat) {
    case 'event': return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'deadline': return 'bg-rose-100 text-rose-800 border-rose-200';
    case 'result': return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    default: return 'bg-blue-100 text-blue-800 border-blue-200';
  }
}

function CategoryBadge({ category }: { category: Announcement['category'] }) {
  const { icon: Icon, label } = categoryDetails[category] ?? categoryDetails.general;
  return (
    <span className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${getCategoryColor(category)}`}>
      <Icon size={13} aria-hidden="true" />
      {label}
    </span>
  );
}

function AnnouncementArt({ announcement, reader = false }: { announcement: Announcement; reader?: boolean }) {
  const [failed, setFailed] = useState(false);
  const image = announcement.banner_url;
  if (image && !failed) {
    return (
      <div className={reader ? 'grid min-h-48 place-items-center bg-forest-deep' : 'aspect-[3/1] overflow-hidden bg-mint'}>
        <img
          src={image}
          alt={reader ? `Poster for ${announcement.title}` : ''}
          width={960}
          height={400}
          loading={reader ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => setFailed(true)}
          className={reader ? 'block max-h-[min(65dvh,34rem)] h-auto w-auto max-w-full object-contain' : 'h-full w-full object-cover'}
        />
      </div>
    );
  }

  const { icon } = categoryDetails[announcement.category] ?? categoryDetails.general;
  return (
    <div aria-hidden="true" className={`relative grid place-items-center overflow-hidden bg-[radial-gradient(var(--color-forest)_0.75px,transparent_0.75px)] bg-size-[12px_12px] ${
      reader ? 'min-h-28 bg-mint' : 'min-h-20 bg-sun-soft'
    }`}>
      <span className="-rotate-8"><IconDisc icon={icon} tone="forest" size={reader ? 'lg' : 'md'} /></span>
    </div>
  );
}

/** An announcement on the Bulletin Board. The admin's editor shows the same card as a preview. */
export function NoticeCard({ announcement, onOpen }: { announcement: Announcement; onOpen: () => void }) {
  const date = announcement.published_at || announcement.created_at;
  return (
    <article className={`group relative flex min-w-0 flex-col overflow-hidden rounded-[1.5rem] border border-forest/25 shadow-soft transition-shadow hover:shadow-lift focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-forest ${announcement.pinned ? 'bg-paper' : 'bg-card'}`}>
      <AnnouncementArt key={announcement.banner_url} announcement={announcement} />
      <div className="flex flex-1 flex-col px-4 pb-4 pt-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <CategoryBadge category={announcement.category} />
          {announcement.pinned && (
            <span className="inline-flex items-center gap-1 rounded-full bg-sun px-2.5 py-1 text-xs font-bold text-forest-deep">
              <Pin size={13} aria-hidden="true" /> Pinned
            </span>
          )}
          <time className="ml-auto text-xs font-semibold text-ink-soft" dateTime={date}>{shortDate.format(new Date(date))}</time>
        </div>
        <h3 id={`notice-title-${announcement.id}`} className="mb-2 mt-3 break-words text-xl font-bold leading-tight sm:text-[1.4rem]">
          {announcement.title}
        </h3>
        <p className="mb-3 line-clamp-2 break-words text-sm leading-relaxed text-ink-soft">{announcement.content}</p>
        <button
          id={`ann-card-full-${announcement.id}`}
          type="button"
          onClick={onOpen}
          aria-labelledby={`notice-action-${announcement.id} notice-title-${announcement.id}`}
          className="mt-auto inline-flex min-h-11 w-fit items-center gap-2 font-bold text-forest outline-none after:absolute after:inset-0 group-hover:underline"
        >
          <span id={`notice-action-${announcement.id}`} className="text-sm">Read announcement</span>
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

/** An announcement opened to read. Its own width decides the columns, so it also fits the admin's preview. */
export function AnnouncementStory({ announcement, titleId }: { announcement: Announcement; titleId?: string }) {
  const date = announcement.published_at || announcement.created_at;
  return (
    <div className="@container">
      <div className="grid @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <AnnouncementArt key={announcement.banner_url} announcement={announcement} reader />
        <div className="min-w-0 px-5 pb-6 pt-6 sm:px-7 sm:pb-8 @2xl:pr-15">
          <div className="flex flex-wrap items-center gap-2 pr-10 @2xl:pr-0">
            <CategoryBadge category={announcement.category} />
            {announcement.pinned && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sun px-2.5 py-1 text-xs font-bold text-forest-deep">
                <Pin size={13} aria-hidden="true" /> Pinned
              </span>
            )}
          </div>
          <h2 id={titleId} className="mt-4 break-words text-[clamp(1.75rem,6cqw,2.5rem)] font-bold leading-tight">{announcement.title}</h2>
          <p className="mt-3 text-xs font-bold text-ink-soft">
            {announcement.profiles?.full_name || 'CCIS Administrator'} <span aria-hidden="true">·</span>{' '}
            <time dateTime={date}>{longDate.format(new Date(date))}</time>
          </p>
          <p className="mt-5 whitespace-pre-wrap break-words border-t border-forest/25 pt-5 text-sm leading-relaxed text-ink sm:text-base">
            {announcement.content}
          </p>
        </div>
      </div>
    </div>
  );
}
