import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from 'react';
import { ArrowLeft, CheckCircle2, MessageSquare, SearchX, Send } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRolePreview } from '../../context/RolePreviewContext';
import { useRealtimeAvailability } from '../../hooks/useRealtimeAvailability';
import { CHAT_MESSAGE_FIELDS, mergeChatMessages, registerRealtimeChannel, toChatMessage, toChatMessages } from '../../lib/chatLifecycle';
import { checkIsProfane } from '../../lib/profanity';
import { supabase } from '../../lib/supabase';
import type { Message } from '../../types/database';
import { useAdmin } from '../AdminContext';
import { refreshAdminActivity } from '../adminActivity';
import Pagination from '../components/Pagination';
import { canAccessAdminSection } from '../roleAccess';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import { EmptyNote, LoadError, SkeletonRows } from '../ui/Feedback';
import { controlClass, SearchField } from '../ui/Field';
import { actionError, classLabel, fullTime, shortTime } from '../ui/format';
import Tabs from '../ui/Tabs';

const CONVERSATIONS_PER_PAGE = 50;
const MESSAGES_PER_PAGE = 50;
const MAX_REPLY = 1000;
const REPLY_COOLDOWN = 1500;
/** Messages this close together read as one block. */
const SAME_BLOCK = 10 * 60_000;

interface ConversationRow {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url?: string | null;
  student_number: string | null;
  program: string | null;
  year_level?: number | null;
  section: string | null;
  last_message_at?: string;
  unread_count?: number;
  preview?: string;
  preview_sender?: 'student' | 'admin';
}

interface ConversationList { rows: ConversationRow[]; total: number; unread: number }

interface AccountConcern {
  id: string;
  profile_id: string;
  subject: string;
  message: string;
  status: 'new' | 'in_progress' | 'resolved';
  created_at: string;
  full_name: string | null;
  email: string | null;
  student_number: string | null;
  program: string | null;
  section: string | null;
}

type View = 'messages' | 'help';
type IncomingRef = RefObject<((message: Message) => void) | null>;

export default function MessagesInbox() {
  const { effectiveRole } = useRolePreview();
  const { activity } = useAdmin();
  const [view, setView] = useState<View>('messages');
  const [selected, setSelected] = useState<ConversationRow | null>(null);

  if (!canAccessAdminSection(effectiveRole, 'messages')) {
    return <EmptyNote icon={MessageSquare} title="Your role does not include the inbox" />;
  }

  return (
    <div className="flex h-[calc(100dvh-6rem)] min-h-96 flex-col gap-3 lg:h-[calc(100dvh-7rem)]">
      {/* On a phone an open conversation takes the whole screen. */}
      <div className={selected && view === 'messages' ? 'hidden lg:block' : ''}>
        <Tabs<View>
          label="Inbox"
          value={view}
          onChange={setView}
          tabs={[
            { id: 'messages', label: 'Messages', count: activity?.data?.messages, attention: true },
            { id: 'help', label: 'Account help', count: activity?.data?.account_help, attention: true },
          ]}
        />
      </div>
      {view === 'messages'
        ? <Messages selected={selected} onSelect={setSelected} />
        : <AccountHelp onChat={conversation => { setSelected(conversation); setView('messages'); }} />}
    </div>
  );
}

/** Marks student messages as read, and never while a role preview is on. */
function useMarkRead() {
  const { isRolePreviewing } = useRolePreview();
  const isRolePreviewingRef = useRef(isRolePreviewing);
  const pendingReadRequestsRef = useRef(new Set<AbortController>());
  isRolePreviewingRef.current = isRolePreviewing;

  useEffect(() => {
    if (!isRolePreviewing) return;
    pendingReadRequestsRef.current.forEach(controller => controller.abort());
    pendingReadRequestsRef.current.clear();
  }, [isRolePreviewing]);

  return useCallback(async (messages: Message[], onRead: () => void) => {
    const unreadStudentMsgIds = messages
      .filter(message => message.sender_role === 'student' && !message.read_by_admin)
      .map(message => message.id);
    if (!isRolePreviewingRef.current && unreadStudentMsgIds.length > 0) {
      const controller = new AbortController();
      pendingReadRequestsRef.current.add(controller);
      const { error } = await supabase
        .rpc('mark_messages_read_by_admin', { p_message_ids: unreadStudentMsgIds })
        .abortSignal(controller.signal);
      pendingReadRequestsRef.current.delete(controller);
      if (isRolePreviewingRef.current) return;
      if (error) {
        console.error('Error marking messages as read:', error.message);
        return;
      }
      refreshAdminActivity();
      onRead();
    }
  }, []);
}

