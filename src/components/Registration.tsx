import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Ticket, Calendar, MapPin, Clock, ArrowRight, Shield, X, Lock, CheckCircle2, Info, Trophy, QrCode, GraduationCap } from 'lucide-react';
import type { EventItem, Registration } from '../types';
import type { EventItem as EventRow } from '../types/database';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import Pagination from '../admin/components/Pagination';
import PublicDialog from './common/PublicDialog';
import { RegistrationCardsSkeleton, RegistrationGridSkeleton } from './common/Skeleton';
import { FloatingDecor, IconDisc, PillButton, type FloatItem } from './home/Decor';
import { HOME_MEDIA } from './home/media';

const EVENTS_PAGE_DECOR: readonly FloatItem[] = [
  { kind: 'doodle', icon: Ticket, size: 36, rotate: -14, className: 'left-[2%] top-52', from: 'wide' },
  { kind: 'logo', tool: 'figma', size: 'sm', className: 'right-[2%] top-[36rem]', delay: '0.5s', from: 'wide' },
];

const YEAR_LEVELS: Record<number, string> = {
  1: '1st Year',
  2: '2nd Year',
  3: '3rd Year',
  4: '4th Year',
};

const PROGRAM_NAMES: Record<string, string> = {
  BSCS: 'B.S. in Computer Science (BSCS)',
  BSIT: 'B.S. in Information Technology (BSIT)',
  BSIS: 'B.S. in Information Systems (BSIS)',
  DNA: 'Diploma in Network Administration (DNA)',
  DAD: 'Diploma in Application Development (DAD)',
};

const getEventSlotsLeft = (ev: EventItem) => ev.slotsLeft === null ? null : ev.slotsLeft ?? ev.slots - ev.registeredCount;

type EventFilter = 'all' | 'general' | 'priority';
type EventDialog = 'details' | 'registration' | 'attendance';
const filterLabels: Record<EventFilter, string> = { all: 'All', general: 'General', priority: 'Priority' };
const monthLabel = new Intl.DateTimeFormat('en-PH', { month: 'short', timeZone: 'UTC' });
const fullDateLabel = new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeZone: 'UTC' });

const EVENTS_PER_PAGE = 9;
/** A filter or page seen in the last minute shows at once; older results refresh in place. */
const EVENTS_CACHE_MS = 60_000;

interface EventsPage {
  events: EventItem[];
  totalPages: number;
}

interface PreselectedEventResult {
  id: string;
  event: EventItem | null;
  failed: boolean;
}

/**
 * Event pages already fetched during this visit, by filter and page number. Switching filters,
 * paging back, or leaving and returning to the Events page reuses them instead of fetching again.
 */
const eventsCache = new Map<string, EventsPage & { fetchedAt: number }>();
const eventsCacheKey = (filter: EventFilter, page: number) => `${filter}:${page}`;

type EventWithSlotsRow = EventRow & { slots_left: number | null };

function toEventItem(e: EventWithSlotsRow): EventItem {
  return {
    id: e.id,
    title: e.title,
    date: e.event_date,
    time: e.event_time || 'TBA',
    location: e.location || 'TBA',
    slots: e.registration_cap || 100,
    slotsLeft: e.slots_left === null ? null : Number(e.slots_left),
    registeredCount: Number(e.registered_count) || 0,
    description: e.description || '',
    category: e.category,
    event_type: e.event_type || (
      (e.title && (e.title.toLowerCase().includes('competition') || e.title.toLowerCase().includes('hackathon') || e.title.toLowerCase().includes('contest') || e.title.toLowerCase().includes('tournament'))) || e.registration_required ? 'competition' : 'general'
    ),
    banner_url: e.banner_url || null,
  };
}

async function fetchEventsPage(filter: EventFilter, page: number): Promise<EventsPage> {
  const today = new Date().toISOString().split('T')[0];
  // The view uses the same non-cancelled capacity rule as register_for_event. It is built on
  // events.* (frozen when the view was created), so its columns are not listed one by one here.
  let query = supabase
    .from('events_with_slots')
    .select('*', { count: 'exact' })
    .gte('event_date', today);
  if (filter !== 'all') {
    query = query.eq('category', filter);
  }
  const offset = (page - 1) * EVENTS_PER_PAGE;
  const { data, error, count } = await query
    .order('event_date', { ascending: true })
    .range(offset, offset + EVENTS_PER_PAGE - 1)
    .returns<EventWithSlotsRow[]>();
  if (error) throw new Error(error.message);
  return {
    events: (data || []).map(toEventItem),
    totalPages: Math.max(1, Math.ceil((count ?? 0) / EVENTS_PER_PAGE)),
  };
}

