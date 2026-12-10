import { ADMIN_ROLES, type UserRole } from '../types/database';
import { ADMIN_NAV } from './navigation';
import { canAccessAdminSection } from './roleAccess';

/** One row of list_accounts: what staff may see about an account, without contact details. */
export interface Account {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  student_number: string | null;
  year_level: number | null;
  program: string | null;
  section: string | null;
  role: UserRole;
  position: string | null;
  status: 'pending' | 'approved' | 'rejected';
  profile_complete: boolean;
  banned: boolean;
  banned_until: string | null;
  rejection_reason: string | null;
  approved_at: string | null;
  approved_by_name: string | null;
  created_at: string;
}

export interface AccountListing { rows: Account[]; total: number; programs: string[]; sections: string[] }

export const accountName = (account: Pick<Account, 'full_name' | 'email'>): string => account.full_name?.trim() || account.email;

export const STAFF_ROLES: readonly UserRole[] = ['devcom_head', 'officer', 'comm_welfare', 'comm_registration', 'comm_content', 'comm_photobooth'];

// Pages outside the admin that a role may edit.
const PUBLIC_PAGES: Partial<Record<UserRole, string[]>> = {
  comm_content: ['Patch page'],
  comm_photobooth: ['Photobooth gallery'],
};

/** What a role opens, for the person handing it out. */
export function roleOpens(role: UserRole): string {
  if (role === 'devcom_head') return 'Everything, including this page';
  if (!ADMIN_ROLES.includes(role)) return 'No admin pages';
  const pages = ADMIN_NAV.flatMap(group => group.pages)
    .filter(page => page.id !== 'dashboard' && canAccessAdminSection(role, page.id))
    .map(page => page.label);
  return [...pages, ...(PUBLIC_PAGES[role] ?? [])].join(', ') || 'Dashboard only';
}

/** Why an account cannot use the portal yet, or null when it can. */
export function accountState(account: Account): { label: string; tone: 'good' | 'neutral' | 'attention' | 'danger' } {
  if (account.banned) return { label: account.banned_until ? 'Suspended' : 'Banned', tone: 'danger' };
  if (account.status === 'rejected') return { label: 'Returned', tone: 'neutral' };
  if (account.status === 'pending') return account.profile_complete ? { label: 'Waiting', tone: 'attention' } : { label: 'Profile not finished', tone: 'neutral' };
  return { label: 'Verified', tone: 'good' };
}
