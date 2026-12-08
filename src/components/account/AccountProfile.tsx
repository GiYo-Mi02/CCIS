import { useState, type FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import { Lock, LogOut, Mail, Shield, UserRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';
import { ROLE_LABELS, type Profile } from '../../types/database';
import PublicDialog from '../common/PublicDialog';
import { IconDisc } from '../home/Decor';

interface AccountProfileProps {
  profile: Profile;
  user: User;
  onNavigate?: (tab: string) => void;
}

const programs = ['BSCS', 'BSIT', 'BSIS', 'DNA', 'DAD'];
const years = [1, 2, 3, 4];

const sectionRules: Record<string, { pattern: RegExp; message: string }> = {
  DAD: { pattern: /^[A-Z]-APPDEV$/, message: 'For DAD, use a section like A-APPDEV.' },
  DNA: { pattern: /^[A-Z]-NETAD$/, message: 'For DNA, use a section like A-NETAD.' },
  BSCS: { pattern: /^(ACSAD|BCSAD|CCSAD|DCSAD|DCSADA|ECSAD|FCSAD)$/, message: 'For BSCS, use ACSAD, BCSAD, CCSAD, DCSAD, DCSADA, ECSAD, or FCSAD.' },
  BSIT: { pattern: /^(AINS|BINS|CINS|DINS|EINS|FINS)$/, message: 'For BSIT, use AINS, BINS, CINS, DINS, EINS, or FINS.' },
  BSIS: { pattern: /^[A-Z0-9]+$/, message: 'For BSIS, use a section made of uppercase letters and numbers, such as ACSIS.' },
};

const standardSectionRule = { pattern: /^[A-Z0-9-]+$/, message: 'Use only uppercase letters, numbers, and hyphens in the section.' };
const panelClass = 'rounded-blob border border-forest/25 bg-card p-4 shadow-soft sm:p-6';
const inputClass = 'min-h-11 w-full rounded-xl border border-forest/30 bg-paper px-3 py-2 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest';
const buttonClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-forest/25 px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:opacity-60';

type RequestState = { kind: 'idle' | 'busy' } | { kind: 'success' | 'error'; message: string };
const idle: RequestState = { kind: 'idle' };

function Feedback({ state }: { state: RequestState }) {
  if (!('message' in state)) return null;
  return (
    <p role={state.kind === 'error' ? 'alert' : 'status'} className={`rounded-xl px-3 py-2 text-sm ${
      state.kind === 'error' ? 'bg-rose-50 text-rose-900' : 'bg-mint text-forest'
    }`}>
      {state.message}
    </p>
  );
}

function profileDraft(profile: Profile) {
  return {
    studentNumber: profile.student_number || '',
    year: profile.year_level || 1,
    program: profile.program || 'BSCS',
    contact: profile.contact_number || '',
  };
}

export default function AccountProfile({ profile, user, onNavigate }: AccountProfileProps) {
  const { isAdmin, signOut, updateProfile, refreshProfile, setEmailPreferences } = useAuth();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => profileDraft(profile));
  const [confirming, setConfirming] = useState(false);
  const [formError, setFormError] = useState('');
  const [save, setSave] = useState<RequestState>(idle);
  const [emailPreference, setEmailPreference] = useState<RequestState>(idle);
  const [emailVerification, setEmailVerification] = useState<RequestState>(idle);
  const [resubmission, setResubmission] = useState<RequestState>(idle);
  const [concern, setConcern] = useState<RequestState>(idle);
  const [concernMessage, setConcernMessage] = useState('');

  const editable = editing && !profile.profile_complete;
  const studentNumber = draft.studentNumber.trim().toUpperCase();
  const section = (profile.section || '').trim().toUpperCase().replace(/\s/g, '');

  function reviewProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');
    setSave(idle);
    if (!/^[KA]\d{8}$/.test(studentNumber)) {
      setFormError('Student ID must start with K or A and contain exactly eight digits after the letter.');
      return;
    }
    if (!section) {
      setFormError('Section is required.');
      return;
    }
    const rule = sectionRules[draft.program] ?? standardSectionRule;
    if (!rule.pattern.test(section)) {
      setFormError(rule.message);
      return;
    }
    setConfirming(true);
  }

  async function saveProfile() {
    if (!editable || save.kind === 'busy') return;
    setConfirming(false);
    setSave({ kind: 'busy' });
    try {
      await updateProfile({
        student_number: studentNumber,
        year_level: draft.year,
        program: draft.program,
        section,
        contact_number: draft.contact.trim() || null,
      });
      setEditing(false);
      setSave({ kind: 'success', message: 'Your profile details were saved.' });
    } catch {
      setSave({ kind: 'error', message: 'Your profile could not be saved. Try again.' });
    }
  }

  async function changeEmailPreference() {
    if (emailPreference.kind === 'busy') return;
    setEmailPreference({ kind: 'busy' });
    try {
      await setEmailPreferences(!profile.subscribe_announcements_events);
      setEmailPreference(idle);
    } catch {
      setEmailPreference({ kind: 'error', message: 'Your email preference could not be saved. Try again.' });
    }
  }

  async function resendVerification() {
    if (!user.email || emailVerification.kind === 'busy') return;
    setEmailVerification({ kind: 'busy' });
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: user.email,
      options: { emailRedirectTo: window.location.origin },
    }).catch(() => ({ error: true }));
    setEmailVerification(error
      ? { kind: 'error', message: 'The verification email could not be sent. Try again.' }
      : { kind: 'success', message: 'Verification email sent. Check your UMak inbox.' });
  }

  async function resubmitVerification() {
    if (resubmission.kind === 'busy') return;
    setResubmission({ kind: 'busy' });
    try {
      const { error } = await supabase.rpc('resubmit_for_verification');
      if (error) throw error;
      await refreshProfile();
      setResubmission({ kind: 'success', message: 'Your profile was resubmitted for verification.' });
    } catch {
      setResubmission({ kind: 'error', message: 'Your profile could not be resubmitted. Try again.' });
    }
  }

  async function submitConcern(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = concernMessage.trim();
    if (!message || concern.kind === 'busy') return;
    setConcern({ kind: 'busy' });
    try {
      const { error } = await supabase.from('concerns').insert({
        profile_id: user.id,
        category: 'Verification',
        subject: 'Account Verification Fallback Access Concern',
        message,
        status: 'new',
      });
      if (error) throw error;
      setConcernMessage('');
      setConcern({ kind: 'success', message: 'Your concern was sent to the Student Council.' });
    } catch {
      setConcern({ kind: 'error', message: 'Your concern could not be sent. Try again.' });
    }
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <section aria-labelledby="profile-details-title" className={panelClass}>
        <div className="mb-4 flex items-center gap-3">
          <IconDisc icon={UserRound} tone="mint" />
          <h2 id="profile-details-title" className="text-2xl font-bold">Profile details</h2>
        </div>
        <dl className="grid gap-3 border-b border-forest/20 pb-4 sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-xs font-bold text-ink-soft">Email</dt>
            <dd className="mt-1 break-words text-sm font-semibold">{profile.email}</dd>
            <dd className="mt-1 text-xs text-ink-soft">{user.email?.toLowerCase().endsWith('@umak.edu.ph') ? 'UMak account' : 'External account'}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold text-ink-soft">Role</dt>
            <dd className="mt-1 text-sm font-semibold">{ROLE_LABELS[profile.role]}</dd>
          </div>
        </dl>

        {editable ? (
          <form className="mt-4 space-y-4" onSubmit={reviewProfile}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label htmlFor="account-student-number" className="grid gap-1.5 text-sm font-semibold">
                Student ID
                <input id="account-student-number" className={inputClass} value={draft.studentNumber} onChange={event => setDraft({...draft, studentNumber: event.target.value})} />
              </label>
              <label htmlFor="account-year-level" className="grid gap-1.5 text-sm font-semibold">
                Year level
                <select id="account-year-level" className={inputClass} value={draft.year} onChange={event => setDraft({...draft, year: Number(event.target.value)})}>
                  {years.map(year => <option key={year} value={year}>Year {year}</option>)}
                </select>
              </label>
              <label htmlFor="account-program" className="grid gap-1.5 text-sm font-semibold">
                Program
                <select id="account-program" className={inputClass} value={draft.program} onChange={event => setDraft({...draft, program: event.target.value})}>
                  {programs.map(program => <option key={program}>{program}</option>)}
                </select>
              </label>
              <label htmlFor="account-contact-number" className="grid gap-1.5 text-sm font-semibold">
                Contact number
                <input id="account-contact-number" type="tel" className={inputClass} value={draft.contact} onChange={event => setDraft({...draft, contact: event.target.value})} />
              </label>
            </div>
            <p className="flex items-center gap-2 text-sm text-ink-soft"><Lock size={14} aria-hidden="true" /> Class section {profile.section || 'unassigned'}</p>
            {formError && <p role="alert" className="text-sm font-semibold text-rose-800">{formError}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={save.kind === 'busy'} className={`${buttonClass} bg-sun text-forest hover:bg-sun-hover`}>
                {save.kind === 'busy' ? 'Saving…' : 'Save changes'}
              </button>
              <button type="button" onClick={() => setEditing(false)} disabled={save.kind === 'busy'} className={`${buttonClass} hover:bg-paper`}>Cancel</button>
            </div>
          </form>
        ) : (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
              {[
                ['Student ID', profile.student_number],
                ['Year level', profile.year_level && `Year ${profile.year_level}`],
                ['Program', profile.program],
                ['Class section', profile.section],
                ['Contact number', profile.contact_number],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs font-bold text-ink-soft">{label}</dt>
                  <dd className="mt-1 break-words text-sm font-semibold">{value || '—'}</dd>
                </div>
              ))}
            </dl>
            {profile.profile_complete ? (
              <p className="mt-5 flex items-start gap-2 rounded-2xl bg-paper px-3.5 py-3 text-sm text-ink-soft">
                <Lock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span><strong className="text-ink">Profile locked.</strong> Contact admin support to update these details.</span>
              </p>
            ) : (
              <button type="button" className={`${buttonClass} mt-5 bg-forest text-paper hover:bg-forest-raised`} onClick={() => {
                setDraft(profileDraft(profile));
                setFormError('');
                setEditing(true);
              }}>Edit profile</button>
            )}
          </>
        )}

        <div className="mt-3"><Feedback state={save} /></div>
        {!user.email_confirmed_at && (
          <div className="mt-4 space-y-2.5 rounded-2xl bg-sun-soft p-4">
            <p className="text-sm font-semibold text-forest">Email verification is pending.</p>
            <Feedback state={emailVerification} />
            <button type="button" disabled={emailVerification.kind === 'busy'} onClick={() => void resendVerification()} className={`${buttonClass} bg-white hover:bg-paper`}>
              {emailVerification.kind === 'busy' ? 'Sending…' : 'Resend verification email'}
            </button>
          </div>
        )}
      </section>

      <div className="space-y-4">
        <section aria-labelledby="account-settings-title" className={panelClass}>
          <h2 id="account-settings-title" className="mb-3 text-2xl font-bold">Account settings</h2>
          <div className="flex items-center gap-3">
            <IconDisc icon={Mail} tone="sun" size="sm" />
            <div className="flex-1">
              <p className="text-sm font-bold">Email updates</p>
              <p className="text-xs text-ink-soft">Announcements and events</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-label="Subscribe to email updates"
              aria-checked={profile.subscribe_announcements_events}
              disabled={emailPreference.kind === 'busy'}
              onClick={() => void changeEmailPreference()}
              className="grid min-h-11 min-w-12 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:opacity-60"
            >
              <span aria-hidden="true" className={`relative h-6 w-11 rounded-full border border-forest/25 p-0.5 ${profile.subscribe_announcements_events ? 'bg-forest' : 'bg-stone-300'}`}>
                <span className={`block h-[1.125rem] w-[1.125rem] rounded-full bg-card shadow-xs motion-safe:transition-transform ${profile.subscribe_announcements_events ? 'translate-x-4' : ''}`} />
              </span>
            </button>
          </div>
          <Feedback state={emailPreference} />
          <div className="mt-4 flex flex-wrap gap-2 border-t border-forest/20 pt-4">
            {isAdmin && onNavigate && (
              <button type="button" onClick={() => onNavigate('admin')} className={`${buttonClass} bg-sun-soft text-forest hover:bg-sun`}>
                <Shield size={16} aria-hidden="true" /> Admin Panel
              </button>
            )}
            <button type="button" onClick={async () => {
              await signOut();
              onNavigate?.('home');
            }} className={`${buttonClass} text-rose-800 hover:bg-rose-50`}>
              <LogOut size={16} aria-hidden="true" /> Sign out
            </button>
          </div>
        </section>

        {profile.status !== 'approved' && (
          <section aria-labelledby="account-verification" className={panelClass}>
            <h2 id="account-verification" tabIndex={-1} className="text-xl font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest">{profile.status === 'rejected' ? 'Verification declined' : 'Verification pending'}</h2>
            {profile.status === 'rejected' ? (
              <>
                <p className="my-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-900">{profile.rejection_reason || 'The council found a discrepancy in your details.'}</p>
                <button type="button" onClick={() => void resubmitVerification()} disabled={resubmission.kind === 'busy'} className={`${buttonClass} bg-forest text-paper hover:bg-forest-raised`}>
                  {resubmission.kind === 'busy' ? 'Resubmitting…' : 'Resubmit for verification'}
                </button>
              </>
            ) : (
              <p className="mt-2 text-sm text-ink-soft">The Student Council is reviewing your profile.</p>
            )}
            <Feedback state={resubmission} />
            <form onSubmit={submitConcern} className="mt-4 space-y-2.5 border-t border-forest/20 pt-4">
              <label htmlFor="account-concern-message" className="block text-sm font-bold">Send a verification concern</label>
              <textarea id="account-concern-message" rows={3} required value={concernMessage} onChange={event => setConcernMessage(event.target.value)} className={inputClass} />
              <Feedback state={concern} />
              <button type="submit" disabled={concern.kind === 'busy' || !concernMessage.trim()} className={`${buttonClass} bg-sun text-forest hover:bg-sun-hover`}>
                {concern.kind === 'busy' ? 'Sending…' : 'Send concern'}
              </button>
            </form>
          </section>
        )}
      </div>

      {confirming && (
        <PublicDialog titleId="confirm-profile-title" onClose={() => setConfirming(false)} className="max-w-md">
          <div className="space-y-4 p-5 sm:p-6">
            <IconDisc icon={Lock} tone="sun" />
            <h2 id="confirm-profile-title" className="text-2xl font-bold">Confirm account details</h2>
            <p className="text-sm text-ink-soft">Double-check your details. Once you confirm, contact admin support to make further changes.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" data-dialog-close onClick={() => setConfirming(false)} className={`${buttonClass} hover:bg-paper`}>Go back</button>
              <button type="button" onClick={() => void saveProfile()} className={`${buttonClass} bg-sun text-forest hover:bg-sun-hover`}>Confirm and lock</button>
            </div>
          </div>
        </PublicDialog>
      )}
    </div>
  );
}
