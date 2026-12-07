import { buildShowcaseMediaUrl, showcaseMediaBase } from '../../src/lib/showcase/mediaUrl.ts';
import { isShowcasePostId, showcasePostUrl } from '../../src/lib/showcase/share.ts';

/**
 * Students Showcase link previews (development only until the showcase is released).
 *
 * Facebook, LinkedIn and other sites build their preview card from a page's HTML without running
 * its JavaScript. For /showcase/<id> this writes the post's title, excerpt and first photo into
 * the head of the normal index.html, so the shared link shows the project, while visitors still
 * get the full app at the same address.
 */

export interface SharePagePost {
  id: string;
  title: string;
  excerpt: string;
  authorName: string;
  photoKey: string | null;
}

export interface SharePageOptions {
  /** The site's own origin, e.g. https://ccis.example; never taken from the request's Host. */
  origin: string;
  /** The public photo address (VITE_SHOWCASE_MEDIA_BASE_URL). */
  mediaBase: string | undefined;
}

const DEFAULT_IMAGE_PATH = '/images/CCIS-Logo.png';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** One line, at most `max` characters, ending in "…" when cut. */
export function clipText(value: string, max: number): string {
  const line = value.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

export function buildShowcaseSharePage(indexHtml: string, post: SharePagePost | null, options: SharePageOptions): string {
  if (!post || !isShowcasePostId(post.id)) return indexHtml;
  const origin = options.origin.replace(/\/+$/, '');
  const url = showcasePostUrl(origin, post.id);
  const title = clipText(post.title, 120);
  const description = clipText(`${post.authorName}: ${post.excerpt}`, 200);
  const photo = post.photoKey ? buildShowcaseMediaUrl(showcaseMediaBase(options.mediaBase), post.photoKey) : null;
  const image = photo ?? `${origin}${DEFAULT_IMAGE_PATH}`;

  const tags = [
    `<title>${escapeHtml(`${title} · Students Showcase · CCIS`)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    '<meta property="og:type" content="article" />',
    '<meta property="og:site_name" content="CCIS · University of Makati" />',
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="${escapeHtml(image)}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(photo ? `A photo of ${title}` : 'CCIS logo')}" />`,
    `<meta name="twitter:card" content="${photo ? 'summary_large_image' : 'summary'}" />`,
  ].join('\n    ');

  return /<title>[^<]*<\/title>/i.test(indexHtml)
    ? indexHtml.replace(/<title>[^<]*<\/title>/i, () => tags)
    : indexHtml.replace(/<\/head>/i, () => `    ${tags}\n  </head>`);
}

/** A page with only the preview tags, for when the site's own index.html cannot be read. */
export function buildFallbackSharePage(post: SharePagePost | null, options: SharePageOptions): string {
  const origin = options.origin.replace(/\/+$/, '');
  const shell = `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <title>CCIS Centralized Website</title>\n  </head>\n  <body>\n    <p><a href="${escapeHtml(origin)}/">Open the CCIS website</a></p>\n  </body>\n</html>\n`;
  return buildShowcaseSharePage(shell, post, options);
}

interface PostRow {
  id: string;
  title: string;
  body: string;
  author_name: string;
  showcase_media: Array<{ object_key: string; position: number | null }> | null;
}

/**
 * Reads one approved post with the publishable key, so the signed-out row rules apply: a pending,
 * hidden or missing post gives null. Any failure also gives null (the page keeps general tags).
 */
export async function loadSharePagePost(
  id: string,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<SharePagePost | null> {
  const base = (env.SUPABASE_URL ?? env.VITE_SUPABASE_URL)?.replace(/\/+$/, '');
  const key = env.SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !key || !isShowcasePostId(id)) return null;

  const query = new URLSearchParams({
    select: 'id,title,body,author_name,showcase_media(object_key,position)',
    id: `eq.${id}`,
    status: 'eq.approved',
  });
  try {
    const response = await fetchImpl(`${base}/rest/v1/showcase_posts?${query}`, {
      headers: { apikey: key, Accept: 'application/json' },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;
    const rows = (await response.json()) as PostRow[];
    const row = rows[0];
    if (!row) return null;
    const first = [...(row.showcase_media ?? [])].sort((a, b) => (a.position ?? 9) - (b.position ?? 9))[0];
    return {
      id: row.id,
      title: row.title,
      excerpt: clipText(row.body, 200),
      authorName: row.author_name,
      photoKey: first?.object_key ?? null,
    };
  } catch {
    return null;
  }
}
