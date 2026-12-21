import { registrationPass } from '../../lib/attendancePass';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, Download, MapPin, Printer, QrCode, RefreshCw, Ticket, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { GOOGLE_WALLET_ENABLED } from '../../lib/features';
import { syncGoogleWalletPass } from '../../lib/googleWallet';
import { supabase } from '../../lib/supabase';
import type { EventRegistration, Profile } from '../../types/database';
import PublicDialog from '../common/PublicDialog';
import { Skeleton } from '../common/Skeleton';
import { IconDisc, PillButton } from '../home/Decor';
import { HOME_MEDIA } from '../home/media';
import GoogleWalletButton from './GoogleWalletButton';

const QRCodeCanvas = lazy(() => import('qrcode.react').then(({ QRCodeCanvas }) => ({ default: QRCodeCanvas })));
const dayFormat = new Intl.DateTimeFormat('en-PH', { day: 'numeric', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('en-PH', { month: 'short', timeZone: 'UTC' });
const dateFormat = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'UTC' });

const cardClass = 'rounded-blob border border-forest/25 bg-card shadow-soft';
const actionClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-forest/25 px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:opacity-60';

type IssuedPass = Awaited<ReturnType<ReturnType<typeof useAuth>['issueAttendancePass']>>;
type TicketRow = Pick<EventRegistration, 'id' | 'event_id' | 'profile_id' | 'status' | 'registered_at' | 'attended_at' | 'attendance_origin' | 'events'>;
type QueriedTicket = Omit<TicketRow, 'events'> & { events: NonNullable<TicketRow['events']>[] | TicketRow['events'] };
type TicketHistory = { status: 'loading' } | { status: 'error' } | { status: 'ready'; tickets: TicketRow[] };

const ticketStatuses = {
  confirmed: { label: 'Confirmed', color: 'bg-mint text-forest' },
  pending: { label: 'Pending', color: 'bg-amber-100 text-amber-900' },
  cancelled: { label: 'Cancelled', color: 'bg-rose-100 text-rose-900' },
  attended: { label: 'Attended', color: 'bg-mint text-forest' },
} satisfies Record<TicketRow['status'], { label: string; color: string }>;

