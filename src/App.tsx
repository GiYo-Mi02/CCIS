import React, { useState, useEffect, Suspense, lazy } from 'react';
import NavBar from './components/NavBar';
import Hero from './components/Hero';
import Directory from './components/Directory';
import ProgramsBand from './components/home/ProgramsBand';
import EventsFeature from './components/home/EventsFeature';
import CommunityCards from './components/home/CommunityCards';
import HelpdeskBand from './components/home/HelpdeskBand';
import Reveal from './components/home/Reveal';
import { FloatingDecor, type FloatItem } from './components/home/Decor';
import PageTransition, { PAGE_TRANSITIONS_ENABLED } from './components/PageTransition';
import Footer from './components/Footer';
import { AuthSkeleton, PageSkeleton } from './components/common/Skeleton';
import { CalendarDays, Clock, LifeBuoy, MessageCircleQuestion, TriangleAlert, Zap } from 'lucide-react';

// The home page's floating icons for the two sections written here; both sit in the side gutters.
const CALENDAR_DECOR: readonly FloatItem[] = [
  { kind: 'doodle', icon: Clock, size: 34, rotate: -10, className: 'left-[2.5%] top-[22%]', motion: 'float', from: 'wide' },
  { kind: 'logo', tool: 'mysql', className: 'right-[2.5%] bottom-[20%]', delay: '0.8s', from: 'wide' },
];
const SUPPORT_DECOR: readonly FloatItem[] = [
  { kind: 'doodle', icon: MessageCircleQuestion, size: 36, rotate: 12, className: 'left-[2.5%] top-[30%]', motion: 'float', from: 'wide' },
  { kind: 'doodle', icon: LifeBuoy, size: 30, rotate: -8, className: 'right-[2.5%] top-[18%]', from: 'wide' },
  { kind: 'logo', tool: 'linux', size: 'sm', className: 'right-[2.5%] bottom-[18%]', delay: '1.3s', from: 'wide' },
];

