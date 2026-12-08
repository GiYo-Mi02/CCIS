import React, { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, Plus, Trash2, X } from 'lucide-react';
import { compressImageInBrowser, DEFAULT_SHOWCASE_CROP, inspectShowcasePhoto, sameShowcaseCrop } from '../../lib/media/compressInBrowser';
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
import PublicDialog from '../common/PublicDialog';
import ShowcasePhotoStep, { type ShowcasePhotoDraft } from './ShowcasePhotoStep';

interface ComposerProps {
  editing?: ShowcasePost;
  onClose: () => void;
}

const steps = ['Upload photos', 'Edit photos', 'Project details'] as const;
const inputClass = 'w-full rounded-2xl border-0 bg-card px-4 py-3 text-[0.9375rem] text-ink shadow-soft ring-1 ring-line placeholder:text-ink-soft/60 focus:outline-none focus:ring-2 focus:ring-forest';

function photosFromPost(post: ShowcasePost | undefined): ShowcasePhotoDraft[] {
  return (post?.showcase_media ?? []).map(media => ({
    localId: media.id,
    previewUrl: showcaseMediaUrl(media.thumb_key),
    file: null,
    dimensions: null,
    crop: DEFAULT_SHOWCASE_CROP,
    uploadedCrop: null,
    status: 'ready',
    progress: 1,
    mediaId: media.id,
    alt: media.alt_text ?? '',
    error: null,
  }));
}

function releasePhoto(photo: ShowcasePhotoDraft, saved: boolean) {
  if (!photo.file) return;
  if (photo.previewUrl) URL.revokeObjectURL(photo.previewUrl);
  if (!saved && photo.mediaId) void discardShowcasePhoto(photo.mediaId);
}

