import React, { lazy, Suspense, useState, useRef, useEffect } from 'react';
import { Menu, X, LogOut, User, Shield, MessageSquare } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import SeasonEffectsToggle from './seasonal/SeasonEffectsToggle';
import { SeasonalGarland } from './seasonal/SeasonalLayer';
import { SHOWCASE_ENABLED } from '../lib/features';

// Students Showcase like notifications: without VITE_ENABLE_SHOWCASE this import is left out of the build.
const NotificationBell = SHOWCASE_ENABLED ? lazy(() => import('./showcase/NotificationBell')) : null;

interface NavBarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isUmakTheme?: boolean;
}

const navItems = [
  { id: 'home', label: 'Home' },
  { id: 'info', label: 'About' },
  { id: 'announcements', label: 'Announcements' },
  { id: 'registration', label: 'Our Events' },
  { id: 'gallery', label: 'Gallery' },
  // Students Showcase is development only (VITE_ENABLE_SHOWCASE).
  ...(SHOWCASE_ENABLED ? [{ id: 'showcase', label: 'Students Showcase' }] : []),
  { id: 'patch', label: 'Patch' },
];

export default function NavBar({ activeTab, setActiveTab, isUmakTheme = false }: NavBarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const { user, profile, isAdmin, signOut, loading } = useAuth();
  const [hasUnread, setHasUnread] = useState(false);

  // Check unread support messages for student
  useEffect(() => {
    if (!user) {
      setHasUnread(false);
      return;
    }

    let active = true;
    let inFlight = false;
    let lastCheckedAt = 0;

    const checkUnread = async (force = false) => {
      if (inFlight || (!force && Date.now() - lastCheckedAt < 60_000)) return;
      inFlight = true;
      try {
        const { data: con } = await supabase
          .from('conversations')
          .select('id')
          .eq('profile_id', user.id)
          .maybeSingle();

        if (con) {
          const { data: unread } = await supabase
            .from('messages')
            .select('id')
            .eq('conversation_id', con.id)
            .eq('sender_role', 'admin')
            .eq('read_by_student', false)
            .limit(1);

          if (active) setHasUnread(Boolean(unread?.length));
        } else {
          if (active) setHasUnread(false);
        }
      } catch (err) {
        console.error('Error checking unread messages:', err);
      } finally {
        lastCheckedAt = Date.now();
        inFlight = false;
      }
    };

    void checkUnread(true);

    const handleFocus = () => void checkUnread();
    const handleChatRead = () => setHasUnread(false);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('student-chat-read', handleChatRead);

    return () => {
      active = false;
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('student-chat-read', handleChatRead);
    };
  }, [user?.id]);

  // Close user menu on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleNavClick = async (tabId: string) => {
    setActiveTab(tabId);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSignOut = async () => {
    setUserMenuOpen(false);
    await signOut();
    handleNavClick('home');
  };

  const isPatch = activeTab === 'patch';
  // Patch and the UMak About tab sit on dark grounds; everywhere else the bar is the light page paper.
  const onDark = isPatch || isUmakTheme;
  const tone = onDark
    ? {
        text: 'text-white',
        sub: 'text-white/75',
        link: 'text-white/85 hover:text-white hover:bg-white/10',
        active: 'bg-white text-[#111c4e]',
        chip: 'border-white/25 bg-white/10 hover:border-white/60',
        toggle: 'text-white hover:bg-white/10',
      }
    : {
        text: 'text-ink',
        sub: 'text-ink-soft',
        link: 'text-ink/80 hover:text-forest hover:bg-mint',
        active: 'bg-forest text-paper',
        chip: 'border-line bg-card hover:border-forest/40',
        toggle: 'text-forest hover:bg-mint',
      };

  return (
    <nav
      className={`z-50 w-full shrink-0 transition-colors duration-500 ${
        isPatch
          ? 'absolute top-0 left-0 right-0 bg-linear-to-b from-black/80 via-black/35 to-transparent border-b border-white/10 backdrop-blur-[2px]'
          : isUmakTheme
            ? 'sticky top-0 bg-[#111c4e] border-b-[3px] border-[#f5ec3a]'
            : 'sticky top-0 border-b border-line bg-paper/90 backdrop-blur-md'
      }`}
      id="nav-bar"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-4">

          {/* Brand: UMak seal, CCIS seal, institutional wordmark */}
          <button type="button" className="group flex min-w-0 cursor-pointer select-none items-center gap-3" onClick={() => handleNavClick('home')} id="nav-brand-logo">
            <div className="flex shrink-0 items-center gap-1.5">
              <img
                src="/images/home/seal-umak.080b492d.webp"
                alt="University of Makati Seal"
                width={44}
                height={44}
                className="h-10 w-10 object-contain md:h-11 md:w-11"
              />
              <img
                src="/images/home/seal-ccis.5ac4683e.webp"
                alt="CCIS Logo Seal"
                width={44}
                height={44}
                className="h-10 w-10 rounded-full object-contain md:h-11 md:w-11"
              />
            </div>

            <div className="flex min-w-0 flex-col justify-center text-left">
              <span className={`mb-0.5 truncate text-[0.8125rem] font-extrabold uppercase leading-none tracking-[0.08em] transition-colors sm:text-sm ${tone.text}`}>
                UNIVERSITY OF MAKATI
              </span>
              <span className={`truncate text-[0.625rem] font-medium leading-tight sm:text-[0.6875rem] ${tone.sub}`}>
                College of Computing and Information Sciences
              </span>
            </div>
          </button>

          {/* Desktop navigation */}
          <div className="hidden items-center gap-0.5 xl:flex">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => handleNavClick(item.id)}
                className={`whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold leading-none transition-colors duration-200 ${
                  activeTab === item.id ? tone.active : tone.link
                }`}
                id={`nav-item-${item.id}`}
                aria-current={activeTab === item.id ? 'page' : undefined}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <SeasonEffectsToggle className={`hidden sm:flex ${tone.toggle}`} />

            {NotificationBell && !loading && user && profile && (
              <Suspense fallback={null}>
                <NotificationBell className={tone.toggle} />
              </Suspense>
            )}

            {/* Account */}
            <div className="hidden items-center xl:flex">
              {!loading && user && profile ? (
                <div className="relative" ref={userMenuRef}>
                  <button
                    onClick={() => setUserMenuOpen(!userMenuOpen)}
                    aria-expanded={userMenuOpen}
                    aria-haspopup="menu"
                    aria-label="Open account menu"
                    className={`relative flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 transition-colors ${tone.chip}`}
                    id="nav-user-menu-toggle"
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-sun">
                      {profile.avatar_url ? (
                        <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <span className="text-sm font-bold text-forest-deep">
                          {(profile.full_name || 'U')[0].toUpperCase()}
                        </span>
                      )}
                    </div>
                    <span className={`max-w-25 truncate text-xs font-semibold ${tone.text}`}>
                      {profile.full_name?.split(' ')[0] || 'Account'}
                    </span>
                    {hasUnread && (
                      <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-paper bg-rose-500" />
                    )}
                  </button>

                  {userMenuOpen && (
                    <div className="animate-fade-in absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-3xl bg-card p-1.5 shadow-lift ring-1 ring-line" role="menu">
                      <div className="px-3.5 py-3">
                        <p className="truncate text-sm font-bold text-ink">{profile.full_name}</p>
                        <p className="truncate font-mono text-[0.6875rem] text-ink-soft">{profile.email}</p>
                      </div>
                      <div className="border-t border-line pt-1">
                        <button
                          onClick={() => { setUserMenuOpen(false); handleNavClick('account'); }}
                          className="flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-mint hover:text-forest"
                          role="menuitem"
                        >
                          <User size={15} /> My Account
                        </button>
                        <button
                          onClick={() => {
                            setUserMenuOpen(false);
                            handleNavClick('messages');
                          }}
                          className="flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-mint hover:text-forest"
                          role="menuitem"
                        >
                          <span className="flex items-center gap-2.5">
                            <MessageSquare size={15} /> Message Support
                          </span>
                          {hasUnread && (
                            <span className="h-2 w-2 rounded-full bg-rose-500" />
                          )}
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => { setUserMenuOpen(false); handleNavClick('admin'); }}
                            className="flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm font-semibold text-forest transition-colors hover:bg-sun-soft"
                            role="menuitem"
                          >
                            <Shield size={15} /> Admin Panel
                          </button>
                        )}
                        <div className="mt-1 border-t border-line pt-1">
                          <button
                            onClick={handleSignOut}
                            className="flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-50"
                            role="menuitem"
                          >
                            <LogOut size={15} /> Sign Out
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : !loading ? (
                <button
                  onClick={() => handleNavClick('login')}
                  className="whitespace-nowrap rounded-full bg-forest px-5 py-2.5 text-sm font-bold text-paper shadow-soft transition-[background-color,transform] duration-200 hover:-translate-y-0.5 hover:bg-forest-raised active:translate-y-0 active:scale-[0.97]"
                  id="nav-cta-signin"
                >
                  Sign in
                </button>
              ) : null}
            </div>

            {/* Menu toggle (mobile) */}
            <div className="flex xl:hidden">
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-colors ${tone.toggle}`}
                aria-label="Toggle Menu"
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-nav-panel"
                id="mobile-menu-toggle"
              >
                {mobileMenuOpen ? <X size={26} /> : <Menu size={26} />}
                {!mobileMenuOpen && hasUnread && (
                  <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-paper bg-rose-500" />
                )}
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* Mobile drawer */}
      <div
        className={`overflow-hidden transition-[max-height,opacity] duration-300 ease-in-out xl:hidden ${
          mobileMenuOpen
            ? `max-h-160 py-3 opacity-100 ${
                isPatch
                  ? 'border-t border-b border-white/10 bg-[#0a1510]/95 backdrop-blur-md'
                  : isUmakTheme
                    ? 'border-t border-white/15 bg-[#060e33]'
                    : 'border-t border-line bg-paper'
              }`
            : 'max-h-0 opacity-0'
        }`}
        id="mobile-nav-panel"
      >
        <div className="space-y-1 px-3 pb-3">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => handleNavClick(item.id)}
              aria-current={activeTab === item.id ? 'page' : undefined}
              className={`w-full rounded-2xl px-4 py-3 text-left text-base font-semibold transition-colors ${
                activeTab === item.id ? tone.active : tone.link
              }`}
            >
              {item.label}
            </button>
          ))}
          {/* On phones the bar has no room for the season button, so it lives here */}
          <SeasonEffectsToggle variant="row" className={`sm:hidden ${tone.link}`} />
          <div className="px-1 pt-4">
            {user && profile ? (
              <div className="space-y-2">
                <button
                  onClick={() => handleNavClick('account')}
                  className={`flex w-full items-center justify-center gap-2 rounded-full border py-3 text-sm font-semibold transition-colors ${tone.chip} ${tone.text}`}
                >
                  <User size={16} /> My Account
                </button>
                <button
                  onClick={() => {
                    handleNavClick('messages');
                  }}
                  className={`relative flex w-full items-center justify-center gap-2 rounded-full border py-3 text-sm font-semibold transition-colors ${tone.chip} ${tone.text}`}
                >
                  <MessageSquare size={16} /> Message Support
                  {hasUnread && (
                    <span className="absolute right-6 top-3.5 h-2.5 w-2.5 rounded-full bg-rose-500" />
                  )}
                </button>
                {isAdmin && (
                  <button
                    onClick={() => handleNavClick('admin')}
                    className="flex w-full items-center justify-center gap-2 rounded-full bg-sun py-3 text-sm font-bold text-forest-deep transition-colors hover:bg-sun-hover"
                  >
                    <Shield size={16} /> Admin Panel
                  </button>
                )}
                <button
                  onClick={handleSignOut}
                  className={`flex w-full items-center justify-center gap-2 rounded-full border py-3 text-sm font-semibold transition-colors ${onDark ? 'border-rose-300/30 text-rose-300 hover:bg-white/10' : 'border-rose-200 text-rose-700 hover:bg-rose-50'}`}
                >
                  <LogOut size={16} /> Sign Out
                </button>
              </div>
            ) : (
              <button
                onClick={() => handleNavClick('login')}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-forest py-3.5 text-base font-bold text-paper shadow-soft transition-colors hover:bg-forest-raised"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </div>
      <SeasonalGarland />
    </nav>
  );
}