const AuthPage = lazy(() => import('./pages/AuthPage'));
const AccountPage = lazy(() => import('./pages/AccountPage'));
const MessagesPage = lazy(() => import('./pages/MessagesPage'));
const GalleryPage = lazy(() => import('./pages/GalleryPage'));
const PatchPage = lazy(() => import('./pages/PatchPage'));
const PrivacyPolicyPage = lazy(() => import('./pages/PrivacyPolicyPage'));
const TermsOfServicePage = lazy(() => import('./pages/TermsOfServicePage'));
const CommitteesPage = lazy(() => import('./pages/CommitteesPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
// Students Showcase is development only: without VITE_ENABLE_SHOWCASE this import is left out of the build.
const ShowcasePage = SHOWCASE_ENABLED ? lazy(() => import('./pages/ShowcasePage')) : null;
const InfoHub = lazy(() => import('./components/InfoHub'));
const Announcements = lazy(() => import('./components/Announcements'));
const PublicEventCalendar = lazy(() => import('./components/PublicEventCalendar'));
const UpcomingEventsList = lazy(() => import('./components/PublicEventCalendar').then(({ UpcomingEventsList }) => ({ default: UpcomingEventsList })));
const FaqSection = lazy(() => import('./components/FaqSection'));
const DeveloperDedication = lazy(() => import('./components/DeveloperDedication'));
const RegistrationSection = lazy(() => import('./components/Registration'));

import { useAuth } from './context/AuthContext';
import { useRolePreview } from './context/RolePreviewContext';
import { canManagePublicPage } from './admin/roleAccess';
import { ROLE_LABELS, type UserRole } from './types/database';
import SubscriptionPreferenceModal from './components/SubscriptionPreferenceModal';
import SupportWidget from './components/SupportWidget';
import { SeasonalOverlay } from './components/seasonal/SeasonalLayer';
import { parseShowcasePath, SHOWCASE_ENABLED } from './lib/features';

/** The tab a linkable path opens. /showcase links exist only in development builds. */
function tabFromPath(pathname: string): string {
  if (pathname === '/privacy') return 'privacy';
  if (pathname === '/terms') return 'terms';
  if (pathname === '/committees') return 'committees';
  if (SHOWCASE_ENABLED && parseShowcasePath(pathname)) return 'showcase';
  return 'home';
}

function showcasePostFromPath(pathname: string): string | null {
  return SHOWCASE_ENABLED ? parseShowcasePath(pathname)?.post ?? null : null;
}

interface AppProps {
  onAdminSwitch?: () => void;
}

export default function App({ onAdminSwitch }: AppProps) {
  const [activeTab, setActiveTab] = useState<string>(() => tabFromPath(window.location.pathname));
  const [showcasePostId, setShowcasePostId] = useState<string | null>(() => showcasePostFromPath(window.location.pathname));
  const [infoSubTab, setInfoSubTab] = useState<'umak' | 'college' | 'org'>('umak');
  const [accountSection, setAccountSection] = useState<'profile' | 'registrations'>('profile');
  const [preselectedEventId, setPreselectedEventId] = useState<string | null>(null);
  const { user, profile, setEmailPreferences, isPending, isUnverified, isAdmin, loading } = useAuth();
  const { effectiveRole, isRolePreviewing, previewRole, startRolePreview, exitRolePreview } = useRolePreview();

  const isUmakTheme = activeTab === 'info' && infoSubTab === 'umak';

  // Privacy (and, in development, the showcase) are linkable pages; other views remain tab-based.
  useEffect(() => {
    const path = window.location.pathname;
    if (!['/', '', '/privacy', '/terms', '/committees'].includes(path) && tabFromPath(path) !== 'showcase') {
      window.history.replaceState(null, '', '/');
    }
    const handlePopState = () => {
      setActiveTab(tabFromPath(window.location.pathname));
      setShowcasePostId(showcasePostFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Multi-route smooth scroll coordinator (e.g. for scrolling to contact desks)
  useEffect(() => {
    if (activeTab === 'contact') {
      setActiveTab('messages');
    }
  }, [activeTab]);

  // Restore post-OAuth redirect return (e.g. returning to event registration after Google login)
  useEffect(() => {
    const savedTab = localStorage.getItem('ccis_auth_redirect_tab');
    const savedEvent = localStorage.getItem('ccis_auth_redirect_event');
    if (savedTab) {
      setActiveTab(savedTab);
      localStorage.removeItem('ccis_auth_redirect_tab');
    }
    if (savedEvent) {
      setPreselectedEventId(savedEvent);
      localStorage.removeItem('ccis_auth_redirect_event');
    }
  }, [user]);

  const handleLearnMore = () => {
    handleNavigate('info');
  };

  const handleAnnouncementsRoute = () => {
    handleNavigate('announcements');
  };

  const openInfoTab = (tab: 'umak' | 'college' | 'org') => {
    setInfoSubTab(tab);
    handleNavigate('info');
  };

  const handleNavigate = (tab: string, eventId?: string) => {
    if (tab === 'admin' && onAdminSwitch) {
      onAdminSwitch();
      return;
    }
    setActiveTab(tab);
    if (tab === 'account') setAccountSection('profile');
    if (SHOWCASE_ENABLED) setShowcasePostId(null);
    const targetPath = tab === 'privacy' ? '/privacy' : tab === 'terms' ? '/terms' : tab === 'committees' ? '/committees' : SHOWCASE_ENABLED && tab === 'showcase' ? '/showcase' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
    if (tab === 'registration' && eventId) {
      setPreselectedEventId(eventId);
    } else if (tab !== 'registration') {
      setPreselectedEventId(null);
    }
    // With the page slide on, jump to the top so the new page slides in from its start.
    window.scrollTo({ top: 0, behavior: PAGE_TRANSITIONS_ENABLED ? 'auto' : 'smooth' });
  };
  const previewingManagedPage = isRolePreviewing && ['gallery', 'patch'].includes(activeTab);
  const blockPreviewInteraction = (event: React.SyntheticEvent) => {
    if (!previewingManagedPage) return;
    event.preventDefault();
    event.stopPropagation();
  };


  // Full-screen pages (no navbar/footer)
  if (activeTab === 'login' || (activeTab !== 'privacy' && activeTab !== 'terms' && user && !isAdmin && (!profile || !profile.profile_complete || (isPending && !isUnverified)))) {
    return (
      <Suspense fallback={<AuthSkeleton />}>
        <AuthPage onNavigate={handleNavigate} />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF7EA] flex flex-col justify-between text-ink" id="ccis-root-layout">
      {isUnverified && (
        <div className="bg-[#FFBC00] text-[#123524] px-4 py-2.5 text-center text-xs font-bold font-sans flex items-center justify-center gap-2 shadow-sm border-b border-[#FFBC00]/20 shrink-0">
          <TriangleAlert size={15} aria-hidden="true" className="shrink-0" />
          <span>Your account is pending admin verification. Fallback access enabled. Some features may be limited.</span>
        </div>
      )}

      {/* 1. Header Navigation Bar */}
      <NavBar activeTab={activeTab} setActiveTab={handleNavigate} isUmakTheme={isUmakTheme} />

      {isRolePreviewing && (
        <div role="status" aria-live="polite" className="flex flex-wrap items-center justify-center gap-2 border-b border-[#123524]/25 bg-amber-50 px-4 py-2 text-center text-xs font-semibold text-amber-900">
          <span>Public role preview: viewing {effectiveRole?.replace('_', ' ')}. Management controls are read-only.</span>
          {profile?.role === 'devcom_head' && (
            <>
              <label className="sr-only" htmlFor="public-role-preview">Preview public role</label>
              <select
                id="public-role-preview"
                value={previewRole ?? ''}
                onChange={(event) => {
                  const role = event.target.value as UserRole;
                  if (role) startRolePreview(role);
                  else exitRolePreview();
                }}
                className="rounded border border-[#123524]/25 bg-white px-2 py-1 text-xs font-semibold text-[#123524]"
              >
                <option value="">Preview role</option>
                {(Object.keys(ROLE_LABELS) as UserRole[]).map(role => (
                  <option key={role} value={role}>{ROLE_LABELS[role]}</option>
                ))}
              </select>
            </>
          )}
          <button type="button" onClick={exitRolePreview} className="underline underline-offset-2">Exit preview</button>
        </div>
      )}

      {/* 2. Primary Layout Render */}
      <main
        inert={previewingManagedPage}
        onClickCapture={blockPreviewInteraction}
        onKeyDownCapture={blockPreviewInteraction}
        onSubmitCapture={blockPreviewInteraction}
        className="flex-1 overflow-x-clip"
      >
        <PageTransition page={activeTab}>
        {activeTab === 'home' && (
          <div className="overflow-x-clip">
            {/* Hero: the tagline, the college and two officers on colour discs */}
            <Hero 
              onLearnMoreClick={handleLearnMore} 
              onAnnouncementsClick={handleAnnouncementsRoute} 
            />

            {/* The college's program offerings on the deep-green band */}
            <Reveal id="home-programs" from="up">
              <ProgramsBand onOpenCollege={() => openInfoTab('college')} />
            </Reveal>

            {/* Every destination of the portal as a card */}
            <Reveal id="home-directory" from="left">
              <Directory onNavigate={handleNavigate} />
            </Reveal>

            {/* Our Events split card */}
            <Reveal id="home-events" from="right">
              <EventsFeature onOpenEvents={() => handleNavigate('registration')} />
            </Reveal>
            
            {/* Announcements Board Quick Strip */}
            <Reveal id="home-announcements" from="left">
              <Suspense fallback={null}>
                <Announcements previewMode={true} onViewAllClick={handleAnnouncementsRoute} />
              </Suspense>
            </Reveal>
            
            {/* Academic & Council Calendar (Timetable) */}
            <section className="relative isolate overflow-hidden bg-paper px-4 py-14 sm:px-6 sm:py-20 lg:px-8" id="event-calendar">
              <FloatingDecor items={CALENDAR_DECOR} />
              <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-start gap-10 lg:grid-cols-12 xl:gap-12">
                
                <Reveal id="home-calendar-key" from="left" className="space-y-6 lg:col-span-5">
                  <h2 className="font-display text-[2.125rem] font-bold leading-tight text-ink sm:text-[2.75rem]">
                    Academic &amp; Council Calendar
                  </h2>
                  <p className="text-[0.9375rem] leading-relaxed text-ink-soft md:text-base">
                    Track major student events, academic milestones, and council assemblies.
                  </p>
                  
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                    <div className="flex items-center gap-3 bg-[#123524] p-4 rounded-2xl text-paper">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-forest-raised text-sun">
                        <CalendarDays size={18} aria-hidden="true" />
                      </span>
                      <div>
                        <span className="block text-sm font-bold">General Event Activity</span>
                        <span className="text-xs text-paper/75">Assemblies, volunteer calls, tutorials</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 bg-[#FFBC00] p-4 rounded-2xl text-forest-deep">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-forest text-sun">
                        <Zap size={18} aria-hidden="true" />
                      </span>
                      <div>
                        <span className="block text-sm font-bold">Priority Academic / Deadline Event</span>
                        <span className="text-xs text-forest-deep/80">Midterms and high-priority deadlines</span>
                      </div>
                    </div>
                  </div>

                  <Suspense fallback={null}>
                    <UpcomingEventsList onNavigate={handleNavigate} />
                  </Suspense>
                </Reveal>

                <Reveal id="home-calendar-grid" from="right" delay={120} className="rounded-blob bg-card p-5 shadow-soft ring-1 ring-line md:p-7 lg:col-span-7">
                  <Suspense fallback={null}>
                    <PublicEventCalendar onNavigate={handleNavigate} />
                  </Suspense>
                </Reveal>

              </div>
            </section>

            {/* Officers and student organizations */}
            <Reveal id="home-community" from="right">
              <CommunityCards onOpenOrgs={() => openInfoTab('org')} />
            </Reveal>
            
            {/* Developer dedication section */}
            <Reveal id="home-developers" from="left">
              <Suspense fallback={null}>
                <DeveloperDedication />
              </Suspense>
            </Reveal>

            {/* Closing band: the FAQ and the officer helpdesk side by side. With no FAQs to show,
                the helpdesk takes the full width. */}
            <Reveal id="home-support" from="up">
              <div className="relative isolate overflow-hidden bg-paper px-4 py-14 sm:px-6 sm:py-20 lg:px-8" id="home-support">
                <FloatingDecor items={SUPPORT_DECOR} />
                <div className="relative mx-auto grid max-w-7xl grid-cols-1 gap-10 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none xl:gap-12">
                  <Suspense fallback={null}>
                    <FaqSection />
                  </Suspense>
                  <HelpdeskBand onMessage={() => handleNavigate('messages')} />
                </div>
              </div>
            </Reveal>
          </div>
        )}

        {/* 3. Dedicated Inner Section Views */}
        {/* While a page's code loads, a skeleton of that same page (never a second navigation bar). */}
        <Suspense fallback={<PageSkeleton page={activeTab} />}>
          {activeTab === 'info' && (
            <div className="border-b border-[#1A3C2E]/10">
              <InfoHub
                activeSubTab={infoSubTab}
                onSubTabChange={setInfoSubTab}
              />
            </div>
          )}

          {activeTab === 'announcements' && (
            <div>
              <Announcements previewMode={false} />
            </div>
          )}

          {activeTab === 'registration' && (
            <div>
              <RegistrationSection 
                onNavigate={handleNavigate} 
                onViewParticipantTickets={() => {
                  handleNavigate('account');
                  setAccountSection('registrations');
                }}
                preselectedEventId={preselectedEventId}
                onClearPreselected={() => setPreselectedEventId(null)}
              />
            </div>
          )}

          {activeTab === 'gallery' && (
            <div>
              <GalleryPage isAdmin={isAdmin && canManagePublicPage(effectiveRole, 'gallery')} />
            </div>
          )}

          {ShowcasePage && activeTab === 'showcase' && (
            <div>
              <ShowcasePage onNavigate={handleNavigate} initialPostId={showcasePostId} />
            </div>
          )}

          {activeTab === 'patch' && (
            <div>
              <PatchPage isAdmin={isAdmin && canManagePublicPage(effectiveRole, 'patch')} />
            </div>
          )}

          {activeTab === 'committees' && (
            <div>
              <CommitteesPage onNavigate={handleNavigate} />
            </div>
          )}

          {activeTab === 'privacy' && (
            <div>
              <PrivacyPolicyPage onNavigate={handleNavigate} />
            </div>
          )}

          {activeTab === 'terms' && (
            <div>
              <TermsOfServicePage onNavigate={handleNavigate} />
            </div>
          )}

          {activeTab === 'messages' && (
            <div>
              {user && profile ? (
                <MessagesPage onNavigate={handleNavigate} />
              ) : (
                <AuthPage onNavigate={handleNavigate} />
              )}
            </div>
          )}

          {activeTab === 'account' && (
            <div>
              {user && profile ? (
                <AccountPage key={user.id} onNavigate={handleNavigate} initialSection={accountSection} />
              ) : (
                <AuthPage onNavigate={handleNavigate} />
              )}
            </div>
          )}

          {activeTab === '404' && (
            <div>
              <NotFoundPage onNavigate={handleNavigate} />
            </div>
          )}
        </Suspense>
        </PageTransition>
      </main>

      {/* 5. Onboarding / Sign-in Subscription Preference Modal */}
      {user && profile && profile.profile_complete && !profile.email_subscription_decided && (
        <SubscriptionPreferenceModal
          isOpen={true}
          onClose={() => {
            void setEmailPreferences(false);
          }}
          onSave={async (subscribed) => {
            await setEmailPreferences(subscribed);
          }}
          userEmail={user.email || ''}
        />
      )}

      {/* 4. Foot banner site footer */}
      <Footer onNavClick={handleNavigate} onAdminSwitch={onAdminSwitch} isUmakTheme={isUmakTheme} />

      {/* Floating Support Chat Widget */}
      {activeTab !== 'messages' && <SupportWidget onNavigate={handleNavigate} />}

      {/* Seasonal snowfall / petals / glints / leaves (public pages only; admin never mounts this) */}
      <SeasonalOverlay />
    </div>
  );
}
