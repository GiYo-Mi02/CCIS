import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { AdminProvider, useAdmin } from './AdminContext';
import AdminLogin from './AdminLogin';
import AdminSidebar from './components/AdminSidebar';
import AdminTopbar from './components/AdminTopbar';
import ToastContainer from './components/Toast';
import { useAuth } from '../context/AuthContext';
import { useRolePreview } from '../context/RolePreviewContext';
import { ROLE_LABELS } from '../types/database';
import { adminNotices } from './navigation';
import { canAccessAdminSection } from './roleAccess';
import Button from './ui/Button';
import { ModalShell } from './ui/Dialog';
import { SHOWCASE_ENABLED } from '../lib/features';

const Dashboard = lazy(() => import('./sections/Dashboard'));
const AnnouncementsManager = lazy(() => import('./sections/AnnouncementsManager'));
const RegistrationManager = lazy(() => import('./sections/RegistrationManager'));
const TicketScanner = lazy(() => import('./sections/TicketScanner'));
const OfficersManager = lazy(() => import('./sections/OfficersManager'));
const MessagesInbox = lazy(() => import('./sections/MessagesInbox'));
const EventsManager = lazy(() => import('./sections/EventsManager'));
const EventCalendar = lazy(() => import('./sections/EventCalendar'));
const SettingsRoles = lazy(() => import('./sections/SettingsRoles'));
const UserManager = lazy(() => import('./sections/UserManager'));
const FaqManager = lazy(() => import('./sections/FaqManager'));
const HeroMomentsManager = lazy(() => import('./sections/HeroMomentsManager'));
const VerificationManager = lazy(() => import('./sections/VerificationManager'));
const AuditLogs = lazy(() => import('./sections/AuditLogs'));
// Students Showcase is development only: without the flag this import is left out of the build.
const ShowcaseReview = SHOWCASE_ENABLED ? lazy(() => import('./sections/ShowcaseReview')) : null;

interface AdminAppProps {
  onExitAdmin: () => void;
}

export default function AdminApp({ onExitAdmin }: AdminAppProps) {
  return (
    <AdminProvider>
      <AdminAppInner onExitAdmin={onExitAdmin} />
    </AdminProvider>
  );
}

function AdminAppInner({ onExitAdmin }: AdminAppProps) {
  const { isAdmin, loading } = useAuth();
  const { activeSection, setActiveSection } = useAdmin();
  const { effectiveRole, isRolePreviewing, exitRolePreview } = useRolePreview();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => window.innerWidth < 1024);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  useArrivalToasts();
  const blockPreviewInteraction = (event: React.SyntheticEvent) => {
    if (!isRolePreviewing) return;
    event.preventDefault();
    event.stopPropagation();
  };

  useEffect(() => {
    if (isRolePreviewing && effectiveRole !== 'student' && !canAccessAdminSection(effectiveRole, activeSection)) {
      setActiveSection('dashboard');
    }
  }, [activeSection, effectiveRole, isRolePreviewing, setActiveSection]);

  if (loading) {
    return (
      <div role="status" aria-label="Loading" className="flex min-h-dvh items-center justify-center bg-forest">
        <div className="size-8 border-3 border-sun border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isAdmin) {
    if (window.location.pathname.startsWith('/admin')) {
      window.history.replaceState({}, '', '/');
    }
    return <AdminLogin />;
  }

  const renderSection = () => {
    if (!canAccessAdminSection(effectiveRole, activeSection)) {
      if (!isRolePreviewing) return <Dashboard />;
      return (
        <p className="rounded-xl border border-line bg-card p-8 text-center text-sm text-ink-soft">
          Students cannot open the admin portal.
        </p>
      );
    }

    switch (activeSection) {
      case 'dashboard': return <Dashboard />;
      case 'announcements': return <AnnouncementsManager />;
      case 'events': return <EventsManager />;
      case 'registration': return <RegistrationManager />;
      case 'scanner': return <TicketScanner />;
      case 'officers': return <OfficersManager />;
      case 'messages': return <MessagesInbox />;
      case 'calendar': return <EventCalendar />;
      case 'settings': return <SettingsRoles />;
      case 'users': return <UserManager />;
      case 'verification': return <VerificationManager />;
      case 'faqs': return <FaqManager />;
      case 'hero': return <HeroMomentsManager />;
      case 'showcase': return ShowcaseReview ? <ShowcaseReview /> : <Dashboard />;
      case 'audit': return isRolePreviewing ? <Dashboard /> : <AuditLogs />;
      default: return <Dashboard />;
    }
  };

  const previewedRole = effectiveRole ? ROLE_LABELS[effectiveRole] : '';

  return (
    <div className="flex min-h-dvh bg-admin-bg text-ink" id="admin-root">
      <aside className={`fixed inset-y-0 left-0 z-40 hidden transition-[width] duration-200 motion-reduce:transition-none md:block ${sidebarCollapsed ? 'w-18' : 'w-64'}`}>
        <AdminSidebar collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(!sidebarCollapsed)} onExitAdmin={onExitAdmin} />
      </aside>

      {mobileMenuOpen && (
        <ModalShell label="Menu" side="left" className="border-0!" onClose={() => setMobileMenuOpen(false)}>
          <AdminSidebar
            onNavigate={() => setMobileMenuOpen(false)}
            onExitAdmin={() => { setMobileMenuOpen(false); onExitAdmin(); }}
          />
        </ModalShell>
      )}

      <div className={`flex min-w-0 flex-1 flex-col transition-[margin] duration-200 motion-reduce:transition-none ${sidebarCollapsed ? 'md:ml-18' : 'md:ml-64'}`}>
        <AdminTopbar onOpenMenu={() => setMobileMenuOpen(true)} />

        {isRolePreviewing && (
          <div role="status" aria-live="polite" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b border-line bg-sun-soft px-4 py-1.5 text-sm text-ink">
            <p>You are seeing the admin as <strong>{previewedRole}</strong>. Nothing here can be changed.</p>
            <Button size="sm" onClick={exitRolePreview}>Stop preview</Button>
          </div>
        )}

        <main
          inert={isRolePreviewing}
          onClickCapture={blockPreviewInteraction}
          onKeyDownCapture={blockPreviewInteraction}
          onSubmitCapture={blockPreviewInteraction}
          className="mx-auto w-full max-w-screen-2xl flex-1 p-4 sm:p-5 lg:p-6"
        >
          <Suspense fallback={<p role="status" className="p-8 text-sm text-ink-soft">Loading…</p>}>
            {renderSection()}
          </Suspense>
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}

/** Says when something new starts waiting, unless that page is already open. */
function useArrivalToasts() {
  const { activity, activeSection, showToast } = useAdmin();
  const data = activity?.data;
  const seen = useRef<Map<string, number> | null>(null);

  useEffect(() => {
    if (!data) return;
    const notices = adminNotices(data);
    const before = seen.current;
    seen.current = new Map(notices.map(notice => [notice.key, notice.count]));
    if (!before) return;
    for (const notice of notices) {
      if (notice.count > (before.get(notice.key) ?? 0) && notice.section !== activeSection) showToast(notice.arrived, 'info');
    }
  }, [activeSection, data, showToast]);
}
