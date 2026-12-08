import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock3, QrCode, Sparkles, Ticket, UserRound, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { SHOWCASE_ENABLED } from '../lib/features';
import { AttendancePass, ParticipantTickets } from '../components/account/AccountPasses';
import AccountProfile from '../components/account/AccountProfile';
import { IconDisc } from '../components/home/Decor';

const MyShowcasePosts = SHOWCASE_ENABLED ? lazy(() => import('../components/showcase/MyShowcasePosts')) : null;

type AccountSection = 'attendance-pass' | 'registrations' | 'profile' | 'projects';

interface AccountPageProps {
  onNavigate?: (tab: string) => void;
  initialSection?: 'attendance-pass' | 'registrations';
}

const sections = [
  { id: 'attendance-pass', label: 'Attendance Pass', icon: QrCode },
  { id: 'registrations', label: 'My Tickets', icon: Ticket },
  { id: 'profile', label: 'Profile', icon: UserRound },
  { id: 'projects', label: 'My Projects', icon: Sparkles },
] as const;

const visibleSections = MyShowcasePosts ? sections : sections.filter(section => section.id !== 'projects');

const identityStatus = {
  approved: { label: 'Verified', icon: CheckCircle2, classes: 'bg-mint text-forest' },
  pending: { label: 'Verification pending', icon: Clock3, classes: 'bg-amber-100 text-amber-900' },
  rejected: { label: 'Verification declined', icon: XCircle, classes: 'bg-rose-100 text-rose-900' },
};

export default function AccountPage({ onNavigate, initialSection = 'attendance-pass' }: AccountPageProps) {
  const { user, profile } = useAuth();
  const [activeSection, setActiveSection] = useState<AccountSection>(initialSection);
  // Keep a loaded pass or ticket history available when switching sections.
  const [visited, setVisited] = useState<ReadonlySet<AccountSection>>(() => new Set([initialSection]));
  const [avatarFailed, setAvatarFailed] = useState(false);
  const focusVerification = useRef(false);

  useEffect(() => {
    if (activeSection !== 'profile' || !focusVerification.current) return;
    focusVerification.current = false;
    document.getElementById('account-verification')?.focus();
  }, [activeSection]);

  function selectSection(section: AccountSection) {
    setVisited(current => current.has(section) ? current : new Set([...current, section]));
    setActiveSection(section);
  }

  if (!user || !profile || profile.id !== user.id) return null;

  const status = identityStatus[profile.status];
  const StatusIcon = status.icon;
  const name = profile.full_name?.trim() || 'Student';

  return (
    <section id="my-account" aria-labelledby="account-title" className="min-h-screen bg-paper px-4 pb-16 pt-7 text-ink sm:px-6 sm:pt-12 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="relative isolate flex items-center gap-3 overflow-hidden rounded-[1.5rem] border border-forest/25 bg-card px-3.5 py-3 shadow-soft sm:gap-5 sm:rounded-blob sm:px-6 sm:py-5">
          <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-full border border-forest/25 bg-sun text-lg font-bold text-forest sm:h-16 sm:w-16 sm:text-2xl">
            {profile.avatar_url && !avatarFailed ? (
              <img src={profile.avatar_url} alt="" width={64} height={64} referrerPolicy="no-referrer" onError={() => setAvatarFailed(true)} className="h-full w-full object-cover" />
            ) : (
              <span aria-hidden="true">{Array.from(name)[0].toLocaleUpperCase()}</span>
            )}
          </div>
          <div className="min-w-0">
            <h1 id="account-title" className="text-[1.7rem] font-bold leading-none sm:text-4xl">My Account</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <p className="min-w-0 break-words text-sm font-semibold text-ink-soft sm:text-base">{name}</p>
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.7rem] font-bold ${status.classes}`}>
                <StatusIcon size={12} aria-hidden="true" /> {status.label}
              </span>
            </div>
          </div>
          <span aria-hidden="true" className="ml-auto hidden -rotate-8 pr-2 sm:block">
            <IconDisc icon={Sparkles} tone="mint" size="lg" />
          </span>
        </header>

        <div role="group" aria-label="Account sections" className="my-3 flex flex-wrap gap-1.5 sm:my-5 sm:gap-2">
          {visibleSections.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={activeSection === id}
              aria-controls="account-panel"
              onClick={() => selectSection(id)}
              id={`tab-${id}`}
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-forest/25 px-2.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest sm:gap-2 sm:px-4 sm:text-sm ${
                activeSection === id ? 'bg-forest text-paper' : 'bg-card text-forest hover:bg-mint'
              }`}
            >
              <Icon size={14} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>

        <div id="account-panel" role="region" aria-labelledby={`tab-${activeSection}`}>
          {visited.has('attendance-pass') && (
            <div hidden={activeSection !== 'attendance-pass'}>
              <AttendancePass profile={profile} onVerification={() => {
                focusVerification.current = true;
                selectSection('profile');
              }} />
            </div>
          )}
          {visited.has('registrations') && (
            <div hidden={activeSection !== 'registrations'}>
              <ParticipantTickets profile={profile} onExploreEvents={onNavigate && (() => onNavigate('registration'))} />
            </div>
          )}
          {visited.has('profile') && (
            <div hidden={activeSection !== 'profile'}>
              <AccountProfile profile={profile} user={user} onNavigate={onNavigate} />
            </div>
          )}
          {MyShowcasePosts && activeSection === 'projects' && (
            <Suspense fallback={<p role="status" className="p-5 text-sm text-ink-soft">Loading your projects…</p>}>
              <MyShowcasePosts />
            </Suspense>
          )}
        </div>
      </div>
    </section>
  );
}
