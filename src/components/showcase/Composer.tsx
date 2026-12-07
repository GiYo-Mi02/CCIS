import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ImagePlus, Loader2, Plus, Trash2, X } from 'lucide-react';
import { compressImageInBrowser } from '../../lib/media/compressInBrowser';
import {
  discardShowcasePhoto,
  showcaseKeys,
  submitShowcasePost,
  updateOwnShowcasePost,
  uploadShowcasePhoto,
} from '../../lib/showcase/api';
import { cleanLinks, cleanTags, describeShowcaseError, validateShowcaseDraft } from '../../lib/showcase/draft';
import { showcaseMediaUrl } from '../../lib/showcase/media';
import {
  SHOWCASE_LIMITS,
  SHOWCASE_PROJECT_TYPES,
  SHOWCASE_TYPE_LABELS,
  type ShowcaseDraft,
  type ShowcaseLink,
  type ShowcasePost,
  type ShowcaseProjectType,
} from '../../lib/showcase/types';

interface ComposerProps {
  /** A post to edit (pending or rejected); omitted for a new post. */
  editing?: ShowcasePost;
  onClose: () => void;
}

interface ComposerPhoto {
  localId: string;
  previewUrl: string | null;
  /** True when previewUrl is an object URL this composer made and must release. */
  ownsPreview: boolean;
  status: 'compressing' | 'uploading' | 'ready' | 'error';
  progress: number;
  mediaId: string | null;
  /** Uploaded in this composer (not yet on a post), so it can be discarded on removal. */
  fresh: boolean;
  alt: string;
  error: string | null;
}

let localCounter = 0;
const nextLocalId = () => `photo-${Date.now()}-${localCounter++}`;

function photosFromPost(post: ShowcasePost | undefined): ComposerPhoto[] {
  return (post?.showcase_media ?? []).map(media => ({
    localId: media.id,
    previewUrl: showcaseMediaUrl(media.thumb_key),
    ownsPreview: false,
    status: 'ready',
    progress: 1,
    mediaId: media.id,
    fresh: false,
    alt: media.alt_text ?? '',
    error: null,
  }));
}

const inputClass = 'w-full rounded-2xl border-0 bg-card px-4 py-3 text-[0.9375rem] text-ink shadow-soft ring-1 ring-line placeholder:text-ink-soft/60 focus:outline-none focus:ring-2 focus:ring-forest';

/**
 * Write a project post. Photos are shrunk in the browser as soon as they are picked, then uploaded
 * one by one with a progress bar; the post itself is saved through the database, which sends it
 * to the officers' review queue.
 */