function Messages({ selected, onSelect }: { selected: ConversationRow | null; onSelect: (row: ConversationRow | null) => void }) {
  const { isRolePreviewing } = useRolePreview();
  const { isRealtimeAvailable } = useRealtimeAvailability();
  const { activity } = useAdmin();
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [list, setList] = useState<ConversationList | null>(null);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);
  const incoming: IncomingRef = useRef(null);

  useEffect(() => {
    const next = searchText.trim();
    if (next === search) return;
    const timer = setTimeout(() => { setSearch(next); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search, searchText]);

  // Reading the list again never clears it, so the rows stay put until the new order arrives.
  const load = useCallback(async () => {
    const id = ++request.current;
    const { data, error } = await supabase.rpc('list_concern_conversations', {
      p_search: search || null,
      p_unread_only: unreadOnly,
      p_limit: CONVERSATIONS_PER_PAGE,
      p_offset: (page - 1) * CONVERSATIONS_PER_PAGE,
    });
    if (id !== request.current) return;
    setFailed(Boolean(error));
    if (!error) setList(data as ConversationList);
  }, [page, search, unreadOnly]);

  // First load, each filter change, and each return to this tab or to a working connection.
  useEffect(() => {
    if (isRealtimeAvailable) void load();
  }, [isRealtimeAvailable, load]);

  // The 30-second count is the safety net when a live update is missed.
  const unreadTotal = activity?.data?.messages;
  useEffect(() => {
    if (unreadTotal != null) void load();
  }, [load, unreadTotal]);

  useEffect(() => {
    if (!isRealtimeAvailable || isRolePreviewing) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channelId = `admin_inbox_messages_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const channel = supabase
      .channel(channelId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, payload => {
        const message = toChatMessage(payload.new);
        if (message) incoming.current?.(message);
        clearTimeout(timer);
        timer = setTimeout(() => void load(), 300);
      })
      .subscribe();
    const unregister = registerRealtimeChannel(channelId);
    return () => {
      clearTimeout(timer);
      unregister();
      void supabase.removeChannel(channel);
    };
  }, [isRealtimeAvailable, isRolePreviewing, load]);

  const selectedId = selected?.id;
  const onChanged = useCallback(() => void load(), [load]);

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] overflow-hidden rounded-xl border border-line bg-card lg:grid-cols-[22rem_minmax(0,1fr)]">
      <div className={`min-h-0 flex-col lg:flex lg:border-r lg:border-line ${selected ? 'hidden' : 'flex'}`}>
        <div className="shrink-0 space-y-2 border-b border-line p-3">
          <SearchField label="Search students" value={searchText} onChange={setSearchText} placeholder="Name, student number or email" />
          <div role="group" aria-label="Show" className="flex gap-1">
            {[false, true].map(value => (
              <button
                key={String(value)}
                type="button"
                aria-pressed={unreadOnly === value}
                onClick={() => { setUnreadOnly(value); setPage(1); }}
                className={`min-h-11 rounded-lg px-4 text-sm focus-visible:outline-2 focus-visible:outline-forest md:min-h-9 ${unreadOnly === value ? 'bg-forest font-semibold text-white' : 'font-medium text-ink-soft hover:bg-forest/8 hover:text-ink'}`}
              >
                {value ? 'Unread' : 'All'}
              </button>
            ))}
          </div>
        </div>

        <div className="admin-scrollbar min-h-0 flex-1 overflow-y-auto">
          {failed && <div className="p-3"><LoadError onRetry={load}>Messages could not be loaded.</LoadError></div>}
          {!list && !failed && <SkeletonRows rows={6} label="Loading messages" />}
          {list && list.rows.length === 0 && (
            search ? <EmptyNote icon={SearchX} title="No students match" />
              : unreadOnly ? <EmptyNote icon={CheckCircle2} title="All read">Every student has been answered or read.</EmptyNote>
                : <EmptyNote icon={MessageSquare} title="No messages yet">When a student writes to CCIS, it shows up here.</EmptyNote>
          )}
          {list && list.rows.length > 0 && (
            <ul className="divide-y divide-line">
              {list.rows.map(row => (
                <ConversationItem key={row.id} row={row} open={row.id === selectedId} onOpen={() => onSelect(row)} />
              ))}
            </ul>
          )}
          {list && <div className="pb-4"><Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(list.total / CONVERSATIONS_PER_PAGE))} onPageChange={setPage} /></div>}
        </div>
      </div>

      <div className={`min-h-0 min-w-0 flex-col bg-admin-bg lg:flex ${selected ? 'flex' : 'hidden'}`}>
        {selected
          ? <Thread key={selected.id} conversation={selected} incoming={incoming} onBack={() => onSelect(null)} onChanged={onChanged} />
          : <div className="m-auto"><EmptyNote icon={MessageSquare} title="Choose a conversation">The newest messages are always at the top.</EmptyNote></div>}
      </div>
    </div>
  );
}

function ConversationItem({ row, open, onOpen }: { row: ConversationRow; open: boolean; onOpen: () => void }) {
  // The open conversation is being read right now.
  const unread = open ? 0 : row.unread_count ?? 0;
  const name = row.full_name || row.email || 'Student';
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={open ? 'true' : undefined}
        className={`flex w-full items-start gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest ${open ? 'bg-mint' : unread ? 'bg-sun-soft/45 hover:bg-sun-soft' : 'hover:bg-admin-bg'}`}
      >
        <Avatar name={name} url={row.avatar_url} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className={`truncate text-sm ${unread ? 'font-extrabold text-ink' : 'font-medium text-ink'}`}>{name}</span>
            <time dateTime={row.last_message_at} className={`shrink-0 text-xs ${unread ? 'font-bold text-ink' : 'text-ink-soft'}`}>{shortTime(row.last_message_at)}</time>
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2">
            <span className={`truncate text-sm ${unread ? 'font-bold text-ink' : 'text-ink-soft'}`}>{row.preview_sender === 'admin' && 'CCIS: '}{row.preview}</span>
            {unread > 0 && (
              <span className="min-w-5.5 shrink-0 rounded-full bg-sun px-1.5 py-0.5 text-center text-xs font-bold text-ink tabular-nums">
                {unread > 99 ? '99+' : unread}<span className="sr-only"> unread</span>
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  );
}

interface ThreadProps {
  conversation: ConversationRow;
  incoming: IncomingRef;
  onBack: () => void;
  /** The conversation was read or answered, so its place in the list changed. */
  onChanged: () => void;
}

function Thread({ conversation, incoming, onBack, onChanged }: ThreadProps) {
  const { profile } = useAuth();
  const { showToast } = useAdmin();
  const { isRolePreviewing } = useRolePreview();
  const { isRealtimeAvailable } = useRealtimeAvailability();
  const markRead = useMarkRead();
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  // Where to leave the scroll after the next render: at the newest message, or where it was.
  const follow = useRef<'end' | number | null>('end');
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;
  const replyId = useId();
  const { id } = conversation;

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('messages')
      .select(CHAT_MESSAGE_FIELDS)
      .eq('conversation_id', id)
      .order('created_at', { ascending: false })
      .limit(MESSAGES_PER_PAGE);
    setFailed(Boolean(error));
    if (error) return;
    const rows = toChatMessages(data);
    setMessages(current => {
      if (current === null) {
        follow.current = 'end';
        setHasOlder(rows.length === MESSAGES_PER_PAGE);
      }
      return mergeChatMessages(current ?? [], rows);
    });
    void markRead(rows, () => onChangedRef.current());
  }, [id, markRead]);

  // Opening the conversation, and each return to this tab or to a working connection.
  useEffect(() => {
    if (isRealtimeAvailable) void load();
  }, [isRealtimeAvailable, load]);

  useEffect(() => {
    incoming.current = message => {
      if (message.conversation_id !== id) return;
      const box = scroller.current;
      if (box && box.scrollHeight - box.scrollTop - box.clientHeight < 160) follow.current = 'end';
      setMessages(current => mergeChatMessages(current ?? [], [message]));
      void markRead([message], () => onChangedRef.current());
    };
    return () => { incoming.current = null; };
  }, [id, incoming, markRead]);

  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box || follow.current === null) return;
    box.scrollTop = follow.current === 'end' ? box.scrollHeight : box.scrollHeight - follow.current;
    follow.current = null;
  }, [messages]);

  const loadOlder = async () => {
    const oldest = messages?.[0];
    if (!oldest) return;
    setLoadingOlder(true);
    const { data, error } = await supabase
      .from('messages')
      .select(CHAT_MESSAGE_FIELDS)
      .eq('conversation_id', id)
      .lt('created_at', oldest.created_at)
      .order('created_at', { ascending: false })
      .limit(MESSAGES_PER_PAGE);
    setLoadingOlder(false);
    if (error) {
      showToast('Older messages could not be loaded. Try again.', 'error');
      return;
    }
    const rows = toChatMessages(data);
    const box = scroller.current;
    follow.current = box ? box.scrollHeight - box.scrollTop : null;
    setHasOlder(rows.length === MESSAGES_PER_PAGE);
    setMessages(current => mergeChatMessages(current ?? [], rows));
    void markRead(rows, () => onChangedRef.current());
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const content = text.trim();
    if (isRolePreviewing || !profile || !content || sending) return;
    if (checkIsProfane(content)) {
      showToast('That reply contains language students should not receive. Please reword it.', 'error');
      return;
    }
    setSending(true);
    const { data, error } = await supabase
      .from('messages')
      .insert({ conversation_id: id, sender_id: profile.id, sender_role: 'admin', content })
      .select(CHAT_MESSAGE_FIELDS)
      .single();
    // A short pause between replies keeps a double press from sending twice.
    setTimeout(() => setSending(false), REPLY_COOLDOWN);
    const sent = toChatMessage(data);
    if (error || !sent) {
      showToast('Your reply was not sent. Try again.', 'error');
      return;
    }
    setText('');
    follow.current = 'end';
    setMessages(current => mergeChatMessages(current ?? [], [sent]));
    refreshAdminActivity();
    onChangedRef.current();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  };

  const name = conversation.full_name || conversation.email || 'Student';

  return (
    <>
      <div className="flex shrink-0 items-center gap-3 border-b border-line bg-card px-3 py-2.5 lg:px-5">
        <button type="button" onClick={onBack} aria-label="Back to all messages" className="-ml-1 grid size-11 shrink-0 place-items-center rounded-lg text-ink-soft hover:bg-forest/8 focus-visible:outline-2 focus-visible:outline-forest lg:hidden">
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        <Avatar name={name} url={conversation.avatar_url} />
        <div className="min-w-0">
          <h2 className="truncate text-base font-bold">{name}</h2>
          <p className="truncate text-sm text-ink-soft">{[classLabel(conversation), conversation.student_number, conversation.email].filter(Boolean).join('  ·  ')}</p>
        </div>
      </div>

      <div ref={scroller} tabIndex={0} role="log" aria-label={`Messages with ${name}`} className="admin-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest lg:px-5">
        {failed && <LoadError onRetry={load}>This conversation could not be loaded.</LoadError>}
        {!messages && !failed && <p role="status" className="py-10 text-center text-sm text-ink-soft">Loading messages…</p>}
        {hasOlder && <div className="pb-4 text-center"><Button size="sm" loading={loadingOlder} onClick={loadOlder}>Older messages</Button></div>}
        {messages?.length === 0 && <p className="py-10 text-center text-sm text-ink-soft">No messages yet. Write the first one below.</p>}
        {messages?.map((message, index) => {
          const before = messages[index - 1];
          const after = messages[index + 1];
          const staff = message.sender_role === 'admin';
          const gap = !before || Date.parse(message.created_at) - Date.parse(before.created_at) > SAME_BLOCK;
          const lastOfStaff = staff && !messages.slice(index + 1).some(later => later.sender_role === 'admin');
          return (
            <div key={message.id} className={gap || before.sender_role !== message.sender_role ? 'mt-3' : 'mt-1'}>
              {gap && <p className="py-2 text-center text-xs text-ink-soft">{fullTime(message.created_at)}</p>}
              <div className={`flex flex-col ${staff ? 'items-end' : 'items-start'}`}>
                <p className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere sm:max-w-[70%] ${staff ? 'rounded-br-md bg-forest text-white' : 'rounded-bl-md border border-line bg-card text-ink'}`}>{message.content}</p>
                {staff && (!after || after.sender_role !== 'admin' || after.sender_id !== message.sender_id) && (
                  <p className="mt-1 text-xs text-ink-soft">
                    {message.sender_id === profile?.id ? 'You' : 'Another staff member'}{lastOfStaff && (message.read_by_student ? ', seen' : ', sent')}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <form onSubmit={send} className="shrink-0 border-t border-line bg-card p-3 lg:px-5">
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <label htmlFor={replyId} className="sr-only">Reply to {name}</label>
            <textarea
              id={replyId}
              rows={1}
              maxLength={MAX_REPLY}
              value={text}
              onChange={event => setText(event.target.value)}
              onKeyDown={onKeyDown}
              placeholder={`Reply to ${name}`}
              className={`${controlClass} block field-sizing-content max-h-40 resize-none py-2.5 leading-normal`}
            />
          </div>
          <Button type="submit" variant="primary" disabled={sending || !text.trim()}>
            <Send size={16} aria-hidden="true" /> <span className="hidden sm:inline">Send</span><span className="sr-only sm:hidden">Send reply</span>
          </Button>
        </div>
        {text.length > MAX_REPLY - 100 && <p className="mt-1 text-xs text-ink-soft">{MAX_REPLY - text.length} characters left</p>}
      </form>
    </>
  );
}

/** Notes students sent from the verification screen, before they could use the chat. */
function AccountHelp({ onChat }: { onChat: (conversation: ConversationRow) => void }) {
  const { showToast, activity } = useAdmin();
  const [resolved, setResolved] = useState(false);
  const [loaded, setLoaded] = useState<{ resolved: boolean; rows: AccountConcern[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('list_account_concerns', { p_resolved: resolved, p_limit: 100, p_offset: 0 });
    setFailed(Boolean(error));
    if (!error) setLoaded({ resolved, rows: (data as { rows: AccountConcern[] }).rows });
  }, [resolved]);

  const waiting = activity?.data?.account_help;
  useEffect(() => { void load(); }, [load, waiting]);

  const rows = loaded?.resolved === resolved ? loaded.rows : null;

  const setStatus = async (concern: AccountConcern, status: AccountConcern['status']) => {
    setBusyId(concern.id);
    const { data, error } = await supabase
      .from('concerns')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', concern.id)
      .select('id');
    setBusyId(null);
    if (error || !data?.length) {
      showToast('That could not be saved. Try again.', 'error');
      return false;
    }
    refreshAdminActivity();
    return true;
  };

  const finish = async (concern: AccountConcern) => {
    if (!await setStatus(concern, resolved ? 'in_progress' : 'resolved')) return;
    setLoaded(current => current && { ...current, rows: current.rows.filter(row => row.id !== concern.id) });
    showToast(resolved ? 'Reopened' : 'Marked as done');
  };

  const chat = async (concern: AccountConcern) => {
    setBusyId(concern.id);
    const { data, error } = await supabase.rpc('start_concern_conversation', { p_profile_id: concern.profile_id });
    setBusyId(null);
    if (error) {
      showToast(actionError(error, 'The chat could not be opened. Try again.'), 'error');
      return;
    }
    if (concern.status === 'new') void setStatus(concern, 'in_progress');
    onChat({ id: data as string, full_name: concern.full_name, email: concern.email, student_number: concern.student_number, program: concern.program, section: concern.section });
  };

  return (
    <div className="admin-scrollbar min-h-0 flex-1 overflow-y-auto rounded-xl border border-line bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <p className="text-sm text-ink-soft">Students who had trouble getting verified.</p>
        <Button size="sm" onClick={() => setResolved(!resolved)}>{resolved ? 'Show waiting' : 'Show done'}</Button>
      </div>
      {failed && <div className="p-4"><LoadError onRetry={load}>Account help could not be loaded.</LoadError></div>}
      {!rows && !failed && <SkeletonRows rows={4} label="Loading account help" />}
      {rows?.length === 0 && <EmptyNote icon={CheckCircle2} title={resolved ? 'Nothing here yet' : 'No one needs help'} />}
      {rows && rows.length > 0 && (
        <ul className="divide-y divide-line">
          {rows.map(concern => (
            <li key={concern.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-4 py-4">
              <div className="min-w-0 flex-1 basis-80">
                <p className="flex flex-wrap items-baseline gap-x-3">
                  <strong className="text-base">{concern.full_name || concern.email || 'Student'}</strong>
                  <time dateTime={concern.created_at} className="text-sm text-ink-soft">{fullTime(concern.created_at)}</time>
                </p>
                <p className="text-sm text-ink-soft">{[classLabel(concern), concern.student_number, concern.email].filter(Boolean).join('  ·  ')}</p>
                <p className="mt-2 max-w-prose text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{concern.message}</p>
              </div>
              <div className="flex gap-2">
                <Button loading={busyId === concern.id} onClick={() => finish(concern)}>{resolved ? 'Reopen' : 'Mark as done'}</Button>
                {!resolved && <Button variant="primary" disabled={busyId === concern.id} onClick={() => chat(concern)}><MessageSquare size={16} aria-hidden="true" /> Reply in chat</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
