import { buildShowcaseMediaUrl, showcaseMediaBase } from './mediaUrl';

// Kept apart from mediaUrl.ts so the pure helpers can be tested outside Vite.
const BASE = showcaseMediaBase(import.meta.env.VITE_SHOWCASE_MEDIA_BASE_URL);

export const showcaseMediaUrl = (key: string): string | null => buildShowcaseMediaUrl(BASE, key);
