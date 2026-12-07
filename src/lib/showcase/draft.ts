import { SHOWCASE_LIMITS, SHOWCASE_PROJECT_TYPES, type ShowcaseDraft, type ShowcaseLink } from './types';

/**
 * Checks that mirror the database's own (supabase/migrations/…_students_showcase.sql), so the
 * composer can explain a problem before sending. The database still enforces every rule.
 */

const TAG_PATTERN = /^[a-z0-9][a-z0-9 ._+-]*$/;
const LINK_PATTERN = /^https:\/\/[^\s/$.?#][^\s]*$/;

/** The same cleaning the database applies: trim, drop a leading #, lower-case, no repeats. */
export function cleanTags(raw: string): string[] {
  const seen: string[] = [];
  for (const piece of raw.split(',')) {
    const tag = piece.trim().replace(/^#+/, '').trim().toLowerCase();
    if (tag && !seen.includes(tag)) seen.push(tag);
  }
  return seen;
}

export function cleanLinks(links: ShowcaseLink[]): ShowcaseLink[] {
  return links
    .map(link => ({ url: link.url.trim(), label: link.label?.trim() || null }))
    .filter(link => link.url !== '');
}

/** The first problem with the draft, in words the student can act on, or null when it is fine. */
export function validateShowcaseDraft(draft: ShowcaseDraft): string | null {
  const title = draft.title.trim();
  const body = draft.body.trim();
  if (title.length < SHOWCASE_LIMITS.titleMin || title.length > SHOWCASE_LIMITS.titleMax) {
    return `The title needs ${SHOWCASE_LIMITS.titleMin} to ${SHOWCASE_LIMITS.titleMax} characters.`;
  }
  if (body.length < SHOWCASE_LIMITS.bodyMin || body.length > SHOWCASE_LIMITS.bodyMax) {
    return `The description needs ${SHOWCASE_LIMITS.bodyMin} to ${SHOWCASE_LIMITS.bodyMax} characters.`;
  }
  if (!(SHOWCASE_PROJECT_TYPES as readonly string[]).includes(draft.projectType)) {
    return 'Choose what kind of project this is.';
  }
  if (draft.tags.length > SHOWCASE_LIMITS.tags) return `Use at most ${SHOWCASE_LIMITS.tags} tags.`;
  if (draft.tags.some(tag => tag.length > SHOWCASE_LIMITS.tagLength || !TAG_PATTERN.test(tag))) {
    return `Tags may use letters, numbers, spaces and . _ + -, up to ${SHOWCASE_LIMITS.tagLength} characters each.`;
  }
  if (draft.teamMembers.trim().length > SHOWCASE_LIMITS.teamMax) {
    return `The team list must be ${SHOWCASE_LIMITS.teamMax} characters or fewer.`;
  }
  if (draft.links.length > SHOWCASE_LIMITS.links) return `Add at most ${SHOWCASE_LIMITS.links} links.`;
  for (const link of draft.links) {
    if (!LINK_PATTERN.test(link.url) || link.url.length > SHOWCASE_LIMITS.linkUrlMax) {
      return 'Links must be full addresses that start with https://.';
    }
    if (link.label && link.label.length > SHOWCASE_LIMITS.linkLabelMax) {
      return `Link names must be ${SHOWCASE_LIMITS.linkLabelMax} characters or fewer.`;
    }
  }
  if (draft.mediaIds.length > SHOWCASE_LIMITS.photos) return `Add at most ${SHOWCASE_LIMITS.photos} photos.`;
  if (draft.mediaAlts.some(alt => alt.length > SHOWCASE_LIMITS.altMax)) {
    return `Photo descriptions must be ${SHOWCASE_LIMITS.altMax} characters or fewer.`;
  }
  return null;
}

const ERROR_MESSAGES: Array<[code: string, message: string]> = [
  ['SHOWCASE_PENDING_LIMIT', `You already have ${SHOWCASE_LIMITS.pendingPosts} posts waiting for review. Wait for a decision before posting again.`],
  ['RATE_LIMITED', 'You are posting too quickly. Try again in a while.'],
  ['APPROVED_PROFILE_REQUIRED', 'Only students with an approved profile can post.'],
  ['ACCOUNT_BANNED', 'Your account cannot post right now.'],
  ['SHOWCASE_POST_LOCKED', 'This post can no longer be edited.'],
  ['SHOWCASE_POST_NOT_FOUND', 'This post no longer exists.'],
  ['SHOWCASE_TOO_MANY_PHOTOS', `Add at most ${SHOWCASE_LIMITS.photos} photos.`],
  ['SHOWCASE_MEDIA_INVALID', 'One of the photos could not be used. Remove it and upload it again.'],
  ['SHOWCASE_TOO_MANY_TAGS', `Use at most ${SHOWCASE_LIMITS.tags} tags.`],
  ['SHOWCASE_INVALID_TAG', 'One of the tags uses characters that are not allowed.'],
  ['SHOWCASE_INVALID_LINKS', 'Links must be full addresses that start with https://.'],
  ['SHOWCASE_REASON_REQUIRED', 'Write a reason so the student knows what to change.'],
  ['SHOWCASE_REASON_TOO_LONG', `Keep the reason to ${SHOWCASE_LIMITS.reasonMax} characters.`],
  ['UNAUTHORIZED', 'You do not have permission to do that.'],
];

/** Turns a database or server error into a sentence for the screen. */
export function describeShowcaseError(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const message = error instanceof Error
    ? error.message
    : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message)
      : '';
  for (const [code, text] of ERROR_MESSAGES) {
    if (message.includes(code)) return text;
  }
  return fallback;
}

/** Like errors in the like button's own words (the general messages talk about posting). */
export function describeLikeError(error: unknown): string {
  const message = error instanceof Error
    ? error.message
    : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message)
      : '';
  if (message.includes('APPROVED_PROFILE_REQUIRED')) return 'You can like posts once your profile is approved.';
  if (message.includes('ACCOUNT_BANNED')) return 'Your account cannot like posts right now.';
  if (message.includes('RATE_LIMITED')) return 'That was a lot of likes. Try again in a while.';
  if (message.includes('SHOWCASE_POST_NOT_FOUND')) return 'This post is no longer available.';
  return 'Your like could not be saved. Try again.';
}

/** Quick reasons a reviewer can drop into the note to the student, then edit. */
export const QUICK_REASONS = [
  'Add a photo of the working project.',
  'Explain what you built and how it works.',
  'Remove personal information (phone numbers, addresses, IDs).',
  'This does not look like a CCIS student project.',
] as const;

/** Appends a quick reason to the note once, within the length limit. */
export function addQuickReason(note: string, reason: string): string {
  if (note.includes(reason)) return note;
  const joined = note.trim() ? `${note.trim()} ${reason}` : reason;
  return joined.slice(0, SHOWCASE_LIMITS.reasonMax);
}
