import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, CalendarDays, CheckCircle2, ChevronRight, MapPin } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRolePreview } from '../../context/RolePreviewContext';
import { supabase } from '../../lib/supabase';
import { useAdmin } from '../AdminContext';
import { auditSentence, type AuditSentence } from '../auditText';
import { canAccessAdminSection, type AdminSection } from '../roleAccess';
import Button from '../ui/Button';
import { LoadError, SkeletonRows } from '../ui/Feedback';
import { shortTime, waited } from '../ui/format';

interface DashboardEvent {
  id: string;
  title: string;
  event_date: string;
  event_time: string | null;
  location: string | null;
  registration_required: boolean;
  registration_cap: number | null;
  registered: number;
  attended: number;
}

interface DashboardData {
  today: string;
  events: DashboardEvent[];
  verification?: { pending: number; oldest_at: string | null; approved_total: number; approved_week: number };
  inbox?: { unread: number; account_help: number; recent: { id: string; last_message_at: string; full_name: string | null; preview: string }[] };
  content?: { drafts: number; recent: { id: string; title: string; status: string; pinned: boolean }[] };
  email?: { waiting: number; problems: number };
  audit?: (AuditSentence & { sequence: number; occurred_at: string })[];
}

interface Task { section: AdminSection; title: string; detail?: string; action: string }

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function greeting(): string {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Manila' }).format(new Date()));
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

function daysUntil(date: string, today: string): string {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;
}

function eventTime(time: string | null): string {
  if (!time) return '';
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
}

/** What needs this account's attention, most pressing first. */
function tasksFor(data: DashboardData, showcase: number, can: (section: AdminSection) => boolean): Task[] {
  const tasks: Task[] = [];
  const { verification, inbox, content } = data;
  const todaysEvent = data.events.find(event => event.event_date === data.today);
  if (todaysEvent && can('scanner')) {
    const checkedIn = todaysEvent.registration_required ? `${todaysEvent.attended} of ${todaysEvent.registered} checked in` : '';
    tasks.push({ section: 'scanner', title: `${todaysEvent.title} is today`, detail: [eventTime(todaysEvent.event_time), todaysEvent.location, checkedIn].filter(Boolean).join(', '), action: 'Open scanner' });
  }
  if (verification && verification.pending > 0 && can('verification')) {
    tasks.push({ section: 'verification', title: `${plural(verification.pending, 'student is', 'students are')} waiting for verification`, detail: verification.oldest_at ? `The longest has waited ${waited(verification.oldest_at)}` : undefined, action: 'Review' });
  }
  if (inbox && inbox.unread > 0 && can('messages')) {
    const latest = inbox.recent[0];
    tasks.push({ section: 'messages', title: `${plural(inbox.unread, 'student has', 'students have')} sent unread messages`, detail: latest ? `${latest.full_name || 'A student'}: ${latest.preview}` : undefined, action: 'Reply' });
  }
  if (inbox && inbox.account_help > 0 && can('messages')) {
    tasks.push({ section: 'messages', title: `${plural(inbox.account_help, 'student needs', 'students need')} help with their account`, detail: 'In the Account help tab of the inbox', action: 'Open' });
  }
  if (showcase > 0 && can('showcase')) {
    tasks.push({ section: 'showcase', title: `${plural(showcase, 'project is', 'projects are')} waiting for review`, action: 'Review' });
  }
  if (content && content.drafts > 0 && can('announcements')) {
    tasks.push({ section: 'announcements', title: plural(content.drafts, 'announcement is still a draft', 'announcements are still drafts'), action: 'Open drafts' });
  }
  return tasks;
}

export default function Dashboard() {
  const { profile } = useAuth();
  const { effectiveRole } = useRolePreview();
  const { activity, setActiveSection } = useAdmin();
  const [data, setData] = useState<DashboardData | null>(null);
  const [failed, setFailed] = useState(false);
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    const { data: result, error } = await supabase.rpc('get_admin_dashboard');
    if (id !== request.current) return;
    setFailed(Boolean(error));
    if (!error) setData(result as DashboardData);
  }, []);

  useEffect(() => { void load(); }, [load]);

  // The counts are already checked every 30 seconds; read the rest again only when one of them moves.
  const counts = activity?.data;
  const queueKey = counts ? [counts.verification, counts.messages, counts.account_help].join('/') : null;
  const lastQueueKey = useRef<string | null>(null);
  useEffect(() => {
    if (queueKey === null) return;
    if (lastQueueKey.current !== null && lastQueueKey.current !== queueKey) void load();
    lastQueueKey.current = queueKey;
  }, [load, queueKey]);

  const can = (section: AdminSection) => canAccessAdminSection(effectiveRole, section);
  const tasks = data ? tasksFor(data, counts?.showcase ?? 0, can) : [];
  const firstName = profile?.full_name?.trim().split(/\s+/)[0];

  return (
    <div className="space-y-5">
      <p className="text-base text-ink">{greeting()}{firstName ? `, ${firstName}` : ''}.</p>

      {failed && <LoadError onRetry={load}>The dashboard could not be loaded.</LoadError>}
      {!data && !failed && <Panel title="Needs you"><SkeletonRows rows={3} label="Loading the dashboard" /></Panel>}

      {data && (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <div className="space-y-5">
            <Panel title="Needs you">
              {tasks.length === 0 ? (
                <p className="flex items-center gap-3 px-5 py-6 text-sm text-ink-soft">
                  <CheckCircle2 size={22} aria-hidden="true" className="shrink-0 text-leaf" /> You are all caught up. New work shows up here and in the bell.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {tasks.map(task => (
                    <li key={`${task.section}-${task.title}`}>
                      <button
                        type="button"
                        onClick={() => setActiveSection(task.section)}
                        className="group flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-admin-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest"
                      >
                        <span aria-hidden="true" className="size-3 shrink-0 rounded-full bg-sun" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-base font-bold text-ink">{task.title}</span>
                          {task.detail && <span className="mt-0.5 block truncate text-sm text-ink-soft">{task.detail}</span>}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-forest group-hover:underline">
                          <span className="hidden sm:inline">{task.action}</span> <ArrowRight size={18} aria-hidden="true" />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <EventsPanel data={data} can={can} open={setActiveSection} />

            {data.audit && can('audit') && (
              <Panel title="Latest staff activity" action={<PanelLink onClick={() => setActiveSection('audit')}>All activity</PanelLink>}>
                {data.audit.length === 0 ? <p className="px-5 py-6 text-sm text-ink-soft">No activity recorded yet.</p> : (
                  <ul className="divide-y divide-line">
                    {data.audit.map(entry => (
                      <li key={entry.sequence} className="flex items-baseline justify-between gap-4 px-5 py-3 text-sm">
                        <span className="min-w-0">{auditSentence(entry)}</span>
                        <time dateTime={entry.occurred_at} className="shrink-0 text-ink-soft tabular-nums">{shortTime(entry.occurred_at)}</time>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            )}
          </div>

          <div className="space-y-5">
            {data.inbox && can('messages') && data.inbox.recent.length > 0 && (
              <Panel title="Unread messages" action={<PanelLink onClick={() => setActiveSection('messages')}>Inbox</PanelLink>}>
                <ul className="divide-y divide-line">
                  {data.inbox.recent.map(message => (
                    <li key={message.id} className="px-5 py-3">
                      <p className="flex items-baseline justify-between gap-3 text-sm">
                        <strong className="truncate">{message.full_name || 'Student'}</strong>
                        <time dateTime={message.last_message_at} className="shrink-0 text-ink-soft">{shortTime(message.last_message_at)}</time>
                      </p>
                      <p className="mt-0.5 truncate text-sm text-ink-soft">{message.preview}</p>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

            {data.content && can('announcements') && (
              <Panel title="Announcements" action={<PanelLink onClick={() => setActiveSection('announcements')}>Manage</PanelLink>}>
                {data.content.recent.length === 0 ? (
                  <div className="space-y-3 px-5 py-5 text-sm text-ink-soft">
                    <p>No announcements yet.</p>
                    <Button onClick={() => setActiveSection('announcements')}>Write the first one</Button>
                  </div>
                ) : (
                  <ul className="divide-y divide-line">
                    {data.content.recent.map(post => (
                      <li key={post.id} className="flex items-baseline justify-between gap-3 px-5 py-3 text-sm">
                        <span className="min-w-0 truncate font-medium">{post.title}</span>
                        <span className="shrink-0 text-ink-soft">{post.status === 'draft' ? 'Draft' : post.pinned ? 'Pinned' : 'Published'}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            )}

            {effectiveRole === 'comm_photobooth' && (
              <Panel title="Photobooth gallery">
                <p className="px-5 py-5 text-sm leading-relaxed text-ink-soft">
                  You add and edit photos on the public Gallery page. Choose <strong className="text-ink">Public site</strong> in the menu, then Gallery.
                </p>
              </Panel>
            )}

            {((data.verification && can('verification')) || (data.email && can('settings'))) && (
              <Panel title="At a glance">
                <dl className="divide-y divide-line text-sm">
                  {data.email && can('settings') && counts?.active != null && <Fact term="On the site now" value={counts.active} />}
                  {data.verification && can('verification') && <>
                    <Fact term="Verified students" value={data.verification.approved_total} />
                    <Fact term="Verified in the last 7 days" value={data.verification.approved_week} />
                  </>}
                  {data.email && can('settings') && <Fact term="Emails waiting to send" value={data.email.waiting} />}
                  {data.email && can('settings') && data.email.problems > 0 && <Fact term="Emails that could not be sent (14 days)" value={data.email.problems} attention />}
                </dl>
              </Panel>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-card">
      <div className="flex min-h-12 items-center justify-between gap-4 border-b border-line pr-2 pl-5">
        <h2 className="text-base font-bold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function PanelLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-11 items-center gap-0.5 rounded-lg px-3 text-sm font-semibold text-forest hover:underline focus-visible:outline-2 focus-visible:outline-forest">
      {children} <ChevronRight size={16} aria-hidden="true" />
    </button>
  );
}

function Fact({ term, value, attention }: { term: string; value: number; attention?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-3">
      <dt className="text-ink-soft">{term}</dt>
      <dd className={`text-base font-bold tabular-nums ${attention ? 'rounded-full bg-sun px-2.5' : ''}`}>{value.toLocaleString()}</dd>
    </div>
  );
}

interface EventsPanelProps {
  data: DashboardData;
  can: (section: AdminSection) => boolean;
  open: (section: AdminSection) => void;
}

function EventsPanel({ data, can, open }: EventsPanelProps) {
  const link = can('calendar') ? <PanelLink onClick={() => open('calendar')}>Calendar</PanelLink>
    : can('registration') ? <PanelLink onClick={() => open('registration')}>Registration</PanelLink> : undefined;
  return (
    <Panel title="Coming up" action={link}>
      {data.events.length === 0 ? (
        <p className="flex items-center gap-3 px-5 py-6 text-sm text-ink-soft"><CalendarDays size={22} aria-hidden="true" className="shrink-0" /> No events are scheduled.</p>
      ) : (
        <ul className="divide-y divide-line">
          {data.events.map(event => {
            const date = new Date(`${event.event_date}T00:00:00`);
            const cap = event.registration_cap;
            return (
              <li key={event.id} className="flex gap-4 px-5 py-4">
                <div aria-hidden="true" className="grid size-14 shrink-0 content-center rounded-lg bg-mint text-center text-forest">
                  <span className="text-xs font-semibold">{date.toLocaleDateString('en-PH', { month: 'short' })}</span>
                  <span className="text-xl leading-none font-bold tabular-nums">{date.getDate()}</span>
                </div>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <strong className="text-base">{event.title}</strong>
                    <span className="text-ink-soft">{daysUntil(event.event_date, data.today)}</span>
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-ink-soft">
                    <span>{[date.toLocaleDateString('en-PH', { weekday: 'long' }), eventTime(event.event_time)].filter(Boolean).join(', ')}</span>
                    {event.location && <span className="inline-flex items-center gap-1"><MapPin size={14} aria-hidden="true" />{event.location}</span>}
                  </p>
                  {event.registration_required ? (
                    <div className="mt-2">
                      <p>
                        <span className="font-semibold tabular-nums">{event.registered}{cap !== null && ` of ${cap}`}</span> registered{cap !== null && event.registered >= cap && ' (full)'}
                        {event.attended > 0 && <span className="text-ink-soft">, {event.attended} checked in</span>}
                      </p>
                      {cap !== null && cap > 0 && (
                        <span aria-hidden="true" className="mt-1.5 block h-1.5 max-w-xs overflow-hidden rounded-full bg-forest/10">
                          <span className="block h-full rounded-full bg-leaf" style={{ width: `${Math.min(100, (event.registered / cap) * 100)}%` }} />
                        </span>
                      )}
                    </div>
                  ) : <p className="mt-1 text-ink-soft">Open to all, no registration</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
