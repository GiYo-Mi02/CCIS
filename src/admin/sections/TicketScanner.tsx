import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { AlertTriangle, Camera, CheckCircle2, ImageUp, ScanLine, Volume2, VolumeX, WifiOff, XCircle } from 'lucide-react';
import { Html5Qrcode, type CameraDevice } from 'html5-qrcode';
import { parseAttendancePass } from '../../lib/attendancePass';
import { manilaToday } from '../../lib/eventTime';
import { supabase } from '../../lib/supabase';
import { withSessionRefreshRetry } from '../../lib/supabaseRequest';
import EventPicker from '../components/events/EventPicker';
import { likelyEvent } from '../eventData';
import { NOT_A_PASS, scanFailure, scanResult, type CheckIn, type ScanResult } from '../scanResult';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import { EmptyNote, LoadError, SkeletonRows } from '../ui/Feedback';
import { Field, SelectField, controlClass } from '../ui/Field';
import { classLabel } from '../ui/format';
import { useEvents } from '../useEvents';

const READER = 'ccis-qr-reader';
const PHOTO_READER = 'ccis-qr-photo';
/** A code held in front of the camera counts once, until it has been gone this long. */
const SAME_CODE_MS = 3500;
/** The least time between two different codes. */
const NEXT_CODE_MS = 900;
const RECENT_SCANS = 20;

const LOOKS = {
  in: { icon: CheckCircle2, panel: 'border-forest bg-forest text-white', soft: 'text-white/90', dot: 'text-leaf' },
  already: { icon: AlertTriangle, panel: 'border-sun bg-sun text-ink', soft: 'text-ink', dot: 'text-ink' },
  no: { icon: XCircle, panel: 'border-admin-danger bg-admin-danger text-white', soft: 'text-white/95', dot: 'text-admin-danger' },
  failed: { icon: WifiOff, panel: 'border-admin-danger bg-card text-ink', soft: 'text-ink-soft', dot: 'text-ink-soft' },
} as const;

const TONES: Record<ScanResult['kind'], number[]> = { in: [523.25, 659.25], already: [329.63, 329.63], no: [196, 146.83], failed: [196] };
const BUZZ: Record<ScanResult['kind'], number[]> = { in: [80], already: [80, 60, 80], no: [250], failed: [250] };

interface Scan { key: number; time: Date; result: ScanResult }

export default function TicketScanner() {
  const { events, failed, retry } = useEvents();
  const [chosenId, setChosenId] = useState('');

  if (failed) return <LoadError onRetry={retry}>The events could not load.</LoadError>;
  if (!events) return <div className="rounded-xl border border-line bg-card"><SkeletonRows rows={3} label="Loading events" /></div>;
  const event = events.find(item => item.id === chosenId) ?? likelyEvent(events, manilaToday());
  if (!event) return <div className="rounded-xl border border-line bg-card"><EmptyNote icon={ScanLine} title="No events yet">Add an event first, then scan its students in here.</EmptyNote></div>;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <EventPicker events={events} value={event.id} onChange={setChosenId} className="max-w-xl" />
      <Scanner eventId={event.id} registrationRequired={event.registration_required} />
    </div>
  );
}

