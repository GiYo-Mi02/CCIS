import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { AnnouncementStory, NoticeCard } from '../../components/announcements/AnnouncementCards';
import { useAuth } from '../../context/AuthContext';
import type { MediaAsset } from '../../lib/media/types';
import { deleteManagedOptimizedImage, deleteManagedOptimizedImageByUrl, uploadOptimizedImage } from '../../lib/media/uploadOptimizedImage';
import { supabase } from '../../lib/supabase';
import type { Announcement } from '../../types/database';
import { useAdmin } from '../AdminContext';
import { POST_CATEGORIES, draftOf, postProblems, postState, postValues, toLocalInput, type PostCategory, type PostDraft, type PostProblems } from '../announcementData';
import Button from '../ui/Button';
import Choices from '../ui/Choices';
import Dialog, { ConfirmDialog } from '../ui/Dialog';
import { Field, controlClass } from '../ui/Field';
import { actionError, fullTime } from '../ui/format';
import Tabs from '../ui/Tabs';

const HOUR = 3_600_000;

const dropBanner = (asset: MediaAsset | null) => {
  if (asset) void deleteManagedOptimizedImage(asset).catch(() => undefined);
};

/** A full hour, at least this many hours from now: a sensible first guess for a schedule. */
const fullHourIn = (hours: number) => toLocalInput(new Date((Math.floor(Date.now() / HOUR) + hours + 1) * HOUR).toISOString());

interface AnnouncementEditorProps {
  /** Null: a new one. */
  post: Announcement | null;
  onSaved: () => void;
  onClose: () => void;
}

