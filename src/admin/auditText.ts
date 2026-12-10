import { ROLE_LABELS, type UserRole } from '../types/database';

export interface AuditSentence {
  action: string;
  actor_name: string | null;
  target_name: string | null;
  details: Record<string, string | number | boolean | null>;
}

const role = (value: unknown): string => ROLE_LABELS[value as UserRole] ?? String(value ?? 'none');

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
    case 'showcase.approved': return `${actor} published a Showcase project`;
    case 'showcase.rejected': return `${actor} asked for changes to a Showcase project`;
    case 'showcase.hidden': return `${actor} hid a Showcase project`;
    default: return `${actor}: ${action}`;
  }
}
