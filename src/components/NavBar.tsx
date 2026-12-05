import React, { useState, useRef, useEffect } from 'react';
import { Menu, X, LogOut, User, Shield, MessageSquare } from 'lucide-react';
import CouncilSeal from './CouncilSeal';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';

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
  { id: 'transparency', label: 'Bukas Kaban' },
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

  return (
    <nav
      className={`z-50 w-full shrink-0 text-plate transition-colors duration-500 ${
        isPatch
          ? 'absolute top-0 left-0 right-0 bg-gradient-to-b from-black/80 via-black/35 to-transparent border-b border-white/10 backdrop-blur-[2px]'
          : isUmakTheme
            ? 'sticky top-0 bg-[#111c4e] border-b-[3px] border-[#f5ec3a]'
            : 'sticky top-0 bg-enamel border-b-[3px] border-lettering'
      }`}
      id="nav-bar"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">

          {/* Brand plate: UMak seal, CCIS seal, institutional wordmark */}
          <button type="button" className="group flex min-w-0 cursor-pointer select-none items-center gap-3" onClick={() => handleNavClick('home')} id="nav-brand-logo">
            <div className="flex shrink-0 items-center gap-2">
              <img
                src="/images/UMak_Logo.png"
                alt="University of Makati Seal"
                width={44}
                height={44}
                className="h-10 w-10 object-contain md:h-11 md:w-11"
              />
              <CouncilSeal
                size={42}
                interactive={false}
                src="/images/CCIS-Logo.png"
                className="h-10 w-10 md:h-11 md:w-11"
              />
            </div>

            <div className="flex min-w-0 flex-col justify-center">
              <span className="mb-0.5 truncate font-sign text-[1.05rem] font-bold uppercase leading-none tracking-[0.07em] text-plate transition-colors group-hover:text-lettering sm:text-[1.2rem] xl:text-[1.05rem] 2xl:text-[1.25rem] xl:overflow-visible">
                UNIVERSITY OF MAKATI
              </span>
              <span className="truncate text-[0.625rem] font-medium leading-tight text-plate/80 transition-colors group-hover:text-plate sm:text-[0.6875rem] xl:overflow-visible xl:text-[0.6875rem]">
                College of Computing and Information Sciences
              </span>
            </div>
          </button>

          {/* Desktop navigation: the active destination is the lit one */}
          <div className="hidden items-center gap-1 xl:flex">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => handleNavClick(item.id)}
                className={`whitespace-nowrap rounded px-2.5 py-1.5 font-sign text-base font-bold uppercase leading-none tracking-[0.08em] transition-colors duration-200 ${
                  activeTab === item.id
                    ? 'bg-lettering text-enamel-deep'
                    : 'text-plate hover:text-lettering'
                }`}
                id={`nav-item-${item.id}`}
                aria-current={activeTab === item.id ? 'page' : undefined}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Account */}
          <div className="hidden items-center xl:flex">
            {!loading && user && profile ? (
              <div className="relative" ref={userMenuRef}>
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Open account menu"
                  className="relative flex items-center gap-2 rounded-full border border-plate/25 bg-enamel-raised py-1 pl-1 pr-3 transition-colors hover:border-lettering"
                  id="nav-user-menu-toggle"
                >
                  <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center overflow-hidden rounded-full border border-lettering/50 bg-enamel-deep">
                    {profile.avatar_url ? (
                      <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <span className="font-sign text-sm font-bold text-plate">
                        {(profile.full_name || 'U')[0].toUpperCase()}
                      </span>
                    )}
                  </div>
                  <span className="max-w-[100px] truncate text-xs font-semibold text-plate">
                    {profile.full_name?.split(' ')[0] || 'Account'}
                  </span>
                  {hasUnread && (
                    <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-enamel bg-rose-500" />
                  )}
                </button>

                {userMenuOpen && (
                  <div className="animate-fade-in absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-md border-2 border-lettering/70 bg-enamel shadow-[0_18px_30px_-12px_rgba(0,0,0,0.7)]" role="menu">
                    <div className="border-b border-plate/15 px-4 py-3">
                      <p className="truncate text-sm font-semibold text-plate">{profile.full_name}</p>
                      <p className="truncate font-mono text-[0.6875rem] text-plate/65">{profile.email}</p>
                    </div>
                    <div className="py-1">
                      <button
                        onClick={() => { setUserMenuOpen(false); handleNavClick('account'); }}
                        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-plate/90 transition-colors hover:bg-enamel-raised hover:text-lettering"
                        role="menuitem"
                      >
                        <User size={15} /> My Account
                      </button>
                      <button
                        onClick={() => {
                          setUserMenuOpen(false);
                          handleNavClick('messages');
                        }}
                        className="flex w-full items-center justify-between px-4 py-2.5 text-sm text-plate/90 transition-colors hover:bg-enamel-raised hover:text-lettering"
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
                          className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-lettering transition-colors hover:bg-enamel-raised"
                          role="menuitem"
                        >
                          <Shield size={15} /> Admin Panel
                        </button>
                      )}
                      <div className="mt-1 border-t border-plate/15 pt-1">
                        <button
                          onClick={handleSignOut}
                          className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-rose-300 transition-colors hover:bg-enamel-raised hover:text-rose-200"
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
                className="whitespace-nowrap rounded bg-lettering px-4 py-2 font-sign text-base font-extrabold uppercase leading-none tracking-[0.1em] text-enamel-deep transition-colors hover:bg-lettering-hover"
                id="nav-cta-signin"
              >
                SIGN IN
              </button>
            ) : null}
          </div>

          {/* Menu toggle (mobile) */}
          <div className="flex xl:hidden">
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="relative rounded-md p-2 text-plate transition-colors hover:bg-enamel-raised hover:text-lettering"
              aria-label="Toggle Menu"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-panel"
              id="mobile-menu-toggle"
            >
              {mobileMenuOpen ? <X size={28} /> : <Menu size={28} />}
              {!mobileMenuOpen && hasUnread && (
                <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-enamel bg-rose-500" />
              )}
            </button>
          </div>

        </div>
      </div>

      {/* Mobile drawer: destinations as signs, the current one lit */}
      <div
        className={`overflow-hidden transition-[max-height,opacity] duration-300 ease-in-out xl:hidden ${
          mobileMenuOpen
            ? `max-h-[560px] border-t border-lettering/25 py-3 opacity-100 ${
                isPatch
                  ? 'border-b border-white/10 bg-[#0a1510]/95 backdrop-blur-md'
                  : isUmakTheme
                    ? 'bg-[#060e33]'
                    : 'bg-enamel-deep'
              }`
            : 'max-h-0 opacity-0'
        }`}
        id="mobile-nav-panel"
      >
        <div className="space-y-1.5 px-3 pb-3">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => handleNavClick(item.id)}
              aria-current={activeTab === item.id ? 'page' : undefined}
              className={`w-full rounded-md px-4 py-3 text-left font-sign text-xl font-bold uppercase leading-none tracking-[0.08em] transition-colors ${
                activeTab === item.id
                  ? 'bg-lettering text-enamel-deep'
                  : 'border border-plate/20 text-plate hover:border-lettering hover:text-lettering'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="px-1 pt-4">
            {user && profile ? (
              <div className="space-y-2">
                <button
                  onClick={() => handleNavClick('account')}
                  className="flex w-full items-center justify-center gap-2 rounded-md border border-plate/25 py-3 font-sign text-lg font-bold uppercase tracking-[0.08em] text-plate transition-colors hover:border-lettering hover:text-lettering"
                >
                  <User size={16} /> My Account
                </button>
                <button
                  onClick={() => {
                    handleNavClick('messages');
                  }}
                  className="relative flex w-full items-center justify-center gap-2 rounded-md border border-plate/25 py-3 font-sign text-lg font-bold uppercase tracking-[0.08em] text-plate transition-colors hover:border-lettering hover:text-lettering"
                >
                  <MessageSquare size={16} /> Message Support
                  {hasUnread && (
                    <span className="absolute right-6 top-3.5 h-2.5 w-2.5 rounded-full bg-rose-500" />
                  )}
                </button>
                {isAdmin && (
                  <button
                    onClick={() => handleNavClick('admin')}
                    className="flex w-full items-center justify-center gap-2 rounded-md border border-lettering/60 py-3 font-sign text-lg font-bold uppercase tracking-[0.08em] text-lettering transition-colors hover:bg-enamel-raised"
                  >
                    <Shield size={16} /> Admin Panel
                  </button>
                )}
                <button
                  onClick={handleSignOut}
                  className="flex w-full items-center justify-center gap-2 rounded-md border border-rose-300/30 py-3 font-sign text-lg font-bold uppercase tracking-[0.08em] text-rose-300 transition-colors hover:bg-enamel-raised"
                >
                  <LogOut size={16} /> Sign Out
                </button>
              </div>
            ) : (
              <button
                onClick={() => handleNavClick('login')}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-lettering py-3.5 font-sign text-xl font-extrabold uppercase tracking-[0.1em] text-enamel-deep transition-colors hover:bg-lettering-hover"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}
