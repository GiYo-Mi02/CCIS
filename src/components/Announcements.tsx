import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import type { Announcement } from '../types/database';
import { ArrowRight, Bell, CalendarDays, Clock3, Megaphone, Newspaper, Pin, Search, Sparkles, Star, Trophy, X } from 'lucide-react';
import PublicDialog from './common/PublicDialog';
import { AnnouncementsSkeleton } from './common/Skeleton';
import { FloatingDecor, IconDisc, PillButton, type FloatItem } from './home/Decor';

const HUB_DECOR: readonly FloatItem[] = [
  { kind: 'doodle', icon: Newspaper, size: 36, rotate: -12, className: 'left-[2%] top-[27%]', from: 'wide' },
  { kind: 'logo', tool: 'javascript', size: 'sm', className: 'right-[2.5%] top-[59%]', delay: '0.5s', from: 'wide' },
];
const PREVIEW_DECOR: readonly FloatItem[] = [
  { kind: 'logo', tool: 'html', size: 'sm', className: 'left-[46%] top-14', delay: '0.6s', from: 'lg' },
  { kind: 'doodle', icon: Megaphone, size: 34, rotate: -10, className: 'left-[2.5%] top-[40%]', motion: 'float', from: 'wide' },
];

interface AnnouncementsProps {
  previewMode?: boolean;
  onViewAllClick?: () => void;
}

const categories = [
  { id: 'all', label: 'All Updates' },
  { id: 'event', label: 'Events' },
  { id: 'deadline', label: 'Deadlines' },
  { id: 'result', label: 'Results' },
  { id: 'general', label: 'General' },
] as const;

const categoryDetails = {
  event: { label: 'Event', icon: CalendarDays },
  deadline: { label: 'Deadline', icon: Clock3 },
  result: { label: 'Result', icon: Trophy },
  general: { label: 'General', icon: Newspaper },
};

type AnnouncementRow = Omit<Announcement, 'profiles'> & {
  profiles?: Announcement['profiles'] | NonNullable<Announcement['profiles']>[];
};

type AnnouncementFeed =
  | { status: 'loading' | 'error' }
  | { status: 'ready'; announcements: Announcement[] };

const shortDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' });
const longDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' });

function getCategoryColor(cat: string) {
  switch (cat) {
    case 'event': return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'deadline': return 'bg-rose-100 text-rose-800 border-rose-200';
    case 'result': return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    default: return 'bg-blue-100 text-blue-800 border-blue-200';
  }
}