function Scanner({ eventId, registrationRequired }: { eventId: string; registrationRequired: boolean }) {
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [camera, setCamera] = useState<'off' | 'opening' | 'on'>('off');
  const [cameraError, setCameraError] = useState('');
  const [checking, setChecking] = useState(false);
  const [scans, setScans] = useState<Scan[]>([]);
  const [attended, setAttended] = useState<number | null>(null);
  const [sound, setSound] = useState(true);
  const [typed, setTyped] = useState('');

  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const checkCode = useRef<(value: string) => Promise<void>>(null);
  const processingRef = useRef(false);
  const lastCode = useRef({ text: '', seen: 0, done: 0 });
  const audio = useRef<AudioContext | null>(null);
  const currentEvent = useRef(eventId);
  const scanNumber = useRef(0);

  const latest = scans[0]?.result;

  // A result belongs to the event it was scanned for.
  useEffect(() => {
    currentEvent.current = eventId;
    lastCode.current = { text: '', seen: 0, done: 0 };
    setScans([]);
    setAttended(null);
    let cancelled = false;
    void supabase.rpc('list_event_registrants', { p_event_id: eventId, p_limit: 1 }).then(({ data }) => {
      const counts = (data as { counts?: { attended?: number } } | null)?.counts;
      if (!cancelled) setAttended(current => current ?? counts?.attended ?? null);
    });
    return () => { cancelled = true; };
  }, [eventId]);

  // Discover every available camera. Laptop webcams are normally user-facing,
  // so they must not be excluded in favour of phone-style rear cameras.
  const refreshCameras = useCallback(async () => {
    try {
      const devices = await Html5Qrcode.getCameras();
      setCameras(devices);
      const rear = devices.find(device => /back|environment|rear/i.test(device.label));
      // Keep an existing choice; otherwise a rear camera, or the first one there is.
      setSelectedCameraId(current => (devices.some(device => device.id === current) ? current : (rear ?? devices[0])?.id ?? ''));
      return devices;
    } catch {
      setCameras([]);
      return [];
    }
  }, []);

  const stopScanning = useCallback(async () => {
    const scanner = html5QrCodeRef.current;
    html5QrCodeRef.current = null;
    if (scanner) {
      try {
        if (scanner.isScanning) await scanner.stop();
        scanner.clear();
      } catch {
        // The camera was already gone.
      }
    }
    setCamera('off');
  }, []);

  useEffect(() => {
    const mediaDevices = navigator.mediaDevices;
    const handleDeviceChange = () => { if (html5QrCodeRef.current) void refreshCameras(); };
    mediaDevices?.addEventListener?.('devicechange', handleDeviceChange);
    return () => {
      mediaDevices?.removeEventListener?.('devicechange', handleDeviceChange);
      void stopScanning();
      void audio.current?.close().catch(() => undefined);
      audio.current = null;
    };
  }, [refreshCameras, stopScanning]);

  async function startScanning(cameraId: string) {
    setCameraError('');
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('This browser cannot open the camera here. Use the https address of the site.');
      return;
    }
    await stopScanning();
    setCamera('opening');
    lastCode.current = { text: '', seen: 0, done: 0 };
    processingRef.current = false;

    const scanner = new Html5Qrcode(READER);
    html5QrCodeRef.current = scanner;
    const onCode = async (text: string) => {
      const now = Date.now();
      const last = lastCode.current;
      if (text === last.text && now - last.seen < SAME_CODE_MS) {
        last.seen = now;
        return;
      }
      if (processingRef.current || now - last.done < NEXT_CODE_MS) return;
      processingRef.current = true;
      lastCode.current = { text, seen: now, done: now };
      await checkCode.current?.(text);
      lastCode.current.seen = Date.now();
      lastCode.current.done = Date.now();
      processingRef.current = false;
    };
    const config = {
      fps: 15,
      qrbox: (width: number, height: number) => {
        const size = Math.floor(Math.min(width, height) * 0.8);
        return { width: size, height: size };
      },
    };

    // Asking for the list from this click lets the browser prompt for permission first.
    const devices = await refreshCameras();
    const wanted = devices.some(device => device.id === cameraId) ? cameraId : devices.find(device => /back|environment|rear/i.test(device.label))?.id ?? devices[0]?.id;
    // The chosen camera, else a rear one (phones), else one facing the user (laptops).
    const choices = [...(wanted ? [wanted] : []), { facingMode: "environment" }, { facingMode: "user" }];
    let problem: unknown = null;
    for (const choice of choices) {
      if (html5QrCodeRef.current !== scanner) return;
      try {
        await scanner.start(choice, config, onCode, () => undefined);
        problem = null;
        break;
      } catch (error) {
        problem = error;
      }
    }
    if (html5QrCodeRef.current !== scanner) {
      // The page was left, or the camera switched off, while it was opening.
      if (scanner.isScanning) await scanner.stop().catch(() => undefined);
      return;
    }
    if (problem) {
      await stopScanning();
      const reason = String(problem instanceof Error ? `${problem.name} ${problem.message}` : problem);
      setCameraError(/notallowed|permission|denied/i.test(reason)
        ? 'The camera is blocked. Allow it from the icon beside the web address, then try again.'
        : 'The camera did not open. Close other apps that may be using it, then try again.');
      return;
    }
    setCamera('on');
  }

  function announce(result: ScanResult) {
    navigator.vibrate?.(BUZZ[result.kind]);
    if (!sound) return;
    try {
      const context = audio.current ??= new AudioContext();
      void context.resume();
      TONES[result.kind].forEach((frequency, index) => {
        const start = context.currentTime + index * 0.12;
        const tone = context.createOscillator();
        const volume = context.createGain();
        tone.connect(volume).connect(context.destination);
        tone.frequency.value = frequency;
        volume.gain.setValueAtTime(0.1, start);
        volume.gain.exponentialRampToValueAtTime(0.01, start + 0.2);
        tone.start(start);
        tone.stop(start + 0.2);
      });
    } catch {
      // Sound is blocked in this browser.
    }
  }

  function show(result: ScanResult) {
    announce(result);
    const key = ++scanNumber.current;
    setScans(current => [{ key, time: new Date(), result }, ...current].slice(0, RECENT_SCANS));
  }

  async function checkIn(pass: { p_registration_id: string } | { p_attendance_token: string } | { p_student_number: string }) {
    const forEvent = eventId;
    setChecking(true);
    const { data, error } = await withSessionRefreshRetry<CheckIn>(() => supabase.rpc('check_in_pass', { p_event_id: forEvent, ...pass }));
    setChecking(false);
    if (currentEvent.current !== forEvent) return;
    if (error || !data) {
      lastCode.current.text = '';
      show(scanFailure(error?.message));
      return;
    }
    if (data.attended !== undefined) setAttended(data.attended);
    show(scanResult(data, registrationRequired));
  }

  async function checkScanned(value: string) {
    const pass = parseAttendancePass(value);
    if (!pass) show(NOT_A_PASS);
    else await checkIn(pass.kind === 'registration' ? { p_registration_id: pass.id } : { p_attendance_token: pass.token });
  }

  // The camera keeps the first function it was given; this points it at the current event.
  useLayoutEffect(() => {
    checkCode.current = checkScanned;
  });

  function submitTyped(event: FormEvent) {
    event.preventDefault();
    const value = typed.trim();
    if (!value || checking) return;
    setTyped('');
    void (parseAttendancePass(value) ? checkScanned(value) : checkIn({ p_student_number: value }));
  }

  async function readPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    let text: string;
    try {
      const reader = new Html5Qrcode(PHOTO_READER);
      text = await reader.scanFile(file, false);
      reader.clear();
    } catch {
      show({ kind: 'failed', title: 'Not checked', text: 'No QR code was found in that picture. Try a closer, sharper one.' });
      return;
    }
    await checkScanned(text);
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:grid-rows-[auto_1fr]">
      <section aria-label="Camera">
        <div className="relative h-[42dvh] min-h-64 overflow-hidden rounded-xl bg-forest-deep md:h-96">
          <div id={READER} className="size-full [&_video]:size-full! [&_video]:object-cover" />
          {camera !== 'on' && (
            <div className="absolute inset-0 grid place-items-center bg-forest-deep p-6 text-center text-white">
              <div className="space-y-4">
                {cameraError ? <p role="alert" className="max-w-xs text-sm leading-relaxed">{cameraError}</p> : <Camera size={36} aria-hidden="true" className="mx-auto text-white/70" />}
                <button type="button" onClick={() => void startScanning(selectedCameraId)} disabled={camera === 'opening'} className="min-h-12 rounded-lg bg-white px-6 text-base font-bold text-forest hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-70">
                  {camera === 'opening' ? 'Opening camera…' : cameraError ? 'Try again' : 'Start scanning'}
                </button>
              </div>
            </div>
          )}
        </div>
        <div id={PHOTO_READER} hidden />
      </section>

      <div className="space-y-3 md:row-span-2">
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-bold tabular-nums">{attended ?? '–'}</span>
          <span className="text-sm text-ink-soft">{attended === 1 ? 'student' : 'students'} in</span>
        </div>
        <div aria-live="assertive" aria-busy={checking}>
          {latest ? <ResultPanel key={scans[0].key} result={latest} dim={checking} /> : (
            <p className="rounded-xl border border-dashed border-forest/30 px-5 py-10 text-center text-sm text-ink-soft">{checking ? 'Checking…' : 'The result of each scan shows here.'}</p>
          )}
        </div>
        {scans.length > 1 && (
          <section aria-labelledby="recent-scans" className="rounded-xl border border-line bg-card">
            <h2 id="recent-scans" className="border-b border-line px-4 py-3 text-sm font-bold">Recent scans</h2>
            <ul className="max-h-80 divide-y divide-line overflow-y-auto">
              {scans.slice(1).map(scan => <ScanRow key={scan.key} scan={scan} />)}
            </ul>
          </section>
        )}
      </div>

      <section aria-label="Scanner options" className="rounded-xl border border-line bg-card p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          {camera === 'on' && <Button onClick={() => void stopScanning()}>Stop</Button>}
          {cameras.length > 1 && (
            <SelectField label="Camera" className="min-w-0 flex-1" value={selectedCameraId} onChange={id => { setSelectedCameraId(id); if (camera === 'on') void startScanning(id); }}>
              {cameras.map((device, index) => <option key={device.id} value={device.id}>{device.label || `Camera ${index + 1}`}</option>)}
            </SelectField>
          )}
          <Button variant="ghost" className="ml-auto" aria-pressed={sound} onClick={() => setSound(!sound)}>
            {sound ? <Volume2 size={17} aria-hidden="true" /> : <VolumeX size={17} aria-hidden="true" />}{sound ? 'Sound on' : 'Sound off'}
          </Button>
        </div>
        <details className="mt-3 border-t border-line pt-1">
          <summary className="min-h-11 w-fit cursor-pointer py-2.5 text-sm font-semibold">Can’t scan?</summary>
          <div className="space-y-4 pt-1 pb-2">
            <form onSubmit={submitTyped}>
              <Field label="Student number">
                {id => (
                  <div className="flex gap-2">
                    <input id={id} value={typed} maxLength={80} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={event => setTyped(event.target.value)} className={controlClass} />
                    <Button type="submit" loading={checking} disabled={!typed.trim()}>Check in</Button>
                  </div>
                )}
              </Field>
            </form>
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-forest/25 px-4 text-sm font-semibold hover:border-forest/50 hover:bg-admin-bg has-focus-visible:outline-2 has-focus-visible:outline-forest md:min-h-10">
              <ImageUp size={16} aria-hidden="true" />Read a QR from a picture
              <input type="file" accept="image/*" onChange={event => void readPhoto(event)} className="sr-only" />
            </label>
          </div>
        </details>
      </section>
    </div>
  );
}