/** Fetches a page into the cache, sharing one request when the same page is asked for twice. */
const inflight = new Map<string, Promise<EventsPage>>();
function loadEventsPage(filter: EventFilter, page: number): Promise<EventsPage> {
  const key = eventsCacheKey(filter, page);
  const running = inflight.get(key);
  if (running) return running;
  const request = fetchEventsPage(filter, page)
    .then((result) => {
      eventsCache.set(key, { ...result, fetchedAt: Date.now() });
      return result;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, request);
  return request;
}

interface RegistrationSectionProps {
  onNavigate?: (tab: string, eventId?: string) => void;
  onViewParticipantTickets?: () => void;
  preselectedEventId?: string | null;
  onClearPreselected?: () => void;
}

export default function RegistrationSection({ onNavigate, onViewParticipantTickets, preselectedEventId, onClearPreselected }: RegistrationSectionProps) {
  const { user, profile, signInWithGoogle } = useAuth();
  
  const firstPage = eventsCache.get(eventsCacheKey('all', 1));
  const [events, setEvents] = useState<EventItem[]>(() => firstPage?.events ?? []);
  const [myRegistrations, setMyRegistrations] = useState<Registration[]>([]);
  // The full-page skeleton is only for the very first load; later filter and page changes
  // update the cards in place (eventsLoading) and keep the header and filters on screen.
  const [loading, setLoading] = useState(() => !firstPage);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsLoadError, setEventsLoadError] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [registering, setRegistering] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  
  // Grid filters & pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(() => firstPage?.totalPages ?? 1);
  const [filter, setFilter] = useState<EventFilter>('all');

  // Registration Modal state
  const [eventDialog, setEventDialog] = useState<EventDialog | null>(null);
  const [localSelectedEventId, setLocalSelectedEventId] = useState<string>('');
  const [preselectedResult, setPreselectedResult] = useState<PreselectedEventResult | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [studentNum, setStudentNum] = useState('');
  const [section, setSection] = useState('');
  
  const [registrationError, setRegistrationError] = useState<string | null>(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);

  // Prefill identity info from profile
  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setEmail(profile.email || '');
      setStudentNum(profile.student_number || '');
      setSection(profile.section || '');
    }
  }, [profile]);

  const selectedEventId = preselectedEventId ?? localSelectedEventId;
  const activeEventDialog = eventDialog ?? (preselectedEventId ? 'registration' : null);
  const listedEvent = events.find(event => event.id === selectedEventId);
  const matchingResult = preselectedResult?.id === preselectedEventId ? preselectedResult : null;
  const selectedEvent = listedEvent ?? matchingResult?.event;
  const selectedSlots = selectedEvent ? getEventSlotsLeft(selectedEvent) : null;
  const alreadyRegistered = myRegistrations.some(reg => reg.eventId === selectedEventId && reg.status !== 'cancelled');
  const openEvent = (id: string, dialog: EventDialog) => {
    setLocalSelectedEventId(id);
    setRegistrationError(null);
    setEventDialog(dialog);
  };
  const closeModal = () => {
    setEventDialog(null);
    setLocalSelectedEventId('');
    setPreselectedResult(null);
    onClearPreselected?.();
  };
  const closeSuccess = () => {
    setShowSuccessModal(false);
    onNavigate?.('account');
  };
  const openAttendanceProfile = () => {
    if (!user) localStorage.setItem('ccis_auth_redirect_tab', 'account');
    closeModal();
    onNavigate?.('account');
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setRegistrationError(null);
    try {
      if (selectedEventId) {
        localStorage.setItem('ccis_auth_redirect_tab', 'registration');
        localStorage.setItem('ccis_auth_redirect_event', selectedEventId);
      }
      await signInWithGoogle();
    } catch (err: any) {
      console.error('Google Sign-in Error:', err);
      setRegistrationError(err?.message || 'Failed to sign in with Google. Please try again.');
      setSigningIn(false);
    }
  };

  // Events: one page for the chosen filter, from the cache when it is fresh.
  useEffect(() => {
    const key = eventsCacheKey(filter, currentPage);
    const cached = eventsCache.get(key);
    setEventsLoadError(false);
    if (cached) {
      setEvents(cached.events);
      setTotalPages(cached.totalPages);
      if (Date.now() - cached.fetchedAt < EVENTS_CACHE_MS) {
        setLoading(false);
        setEventsLoading(false);
        return;
      }
    }

    let cancelled = false;
    // A stale cached page stays on screen while it refreshes; an unseen one dims the old cards.
    setEventsLoading(!cached);
    loadEventsPage(filter, currentPage)
      .then((result) => {
        if (cancelled) return;
        setEvents(result.events);
        setTotalPages(result.totalPages);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setEventsLoadError(true);
        console.error('Error fetching events:', err instanceof Error ? err.message : err);
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
        setEventsLoading(false);
      });
    return () => { cancelled = true; };
  }, [filter, currentPage, reloadToken]);

  // Calendar and sign-in returns may point to an event outside the first nine results.
  useEffect(() => {
    if (loading || !preselectedEventId || listedEvent || matchingResult) return;
    let cancelled = false;
    async function loadSelectedEvent(id: string) {
      try {
        const { data, error } = await supabase
          .from('events_with_slots')
          .select('*')
          .eq('id', id)
          .gte('event_date', new Date().toISOString().split('T')[0])
          .returns<EventWithSlotsRow[]>()
          .maybeSingle();
        if (error) throw error;
        if (!cancelled) setPreselectedResult({ id, event: data ? toEventItem(data) : null, failed: false });
      } catch {
        if (!cancelled) setPreselectedResult({ id, event: null, failed: true });
      }
    }
    void loadSelectedEvent(preselectedEventId);
    return () => { cancelled = true; };
  }, [listedEvent, loading, matchingResult, preselectedEventId]);

  // Once the page is up, fetch the first page of the other two filters in the background,
  // so the first click on a filter is already instant. Nine small rows each.
  useEffect(() => {
    if (loading) return undefined;
    const timer = window.setTimeout(() => {
      (['all', 'general', 'priority'] as const).forEach((other) => {
        if (!eventsCache.has(eventsCacheKey(other, 1))) {
          loadEventsPage(other, 1).catch(() => undefined);
        }
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [loading]);

  // The signed-in student's registrations: fetched once per account, not on every filter change.
  const userId = user?.id;
  const profileRef = useRef(profile);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const loadMyRegistrations = useCallback(async () => {
    if (!userId) {
      setMyRegistrations([]);
      return;
    }
    const { data: myRegsData, error: myRegsError } = await supabase
      .from('event_registrations')
      .select('*, events(title, event_date, location), profiles(full_name, email, student_number, program, section)')
      .eq('profile_id', userId)
      .order('registered_at', { ascending: false });

    if (myRegsError) {
      setMyRegistrations([]);
      setRegistrationError('Failed to load your registrations.');
      return;
    }
    const fallback = profileRef.current;
        setMyRegistrations((myRegsData || []).map((r: any) => ({
      id: r.id,
      name: r.profiles?.full_name || fallback?.full_name || 'Student',
      email: r.profiles?.email || fallback?.email || '',
      courseYear: r.profiles?.program || fallback?.program || 'CCIS',
      studentNumber: r.profiles?.student_number || fallback?.student_number || '',
      college: r.profiles?.program || fallback?.program || 'CCIS',
      section: r.profiles?.section || fallback?.section || '',
      eventId: r.event_id,
      eventTitle: r.events?.title || 'CCIS Event',
      registeredAt: new Date(r.registered_at).toISOString().split('T')[0],
      status: r.status,
    })));
  }, [userId]);

  useEffect(() => {
    loadMyRegistrations().catch((err: unknown) => console.error('Unexpected error loading registrations:', err));
  }, [loadMyRegistrations]);

  /** After something changed on the server: forget cached pages and fetch fresh. */
  const refreshAll = useCallback(async () => {
    eventsCache.clear();
    setReloadToken((token) => token + 1);
    await loadMyRegistrations();
  }, [loadMyRegistrations]);

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;
    
    if (!fullName || !studentNum) {
      setRegistrationError('Identity details are incomplete. Please complete your profile first.');
      return;
    }

    const matchedEvent = selectedEvent;
    if (!matchedEvent || matchedEvent.event_type !== 'competition') return;

    setRegistrationError(null);

    const slotsLeft = getEventSlotsLeft(matchedEvent);
    if (slotsLeft !== null && slotsLeft <= 0) {
      setRegistrationError('Sorry, registration slots for this event are fully filled.');
      return;
    }

    const exists = myRegistrations.some(reg => reg.eventId === selectedEventId && reg.status !== 'cancelled');
    if (exists) {
      setRegistrationError('You are already registered for this computing event!');
      return;
    }

    setRegistering(true);

    try {
      // Register for event using database RPC (enforces atomic slots capacity gate)
      const { data: rawData, error: regError } = await supabase.rpc('register_for_event', {
        p_event_id: selectedEventId,
        p_profile_id: user.id,
      });

      if (regError) {
        if (regError.message.includes('EVENT_FULL')) {
          setRegistrationError('Sorry, this event is already full!');
        } else if (regError.message.includes('ALREADY_REGISTERED')) {
          setRegistrationError('You are already registered for this computing event!');
        } else {
          setRegistrationError('Failed to register. Please try again.');
        }
        setRegistering(false);
        return;
      }

      // Fetch the registered event details (since RPC returns raw event_registrations row)
      const { data: regData, error: fetchError } = await supabase
        .from('event_registrations')
        .select('*, events(title, event_date, location)')
        .eq('id', rawData.id)
        .single();

      if (fetchError || !regData) {
        await refreshAll();
        setRegistrationError('Failed to retrieve registration details. Please try again.');
        setRegistering(false);
        return;
      }

      // Email queue processing is handled server-side by the scheduled worker.

      const ticket: Registration = {
        id: regData.id,
        name: fullName,
        email: email,
        studentNumber: studentNum,
        courseYear: profile.program || 'Computer Science',
        college: profile.program || 'Computer Science',
        section: section,
        eventId: selectedEventId,
        eventTitle: regData.events?.title || matchedEvent.title,
        registeredAt: new Date(regData.registered_at).toISOString().split('T')[0],
        status: regData.status,
      };

      // Update locally. Slot counts changed, so cached pages of other filters are dropped.
      eventsCache.clear();
      setMyRegistrations(prev => [ticket, ...prev.filter(reg => reg.eventId !== selectedEventId)]);
      setEvents(prev => prev.map(ev => {
        if (ev.id === selectedEventId) {
          return {
            ...ev,
            registeredCount: ev.registeredCount + 1,
            slotsLeft: ev.slotsLeft === null ? null : (ev.slotsLeft ?? ev.slots - ev.registeredCount) - 1,
          };
        }
        return ev;
      }));

      // Close modal and show custom success notice
      closeModal();
      setShowSuccessModal(true);
    } catch (err) {
      setRegistrationError('An unexpected error occurred during registration.');
      console.error(err);
    } finally {
      setRegistering(false);
    }
  };

  if (loading) return <RegistrationGridSkeleton />;

  return (
    <section className="relative isolate min-h-screen overflow-hidden bg-paper px-4 pb-16 pt-8 sm:px-6 sm:pt-12 lg:px-8" id="registration-landing" aria-labelledby="events-page-title">
      <FloatingDecor items={EVENTS_PAGE_DECOR} />
      <div className="relative mx-auto max-w-6xl">
        <div className="grid overflow-hidden rounded-blob border border-forest/25 bg-forest text-paper shadow-lift md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <div className="flex flex-col items-start justify-center p-6 sm:p-9 lg:p-12">
            <h1 id="events-page-title" className="font-display text-[clamp(2.5rem,6vw,4.75rem)] font-bold leading-[1.02]">Our Events</h1>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-paper/90 sm:text-base">
              Find upcoming competitions, seminars, and campus activities, and see how to join.
            </p>
          </div>
          <figure className="relative min-h-36 overflow-hidden bg-sun sm:min-h-48 md:min-h-60">
            <img
              src={HOME_MEDIA.aitechAudience.src}
              width={HOME_MEDIA.aitechAudience.width}
              height={HOME_MEDIA.aitechAudience.height}
              alt="CCIS students and council officers in the auditorium at AI-TECH 2.0 2026"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover object-center"
            />
            <span aria-hidden="true" className="absolute bottom-3 left-3 -rotate-10 sm:bottom-5 sm:left-5">
              <IconDisc icon={Ticket} tone="sun" size="lg" />
            </span>
          </figure>
        </div>

        <ul aria-label="How to join CCIS events" className="my-5 grid gap-3 sm:grid-cols-2">
          <li className="flex items-center gap-3 rounded-3xl border border-forest/25 bg-sun-soft p-3.5 sm:p-4">
            <IconDisc icon={Trophy} tone="sun" />
            <div>
              <h2 className="text-lg font-bold leading-tight">Competitions</h2>
              <p className="mt-1 text-sm text-ink-soft">Register for a participant ticket.</p>
            </div>
          </li>
          <li className="flex items-center gap-3 rounded-3xl border border-forest/25 bg-mint p-3.5 sm:p-4">
            <IconDisc icon={QrCode} tone="forest" />
            <div>
              <h2 className="text-lg font-bold leading-tight">General events</h2>
              <p className="mt-1 text-sm text-ink-soft">Get your Universal Attendance QR from your account.</p>
            </div>
          </li>
        </ul>

        <div className="mb-5 rounded-[1.75rem] border border-forest/25 bg-card px-3 py-3 shadow-soft sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <h2 className="px-1 text-2xl font-bold sm:text-[1.7rem]">Upcoming events</h2>
            <div role="group" aria-label="Filter event schedule" className="flex flex-wrap gap-2">
              {(['all', 'general', 'priority'] as const).map(type => (
                <button
                  key={type}
                  type="button"
                  aria-pressed={filter === type}
                  onClick={() => {
                    if (filter === type) return;
                    setFilter(type);
                    setCurrentPage(1);
                  }}
                  className={`min-h-11 rounded-full border border-forest/25 px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
                    filter === type ? 'bg-forest text-paper' : 'bg-card text-forest hover:bg-mint'
                  }`}
                >
                  {filterLabels[type]}
                </button>
              ))}
            </div>
          </div>
          <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
        </div>

        <span role="status" aria-live="polite" className="sr-only">{eventsLoading ? 'Loading events' : ''}</span>
        <div
          aria-busy={eventsLoading}
          inert={eventsLoading}
          className={`transition-opacity duration-200 motion-reduce:transition-none ${eventsLoading && events.length > 0 ? 'opacity-55' : 'opacity-100'}`}
        >
          {eventsLoadError ? (
            <div className="rounded-blob border border-forest/25 bg-card px-5 py-10 text-center shadow-soft" role="status">
              <IconDisc icon={Info} tone="sun" size="lg" />
              <h3 className="mt-3 text-2xl font-bold">We couldn’t load events</h3>
              <p className="mb-5 mt-2 text-sm text-ink-soft">Check your connection and try again.</p>
              <PillButton onClick={() => setReloadToken(token => token + 1)}>Try again</PillButton>
            </div>
          ) : eventsLoading && events.length === 0 ? (
            <RegistrationCardsSkeleton />
          ) : events.length === 0 ? (
            <div className="rounded-blob border border-forest/25 bg-card px-5 py-10 text-center shadow-soft" role="status">
              <IconDisc icon={Calendar} tone="mint" size="lg" />
              <h3 className="mt-3 text-2xl font-bold">No upcoming events</h3>
              <p className="mt-2 text-sm text-ink-soft">
                {filter === 'all' ? 'New council activities will appear here.' : 'There are no upcoming events in this schedule category.'}
              </p>
              {filter !== 'all' && (
                <PillButton className="mt-5" onClick={() => {
                  setFilter('all');
                  setCurrentPage(1);
                }}>
                  Show all events
                </PillButton>
              )}
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {events.map(event => (
                <EventCard
                  key={event.id}
                  event={event}
                  isRegistered={myRegistrations.some(reg => reg.eventId === event.id && reg.status !== 'cancelled')}
                  onDetails={() => openEvent(event.id, 'details')}
                  onRegister={() => openEvent(event.id, 'registration')}
                  onGetQr={() => openEvent(event.id, 'attendance')}
                />
              ))}
            </div>
          )}
        </div>

        <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />

        {activeEventDialog && (
          <PublicDialog titleId="event-registration-title" onClose={closeModal} className={activeEventDialog === 'attendance' ? 'max-w-md' : 'max-w-5xl'}>
            <div className="sticky top-0 z-10 h-0">
              <button
                type="button"
                data-dialog-close
                aria-label={activeEventDialog === 'registration' ? 'Close registration' : activeEventDialog === 'attendance' ? 'Close attendance information' : 'Close event details'}
                onClick={closeModal}
                className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full border border-forest/25 bg-card text-forest shadow-soft hover:bg-sun-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sun"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            {activeEventDialog === 'attendance' ? (
              <div className="space-y-4 p-5 sm:p-6">
                <IconDisc icon={QrCode} tone="mint" />
                <h2 id="event-registration-title" className="pr-8 text-2xl font-bold">How general event attendance works</h2>
                <p className="text-sm leading-relaxed text-ink-soft">Eligible students can attend general events without signing up in advance. Open My Account and go to Profile to get or view your Universal Attendance QR.</p>
                <p className="text-sm leading-relaxed text-ink-soft">Show the QR to staff when you arrive. Staff record your attendance when they scan it.</p>
                <PillButton onClick={openAttendanceProfile} tone="sun">Go to My Account</PillButton>
              </div>
            ) : (
            <div className="grid md:grid-cols-2">
              <div className="min-w-0 space-y-5 bg-paper p-5 pr-15 sm:p-8 sm:pr-15">
                {selectedEvent && <EventBanner key={selectedEvent.banner_url} event={selectedEvent} />}
                <div>
                  {selectedEvent && <EventTypeBadge event={selectedEvent} />}
                  <h2 id="event-registration-title" className="mt-2 break-words text-[clamp(1.75rem,4vw,2.75rem)] font-bold leading-tight">
                    {selectedEvent?.title ?? 'Event registration'}
                  </h2>
                </div>
                {selectedEvent && (
                  <>
                    {selectedEvent.description && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-soft">{selectedEvent.description}</p>}
                    <dl className="space-y-3 border-t border-forest/25 pt-4 text-sm">
                      <div className="flex items-start gap-3">
                        <IconDisc icon={Calendar} tone="mint" size="sm" />
                        <div>
                          <dt className="font-bold">Date and time</dt>
                          <dd className="text-ink-soft">{fullDateLabel.format(new Date(selectedEvent.date))} · {selectedEvent.time}</dd>
                        </div>
                      </div>
                      <div className="flex items-start gap-3">
                        <IconDisc icon={MapPin} tone="mint" size="sm" />
                        <div className="min-w-0">
                          <dt className="font-bold">Venue</dt>
                          <dd className="break-words text-ink-soft">{selectedEvent.location}</dd>
                        </div>
                      </div>
                      {selectedEvent.event_type === 'competition' && (
                        <div className="flex items-start gap-3">
                          <IconDisc icon={Ticket} tone="sun" size="sm" />
                          <div>
                            <dt className="font-bold">Capacity</dt>
                            <dd className="text-ink-soft">
                              {selectedSlots === null ? 'Open registration' : `${Math.max(0, selectedSlots)} of ${selectedEvent.slots} slots left`}
                            </dd>
                          </div>
                        </div>
                      )}
                    </dl>
                  </>
                )}
              </div>

              <div className="min-w-0 space-y-5 bg-forest p-5 text-paper sm:p-8 md:pt-15">
                {!selectedEvent ? (
                  <div role="status">
                    <p>{matchingResult?.failed ? 'We couldn’t load this event. Close this window and try again.' :
                      matchingResult ? 'This event is unavailable.' : 'Loading event details…'}</p>
                  </div>
                ) : selectedEvent.event_type !== 'competition' ? (
                  <>
                    <h3 className="text-2xl font-bold">Open entry</h3>
                    <p className="text-sm text-paper/90">Present your Universal Attendance QR when you arrive.</p>
                    <PillButton onClick={() => setEventDialog('attendance')} tone="sun">Get Universal Attendance QR</PillButton>
                  </>
                ) : alreadyRegistered || (selectedSlots !== null && selectedSlots <= 0) ? (
                  <p className="text-lg font-bold" role="status">{alreadyRegistered ? 'Participant registered' : 'Competitor slots full'}</p>
                ) : activeEventDialog === 'details' ? (
                  <>
                    <h3 className="text-2xl font-bold">Participant registration</h3>
                    <PillButton onClick={() => setEventDialog('registration')} tone="sun">Register as Participant</PillButton>
                  </>
                ) : (
                  <>
                    <h3 className="text-2xl font-bold">Participant registration</h3>

                    {!user ? (
                      <div className="text-center py-8 px-2 space-y-5">
                        <div className="w-14 h-14 bg-[#F5B400]/10 text-[#F5B400] rounded-full flex items-center justify-center mx-auto border border-[#F5B400]/20 shadow-inner">
                          <Shield size={26} />
                        </div>
                        <div className="space-y-1.5">
                          <h3 className="font-sans font-black text-base text-white">Authentication Required</h3>
                          <p className="text-stone-300 text-xs max-w-xs mx-auto leading-relaxed">
                            Sign in with your official university Google account (<span className="text-[#F5B400] font-mono">@umak.edu.ph</span>) to register for this event.
                          </p>
                        </div>

                        {registrationError && (
                          <div className="bg-rose-950/40 border border-rose-500/30 text-rose-200 p-3.5 rounded-2xl text-xs flex items-center gap-2 animate-fade-in font-sans text-left">
                            <Info size={16} className="shrink-0" aria-hidden="true" />
                            <span>{registrationError}</span>
                          </div>
                        )}

                        <button
                          onClick={handleGoogleSignIn}
                          disabled={signingIn}
                          type="button"
                           className="w-full bg-white hover:bg-stone-100 text-zinc-900 py-3.5 px-4 rounded-2xl font-sans font-bold text-xs uppercase tracking-wider shadow-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sun transition-[background-color,transform,opacity] motion-safe:hover:scale-[1.01] motion-safe:active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-3 cursor-pointer mt-2"
                        >
                          {signingIn ? (
                            <span className="flex items-center gap-2 text-zinc-900 font-bold">
                              <span className="w-4 h-4 border-2 border-stone-400 border-t-stone-700 rounded-full animate-spin motion-reduce:animate-none" />
                              Connecting with Google...
                            </span>
                          ) : (
                            <>
                              <svg width="18" height="18" viewBox="0 0 24 24" className="shrink-0">
                                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/>
                                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                              </svg>
                              <span className="text-zinc-900 font-bold">Continue with Google</span>
                            </>
                          )}
                        </button>

                        <div className="pt-2 border-t border-white/10 text-center">
                          <p className="text-stone-400 text-[10px] font-mono">
                            You will be returned directly to this event registration after login.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <form onSubmit={handleRegisterSubmit} className="space-y-4 text-ink" id="registration-modal-form">
                        {registrationError && (
                          <div className="bg-rose-950/40 border border-rose-500/30 text-rose-200 p-3.5 rounded-2xl text-xs flex items-center gap-2 animate-fade-in font-sans shrink-0">
                            <Info size={16} className="shrink-0" aria-hidden="true" />
                            <span>{registrationError}</span>
                          </div>
                        )}
                        {/* Read-Only Prefilled Profile Form */}
                        <div className="space-y-4 text-left">
                          {/* Full Student Name */}
                          <div className="space-y-1">
                            <label htmlFor="registration-full-name" className="block text-[10px] font-bold text-stone-300 uppercase tracking-widest">
                              Full Student Name
                            </label>
                            <div className="relative font-sans">
                              <input
                                id="registration-full-name"
                                type="text"
                                disabled
                                value={fullName}
                                className="w-full bg-black/35 opacity-70 border border-white/10 text-xs rounded-xl px-3.5 py-2.5 text-stone-300 cursor-not-allowed font-semibold pl-9 outline-none"
                              />
                              <Lock size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 select-none" />
                            </div>
                          </div>

                          {/* CCIS Institutional Email */}
                          <div className="space-y-1">
                            <label htmlFor="registration-email" className="block text-[10px] font-bold text-stone-300 uppercase tracking-widest">
                              CCIS Institutional Email
                            </label>
                            <div className="relative font-sans">
                              <input
                                id="registration-email"
                                type="text"
                                disabled
                                value={email}
                                className="w-full bg-black/35 opacity-70 border border-white/10 text-xs rounded-xl px-3.5 py-2.5 text-stone-300 cursor-not-allowed font-semibold pl-9 outline-none"
                              />
                              <Lock size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 select-none" />
                            </div>
                          </div>

                          {/* Student ID Number */}
                          <div className="space-y-1">
                            <label htmlFor="registration-student-number" className="block text-[10px] font-bold text-stone-300 uppercase tracking-widest">
                              Student ID Number
                            </label>
                            <div className="relative font-sans">
                              <input
                                id="registration-student-number"
                                type="text"
                                disabled
                                value={studentNum}
                                className="w-full bg-black/35 opacity-70 border border-white/10 text-xs rounded-xl px-3.5 py-2.5 text-stone-300 cursor-not-allowed font-semibold pl-9 outline-none"
                              />
                              <Lock size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 select-none" />
                            </div>
                          </div>

                          {/* Academic Computer Program */}
                          <div className="space-y-1">
                            <label htmlFor="registration-program" className="block text-[10px] font-bold text-stone-300 uppercase tracking-widest">
                              Academic Computer Program
                            </label>
                            <div className="relative font-sans">
                              <input
                                id="registration-program"
                                type="text"
                                disabled
                                value={PROGRAM_NAMES[profile?.program || ''] || profile?.program || '—'}
                                className="w-full bg-black/35 opacity-70 border border-white/10 text-xs rounded-xl px-3.5 py-2.5 text-stone-300 cursor-not-allowed font-semibold pl-9 outline-none"
                              />
                              <Lock size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 select-none" />
                            </div>
                          </div>

                          {/* Year Level */}
                          <div className="space-y-1">
                            <label htmlFor="registration-year-level" className="block text-[10px] font-bold text-stone-300 uppercase tracking-widest">
                              Year Level
                            </label>
                            <div className="relative font-sans">
                              <input
                                id="registration-year-level"
                                type="text"
                                disabled
                                value={YEAR_LEVELS[profile?.year_level || 0] || '—'}
                                className="w-full bg-black/35 opacity-70 border border-white/10 text-xs rounded-xl px-3.5 py-2.5 text-stone-300 cursor-not-allowed font-semibold pl-9 outline-none"
                              />
                              <Lock size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 select-none" />
                            </div>
                          </div>

                          {/* Class Section */}
                          <div className="space-y-1">
                            <label htmlFor="registration-section" className="block text-[10px] font-bold text-stone-300 uppercase tracking-widest">
                              Class Section
                            </label>
                            <div className="relative font-sans">
                              <input
                                id="registration-section"
                                type="text"
                                disabled
                                value={section}
                                className="w-full bg-black/35 opacity-70 border border-white/10 text-xs rounded-xl px-3.5 py-2.5 text-stone-300 cursor-not-allowed font-semibold pl-9 outline-none"
                              />
                              <Lock size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 select-none" />
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 text-[9px] text-stone-300 italic text-center flex items-center justify-center gap-1">
                          <Info size={10} className="shrink-0" />
                          <span>All details are pulled from your locked profile. For updates, please contact admin support.</span>
                        </div>

                        <button
                          type="submit"
                          disabled={registering}
                          className="w-full bg-[#F5B400] hover:bg-[#ffc522] text-[#1A3C2E] py-3 rounded-full font-bold text-xs uppercase tracking-wider shadow-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sun transition-transform transform motion-safe:hover:-translate-y-0.5 mt-2 flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
                        >
                          {registering ? 'Securing Seat...' : 'Generate Official Ticket'}
                        </button>
                      </form>
                    )}

                  </>
                )}
              </div>
            </div>
            )}
          </PublicDialog>
        )}

        {showSuccessModal && (
          <PublicDialog titleId="registration-success-title" onClose={closeSuccess} className="max-w-md">
            <div className="relative space-y-4 bg-paper p-6 text-center sm:p-8">
              <button
                type="button"
                data-dialog-close
                aria-label="Close registration success"
                onClick={closeSuccess}
                className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full border border-forest/25 bg-card text-forest hover:bg-sun-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              >
                <X size={20} aria-hidden="true" />
              </button>
              <IconDisc icon={CheckCircle2} tone="mint" size="lg" />
              <h2 id="registration-success-title" className="text-2xl font-bold">Registration successful</h2>
              <p className="text-sm leading-relaxed text-ink-soft">Your place is confirmed. You can find your event ticket in your account.</p>
              <PillButton onClick={() => {
                if (!onViewParticipantTickets) {
                  closeSuccess();
                  return;
                }
                setShowSuccessModal(false);
                onViewParticipantTickets();
              }} tone="sun">View my pass ticket</PillButton>
            </div>
          </PublicDialog>
        )}
      </div>
    </section>
  );
}

function EventTypeBadge({ event }: { event: EventItem }) {
  const competition = event.event_type === 'competition';
  const Icon = competition ? Trophy : GraduationCap;
  return (
    <span className={`inline-flex w-fit items-center gap-1.5 rounded-full border border-forest/25 px-2.5 py-1 text-xs font-bold text-forest-deep ${competition ? 'bg-sun-soft' : 'bg-mint'}`}>
      <Icon size={14} aria-hidden="true" />
      {competition ? 'Competition' : 'General event'}
    </span>
  );
}

function EventBanner({ event }: { event: EventItem }) {
  const [failed, setFailed] = useState(false);
  if (!event.banner_url) return null;
  return (
    <div className="grid aspect-[12/5] place-items-center overflow-hidden rounded-[1rem] border border-forest/25 bg-mint">
      {failed ? <IconDisc icon={Calendar} tone="forest" size="lg" /> : (
        <img
          src={event.banner_url}
          alt=""
          width={960}
          height={400}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      )}
    </div>
  );
}

function EventCard({ event, isRegistered, onDetails, onRegister, onGetQr }: {
  event: EventItem;
  isRegistered: boolean;
  onDetails: () => void;
  onRegister: () => void;
  onGetQr: () => void;
}) {
  const competition = event.event_type === 'competition';
  const slotsLeft = getEventSlotsLeft(event);
  const isFull = slotsLeft !== null && slotsLeft <= 0;
  const date = new Date(event.date);

  return (
    <article
      id={`register-ev-card-${event.id}`}
      className="relative flex min-w-0 flex-col overflow-hidden rounded-[1.65rem] border border-forest/25 bg-card shadow-soft"
    >
      <div className={`flex items-center gap-3 p-3.5 ${competition ? 'bg-sun-soft' : 'bg-mint'}`}>
        <time dateTime={event.date} aria-label={fullDateLabel.format(date)} className="grid h-[4.25rem] w-[4.25rem] shrink-0 place-content-center rounded-2xl border border-forest/25 bg-card text-center text-forest">
          <span aria-hidden="true" className="font-display text-[1.65rem] font-bold leading-none">{date.getUTCDate()}</span>
          <span aria-hidden="true" className="mt-1 text-xs font-bold">{monthLabel.format(date)}</span>
        </time>
        <div className="min-w-0 space-y-1 text-sm font-semibold text-ink">
          <div className="flex items-start gap-2">
            <Clock size={16} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" />
            <span className="min-w-0 break-words">{event.time}</span>
          </div>
          <div className="flex items-start gap-2">
            <MapPin size={16} className="mt-0.5 shrink-0 text-forest" aria-hidden="true" />
            <span className="min-w-0 break-words">{event.location}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <h3 className="break-words text-[1.4rem] font-bold leading-tight">{event.title}</h3>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <EventTypeBadge event={event} />
          {event.category === 'priority' && <span className="rounded-full border border-forest/25 bg-card px-2.5 py-1 text-xs font-semibold text-forest">Priority</span>}
        </div>
        {event.description && <p className="mt-2 line-clamp-2 break-words text-sm leading-relaxed text-ink-soft">{event.description}</p>}
        {event.banner_url && <div className="mt-4"><EventBanner key={event.banner_url} event={event} /></div>}
        <div className="mt-auto pt-2">
          <button type="button" onClick={onDetails} className="min-h-11 rounded-md text-sm font-bold text-forest underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest">
            View details<span className="sr-only"> for {event.title}</span>
          </button>
        </div>
      </div>

      <div className="relative space-y-2 border-t border-dashed border-forest/35 px-4 pb-4 pt-3.5 sm:px-5">
        <span aria-hidden="true" className="absolute -left-2 -top-2 h-4 w-4 rounded-full border border-forest/25 bg-paper" />
        <span aria-hidden="true" className="absolute -right-2 -top-2 h-4 w-4 rounded-full border border-forest/25 bg-paper" />
        {competition ? (
          isRegistered ? (
            <div className="flex min-h-11 items-center justify-center gap-2 rounded-full border border-forest/25 bg-mint px-3 text-center text-sm font-bold text-forest">
              <CheckCircle2 size={16} className="shrink-0" aria-hidden="true" /> Participant registered
            </div>
          ) : isFull ? (
            <button disabled type="button" className="min-h-11 w-full rounded-full border border-forest/25 bg-stone-100 px-3 text-sm font-bold text-ink-soft">
              Competitor slots full
            </button>
          ) : (
            <>
              <p className="text-sm font-semibold text-ink-soft">
                {slotsLeft === null ? 'Open registration' : `${slotsLeft} of ${event.slots} competitor slots left`}
              </p>
              <PillButton onClick={onRegister} tone="sun" className="w-full justify-between text-left">Register as Participant</PillButton>
            </>
          )
        ) : (
          <>
            <p className="text-sm font-semibold text-ink-soft">Open entry</p>
            <PillButton onClick={onGetQr} className="w-full justify-between text-left">Get Universal Attendance QR</PillButton>
          </>
        )}
      </div>
    </article>
  );
}