export default function Announcements({ previewMode = false, onViewAllClick }: AnnouncementsProps) {
  const [feed, setFeed] = useState<AnnouncementFeed>({ status: 'loading' });
  const [reloadToken, setReloadToken] = useState(0);
  const [selectedAnn, setSelectedAnn] = useState<Announcement | null>(null);
  
  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<(typeof categories)[number]['id']>('all');

  const { user, loading: authLoading } = useAuth();
  const signedIn = Boolean(user);
  // Until the stored session is read, a returning student still looks signed out.
  const sessionPending = authLoading && !user;

  useEffect(() => {
    if (sessionPending) return;
    let cancelled = false;

    const fetchAnnouncements = async () => {
      setFeed({ status: 'loading' });
      // Query published announcements
      let query = supabase
        .from('announcements')
        // Signed-out visitors may not read profiles, and asking for the author's name would
        // reject the whole request. Their cards show "CCIS Administrator" instead.
        .select(signedIn ? '*, profiles(full_name)' : '*')
        .eq('status', 'published')
        .order('pinned', { ascending: false })
        .order('published_at', { ascending: false });

      if (previewMode) {
        query = query.eq('pinned', true).limit(3);
      }

      try {
        const { data, error } = await query.returns<AnnouncementRow[]>();
        if (cancelled) return;
        if (error) throw error;

        setFeed({
          status: 'ready',
          announcements: (data ?? []).map(ann => ({
            ...ann,
            profiles: Array.isArray(ann.profiles) ? ann.profiles[0] : ann.profiles,
          })),
        });
      } catch {
        if (!cancelled) setFeed({ status: 'error' });
      }
    };

    fetchAnnouncements();
    return () => {
      cancelled = true;
    };
  }, [previewMode, sessionPending, signedIn, reloadToken]);

  const announcements = feed.status === 'ready' ? feed.announcements : [];
  const query = searchQuery.trim().toLowerCase();
  const filtered = announcements.filter(ann => {
    const matchesSearch = ann.title.toLowerCase().includes(query) || ann.content.toLowerCase().includes(query);
    const matchesCategory = activeCategory === 'all' || ann.category === activeCategory;
    return matchesSearch && matchesCategory;
  });
  const pinned = filtered.filter(ann => ann.pinned);
  const latest = filtered.filter(ann => !ann.pinned);
  const filtering = Boolean(query) || activeCategory !== 'all';
  const reader = selectedAnn && <AnnouncementModal announcement={selectedAnn} onClose={() => setSelectedAnn(null)} />;

  if (feed.status === 'loading' || sessionPending) return <AnnouncementsSkeleton previewMode={previewMode} />;

  // --- PREVIEW MODE LAYOUT ---
  if (previewMode) {
    if (announcements.length === 0) return null;

    return (
      <section className="relative isolate overflow-hidden py-16 bg-[#FAF7EA]/50 border-b border-[#1A3C2E]/10" id="announcements-preview">
        <FloatingDecor items={PREVIEW_DECOR} />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-10">
            <div>
              <span className="font-mono text-xs uppercase tracking-[0.2em] text-[#5E6E64] font-bold">Official Bulletin</span>
              <h2 className="font-display font-bold text-[2.125rem] sm:text-[2.75rem] leading-tight text-ink mt-1">Latest Announcements</h2>
              <div className="h-1 w-16 bg-[#F5B400] mt-3 rounded-full" />
            </div>
            {onViewAllClick && (
              <button
                onClick={onViewAllClick}
                className="mt-4 md:mt-0 inline-flex items-center gap-2 font-sans font-bold text-sm text-[#1A3C2E] hover:text-[#F5B400] transition-colors focus:outline-none"
              >
                View Bulletin Board <ArrowRight size={16} />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-7xl mx-auto font-sans">
            {announcements.map((ann) => (
              <button
                type="button"
                key={ann.id}
                onClick={() => setSelectedAnn(ann)}
                className={`w-full text-left cursor-pointer bg-white rounded-3xl border border-zinc-150 shadow-sm hover:shadow-lg transition-[background-color,border-color,color,box-shadow] duration-300 flex flex-col md:flex-row overflow-hidden group min-h-55 ${
                  ann.pinned ? 'ring-2 ring-[#F5B400]/40' : ''
                }`}
                id={`ann-card-preview-${ann.id}`}
              >
                {/* Left Side: Photo / Graphic */}
                <div className="w-full md:w-2/5 min-h-50 md:min-h-full relative overflow-hidden shrink-0 bg-stone-50 border-b md:border-b-0 md:border-r border-zinc-100">
                  {ann.banner_url ? (
                    <img 
                      src={ann.banner_url} 
                      alt={ann.title} 
                      width={960}
                      height={540}
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" 
                    />
                  ) : (
                    // CCIS branded gradient placeholder graphic
                    <div className="absolute inset-0 bg-linear-to-br from-[#1A3C2E] to-[#255541] flex flex-col items-center justify-center p-6 text-center select-none">
                      <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#FAF7EA_1px,transparent_1px)] bg-size-[16px_16px]" />
                      <div className="w-14 h-14 rounded-full border border-white/20 bg-white/5 flex items-center justify-center mb-3 shadow-lg backdrop-blur-xs">
                        <img 
                          src="/images/home/org-ccis.9f7dcccd.webp" 
                          alt="CCIS Logo" 
                          className="w-10 h-10 rounded-full object-cover opacity-80" 
                        />
                      </div>
                      <span className="text-[9px] font-mono font-bold uppercase tracking-[0.2em] text-[#F5B400]">
                        CCIS Student Council
                      </span>
                      <Megaphone size={14} className="text-[#FAF7EA]/20 mt-2" />
                    </div>
                  )}
                  {ann.pinned && (
                    <span className="absolute top-4 left-4 bg-[#F5B400] text-[#1A3C2E] px-2.5 py-1 rounded-full text-[9px] font-bold uppercase tracking-wider flex items-center gap-1 shadow-md z-10">
                      <Star size={10} fill="currentColor" />
                      Pinned
                    </span>
                  )}
                </div>

                {/* Right Side: Details & Content */}
                <div className="w-full md:w-3/5 p-6 md:p-7 flex flex-col justify-between">
                  {/* Header: User & Meta */}
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-8.5 h-8.5 rounded-full bg-linear-to-tr from-[#1A3C2E] to-[#F5B400] p-0.5 shadow-xs">
                      <div className="w-full h-full rounded-full bg-white flex items-center justify-center text-xs font-black text-[#1A3C2E]">
                        {ann.profiles?.full_name ? ann.profiles.full_name.charAt(0).toUpperCase() : 'A'}
                      </div>
                    </div>
                    <div>
                      <h4 className="font-bold text-xs text-[#1A3C2E] leading-tight">
                        {ann.profiles?.full_name || 'CCIS Administrator'}
                      </h4>
                      <p className="text-[10px] text-stone-400 font-mono mt-0.5">
                        {new Date(ann.published_at || ann.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                      </p>
                    </div>
                    
                    <span className={`ml-auto text-[9px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${getCategoryColor(ann.category)}`}>
                      {ann.category}
                    </span>
                  </div>

                  {/* Body: Title & Content */}
                  <div className="flex-1 flex flex-col justify-start">
                    <h3 className="font-sans font-black text-base md:text-lg text-[#1A3C2E] group-hover:text-[#F5B400] transition-colors line-clamp-2 leading-snug">
                      {ann.title}
                    </h3>
                    <p className="text-stone-500 text-xs mt-2 line-clamp-3 leading-relaxed whitespace-pre-wrap">
                      {ann.content}
                    </p>
                  </div>

                  {/* Footer Action */}
                  <div className="border-t border-zinc-50 pt-3 mt-4 flex items-center justify-between text-xs text-[#5E6E64] font-semibold">
                    <span className="text-[#1A3C2E] group-hover:text-[#F5B400] transition-colors flex items-center gap-1 text-[11px] font-bold">
                      Read full announcement
                    </span>
                    <ArrowRight size={14} className="transform group-hover:translate-x-1 transition-transform text-[#1A3C2E] group-hover:text-[#F5B400]" />
                  </div>
                </div>
              </button>
            ))}
          </div>

        </div>

        {/* Modal display portal */}
        {reader}
      </section>
    );
  }

  return (
    <section className="relative isolate min-h-screen overflow-hidden bg-paper px-4 pb-16 pt-8 sm:px-6 sm:pt-12 lg:px-8" id="announcements-hub" aria-labelledby="bulletin-title">
      <FloatingDecor items={HUB_DECOR} />
      <div className="relative mx-auto max-w-6xl">
        <div className="grid items-center gap-6 overflow-hidden rounded-blob border border-forest/25 bg-card px-6 py-7 shadow-soft sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-8 sm:px-10 lg:px-12">
          <div>
            <span className="mb-3 inline-flex -rotate-8 sm:hidden"><IconDisc icon={Megaphone} tone="sun" size="sm" /></span>
            <h1 id="bulletin-title" className="font-display text-[clamp(2.5rem,6vw,4.75rem)] font-bold leading-[1.02] text-ink">Bulletin Board</h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-ink-soft sm:text-base">
              Council news, deadlines, and updates for CCIS students.
            </p>
          </div>
          <div aria-hidden="true" className="relative hidden h-40 w-54 items-center justify-center sm:flex lg:w-67">
            <div className="absolute h-34 w-39 rotate-8 rounded-[1.6rem] border border-forest/25 bg-mint" />
            <div className="absolute h-34 w-39 -rotate-8 rounded-[1.6rem] border border-forest/25 bg-sun shadow-soft" />
            <Megaphone size={68} strokeWidth={1.5} className="relative -rotate-12 text-forest" />
            <span className="absolute left-1 top-3 -rotate-12"><IconDisc icon={Pin} tone="forest" size="sm" /></span>
            <span className="absolute bottom-0 right-1 rotate-12"><IconDisc icon={Sparkles} tone="card" size="md" /></span>
          </div>
        </div>

        <div className="my-7 flex flex-col gap-3 rounded-[1.75rem] border border-forest/25 bg-card p-3 shadow-soft lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" size={18} />
            <input
              type="text"
              aria-label="Search announcements"
              placeholder="Search announcements"
              value={searchQuery}
              onChange={event => setSearchQuery(event.target.value)}
              className="min-h-12 w-full rounded-full border border-forest/25 bg-paper pl-11 pr-12 text-sm text-ink placeholder:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear announcement search"
                onClick={event => {
                  event.currentTarget.parentElement?.querySelector('input')?.focus();
                  setSearchQuery('');
                }}
                className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-full text-forest hover:bg-sun-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              >
                <X size={17} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter announcements">
            {categories.map(cat => (
              <button
                key={cat.id}
                type="button"
                aria-pressed={activeCategory === cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`min-h-11 rounded-full border border-forest/25 px-3.5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest sm:px-4 ${
                  activeCategory === cat.id ? 'bg-forest text-paper' : 'bg-card text-forest hover:bg-mint'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {feed.status === 'error' ? (
          <div className="rounded-blob border border-forest/25 bg-card px-5 py-10 text-center shadow-soft" role="status">
            <IconDisc icon={Bell} tone="sun" size="lg" />
            <h2 className="mt-3 text-2xl font-bold">We couldn’t load announcements</h2>
            <p className="mb-5 mt-2 text-sm text-ink-soft">Check your connection and try again.</p>
            <PillButton onClick={() => setReloadToken(token => token + 1)}>Try again</PillButton>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-blob border border-forest/25 bg-card px-5 py-10 text-center shadow-soft" role="status">
            <IconDisc icon={Megaphone} tone="mint" size="lg" />
            <h2 className="mt-3 text-2xl font-bold">{filtering ? 'No matching announcements' : 'No announcements yet'}</h2>
            <p className="mt-2 text-sm text-ink-soft">
              {filtering ? 'Try a different search or category.' : 'New council updates will appear here.'}
            </p>
            {filtering && (
              <PillButton className="mt-5" onClick={() => {
                setSearchQuery('');
                setActiveCategory('all');
              }}>
                Clear filters
              </PillButton>
            )}
          </div>
        ) : (
          <div className="space-y-9">
            {pinned.length > 0 && (
              <section className="rounded-blob border border-forest/25 bg-sun-soft p-4 sm:p-6" aria-labelledby="pinned-announcements">
                <h2 id="pinned-announcements" className="mb-4 flex items-center gap-3 text-2xl font-bold sm:text-3xl">
                  <IconDisc icon={Pin} tone="forest" size="sm" />
                  Pinned notices
                </h2>
                <div className="grid gap-4 md:grid-cols-2">
                  {pinned.map(announcement => (
                    <NoticeCard key={announcement.id} announcement={announcement} onOpen={() => setSelectedAnn(announcement)} />
                  ))}
                </div>
              </section>
            )}
            {latest.length > 0 && (
              <section aria-labelledby="latest-announcements">
                <h2 id="latest-announcements" className="mb-4 flex items-center gap-3 text-2xl font-bold sm:text-3xl">
                  <IconDisc icon={Newspaper} tone="mint" size="sm" />
                  Latest updates
                </h2>
                <div className="grid gap-4 md:grid-cols-2">
                  {latest.map(announcement => (
                    <NoticeCard key={announcement.id} announcement={announcement} onOpen={() => setSelectedAnn(announcement)} />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
      {reader}
    </section>
  );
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

function NoticeCard({ announcement, onOpen }: { announcement: Announcement; onOpen: () => void }) {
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

function AnnouncementModal({ announcement, onClose }: { announcement: Announcement; onClose: () => void }) {
  const date = announcement.published_at || announcement.created_at;
  return (
    <PublicDialog titleId="announcement-reader-title" onClose={onClose} className="max-w-5xl">
      <div className="sticky top-0 z-10 h-0">
        <button
          type="button"
          data-dialog-close
          onClick={onClose}
          aria-label="Close announcement"
          className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full border border-forest/25 bg-card text-forest shadow-soft hover:bg-sun-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <AnnouncementArt key={announcement.banner_url} announcement={announcement} reader />
        <div className="min-w-0 px-5 pb-6 pt-6 sm:px-7 sm:pb-8 md:pr-15">
          <div className="flex flex-wrap items-center gap-2 pr-10 md:pr-0">
            <CategoryBadge category={announcement.category} />
            {announcement.pinned && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sun px-2.5 py-1 text-xs font-bold text-forest-deep">
                <Pin size={13} aria-hidden="true" /> Pinned
              </span>
            )}
          </div>
          <h2 id="announcement-reader-title" className="mt-4 break-words text-[clamp(1.75rem,4vw,2.5rem)] font-bold leading-tight">{announcement.title}</h2>
          <p className="mt-3 text-xs font-bold text-ink-soft">
            {announcement.profiles?.full_name || 'CCIS Administrator'} <span aria-hidden="true">·</span>{' '}
            <time dateTime={date}>{longDate.format(new Date(date))}</time>
          </p>
          <p className="mt-5 whitespace-pre-wrap break-words border-t border-forest/25 pt-5 text-sm leading-relaxed text-ink sm:text-base">
            {announcement.content}
          </p>
        </div>
      </div>
    </PublicDialog>
  );
}
