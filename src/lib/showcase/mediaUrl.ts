/**
 * Students Showcase photos are served from Cloudflare R2's public link, never from Supabase, so
 * they cost no Supabase egress. VITE_SHOWCASE_MEDIA_BASE_URL is that public origin: the bucket's
 * r2.dev link in development, a custom domain in production. It is public by design.
 */

const SHOWCASE_KEY = /^posts\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(main|thumb)\.webp$/;

export function showcaseMediaBase(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.hostname !== 'localhost') return null;
    return url.href.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/** The public URL of a stored photo, or null when the key is not one of ours or no base is set. */
export function buildShowcaseMediaUrl(base: string | null, key: string): string | null {
  if (!base || !SHOWCASE_KEY.test(key)) return null;
  return `${base}/${key}`;
}
