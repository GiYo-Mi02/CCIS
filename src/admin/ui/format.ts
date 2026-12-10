const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const count = (value: number, unit: string) => `${value} ${unit}${value === 1 ? '' : 's'}`;

/** "5 minutes", "3 hours", "2 days": how long something has been waiting. */
export function waited(since: string | null | undefined, now = Date.now()): string {
  const elapsed = now - new Date(since ?? '').getTime();
  if (Number.isNaN(elapsed)) return '';
  if (elapsed < HOUR) return count(Math.max(1, Math.floor(elapsed / MINUTE)), 'minute');
  if (elapsed < DAY) return count(Math.floor(elapsed / HOUR), 'hour');
  return count(Math.floor(elapsed / DAY), 'day');
}

/** A short time for a list: "2:15 PM" today, "Mon" this week, then "Dec 3", then "Dec 3, 2025". */
export function shortTime(value: string | null | undefined, now = new Date()): string {
  const date = new Date(value ?? '');
  if (Number.isNaN(date.getTime())) return '';
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
  if (now.getTime() - date.getTime() < 6 * DAY && date < now) return date.toLocaleDateString('en-PH', { weekday: 'short' });
  return date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

/** "Today, 2:15 PM" or "Mon, Dec 3, 2:15 PM". */
export function fullTime(value: string, now = new Date()): string {
  const date = new Date(value);
  const time = date.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
  if (date.toDateString() === now.toDateString()) return `Today, ${time}`;
  return `${date.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })}, ${time}`;
}

const YEARS = ['', '1st year', '2nd year', '3rd year', '4th year', '5th year'];
export const yearLabel = (year: number | null | undefined): string => (year ? YEARS[year] ?? `Year ${year}` : '');

/** "BSCS, 2nd year, ACSAD", leaving out what is missing. */
export const classLabel = (student: { program?: string | null; year_level?: number | null; section?: string | null }): string =>
  [student.program, yearLabel(student.year_level), student.section].filter(Boolean).join(', ');

/** What a thrown Supabase error means to staff. */
export function actionError(error: { message?: string } | null | undefined, fallback: string): string {
  const message = error?.message ?? '';
  const retry = /RATE_LIMITED:retry_after=(\d+)/.exec(message);
  if (retry) return `You have reached the hourly limit. Try again in ${Math.max(1, Math.ceil(Number(retry[1]) / 60))} minutes.`;
  if (message === 'FORBIDDEN') return 'Your role cannot do that.';
  return fallback;
}
