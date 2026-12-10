import { fullTime } from './ui/format';

/** What the database says about one scan (check_in_pass). */
export interface CheckIn {
  outcome: 'in' | 'already' | 'wrong_event' | 'cancelled' | 'not_verified' | 'banned' | 'not_found';
  student?: { full_name: string | null; student_number: string | null; program: string | null; year_level: number | null; section: string | null; avatar_url: string | null };
  registered?: boolean | null;
  attended_at?: string | null;
  ticket_event?: string | null;
  attended?: number;
}

export interface ScanResult {
  /** in: let them through. already: they came in before. no: do not let them in. failed: it was not checked. */
  kind: 'in' | 'already' | 'no' | 'failed';
  title: string;
  text: string;
  student?: CheckIn['student'];
}

export const NOT_A_PASS: ScanResult = { kind: 'no', title: 'Not valid', text: 'This is not a CCIS ticket or attendance QR.' };

/** The one large answer the person at the door reads. */
export function scanResult(check: CheckIn, registrationRequired: boolean): ScanResult {
  const { student } = check;
  switch (check.outcome) {
    case 'in':
      return { kind: 'in', title: 'Let in', text: check.registered ? 'Registered for this event.' : registrationRequired ? 'Walk-in. They did not register.' : 'Attendance recorded.', student };
    case 'already':
      return { kind: 'already', title: 'Already in', text: check.attended_at ? `Came in ${fullTime(check.attended_at).replace('Today, ', 'at ')}.` : 'This student came in before.', student };
    case 'wrong_event':
      return { kind: 'no', title: 'Wrong event', text: `This ticket is for ${check.ticket_event ?? 'another event'}.`, student };
    case 'cancelled':
      return { kind: 'no', title: 'Not valid', text: 'This registration was cancelled.', student };
    case 'not_verified':
      return { kind: 'no', title: 'Not valid', text: 'This account is not verified yet.', student };
    case 'banned':
      return { kind: 'no', title: 'Not valid', text: 'This account is banned.', student };
    case 'not_found':
      return { kind: 'no', title: 'Not valid', text: 'No student matches this.' };
  }
}

export function scanFailure(message = ''): ScanResult {
  return {
    kind: 'failed',
    title: 'Not checked',
    text: message.includes('RATE_LIMITED') ? 'Too many scans in one minute. Wait a moment, then scan again.'
      : message === 'FORBIDDEN' ? 'Your role cannot check students in.'
        : 'Check your connection, then scan again.',
  };
}
