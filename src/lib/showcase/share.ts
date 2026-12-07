/**
 * Share links for Students Showcase posts. Plain addresses only: no Facebook, LinkedIn or X
 * script is loaded on the site, so nothing tracks visitors.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The address of the showcase, and of one post in it. */
export const SHOWCASE_PATH = '/showcase';

export function isShowcasePostId(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID.test(value);
}

export function showcasePostPath(id: string): string {
  return `${SHOWCASE_PATH}/${id}`;
}

export function showcasePostUrl(origin: string, id: string): string {
  return `${origin.replace(/\/+$/, '')}${showcasePostPath(id)}`;
}

export interface ShareLinks {
  facebook: string;
  linkedin: string;
  x: string;
}

export function shareLinks(url: string, title: string): ShareLinks {
  const u = encodeURIComponent(url);
  const text = encodeURIComponent(`${title} | Students Showcase, CCIS UMak`);
  return {
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${u}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${u}`,
    x: `https://x.com/intent/post?url=${u}&text=${text}`,
  };
}

/** 0 → "0", 999 → "999", 1200 → "1.2k", 15000 → "15k". */
export function formatCount(count: number): string {
  if (!Number.isFinite(count) || count < 0) return '0';
  if (count < 1000) return String(Math.floor(count));
  const thousands = count / 1000;
  const rounded = thousands < 10 ? Math.floor(thousands * 10) / 10 : Math.floor(thousands);
  return `${String(rounded).replace(/\.0$/, '')}k`;
}
