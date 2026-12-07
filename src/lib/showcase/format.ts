/** "3 hours ago", "2 days ago", then the date itself after a week. */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const seconds = Math.round((then - now) / 1000);
  const absolute = Math.abs(seconds);
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (absolute < 60) return format.format(0, 'second');
  if (absolute < 3600) return format.format(Math.round(seconds / 60), 'minute');
  if (absolute < 86400) return format.format(Math.round(seconds / 3600), 'hour');
  if (absolute < 7 * 86400) return format.format(Math.round(seconds / 86400), 'day');
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** "1st year" … "5th year"; empty when the year is unknown or out of range. */
export function yearLabel(year: number | null | undefined): string {
  if (typeof year !== 'number' || !Number.isInteger(year) || year < 1 || year > 5) return '';
  const suffix = year === 1 ? 'st' : year === 2 ? 'nd' : year === 3 ? 'rd' : 'th';
  return `${year}${suffix} year`;
}

/** How long a post has waited, short: "35 min", "5 h", "3 days". */
export function waitedFor(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const minutes = Math.max(0, Math.floor((now - then) / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} days`;
}

/** Up to two initials for the avatar disc. */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return (first + last).toUpperCase();
}
