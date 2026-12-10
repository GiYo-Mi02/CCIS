const MANILA_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Today in Manila, as "2026-12-10": event dates are stored that way. */
export const manilaToday = (now = new Date()): string => MANILA_DATE.format(now);

/** "14:00:00" as "2:00 PM". */
export function eventTimeLabel(time: string | null | undefined): string {
  const [hours, minutes] = (time ?? '').split(':').map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return '';
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

/** "2026-12-10" as "Thu, Dec 10, 2026". */
export function eventDateLabel(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-PH', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}