function TicketStatus({ status }: { status: TicketRow['status'] }) {
  const { label, color } = ticketStatuses[status];
  return <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-bold ${color}`}>{label}</span>;
}

function QRBlock({ value, size, onReady, label }: {
  value: string;
  size: number;
  onReady: (canvas: HTMLCanvasElement | null) => void;
  label: string;
}) {
  return (
    <div className="w-fit max-w-full rounded-2xl border border-forest/25 bg-white p-2" role="img" aria-label={label}>
      <Suspense fallback={<Skeleton className="rounded-lg bg-forest/10" style={{ width: size, height: size }} />}>
        <QRCodeCanvas value={value} size={size} bgColor="#ffffff" fgColor="#123524" level="M" marginSize={4} ref={onReady} className="block h-auto max-w-full" />
      </Suspense>
    </div>
  );
}

function printPass(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  target.setAttribute('data-account-print-source', '');
  const clear = () => target.removeAttribute('data-account-print-source');
  window.addEventListener('afterprint', clear, { once: true });
  window.print();
}

function PassActions({ targetId, filename, ready, busy, onReplace }: {
  targetId: string;
  filename: string;
  ready: boolean;
  busy?: boolean;
  onReplace?: () => void;
}) {
  const [exportStatus, setExportStatus] = useState<'idle' | 'saving' | 'error'>('idle');

  async function savePng() {
    const target = document.getElementById(targetId);
    const qr = target?.querySelector('canvas');
    if (!target || !qr || !ready || exportStatus === 'saving') return;
    setExportStatus('saving');

    try {
      const qrImage = qr.toDataURL('image/png');
      const { default: html2canvas } = await import('html2canvas-pro');
      const canvas = await html2canvas(target, {
        scale: 3,
        useCORS: true,
        backgroundColor: '#FAF7EA',
        logging: false,
        onclone: (documentClone, elementClone) => {
          const clonedQr = elementClone.querySelector('canvas');
          if (!clonedQr) return;
          const image = documentClone.createElement('img');
          image.src = qrImage;
          image.style.width = `${qr.clientWidth}px`;
          image.style.height = `${qr.clientHeight}px`;
          image.style.display = 'block';
          clonedQr.replaceWith(image);
        },
      });
      const link = document.createElement('a');
      link.download = filename;
      link.href = canvas.toDataURL('image/png');
      link.click();
      setExportStatus('idle');
    } catch {
      setExportStatus('error');
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!ready || busy || exportStatus === 'saving'} onClick={() => void savePng()} className={`${actionClass} bg-sun text-forest hover:bg-sun-hover`}>
          <Download size={16} aria-hidden="true" /> {exportStatus === 'saving' ? 'Saving…' : 'Save PNG'}
        </button>
        <button type="button" disabled={!ready || busy} onClick={() => printPass(targetId)} className={`${actionClass} bg-card hover:bg-mint`}>
          <Printer size={16} aria-hidden="true" /> {onReplace ? 'Print pass' : 'Print ticket'}
        </button>
        {onReplace && (
          <button type="button" disabled={!ready || busy || exportStatus === 'saving'} onClick={onReplace} className={`${actionClass} bg-card hover:bg-paper`}>
            <RefreshCw size={15} className={busy ? 'motion-safe:animate-spin' : ''} aria-hidden="true" />
            {busy ? 'Replacing…' : 'Regenerate QR'}
          </button>
        )}
      </div>
      {exportStatus === 'error' && <p role="alert" className="text-sm text-rose-800">The PNG could not be saved. Try again or use Print.</p>}
    </div>
  );
}

export function AttendancePass({ profile, onVerification }: { profile: Profile; onVerification: () => void }) {
  const { issueAttendancePass } = useAuth();
  const [issued, setIssued] = useState<IssuedPass | null>(null);
  const [issueError, setIssueError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [qr, setQr] = useState<HTMLCanvasElement | null>(null);
  const [confirmReplacement, setConfirmReplacement] = useState(false);
  const [replacement, setReplacement] = useState<'idle' | 'pending' | 'success' | 'error'>('idle');
  const request = useRef<Promise<IssuedPass> | null>(null);

  const approved = profile.status === 'approved';
  const profileToken = profile.attendance_qr_code;
  const profileDate = profile.attendance_qr_generated_at;
  const useIssued = issued && (!profileToken || !profileDate || Date.parse(issued.attendance_qr_generated_at) >= Date.parse(profileDate));
  const passToken = useIssued ? issued.attendance_qr_code : profileToken;

  useEffect(() => {
    if (!approved || passToken) return;
    let cancelled = false;
    const pending = request.current ?? issueAttendancePass(false);
    request.current = pending;

    void pending.then(pass => {
      if (!cancelled) setIssued(pass);
    }).catch(() => {
      if (!cancelled) setIssueError(true);
    });

    return () => { cancelled = true; };
  }, [approved, passToken, issueAttendancePass, attempt]);

  async function regeneratePass() {
    if (replacement === 'pending' || !approved) return;
    setConfirmReplacement(false);
    setReplacement('pending');
    try {
      setIssued(await issueAttendancePass(true));
      setReplacement('success');
      // A pass already saved in Google Wallet gets the new QR instead of keeping the dead one.
      if (GOOGLE_WALLET_ENABLED) syncGoogleWalletPass();
    } catch {
      setReplacement('error');
    }
  }

  if (!approved) {
    const rejected = profile.status === 'rejected';
    return (
      <div className={`${cardClass} space-y-3 p-5 sm:p-7`}>
        <IconDisc icon={QrCode} tone="sun" size="lg" />
        <h2 className="text-2xl font-bold">{rejected ? 'Verification declined' : 'Your attendance pass is pending'}</h2>
        <p className="max-w-lg text-sm text-ink-soft">
          {rejected ? 'Review the reason in your profile to see what to do next.' : 'Your attendance QR will appear once the Student Council approves your profile.'}
        </p>
        <PillButton onClick={onVerification}>View verification details</PillButton>
      </div>
    );
  }

  if (!passToken) {
    return (
      <div className={`${cardClass} space-y-3 p-5 sm:p-7`}>
        <IconDisc icon={QrCode} tone="mint" />
        <div role={issueError ? 'alert' : 'status'}>
          <h2 className="text-2xl font-bold">{issueError ? 'Your pass could not load' : 'Preparing your attendance pass'}</h2>
          <p className="mt-2 text-sm text-ink-soft">{issueError ? 'Check your connection and try again.' : 'Your QR will appear here when it is ready.'}</p>
        </div>
        {issueError && (
          <PillButton onClick={() => {
            request.current = null;
            setIssueError(false);
            setAttempt(current => current + 1);
          }}>Try again</PillButton>
        )}
      </div>
    );
  }

  const attachment = (profile.student_number || profile.full_name || 'Student').replace(/\s+/g, '_');

  return (
    <div className="space-y-3.5">
      <article
        id="audience-attendance-pass-card"
        className="grid overflow-hidden rounded-[1.5rem] border border-forest/25 bg-forest text-paper shadow-lift sm:rounded-blob md:grid-cols-[minmax(0,1fr)_17rem]"
      >
        <div className="px-4 pb-3 pt-4 sm:px-7 sm:pt-6 md:col-start-1 md:row-start-1 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-2xl font-bold sm:text-4xl">Attendance Pass</h2>
            <span role="status" className="rounded-full bg-mint px-2.5 py-1 text-xs font-bold text-forest">
              {replacement === 'pending' ? 'Replacing QR' : qr ? 'Ready to scan' : 'Loading QR'}
            </span>
          </div>
          <p className="mt-1.5 text-sm text-paper/90 sm:mt-2 sm:text-base">Show this QR at check-in for general events.</p>
        </div>

        <div className="grid place-items-center bg-sun-soft px-4 py-3 text-ink md:col-start-2 md:row-span-2 md:row-start-1 md:border-l md:border-dashed md:border-forest/35 md:p-5">
          <QRBlock value={passToken} size={184} onReady={setQr} label="Universal Attendance QR" />
        </div>

        <div className="flex min-w-0 items-center gap-3 px-4 py-3 sm:px-7 sm:py-5 md:col-start-1 md:row-start-2 lg:px-8">
          <img src={HOME_MEDIA.sealCcis} width={36} height={36} alt="" className="h-9 w-9 shrink-0 rounded-full bg-card object-contain" />
          <div className="min-w-0">
            <p className="break-words text-sm font-bold sm:text-lg">{profile.full_name || 'Student'}</p>
            <p className="mt-0.5 break-words text-xs text-paper/85 sm:text-sm">
              {[profile.student_number, profile.program, profile.section].filter(Boolean).join(' · ') || 'CCIS'}
            </p>
          </div>
        </div>
      </article>

      {replacement === 'success' && <p role="status" className="text-sm text-forest">Your new QR is ready. Save a new copy if you use a printed pass.{GOOGLE_WALLET_ENABLED && ' A pass in Google Wallet updates on its own.'}</p>}
      {replacement === 'error' && <p role="alert" className="text-sm text-rose-800">The QR could not be replaced. Try again.</p>}
      <PassActions
        targetId="audience-attendance-pass-card"
        filename={`CCIS_Attendance_Pass_${attachment}.png`}
        ready={Boolean(qr)}
        busy={replacement === 'pending'}
        onReplace={() => setConfirmReplacement(true)}
      />
      <GoogleWalletButton />

      {confirmReplacement && (
        <PublicDialog titleId="replace-pass-title" onClose={() => setConfirmReplacement(false)} className="max-w-md">
          <div className="space-y-4 p-5 sm:p-6">
            <IconDisc icon={RefreshCw} tone="sun" />
            <h2 id="replace-pass-title" className="text-2xl font-bold">Replace your attendance QR?</h2>
            <p className="text-sm text-ink-soft">Your current QR and any copies you saved or printed will stop working. Save or print the new QR after replacing it.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" data-dialog-close onClick={() => setConfirmReplacement(false)} className={`${actionClass} hover:bg-paper`}>Keep current QR</button>
              <button type="button" onClick={() => void regeneratePass()} className={`${actionClass} bg-sun text-forest hover:bg-sun-hover`}>Replace QR</button>
            </div>
          </div>
        </PublicDialog>
      )}
    </div>
  );
}

async function loadTicketHistory(profileId: string): Promise<TicketRow[]> {
  const { data, error } = await supabase
    .from('event_registrations')
    .select('id, event_id, profile_id, status, registered_at, attended_at, attendance_origin, events(title, event_date, location)')
    .eq('profile_id', profileId)
    .order('registered_at', { ascending: false })
    .limit(20)
    .returns<QueriedTicket[]>();
  if (error) throw error;
  return (data ?? []).map(row => ({
    ...row,
    events: Array.isArray(row.events) ? row.events[0] ?? null : row.events,
  }));
}

export function ParticipantTickets({ profile, onExploreEvents }: { profile: Profile; onExploreEvents?: () => void }) {
  const [history, setHistory] = useState<TicketHistory>({ status: 'loading' });
  const [requestVersion, setRequestVersion] = useState(0);
  const [activeTicket, setActiveTicket] = useState<TicketRow | null>(null);
  const request = useRef<Promise<TicketRow[]> | null>(null);
  const profileId = profile.id;

  useEffect(() => {
    let cancelled = false;
    const pending = request.current ?? loadTicketHistory(profileId);
    request.current = pending;
    void pending.then(tickets => {
      if (!cancelled) setHistory({ status: 'ready', tickets });
    }).catch(() => {
      if (!cancelled) setHistory({ status: 'error' });
    });
    return () => { cancelled = true; };
  }, [profileId, requestVersion]);

  return (
    <section aria-labelledby="tickets-title" className="space-y-4">
      <div className="flex items-center gap-3">
        <IconDisc icon={Ticket} tone="sun" />
        <h2 id="tickets-title" className="text-3xl font-bold">My Tickets</h2>
      </div>
      {history.status === 'loading' ? (
        <div role="status" className="grid gap-3 sm:grid-cols-2">
          <span className="sr-only">Loading tickets</span>
          <Skeleton className="h-32 rounded-blob bg-forest/10" />
          <Skeleton className="h-32 rounded-blob bg-forest/10" />
        </div>
      ) : history.status === 'error' ? (
        <div className={`${cardClass} space-y-3 p-5 sm:p-7`}>
          <p role="alert" className="text-lg font-bold">Tickets could not load</p>
          <PillButton onClick={() => {
            request.current = null;
            setHistory({ status: 'loading' });
            setRequestVersion(current => current + 1);
          }}>Try again</PillButton>
        </div>
      ) : history.tickets.length === 0 ? (
        <div className={`${cardClass} space-y-3 p-5 sm:p-7`}>
          <p className="text-lg font-bold">No participant tickets yet</p>
          <p className="text-sm text-ink-soft">Tickets for competitions you register for will appear here.</p>
          {onExploreEvents && <PillButton onClick={onExploreEvents}>Explore Events</PillButton>}
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {history.tickets.map(ticket => (
            <li key={ticket.id}>
              <TicketListCard ticket={ticket} onOpen={() => setActiveTicket(ticket)} />
            </li>
          ))}
        </ul>
      )}

      {activeTicket && (
        <ParticipantTicketDialog profile={profile} ticket={activeTicket} onClose={() => setActiveTicket(null)} />
      )}
    </section>
  );
}

function TicketListCard({ ticket, onOpen }: { ticket: TicketRow; onOpen: () => void }) {
  const date = ticket.events?.event_date;
  const eventDate = date ? new Date(date) : null;
  const title = ticket.events?.title || 'CCIS Event';

  return (
    <article className="relative h-full overflow-hidden rounded-3xl border border-forest/25 bg-card shadow-soft focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-forest">
      <div className="flex items-center gap-3 p-4">
        {eventDate ? (
          <time dateTime={date} aria-label={dateFormat.format(eventDate)} className="grid min-h-14 w-14 shrink-0 place-content-center rounded-xl border border-forest/25 bg-sun-soft text-center text-forest">
            <span aria-hidden="true" className="font-display text-xl font-bold leading-none">{dayFormat.format(eventDate)}</span>
            <span aria-hidden="true" className="mt-0.5 text-xs font-bold">{monthFormat.format(eventDate)}</span>
          </time>
        ) : <IconDisc icon={CalendarDays} tone="sun" />}
        <div className="min-w-0 space-y-1.5">
          <h3 className="break-words text-lg font-bold leading-tight">{title}</h3>
          {ticket.events?.location && (
            <p className="flex items-start gap-1.5 break-words text-sm text-ink-soft">
              <MapPin size={15} aria-hidden="true" className="mt-0.5 shrink-0" /> {ticket.events.location}
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-dashed border-forest/35 px-4 py-1.5">
        <TicketStatus status={ticket.status} />
        <button type="button" onClick={onOpen} aria-label={`View ticket for ${title}`} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-forest outline-none after:absolute after:inset-0 hover:underline">
          View ticket <ArrowRight size={15} aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

function ParticipantTicketDialog({ profile, ticket, onClose }: { profile: Profile; ticket: TicketRow; onClose: () => void }) {
  const [qr, setQr] = useState<HTMLCanvasElement | null>(null);
  const target = `ticket-pass-${ticket.id}`;
  const title = ticket.events?.title || 'CCIS Event';
  const ticketFile = `ticket-${title.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${ticket.id.slice(0, 8)}.png`;

  return (
    <PublicDialog titleId="participant-ticket-title" onClose={onClose} className="max-w-2xl">
      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 id="participant-ticket-title" className="break-words text-xl font-bold">Participant ticket</h2>
          <button data-dialog-close type="button" onClick={onClose} aria-label="Close ticket" className={`${actionClass} min-w-11 shrink-0 px-0 hover:bg-paper`}>
            <X size={19} aria-hidden="true" />
          </button>
        </div>
        <article id={target} className="grid overflow-hidden rounded-3xl border border-forest/25 bg-forest text-paper sm:grid-cols-[minmax(0,1fr)_12rem]">
          <div className="min-w-0 space-y-3 p-4 sm:p-5">
            <TicketStatus status={ticket.status} />
            <h3 className="break-words text-xl font-bold sm:text-2xl">{title}</h3>
            {(ticket.events?.event_date || ticket.events?.location) && (
              <p className="break-words text-sm text-paper/90">
                {[ticket.events?.event_date && dateFormat.format(new Date(ticket.events.event_date)), ticket.events?.location].filter(Boolean).join(' · ')}
              </p>
            )}
            <div className="border-t border-paper/25 pt-3">
              <p className="break-words text-sm font-bold">{profile.full_name || 'Student'}</p>
              <p className="mt-1 break-words text-xs text-paper/85">
                {[profile.student_number, profile.program, profile.section].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>
          <div className="grid place-items-center border-t border-dashed border-forest/35 bg-sun-soft p-3 text-ink sm:border-l sm:border-t-0">
            <QRBlock value={registrationPass(ticket.id)} size={136} onReady={setQr} label="Participant ticket QR" />
          </div>
        </article>
        <PassActions targetId={target} filename={ticketFile} ready={Boolean(qr)} />
      </div>
    </PublicDialog>
  );
}