/** Writing an announcement beside what students will see. */
export default function AnnouncementEditor({ post, onSaved, onClose }: AnnouncementEditorProps) {
  const { user, profile } = useAuth();
  const { showToast } = useAdmin();
  const [first] = useState<PostDraft>(() => draftOf(post));
  const [draft, setDraft] = useState<PostDraft>(first);
  const [problems, setProblems] = useState<PostProblems>({});
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState<'draft' | 'publish' | 'delete' | null>(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState<'discard' | 'delete' | null>(null);
  const [pane, setPane] = useState<'write' | 'preview'>('write');
  const fields = useRef<HTMLDivElement>(null);
  // A new picture belongs to the post only once the post is saved.
  const pendingBanner = useRef<MediaAsset | null>(null);
  const mounted = useRef(true);

  const state = post ? postState(post) : 'draft';
  const isOut = state === 'live' || state === 'ended';
  const dirty = JSON.stringify(draft) !== JSON.stringify(first);
  const locked = busy !== null || uploading;
  const set = (change: Partial<PostDraft>) => setDraft(current => ({ ...current, ...change }));

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      dropBanner(pendingBanner.current);
      pendingBanner.current = null;
    };
  }, []);

  const close = () => {
    if (busy || asking) return;
    if (dirty) setAsking('discard');
    else onClose();
  };

  async function chooseBanner(input: ChangeEvent<HTMLInputElement>) {
    const file = input.target.files?.[0];
    input.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const { asset } = await uploadOptimizedImage(file, { category: 'banner', bucket: 'banners', folder: 'announcements', entityType: 'announcements', entityId: post?.id });
      if (!mounted.current) {
        dropBanner(asset);
        return;
      }
      dropBanner(pendingBanner.current);
      pendingBanner.current = asset;
      set({ banner_url: asset.variants.find(variant => variant.label === 'card')?.publicUrl ?? asset.publicUrl });
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : 'The picture was not uploaded. Try again.');
    } finally {
      if (mounted.current) setUploading(false);
    }
  }

  function removeBanner() {
    dropBanner(pendingBanner.current);
    pendingBanner.current = null;
    set({ banner_url: null });
  }

  async function save(publishing: boolean) {
    if (locked) return;
    const found = postProblems(draft, publishing, isOut ? post?.published_at : null);
    setProblems(found);
    const wrong = (['title', 'content', 'startsAt', 'endsAt'] as const).find(name => found[name]);
    if (wrong) {
      setPane('write');
      // The fields may only now be coming back on screen.
      requestAnimationFrame(() => fields.current?.querySelector<HTMLElement>(`[name="${wrong}"]`)?.focus());
      return;
    }
    setBusy(publishing ? 'publish' : 'draft');
    setError('');
    const values = postValues(draft, publishing, publishing && isOut);
    const { error: failure } = await (post
      ? supabase.from('announcements').update({ ...values, updated_at: new Date().toISOString() }).eq('id', post.id)
      : supabase.from('announcements').insert({ ...values, author_id: user?.id }));
    if (failure) {
      setBusy(null);
      setError(actionError(failure, 'The announcement was not saved. Check your connection and try again.'));
      return;
    }
    pendingBanner.current = null;
    if (first.banner_url && first.banner_url !== draft.banner_url) {
      void deleteManagedOptimizedImageByUrl(first.banner_url, 'banners').catch(() => undefined);
    }
    showToast(!publishing ? (state === 'draft' ? 'Draft saved' : 'Hidden from students and kept as a draft')
      : isOut ? 'Announcement saved' : draft.startsAt ? 'Announcement scheduled' : 'Announcement posted');
    onSaved();
  }

  async function remove() {
    if (!post) return;
    setBusy('delete');
    const { error: failure } = await supabase.from('announcements').delete().eq('id', post.id);
    if (failure) {
      setBusy(null);
      setAsking(null);
      setError(actionError(failure, 'The announcement was not deleted. Try again.'));
      return;
    }
    void deleteManagedOptimizedImageByUrl(first.banner_url, 'banners').catch(() => undefined);
    showToast('Announcement deleted');
    onSaved();
  }

  const now = new Date().toISOString();
  const shown: Announcement = {
    id: 'preview',
    title: draft.title.trim() || 'Your title',
    content: draft.content.trim() || 'Your message shows here as you write.',
    category: draft.category,
    status: 'published',
    pinned: draft.pinned,
    banner_url: draft.banner_url,
    author_id: null,
    published_at: isOut && post ? post.published_at : draft.startsAt ? new Date(draft.startsAt).toISOString() : now,
    expires_at: null,
    email_subscribers: draft.email_subscribers,
    created_at: now,
    updated_at: now,
    profiles: post ? post.profiles : { full_name: profile?.full_name ?? null },
  };

  return (
    <>
      <Dialog
        title={post ? 'Edit announcement' : 'New announcement'}
        size="xl"
        onClose={close}
        footer={<>
          {post && <Button variant="dangerQuiet" className="mr-auto" onClick={() => setAsking('delete')} disabled={locked}><Trash2 size={16} aria-hidden="true" />Delete</Button>}
          <Button onClick={() => void save(false)} loading={busy === 'draft'} disabled={locked}>{state === 'draft' ? 'Save draft' : 'Move to drafts'}</Button>
          <Button variant="primary" onClick={() => void save(true)} loading={busy === 'publish'} disabled={locked}>
            {isOut ? 'Save' : !draft.startsAt ? 'Post now' : state === 'scheduled' ? 'Save' : 'Schedule'}
          </Button>
        </>}
      >
        <div className="lg:hidden">
          <Tabs<'write' | 'preview'> label="Announcement" value={pane} onChange={setPane} tabs={[{ id: 'write', label: 'Write' }, { id: 'preview', label: 'Preview' }]} />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-8 lg:pt-0">
          <div ref={fields} className={`space-y-5 ${pane === 'write' ? '' : 'max-lg:hidden'}`}>
            <Field label="Title" hint={problems.title && <Problem>{problems.title}</Problem>}>
              {id => <input id={id} name="title" data-autofocus={!post || undefined} maxLength={200} value={draft.title} aria-invalid={Boolean(problems.title)} onChange={e => set({ title: e.target.value })} className={controlClass} />}
            </Field>
            <Field label="Message" hint={problems.content && <Problem>{problems.content}</Problem>}>
              {id => <textarea id={id} name="content" rows={7} maxLength={10000} value={draft.content} aria-invalid={Boolean(problems.content)} onChange={e => set({ content: e.target.value })} className={`${controlClass} py-2`} />}
            </Field>
            <Field label="Category" className="max-w-56">
              {id => (
                <select id={id} value={draft.category} onChange={e => set({ category: e.target.value as PostCategory })} className={`${controlClass} cursor-pointer`}>
                  {POST_CATEGORIES.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
                </select>
              )}
            </Field>

            <div>
              <p className="pb-1.5 text-sm font-semibold">Picture (optional)</p>
              <div className="flex flex-wrap items-center gap-4">
                {draft.banner_url && <img src={draft.banner_url} alt="" width={192} height={80} className="aspect-[12/5] w-48 rounded-lg border border-line object-cover" />}
                <div className="flex flex-wrap gap-2">
                  <label className={`inline-flex min-h-11 items-center gap-2 rounded-lg border border-forest/25 bg-card px-4 text-sm font-semibold has-focus-visible:outline-2 has-focus-visible:outline-forest md:min-h-10 ${uploading ? 'opacity-60' : 'cursor-pointer hover:border-forest/50 hover:bg-admin-bg'}`}>
                    <ImagePlus size={16} aria-hidden="true" />
                    <span aria-live="polite">{uploading ? 'Uploading…' : draft.banner_url ? 'Change picture' : 'Choose a picture'}</span>
                    <input type="file" accept="image/*" disabled={locked} onChange={chooseBanner} className="sr-only" />
                  </label>
                  {draft.banner_url && <Button variant="ghost" onClick={removeBanner} disabled={locked}>Remove</Button>}
                </div>
              </div>
            </div>

            {isOut && post?.published_at ? (
              <p className="text-sm text-ink-soft">{state === 'ended' ? 'It was posted on' : 'Posted on'} {fullTime(post.published_at)}. Editing keeps this date.</p>
            ) : (
              <div className="space-y-3">
                <Choices
                  legend="When should it appear?"
                  value={draft.startsAt ? 'later' : 'now'}
                  onChange={when => set({ startsAt: when === 'later' ? fullHourIn(1) : '' })}
                  choices={[{ id: 'now', label: 'When I post it' }, { id: 'later', label: 'At a later time' }]}
                />
                {draft.startsAt && (
                  <Field label="Appears on" className="max-w-64" hint={problems.startsAt && <Problem>{problems.startsAt}</Problem>}>
                    {id => <input id={id} name="startsAt" type="datetime-local" value={draft.startsAt} aria-invalid={Boolean(problems.startsAt)} onChange={e => e.target.value && set({ startsAt: e.target.value })} className={controlClass} />}
                  </Field>
                )}
              </div>
            )}

            <div className="space-y-1">
              <Check checked={Boolean(draft.endsAt)} onChange={on => set({ endsAt: on ? fullHourIn(24 * 7) : '' })} label="Take it down automatically">
                For a deadline or an event that will have passed.
              </Check>
              {draft.endsAt && (
                <Field label="Comes down on" className="max-w-72 pb-2 pl-6.5" hint={problems.endsAt && <Problem>{problems.endsAt}</Problem>}>
                  {id => <input id={id} name="endsAt" type="datetime-local" value={draft.endsAt} aria-invalid={Boolean(problems.endsAt)} onChange={e => e.target.value && set({ endsAt: e.target.value })} className={controlClass} />}
                </Field>
              )}
              <Check checked={draft.pinned} onChange={pinned => set({ pinned })} label="Pin it to the top">
                The three newest pinned posts also show on the home page.
              </Check>
              {!isOut && (
                <Check checked={draft.email_subscribers} onChange={email_subscribers => set({ email_subscribers })} label="Email all subscribers">
                  Everyone who asked for announcement emails gets it once, when it appears.
                </Check>
              )}
            </div>
            {error && <p role="alert" className="rounded-lg bg-admin-danger/8 px-3 py-2.5 text-sm text-admin-danger">{error}</p>}
          </div>

          <section aria-label="Preview" className={`space-y-4 lg:sticky lg:top-0 lg:self-start ${pane === 'preview' ? '' : 'max-lg:hidden'}`}>
            <div>
              <h3 className="pb-2 text-sm font-semibold">On the Bulletin Board</h3>
              <div inert className="public-preview rounded-xl bg-paper p-4"><NoticeCard announcement={shown} onOpen={() => undefined} /></div>
            </div>
            <div>
              <h3 className="pb-2 text-sm font-semibold">When a student opens it</h3>
              <div inert className="public-preview overflow-hidden rounded-xl border border-line bg-card"><AnnouncementStory announcement={shown} /></div>
            </div>
          </section>
        </div>
      </Dialog>

      {asking === 'discard' && (
        <ConfirmDialog title="Close without saving?" confirmLabel="Discard changes" danger onConfirm={onClose} onClose={() => setAsking(null)}>
          What you changed in this announcement will be lost.
        </ConfirmDialog>
      )}
      {asking === 'delete' && post && (
        <ConfirmDialog title="Delete this announcement?" confirmLabel="Delete" danger busy={busy === 'delete'} onConfirm={() => void remove()} onClose={() => setAsking(null)}>
          “{post.title}” is removed for good. {state !== 'draft' && 'To hide it but keep it, choose Move to drafts instead.'}
        </ConfirmDialog>
      )}
    </>
  );
}

function Problem({ children }: { children: ReactNode }) {
  return <span role="alert" className="text-admin-danger">{children}</span>;
}

function Check({ checked, onChange, label, children }: { checked: boolean; onChange: (checked: boolean) => void; label: string; children: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-2.5 py-1.5 text-sm">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-forest" />
      <span><span className="font-semibold">{label}</span><br /><span className="text-ink-soft">{children}</span></span>
    </label>
  );
}
