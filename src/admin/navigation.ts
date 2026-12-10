import {
  CalendarCog, CalendarDays, ClipboardList, HelpCircle, Images, LayoutDashboard, Lightbulb, Megaphone, MessageSquare,
  ScanLine, Settings, ShieldCheck, UserCheck, UserCog, Users, type LucideIcon,
} from 'lucide-react';
import { SHOWCASE_ENABLED } from '../lib/features';
import type { UserRole } from '../types/database';
import type { AdminActivitySummary } from './adminActivity';
import { canAccessAdminSection, type AdminSection } from './roleAccess';

type QueueKey = 'messages' | 'account_help' | 'showcase' | 'verification';

export interface AdminPage {
  id: AdminSection;
  label: string;
  icon: LucideIcon;
  path: string;
  /** Older addresses that still open the page. */
  aliases?: string[];
  /** Extra words the page search matches. */
  keywords: string;
  /** Counts that show as the page's badge. */
  queues?: QueueKey[];
}

/** The one list of admin pages: the sidebar, the page title, the page search and the addresses all read it. */
export const ADMIN_NAV: { label: string; pages: AdminPage[] }[] = [
  {
    label: 'Overview',
    pages: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, path: '/admin/dashboard', aliases: ['/admin'], keywords: 'home start overview' },
    ],
  },
  {
    label: 'Students',
    pages: [
      { id: 'verification', label: 'Verifications', icon: UserCheck, path: '/admin/verification', keywords: 'approve reject pending students sign up account', queues: ['verification'] },
      { id: 'messages', label: 'Concern Inbox', icon: MessageSquare, path: '/admin/messages', aliases: ['/admin/inbox'], keywords: 'chat messages reply help support', queues: ['messages', 'account_help'] },
      { id: 'users', label: 'User Management', icon: UserCog, path: '/admin/users', keywords: 'accounts ban delete profiles' },
    ],
  },
  {
    label: 'Events',
    pages: [
      { id: 'calendar', label: 'Event Calendar', icon: CalendarDays, path: '/admin/calendar', keywords: 'add event schedule date' },
      { id: 'events', label: 'Events & Forms', icon: CalendarCog, path: '/admin/events', keywords: 'event details questions form builder evaluation feedback results' },
      { id: 'registration', label: 'Registration', icon: ClipboardList, path: '/admin/registration', keywords: 'registrants attendees sign ups list' },
      { id: 'scanner', label: 'Ticket Scanner', icon: ScanLine, path: '/admin/scanner', keywords: 'qr check in attendance door' },
    ],
  },
  {
    label: 'Website',
    pages: [
      { id: 'announcements', label: 'Announcements', icon: Megaphone, path: '/admin/announcements', keywords: 'post news publish draft' },
      { id: 'officers', label: 'Officers & Committees', icon: Users, path: '/admin/officers', keywords: 'council members about' },
      { id: 'hero', label: 'Home Hero Moments', icon: Images, path: '/admin/hero', keywords: 'photos home page pictures' },
      { id: 'faqs', label: 'FAQ', icon: HelpCircle, path: '/admin/faqs', keywords: 'questions answers help' },
      // Students Showcase is development only (VITE_ENABLE_SHOWCASE).
      ...(SHOWCASE_ENABLED ? [{ id: 'showcase' as const, label: 'Showcase Review', icon: Lightbulb, path: '/admin/showcase', keywords: 'projects posts review', queues: ['showcase' as const] }] : []),
    ],
  },
  {
    label: 'System',
    pages: [
      { id: 'audit', label: 'Audit Logs', icon: ShieldCheck, path: '/admin/audit-logs', keywords: 'history who did what record' },
      { id: 'settings', label: 'Settings & Roles', icon: Settings, path: '/admin/settings', aliases: ['/admin/roles'], keywords: 'theme colors season permissions staff' },
    ],
  },
];

const pages = ADMIN_NAV.flatMap(group => group.pages);
const pageById = new Map(pages.map(page => [page.id as string, page]));

export const adminPage = (section: string): AdminPage => pageById.get(section) ?? pages[0];

const cleanPath = (pathname: string): string => pathname.toLowerCase().replace(/\/+$/, '');

export function sectionForPath(pathname: string): AdminSection {
  const path = cleanPath(pathname);
  return pages.find(page => page.path === path || page.aliases?.includes(path) || itemIn(page, path))?.id ?? 'dashboard';
}

/** Pages that open one event at a time, at an address such as /admin/events/<id>. */
const ITEM_PAGES: readonly AdminSection[] = ['events', 'registration'];

const itemIn = (page: AdminPage, path: string): string | null => {
  const item = ITEM_PAGES.includes(page.id) && path.startsWith(`${page.path}/`) ? path.slice(page.path.length + 1) : '';
  return /^[0-9a-f-]{36}$/.test(item) ? item : null;
};

/** The event an address opens, if it names one. */
export function itemForPath(pathname: string): string | null {
  const path = cleanPath(pathname);
  return pages.map(page => itemIn(page, path)).find(Boolean) ?? null;
}

export function visibleNav(role: UserRole | null | undefined, isRolePreviewing: boolean) {
  return ADMIN_NAV
    .map(group => ({
      ...group,
      // The audit log always reads the real account, so a role preview cannot show it.
      pages: group.pages.filter(page => canAccessAdminSection(role, page.id) && (!isRolePreviewing || page.id !== 'audit')),
    }))
    .filter(group => group.pages.length > 0);
}

export const queueCount = (page: AdminPage, data: AdminActivitySummary | null | undefined): number =>
  (page.queues ?? []).reduce((total, key) => total + (data?.[key] ?? 0), 0);

export interface AdminNotice { key: QueueKey; section: AdminSection; count: number; text: string; arrived: string }

/** What is waiting for this account. The server leaves out counts the role may not see. */
export function adminNotices(data: AdminActivitySummary | null | undefined): AdminNotice[] {
  const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  const verification = data?.verification ?? 0;
  const messages = data?.messages ?? 0;
  const help = data?.account_help ?? 0;
  const showcase = data?.showcase ?? 0;
  const notices: AdminNotice[] = [
    { key: 'verification', section: 'verification', count: verification, text: `${plural(verification, 'student is', 'students are')} waiting for verification`, arrived: 'A student is waiting for verification' },
    { key: 'messages', section: 'messages', count: messages, text: `${plural(messages, 'student has', 'students have')} sent unread messages`, arrived: 'New message in the Concern Inbox' },
    { key: 'account_help', section: 'messages', count: help, text: `${plural(help, 'student needs', 'students need')} help with their account`, arrived: 'A student asked for account help' },
    { key: 'showcase', section: 'showcase', count: showcase, text: `${plural(showcase, 'project is', 'projects are')} waiting for review`, arrived: 'A project is waiting for review' },
  ];
  return notices.filter(notice => notice.count > 0 && pageById.has(notice.section));
}
