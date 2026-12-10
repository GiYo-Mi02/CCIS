import { ROLE_LABELS, type UserRole } from '../types/database';

export interface AuditSentence {
  action: string;
  actor_name: string | null;
  target_name: string | null;
  details: Record<string, string | number | boolean | null>;
}

/** The log's filter. `actions` holds the part of an action before its dot. */
export const AUDIT_KINDS: { id: string; label: string; actions: string[] }[] = [
  { id: 'verification', label: 'Verifications', actions: ['verification'] },
  { id: 'account', label: 'Accounts and roles', actions: ['account'] },
  { id: 'concern', label: 'Concern Inbox', actions: ['concern'] },
  { id: 'event', label: 'Events', actions: ['event'] },
  { id: 'announcement', label: 'Announcements', actions: ['announcement'] },
  { id: 'people', label: 'Officers and committees', actions: ['officer', 'committee'] },
  { id: 'content', label: 'FAQ and home photos', actions: ['faq', 'hero'] },
  { id: 'showcase', label: 'Showcase', actions: ['showcase'] },
  { id: 'settings', label: 'Colors and season', actions: ['settings'] },
];

const role = (value: unknown): string => ROLE_LABELS[value as UserRole] ?? String(value ?? 'none');
const showcaseTitle = (title: string | null): string => (title ? `the project “${title}”` : 'a Showcase project');

const students = (count: unknown): string => (Number(count) === 1 ? '1 student' : `${Number(count)} students`);
const registrations = (count: unknown): string => (Number(count) === 1 ? '1 registration' : `${Number(count)} registrations`);

const THINGS: Record<string, string> = { event: 'the event', announcement: 'the announcement', officer: 'the officer', committee: 'the', faq: 'the question', hero: 'the home photo' };
const VERBS: Record<string, string> = { created: 'added', updated: 'edited', deleted: 'deleted', published: 'published' };

/** One audit entry as a sentence staff can read: "Ana approved Juan's verification". */
export function auditSentence({ action, actor_name, target_name, details }: AuditSentence): string {
  const actor = actor_name || 'Someone';
  const target = target_name || 'a removed account';
  switch (action) {
    case 'verification.approved': return `${actor} approved ${target}'s verification`;
    case 'verification.rejected': return `${actor} returned ${target}'s verification`;
    case 'concern.replied': return `${actor} replied to ${target}`;
    case 'concern.marked_read': {
      const read = Number(details.message_count ?? 0);
      return read === 1 ? `${actor} read a message from ${target}` : `${actor} read ${read} messages from ${target}`;
    }
    case 'account.role_changed':
      return details.from === details.to
        ? `${actor} changed ${target}'s position`
        : `${actor} changed ${target}'s role from ${role(details.from)} to ${role(details.to)}`;
    case 'account.completion_changed': return `${actor} ${details.to ? 'locked' : 'unlocked'} ${target}'s profile`;
    case 'account.ban_changed': return `${actor} ${details.to ? 'banned' : 'lifted the ban on'} ${target}`;
    case 'account.deleted': return `${actor} deleted an account`;
    case 'showcase.approved': return `${actor} published ${showcaseTitle(target_name)}`;
    case 'showcase.rejected': return `${actor} asked for changes to ${showcaseTitle(target_name)}`;
    case 'showcase.hidden': return `${actor} hid ${showcaseTitle(target_name)}`;
    case 'officer.resigned': return `${actor} marked ${details.name} as resigned`;
    case 'officer.restored': return `${actor} restored ${details.name} as an officer`;
    case 'committee.members_added':
    case 'committee.members_removed': {
      const count = Number(details.count ?? 0);
      const people = `${count} ${count === 1 ? 'member' : 'members'}`;
      return action.endsWith('added') ? `${actor} added ${people} to the ${details.name}` : `${actor} removed ${people} from the ${details.name}`;
    }
    case 'event.form_saved': {
      const form = details.form === 'evaluation' ? 'evaluation' : 'registration form';
      return `${actor} saved the ${form} of “${details.name}” (${details.open ? 'open to students' : 'not open yet'})`;
    }
    case 'event.attendance_marked': return `${actor} marked ${students(details.count)} as attended at “${details.name}”`;
    case 'event.registration_cancelled': return `${actor} cancelled ${registrations(details.count)} for “${details.name}”`;
    case 'event.registration_restored': return `${actor} put ${students(details.count)} back on the list of “${details.name}”`;
    case 'settings.theme_changed': return `${actor} changed the website's colors`;
    case 'settings.feature_changed': return `${actor} turned ${details.enabled ? 'on' : 'off'} the photos on the Committees page`;
    case 'settings.season_changed': return `${actor} changed the season from ${details.from} to ${details.to}`;
  }

  // Website content: Ana edited the announcement “Enlistment schedule”.
  const [kind, verb] = action.split('.');
  if (THINGS[kind] && VERBS[verb]) {
    const name = String(details.name ?? '');
    return `${actor} ${VERBS[verb]} ${THINGS[kind]} ${kind === 'officer' || kind === 'committee' ? name : `“${name}”`}`;
  }
  return `${actor}: ${action}`;
}
