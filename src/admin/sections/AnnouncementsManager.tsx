import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, Clock3, Megaphone, Newspaper, Pin, Plus, Trophy, type LucideIcon } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { Announcement } from '../../types/database';
import { useAdmin } from '../AdminContext';
import { POST_CATEGORIES, postState, type PostCategory, type PostState } from '../announcementData';
import AnnouncementEditor from '../components/AnnouncementEditor';
import Button from '../ui/Button';
import { EmptyNote, LoadError, SkeletonRows } from '../ui/Feedback';
import { SearchField, SelectField } from '../ui/Field';
import { actionError, shortTime } from '../ui/format';
import Tabs from '../ui/Tabs';
import Tag, { type TagTone } from '../ui/Tag';

const COLUMNS = 'id, title, content, category, status, pinned, banner_url, author_id, published_at, expires_at, email_subscribers, created_at, updated_at, profiles(full_name)';

const STATE: Record<PostState, { label: string; tone: TagTone }> = {
  live: { label: 'Live', tone: 'good' },
  scheduled: { label: 'Scheduled', tone: 'strong' },
  draft: { label: 'Draft', tone: 'neutral' },
  ended: { label: 'Taken down', tone: 'neutral' },
};

const ICONS: Record<PostCategory, LucideIcon> = { general: Newspaper, event: CalendarDays, deadline: Clock3, result: Trophy };
const categoryLabel = (id: PostCategory) => POST_CATEGORIES.find(category => category.id === id)?.label ?? 'General';

/** When the post appeared or will, in a few words. */
function dateLine(post: Announcement, state: PostState): string {
  if (state === 'draft') return `edited ${shortTime(post.updated_at)}`;
  if (state === 'scheduled') return `appears ${shortTime(post.published_at)}`;
  if (state === 'ended') return `came down ${shortTime(post.expires_at)}`;
  return `posted ${shortTime(post.published_at)}${post.expires_at ? `, comes down ${shortTime(post.expires_at)}` : ''}`;
}

export default function AnnouncementsManager() {
  const { showToast } = useAdmin();
  const [posts, setPosts] = useState<Announcement[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<PostState | 'all'>('all');
  const [category, setCategory] = useState<PostCategory | ''>('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Announcement | 'new' | null>(null);
  const [pinning, setPinning] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase.from('announcements').select(COLUMNS).order('created_at', { ascending: false }).limit(500).returns<Announcement[]>();
    if (error) setFailed(true);
    else setPosts(data ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const words = search.trim().toLowerCase();
  const matching = (posts ?? [])
    .filter(post => (!category || post.category === category) && (!pinnedOnly || post.pinned) && `${post.title} ${post.content}`.toLowerCase().includes(words))
    .map(post => ({ post, state: postState(post) }));
  const shown = matching.filter(row => view === 'all' || row.state === view);
  const count = (state: PostState) => posts && matching.filter(row => row.state === state).length;
  const filtering = Boolean(words || category || pinnedOnly || view !== 'all');

  async function togglePin(post: Announcement) {
    setPinning(post.id);
    const { error } = await supabase.from('announcements').update({ pinned: !post.pinned }).eq('id', post.id);
    setPinning(null);
    if (error) {
      showToast(actionError(error, 'The pin was not changed. Try again.'), 'error');
      return;
    }
    setPosts(current => current?.map(item => (item.id === post.id ? { ...item, pinned: !post.pinned } : item)) ?? null);
    showToast(post.pinned ? 'Unpinned' : 'Pinned to the top');
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <SearchField label="Search announcements" placeholder="Search announcements" value={search} onChange={setSearch} className="min-w-40 flex-1 sm:max-w-72" />
        <SelectField label="Category" value={category} onChange={value => setCategory(value as PostCategory | '')} className="max-sm:order-last max-sm:min-w-44 max-sm:flex-1">
          <option value="">Every category</option>
          {POST_CATEGORIES.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </SelectField>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold max-sm:order-last md:min-h-10">
          <input type="checkbox" checked={pinnedOnly} onChange={event => setPinnedOnly(event.target.checked)} className="size-4 accent-forest" />
          Pinned only
        </label>
        <Button variant="primary" className="ml-auto" onClick={() => setEditing('new')}><Plus size={16} aria-hidden="true" /><span>New<span className="max-sm:sr-only"> announcement</span></span></Button>
      </div>

      <Tabs<PostState | 'all'>
        label="Announcements"
        value={view}
        onChange={setView}
        tabs={[
          { id: 'all', label: 'All', count: posts && matching.length },
          { id: 'live', label: 'Live', count: count('live') },
          { id: 'scheduled', label: 'Scheduled', count: count('scheduled') },
          { id: 'draft', label: 'Drafts', count: count('draft') },
          { id: 'ended', label: 'Taken down', count: count('ended') },
        ]}
      />

      {failed ? <LoadError onRetry={() => void load()}>The announcements could not load.</LoadError> : (
        <div className="overflow-hidden rounded-xl border border-line bg-card">
          {!posts ? <SkeletonRows label="Loading announcements" /> : shown.length === 0 ? (
            <EmptyNote icon={Megaphone} title={filtering ? 'No announcements match' : 'No announcements yet'}>
              {!filtering && 'Write one and it appears on the Bulletin Board.'}
            </EmptyNote>
          ) : (
            <ul className="divide-y divide-line">
              {shown.map(({ post, state }) => (
                <li key={post.id} className="flex items-center gap-1 pr-2 hover:bg-admin-bg sm:pr-3">
                  <button type="button" onClick={() => setEditing(post)} className="flex min-w-0 flex-1 items-center gap-4 rounded-lg py-3 pl-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest">
                    <Thumbnail key={post.banner_url} post={post} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-bold break-words">{post.title}</span>
                        <Tag tone={STATE[state].tone}>{STATE[state].label}</Tag>
                      </span>
                      <span className="block truncate pt-0.5 text-sm text-ink-soft">{post.content}</span>
                      <span className="block pt-1 text-sm text-ink-soft">{categoryLabel(post.category)}, {dateLine(post, state)}{post.profiles?.full_name && <span className="max-sm:hidden">, by {post.profiles.full_name}</span>}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void togglePin(post)}
                    disabled={pinning !== null}
                    aria-pressed={post.pinned}
                    aria-label={`Pin ${post.title}`}
                    title={post.pinned ? 'Unpin' : 'Pin to the top'}
                    className={`grid size-11 shrink-0 place-items-center rounded-lg focus-visible:outline-2 focus-visible:outline-forest disabled:opacity-50 ${post.pinned ? 'bg-mint text-forest' : 'text-ink-soft hover:bg-forest/8 hover:text-ink'}`}
                  >
                    <Pin size={17} fill={post.pinned ? 'currentColor' : 'none'} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {editing && (
        <AnnouncementEditor
          post={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); void load(); }}
        />
      )}
    </div>
  );
}

function Thumbnail({ post }: { post: Announcement }) {
  const [broken, setBroken] = useState(false);
  const Icon = ICONS[post.category] ?? Newspaper;
  if (post.banner_url && !broken) {
    return <img src={post.banner_url} alt="" width={96} height={64} loading="lazy" decoding="async" onError={() => setBroken(true)} className="h-12 w-16 shrink-0 rounded-lg border border-line object-cover sm:h-16 sm:w-24" />;
  }
  return <span aria-hidden="true" className="grid h-12 w-16 shrink-0 place-items-center rounded-lg bg-mint text-forest sm:h-16 sm:w-24"><Icon size={20} /></span>;
}
