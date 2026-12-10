import { buildShowcaseMediaUrl } from './mediaUrl';

export const showcaseMediaUrl = (key: string): string | null => buildShowcaseMediaUrl('/showcase-images', key);