export default function Composer({ editing, onClose }: ComposerProps) {
  const formId = useId();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(editing?.title ?? '');
  const [body, setBody] = useState(editing?.body ?? '');
  const [projectType, setProjectType] = useState<ShowcaseProjectType>(editing?.project_type ?? 'thesis');
  const [tagsText, setTagsText] = useState((editing?.tags ?? []).join(', '));
  const [teamMembers, setTeamMembers] = useState(editing?.team_members ?? '');
  const [links, setLinks] = useState<ShowcaseLink[]>(editing?.links ?? []);
  const [photos, setPhotos] = useState<ComposerPhoto[]>(() => photosFromPost(editing));
  const [formError, setFormError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef(photos);
  photosRef.current = photos;
  const uploadsRef = useRef(new Map<string, AbortController>());
  const submittedRef = useRef(false);

  const updatePhoto = (localId: string, change: Partial<ComposerPhoto>) => {
    setPhotos(current => current.map(photo => (photo.localId === localId ? { ...photo, ...change } : photo)));
  };

  // Leaving the composer stops uploads, releases previews and, unless the post was saved,
  // removes the photos uploaded here (the daily clean-up catches any that slip through).
  useEffect(() => {
    const uploads = uploadsRef.current;
    titleRef.current?.focus();
    return () => {
      uploads.forEach(controller => controller.abort());
      for (const photo of photosRef.current) {
        if (photo.ownsPreview && photo.previewUrl) URL.revokeObjectURL(photo.previewUrl);
        if (!submittedRef.current && photo.fresh && photo.mediaId) void discardShowcasePhoto(photo.mediaId);
      }
    };
  }, []);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const processFile = async (file: File, localId: string) => {
    const controller = new AbortController();
    uploadsRef.current.set(localId, controller);
    try {
      const compressed = await compressImageInBrowser(file);
      if (controller.signal.aborted) return;
      const previewUrl = URL.createObjectURL(compressed);
      updatePhoto(localId, { previewUrl, ownsPreview: true, status: 'uploading', progress: 0 });
      const uploaded = await uploadShowcasePhoto(
        compressed,
        fraction => updatePhoto(localId, { progress: fraction }),
        controller.signal,
      );
      if (controller.signal.aborted) {
        void discardShowcasePhoto(uploaded.id);
        return;
      }
      updatePhoto(localId, { status: 'ready', progress: 1, mediaId: uploaded.id });
    } catch (error) {
      if (controller.signal.aborted) return;
      updatePhoto(localId, {
        status: 'error',
        error: error instanceof Error ? error.message : 'The photo could not be added.',
      });
    } finally {
      uploadsRef.current.delete(localId);
    }
  };

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const room = SHOWCASE_LIMITS.photos - photosRef.current.length;
    const picked = Array.from(files).slice(0, Math.max(room, 0));
    if (files.length > picked.length) setFormError(`A post can have up to ${SHOWCASE_LIMITS.photos} photos.`);
    const added: ComposerPhoto[] = picked.map(() => ({
      localId: nextLocalId(),
      previewUrl: null,
      ownsPreview: false,
      status: 'compressing',
      progress: 0,
      mediaId: null,
      fresh: true,
      alt: '',
      error: null,
    }));
    setPhotos(current => [...current, ...added]);
    picked.forEach((file, index) => void processFile(file, added[index].localId));
  };

  const removePhoto = (photo: ComposerPhoto) => {
    uploadsRef.current.get(photo.localId)?.abort();
    if (photo.ownsPreview && photo.previewUrl) URL.revokeObjectURL(photo.previewUrl);
    // A photo already on the post is only taken off it when the edit is saved.
    if (photo.fresh && photo.mediaId) void discardShowcasePhoto(photo.mediaId);
    setPhotos(current => current.filter(item => item.localId !== photo.localId));
  };

  const mutation = useMutation({
    mutationFn: (draft: ShowcaseDraft) => (editing ? updateOwnShowcasePost(editing.id, draft) : submitShowcasePost(draft)),
    onSuccess: async () => {
      submittedRef.current = true;
      setSubmitted(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: showcaseKeys.minePrefix }),
        queryClient.invalidateQueries({ queryKey: showcaseKeys.reviewPrefix }),
        editing ? queryClient.invalidateQueries({ queryKey: showcaseKeys.post(editing.id) }) : Promise.resolve(),
      ]);
    },
    onError: error => setFormError(describeShowcaseError(error, 'Your post could not be saved. Please try again.')),
  });

  const busy = photos.some(photo => photo.status === 'compressing' || photo.status === 'uploading');

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (busy) {
      setFormError('Wait for the photos to finish uploading.');
      return;
    }
    if (photos.some(photo => photo.status === 'error')) {
      setFormError('Remove the photos that could not be uploaded first.');
      return;
    }
    const ready = photos.filter(photo => photo.mediaId);
    const draft: ShowcaseDraft = {
      title,
      body,
      projectType,
      tags: cleanTags(tagsText),
      teamMembers,
      links: cleanLinks(links),
      mediaIds: ready.map(photo => photo.mediaId as string),
      mediaAlts: ready.map(photo => photo.alt.trim()),
    };
    const problem = validateShowcaseDraft(draft);
    if (problem) {
      setFormError(problem);
      return;
    }
    mutation.mutate(draft);
  };

  return createPortal(
    <div className="fixed inset-0 z-9999 flex items-end justify-center sm:items-center sm:p-6" id="showcase-composer">
      <button type="button" aria-label="Close" tabIndex={-1} className="absolute inset-0 bg-forest-deep/60 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${formId}-title`}
        className="relative z-10 flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[1.75rem] bg-paper shadow-lift sm:rounded-[1.75rem]"
      >
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <h2 id={`${formId}-title`} className="font-display text-xl font-bold text-ink">
            {editing ? 'Edit your project' : 'Share your project'}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full text-ink hover:bg-mint">
            <X size={18} />
          </button>
        </header>

        {submitted ? (
          <div className="flex flex-col items-center gap-3 px-6 py-12 text-center" role="status">
            <CheckCircle2 size={44} className="text-leaf" aria-hidden="true" />
            <p className="font-display text-2xl font-bold text-ink">Submitted for review</p>
            <p className="max-w-sm text-[0.9375rem] text-ink-soft">
              An officer will look at your post soon. You can follow its status under My projects on your account page.
            </p>
            <button type="button" onClick={onClose} className="mt-3 rounded-full bg-forest px-6 py-2.5 text-sm font-bold text-paper hover:bg-forest-raised">
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col" noValidate>
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
              {editing?.status === 'rejected' && editing.rejection_reason && (
                <div className="rounded-2xl bg-sun-soft p-4 text-sm text-ink">
                  <p className="font-bold">What the officer asked you to change</p>
                  <p className="mt-1 whitespace-pre-line">{editing.rejection_reason}</p>
                </div>
              )}

              <div>
                <label htmlFor={`${formId}-name`} className="mb-1.5 block text-sm font-bold text-ink">Project title</label>
                <input
                  ref={titleRef}
                  id={`${formId}-name`}
                  value={title}
                  onChange={event => setTitle(event.target.value)}
                  maxLength={SHOWCASE_LIMITS.titleMax}
                  required
                  className={inputClass}
                  placeholder="e.g. Smart attendance with QR codes"
                />
              </div>

              <fieldset>
                <legend className="mb-1.5 block text-sm font-bold text-ink">Kind of project</legend>
                <div className="flex flex-wrap gap-2">
                  {SHOWCASE_PROJECT_TYPES.map(type => (
                    <label
                      key={type}
                      className={`cursor-pointer rounded-full px-4 py-2 text-sm font-bold ring-1 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-forest ${projectType === type ? 'bg-forest text-sun ring-forest' : 'bg-card text-ink ring-line hover:bg-mint'}`}
                    >
                      <input
                        type="radio"
                        name={`${formId}-type`}
                        value={type}
                        checked={projectType === type}
                        onChange={() => setProjectType(type)}
                        className="sr-only"
                      />
                      {SHOWCASE_TYPE_LABELS[type]}
                    </label>
                  ))}
                </div>
              </fieldset>

              <div>
                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                  <label htmlFor={`${formId}-body`} className="block text-sm font-bold text-ink">Description</label>
                  <span className="text-xs text-ink-soft" aria-live="polite">{body.length} / {SHOWCASE_LIMITS.bodyMax}</span>
                </div>
                <textarea
                  id={`${formId}-body`}
                  value={body}
                  onChange={event => setBody(event.target.value)}
                  maxLength={SHOWCASE_LIMITS.bodyMax}
                  rows={6}
                  required
                  className={`${inputClass} resize-y`}
                  placeholder="What problem does it solve, how did you build it, and what did you learn?"
                />
              </div>

              <div>
                <p className="mb-1.5 text-sm font-bold text-ink">Photos <span className="font-normal text-ink-soft">(up to {SHOWCASE_LIMITS.photos})</span></p>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {photos.map((photo, index) => (
                    <li key={photo.localId} className="flex flex-col gap-1.5">
                      <div className="relative aspect-square overflow-hidden rounded-2xl bg-mint ring-1 ring-line">
                        {photo.previewUrl && (
                          <img src={photo.previewUrl} alt="" className="h-full w-full object-cover" width={160} height={160} />
                        )}
                        {photo.status !== 'ready' && photo.status !== 'error' && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-forest-deep/45 px-3 text-white">
                            <Loader2 size={20} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />
                            <span className="text-xs font-semibold">{photo.status === 'compressing' ? 'Preparing…' : 'Uploading…'}</span>
                            <progress
                              className="h-1.5 w-full overflow-hidden rounded-full accent-sun"
                              max={1}
                              value={photo.status === 'uploading' ? photo.progress : undefined}
                              aria-label={`Photo ${index + 1} upload progress`}
                            />
                          </div>
                        )}
                        {photo.status === 'error' && (
                          <div className="absolute inset-0 flex items-center justify-center bg-red-900/70 p-2 text-center text-xs font-semibold text-white" role="alert">
                            {photo.error}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => removePhoto(photo)}
                          aria-label={`Remove photo ${index + 1}`}
                          className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-card text-ink shadow-soft hover:bg-sun"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <input
                        value={photo.alt}
                        onChange={event => updatePhoto(photo.localId, { alt: event.target.value })}
                        maxLength={SHOWCASE_LIMITS.altMax}
                        aria-label={`Describe photo ${index + 1}`}
                        placeholder="Describe the photo"
                        className="w-full rounded-xl bg-card px-2.5 py-1.5 text-xs text-ink ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-forest"
                      />
                    </li>
                  ))}
                  {photos.length < SHOWCASE_LIMITS.photos && (
                    <li>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex aspect-square w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-forest/30 bg-card text-sm font-bold text-forest hover:border-forest hover:bg-mint"
                      >
                        <ImagePlus size={24} aria-hidden="true" />
                        Add photos
                      </button>
                    </li>
                  )}
                </ul>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  multiple
                  className="hidden"
                  onChange={event => {
                    addFiles(event.target.files);
                    event.target.value = '';
                  }}
                />
              </div>

              <div>
                <label htmlFor={`${formId}-tags`} className="mb-1.5 block text-sm font-bold text-ink">
                  Tags <span className="font-normal text-ink-soft">(up to {SHOWCASE_LIMITS.tags}, separated by commas)</span>
                </label>
                <input id={`${formId}-tags`} value={tagsText} onChange={event => setTagsText(event.target.value)} className={inputClass} placeholder="react, iot, machine learning" />
              </div>

              <div>
                <label htmlFor={`${formId}-team`} className="mb-1.5 block text-sm font-bold text-ink">
                  Team members <span className="font-normal text-ink-soft">(optional)</span>
                </label>
                <input id={`${formId}-team`} value={teamMembers} onChange={event => setTeamMembers(event.target.value)} maxLength={SHOWCASE_LIMITS.teamMax} className={inputClass} placeholder="Names of everyone who worked on it" />
              </div>

              <fieldset>
                <legend className="mb-1.5 block text-sm font-bold text-ink">
                  Links <span className="font-normal text-ink-soft">(optional: a demo, repository or paper)</span>
                </legend>
                <div className="space-y-2">
                  {links.map((link, index) => (
                    <div key={index} className="flex flex-col gap-2 sm:flex-row">
                      <input
                        value={link.url}
                        onChange={event => setLinks(current => current.map((item, i) => (i === index ? { ...item, url: event.target.value } : item)))}
                        aria-label={`Link ${index + 1} address`}
                        placeholder="https://"
                        inputMode="url"
                        className={`${inputClass} sm:flex-[2]`}
                      />
                      <div className="flex gap-2 sm:flex-1">
                        <input
                          value={link.label ?? ''}
                          onChange={event => setLinks(current => current.map((item, i) => (i === index ? { ...item, label: event.target.value } : item)))}
                          aria-label={`Link ${index + 1} name`}
                          placeholder="Name (optional)"
                          maxLength={SHOWCASE_LIMITS.linkLabelMax}
                          className={inputClass}
                        />
                        <button
                          type="button"
                          onClick={() => setLinks(current => current.filter((_, i) => i !== index))}
                          aria-label={`Remove link ${index + 1}`}
                          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-card text-ink ring-1 ring-line hover:bg-sun-soft"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {links.length < SHOWCASE_LIMITS.links && (
                    <button
                      type="button"
                      onClick={() => setLinks(current => [...current, { url: '', label: null }])}
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold text-forest hover:bg-mint"
                    >
                      <Plus size={15} aria-hidden="true" /> Add a link
                    </button>
                  )}
                </div>
              </fieldset>
            </div>

            {formError && (
              <p role="alert" className="mx-5 mb-3 rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-800 ring-1 ring-red-200 sm:mx-6">
                {formError}
              </p>
            )}
            <footer className="flex flex-col gap-3 border-t border-line bg-paper px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p className="text-xs text-ink-soft">An officer reviews every post before it appears in the showcase.</p>
              <div className="flex shrink-0 items-center justify-end gap-2">
                <button type="button" onClick={onClose} className="rounded-full px-5 py-2.5 text-sm font-bold text-ink hover:bg-mint">Cancel</button>
                <button
                  type="submit"
                  disabled={mutation.isPending || busy}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-sun px-6 py-2.5 text-sm font-bold text-forest-deep shadow-soft transition-colors hover:bg-sun-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {mutation.isPending && <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                  {editing ? 'Save and resubmit' : 'Submit for review'}
                </button>
              </div>
            </footer>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
