import { useEffect, useState } from 'react';
import { ChevronDown, LogOut, Menu, Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRolePreview } from '../../context/RolePreviewContext';
import { ROLE_LABELS, type UserRole } from '../../types/database';
import { useAdmin } from '../AdminContext';
import { adminPage } from '../navigation';
import { canAccessAdminSection } from '../roleAccess';
import Avatar from '../ui/Avatar';
import { controlClass } from '../ui/Field';
import { usePopover } from '../ui/usePopover';
import NotificationBell from './NotificationBell';
import PageSearch from './PageSearch';

const iconButton = 'grid size-11 shrink-0 place-items-center rounded-lg text-ink-soft hover:bg-forest/8 hover:text-ink focus-visible:outline-2 focus-visible:outline-forest';

export default function AdminTopbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { activeSection } = useAdmin();
  const { effectiveRole } = useRolePreview();
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const openOnShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        // Another dialog already holds the screen.
        if (!document.querySelector('dialog[open]')) setSearching(true);
      }
    };
    document.addEventListener('keydown', openOnShortcut);
    return () => document.removeEventListener('keydown', openOnShortcut);
  }, []);

  return (
    <header id="admin-topbar" className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-1 border-b border-line bg-card px-2 sm:px-4 lg:px-6">
      <button type="button" id="admin-mobile-menu-toggle" onClick={onOpenMenu} aria-label="Open the menu" className={`${iconButton} md:hidden`}>
        <Menu size={22} aria-hidden="true" />
      </button>
      <h1 id="admin-page-title" className="min-w-0 flex-1 truncate text-lg font-bold text-ink sm:text-xl">{adminPage(canAccessAdminSection(effectiveRole, activeSection) ? activeSection : 'dashboard').label}</h1>

      <button
        type="button"
        id="admin-page-search"
        onClick={() => setSearching(true)}
        aria-label="Find a page"
        className="flex size-11 items-center justify-center gap-2 rounded-lg text-sm text-ink-soft hover:bg-forest/8 hover:text-ink focus-visible:outline-2 focus-visible:outline-forest lg:mr-2 lg:h-10 lg:w-56 lg:justify-start lg:border lg:border-forest/25 lg:px-3"
      >
        <Search size={18} aria-hidden="true" className="shrink-0" />
        <span className="hidden flex-1 text-left lg:block">Find a page</span>
        <kbd className="hidden rounded bg-forest/8 px-1.5 py-0.5 font-sans text-xs lg:block">Ctrl K</kbd>
      </button>
      <NotificationBell />
      <AccountMenu />
      {searching && <PageSearch onClose={() => setSearching(false)} />}
    </header>
  );
}

function AccountMenu() {
  const { profile, signOut } = useAuth();
  const { setActiveSection } = useAdmin();
  const { previewRole, effectiveRole, isRolePreviewing, startRolePreview, exitRolePreview } = useRolePreview();
  const { open, setOpen, ref } = usePopover<HTMLDivElement>();
  const role = effectiveRole ? ROLE_LABELS[effectiveRole] : '';

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label="Your account"
        onClick={() => setOpen(!open)}
        className="flex min-h-11 items-center gap-2 rounded-lg px-1.5 hover:bg-forest/8 focus-visible:outline-2 focus-visible:outline-forest"
      >
        <Avatar name={profile?.full_name} url={profile?.avatar_url} size="sm" />
        <span className="hidden max-w-44 min-w-0 text-left leading-tight xl:block">
          <span className="block truncate text-sm font-semibold text-ink">{profile?.full_name || 'Staff'}</span>
          <span className="block truncate text-xs text-ink-soft">{isRolePreviewing ? `Previewing ${role}` : role}</span>
        </span>
        <ChevronDown size={16} aria-hidden="true" className="hidden text-ink-soft sm:block" />
      </button>

      {open && (
        <div className="absolute top-13 right-0 z-50 w-72 rounded-xl border border-forest/20 bg-card p-2 shadow-lift">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-bold">{profile?.full_name || 'Staff'}</p>
            <p className="truncate text-sm text-ink-soft">{profile ? ROLE_LABELS[profile.role] : ''}</p>
          </div>
          {profile?.role === 'devcom_head' && (
            <div className="border-t border-line px-3 py-3">
              <label htmlFor="admin-role-preview" className="block pb-1.5 text-sm font-semibold">See the admin as</label>
              <select
                id="admin-role-preview"
                value={previewRole ?? ''}
                onChange={event => {
                  const next = event.target.value as UserRole | '';
                  if (next) {
                    startRolePreview(next);
                    setActiveSection('dashboard');
                  } else exitRolePreview();
                  setOpen(false);
                }}
                className={controlClass}
              >
                <option value="">Myself</option>
                {(Object.keys(ROLE_LABELS) as UserRole[]).filter(key => key !== 'devcom_head').map(key => (
                  <option key={key} value={key}>{ROLE_LABELS[key]}</option>
                ))}
              </select>
            </div>
          )}
          <div className="border-t border-line pt-2">
            <button type="button" id="admin-logout-btn" onClick={() => signOut()} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-admin-danger hover:bg-admin-danger/8 focus-visible:outline-2 focus-visible:outline-forest">
              <LogOut size={18} aria-hidden="true" /> Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