export default function Composer({ editing, onClose }: ComposerProps) {
  const formId = useId();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState(editing?.title ?? '');
  const [body, setBody] = useState(editing?.body ?? '');
  const [projectType, setProjectType] = useState<ShowcaseProjectType>(editing?.project_type ?? 'thesis');
  const [tagsText, setTagsText] = useState(() => (editing?.tags ?? []).join(', '));
  const [teamMembers, setTeamMembers] = useState(editing?.team_members ?? '');
  const [links, setLinks] = useState<ShowcaseLink[]>(editing?.links ?? []);
  const [photos, setPhotos] = useState(() => photosFromPost(editing));
  const [formError, setFormError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const photosRef = useRef(photos);
  const requests = useRef(new Map<string, AbortController>());
  const mounted = useRef(false);
  const saved = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const currentRequests = requests.current;
    return () => {
      mounted.current = false;
      currentRequests.forEach(controller => controller.abort());
      photosRef.current.forEach(photo => releasePhoto(photo, saved.current));
    };
  }, []);

  useEffect(() => {
    stepHeading.current?.focus();
  }, [step]);

  function changePhotos(update: (current: ShowcasePhotoDraft[]) => ShowcasePhotoDraft[]) {
    const next = update(photosRef.current);
    photosRef.current = next;
    setPhotos(next);
  }

  function updatePhoto(id: string, change: Partial<ShowcasePhotoDraft>) {
    changePhotos(current => current.map(photo => photo.localId === id ? { ...photo, ...change } : photo));
  }

  async function preparePhoto(file: File, id: string) {
    const controller = new AbortController();
    requests.current.set(id, controller);
    try {
      const dimensions = await inspectShowcasePhoto(file);
      if (!controller.signal.aborted) {
        updatePhoto(id, { dimensions, previewUrl: URL.createObjectURL(file), status: 'ready' });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        updatePhoto(id, { status: 'error', error: error instanceof Error ? error.message : 'The photo could not be read.' });
      }
    } finally {
      requests.current.delete(id);
    }
  }

  function addPhotos(files: FileList) {
    const room = Math.max(0, SHOWCASE_LIMITS.photos - photosRef.current.length);
    setFormError(files.length > room ? `A post can have up to ${SHOWCASE_LIMITS.photos} photos.` : null);
    const added: ShowcasePhotoDraft[] = Array.from(files).slice(0, room).map(file => ({
      localId: crypto.randomUUID(),
      previewUrl: null,
      file,
      dimensions: null,
      crop: DEFAULT_SHOWCASE_CROP,
      uploadedCrop: null,
      status: 'preparing',
      progress: 0,
      mediaId: null,
      alt: '',
      error: null,
    }));
    changePhotos(current => [...current, ...added]);
    added.forEach(photo => {
      if (photo.file) void preparePhoto(photo.file, photo.localId);
    });
  }

  function removePhoto(photo: ShowcasePhotoDraft) {
    requests.current.get(photo.localId)?.abort();
    releasePhoto(photo, false);
    changePhotos(current => current.filter(item => item.localId !== photo.localId));
    setFormError(null);
  }

  async function uploadPhoto(photo: ShowcasePhotoDraft): Promise<boolean> {
    if (!photo.file || (photo.mediaId && sameShowcaseCrop(photo.uploadedCrop, photo.crop))) return true;
    const controller = new AbortController();
    requests.current.set(photo.localId, controller);
    updatePhoto(photo.localId, { status: 'uploading', progress: 0, error: null });

    try {
      const encoded = await compressImageInBrowser(photo.file, photo.crop);
      if (controller.signal.aborted) return false;
      const uploaded = await uploadShowcasePhoto(
        encoded,
        progress => {
          if (!controller.signal.aborted) updatePhoto(photo.localId, { progress });
        },
        controller.signal,
      );
      if (controller.signal.aborted) {
        void discardShowcasePhoto(uploaded.id);
        return false;
      }
      updatePhoto(photo.localId, { status: 'ready', mediaId: uploaded.id, uploadedCrop: photo.crop });
      if (photo.mediaId) void discardShowcasePhoto(photo.mediaId);
      return true;
    } catch (error) {
      if (!controller.signal.aborted) {
        updatePhoto(photo.localId, { status: 'error', error: error instanceof Error ? error.message : 'The photo could not be uploaded.' });
      }
      return false;
    } finally {
      requests.current.delete(photo.localId);
    }
  }

  const mutation = useMutation({
    mutationFn: (draft: ShowcaseDraft) => (editing ? updateOwnShowcasePost(editing.id, draft) : submitShowcasePost(draft)),
    onSuccess: async () => {
      saved.current = true;
      setSubmitted(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: showcaseKeys.minePrefix }),
        queryClient.invalidateQueries({ queryKey: showcaseKeys.reviewPrefix }),
        editing ? queryClient.invalidateQueries({ queryKey: showcaseKeys.post(editing.id) }) : Promise.resolve(),
      ]);
    },
    onError: error => setFormError(describeShowcaseError(error, 'Your post could not be saved. Please try again.')),
  });

  const busy = photos.some(photo => photo.status === 'preparing' || photo.status === 'uploading');

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (mutation.isPending || requests.current.size) return;
    setFormError(null);
    const current = photosRef.current;

    if (step === 0) {
      if (current.some(photo => photo.file && !photo.dimensions)) setFormError('Remove unreadable photos before continuing.');
      else setStep(1);
      return;
    }

    if (step === 1) {
      if (current.some(photo => photo.file && !photo.dimensions)) {
        setFormError('Remove unreadable photos before continuing.');
        return;
      }
      const results = await Promise.all(current.map(uploadPhoto));
      if (!mounted.current) return;
      if (results.every(Boolean) && photosRef.current.every(photo => photo.mediaId && (!photo.file || sameShowcaseCrop(photo.uploadedCrop, photo.crop)))) setStep(2);
      else setFormError('Try again to upload any failed photos, or remove them to continue.');
      return;
    }

    if (current.some(photo => !photo.mediaId || (photo.file && !sameShowcaseCrop(photo.uploadedCrop, photo.crop)))) {
      setFormError('Return to Edit photos to finish uploading your edits.');
      return;
    }
    const draft = {
      title,
      body,
      projectType,
      tags: cleanTags(tagsText),
      links: cleanLinks(links),
      teamMembers,
      mediaIds: current.flatMap(photo => photo.mediaId ? [photo.mediaId] : []),
      mediaAlts: current.map(photo => photo.alt.trim()),
    };
    const problem = validateShowcaseDraft(draft);
    if (problem) setFormError(problem);
    else mutation.mutate(draft);
  }

  const dismiss = () => { if (!mutation.isPending) onClose(); };

  return (
    <PublicDialog titleId={`${formId}-title`} onClose={dismiss} className="max-w-2xl overflow-hidden!">
      <div id="showcase-composer" className="flex max-h-[calc(100dvh-2rem)] flex-col bg-paper">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-3 sm:px-6">
          <h2 id={`${formId}-title`} className="text-xl font-bold text-ink">{editing ? 'Edit your project' : 'Share your project'}</h2>
          {!submitted && (
            <p aria-live="polite" className="ml-auto shrink-0 whitespace-nowrap text-xs font-bold text-ink-soft">
              Step <strong className="rounded-full bg-sun px-1.5 py-0.5 text-forest-deep">{step + 1}</strong> of {steps.length}
            </p>
          )}
          <button type="button" data-dialog-close onClick={dismiss} disabled={mutation.isPending} aria-label="Close composer" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest">
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        {submitted ? (
          <div className="flex flex-col items-center gap-3 px-6 py-10 text-center" role="status">
            <CheckCircle2 size={44} className="text-leaf" aria-hidden="true" />
            <p className="text-2xl font-bold text-ink">Submitted for review</p>
            <p className="max-w-sm text-sm text-ink-soft">You can follow its status under My Projects on your account page.</p>
            <button type="button" onClick={onClose} className="mt-3 rounded-full bg-forest px-6 py-3 text-sm font-bold text-paper">Done</button>
          </div>
        ) : (
          <form onSubmit={event => void handleSubmit(event)} className="flex min-h-0 flex-1 flex-col" noValidate>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
              <h3 ref={stepHeading} tabIndex={-1} className="text-xl font-bold leading-tight">{steps[step]}</h3>

              {step < 2 && (
                <ShowcasePhotoStep key={step} mode={step === 0 ? 'select' : 'edit'} photos={photos}
                  onAdd={addPhotos} onRemove={removePhoto} onChange={updatePhoto} />
              )}
              {step === 2 && <>
                {editing?.status === 'rejected' && editing.rejection_reason && (
                  <div className="rounded-2xl bg-sun-soft p-4 text-sm text-ink">
                    <p className="font-bold">What the officer asked you to change</p>
                    <p className="mt-1 whitespace-pre-line">{editing.rejection_reason}</p>
                  </div>
                )}

                <div>
                  <label htmlFor={`${formId}-name`} className="mb-1.5 block text-sm font-bold text-ink">Project title</label>
                  <input
                    autoComplete="off"
                    id={`${formId}-name`}
                    value={title}
                    onChange={event => setTitle(event.target.value)}
                    maxLength={SHOWCASE_LIMITS.titleMax}
                    required
                    className={inputClass}
                    placeholder="e.g. Smart attendance with QR codes"
                  />
                </div>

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
                  <label htmlFor={`${formId}-tags`} className="mb-1.5 block text-sm font-bold text-ink">
                    Tags <span className="font-normal text-ink-soft">(up to {SHOWCASE_LIMITS.tags}, separated by commas)</span>
                  </label>
                  <input id={`${formId}-tags`} value={tagsText} onChange={event => setTagsText(event.target.value)} className={inputClass} placeholder="react, iot, machine learning" />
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
                <div>
                  <label htmlFor={`${formId}-team`} className="mb-1.5 block text-sm font-bold text-ink">
                    Team members <span className="font-normal text-ink-soft">(optional)</span>
                  </label>
                  <input id={`${formId}-team`} value={teamMembers} onChange={event => setTeamMembers(event.target.value)} maxLength={SHOWCASE_LIMITS.teamMax} className={inputClass} placeholder="Names of everyone who worked on it" />
                </div>
              </>}

            </div>
            {formError && (
              <p role="alert" className="mx-5 mb-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800 sm:mx-6">{formError}</p>
            )}
            <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line bg-paper px-5 py-3 sm:px-6">
              <button type="button" onClick={dismiss} disabled={mutation.isPending} className="min-h-11 rounded-full px-4 text-sm font-bold text-ink hover:bg-mint">Cancel</button>
              {step > 0 && (
                <button type="button" disabled={busy || mutation.isPending} onClick={() => {
                  setFormError(null);
                  setStep(current => current - 1);
                }} className="min-h-11 rounded-full border border-forest/25 bg-card px-4 text-sm font-bold text-forest hover:bg-mint disabled:opacity-60">
                  Back
                </button>
              )}
              <button type="submit" disabled={busy || mutation.isPending} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-sun px-5 text-sm font-bold text-forest-deep shadow-soft hover:bg-sun-hover disabled:opacity-60">
                {(busy || mutation.isPending) && <Loader2 size={16} className="motion-safe:animate-spin" aria-hidden="true" />}
                {step < 2 ? (busy ? 'Preparing photos…' : 'Next') : editing ? 'Save and resubmit' : 'Submit for review'}
              </button>
            </footer>
          </form>
        )}
      </div>
    </PublicDialog>
  );
}