function ResultPanel({ result, dim }: { result: ScanResult; dim: boolean }) {
  const look = LOOKS[result.kind];
  const Icon = look.icon;
  const { student } = result;
  return (
    <div className={`rounded-xl border-2 p-5 transition-[opacity,scale] duration-200 motion-reduce:transition-none starting:scale-95 starting:opacity-0 ${look.panel} ${dim ? 'opacity-60' : ''}`}>
      <p className="flex items-center gap-3 text-3xl font-bold"><Icon size={36} aria-hidden="true" className="shrink-0" />{result.title}</p>
      {student && (
        <div className="mt-4 flex items-center gap-3">
          <Avatar name={student.full_name} url={student.avatar_url} />
          <div className="min-w-0">
            <p className="text-lg leading-tight font-bold break-words">{student.full_name || 'Student'}</p>
            <p className={`text-sm ${look.soft}`}>{[student.student_number, classLabel(student)].filter(Boolean).join(', ')}</p>
          </div>
        </div>
      )}
      <p className={`mt-3 text-base ${look.soft}`}>{result.text}</p>
    </div>
  );
}

function ScanRow({ scan }: { scan: Scan }) {
  const look = LOOKS[scan.result.kind];
  const Icon = look.icon;
  return (
    <li className="flex items-center gap-3 px-4 py-2.5 text-sm">
      <Icon size={18} aria-hidden="true" className={`shrink-0 ${look.dot}`} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{scan.result.student?.full_name || scan.result.text}</span>
        <span className="block text-xs text-ink-soft">{scan.result.title}</span>
      </span>
      <time dateTime={scan.time.toISOString()} className="shrink-0 text-xs text-ink-soft tabular-nums">{scan.time.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })}</time>
    </li>
  );
}
