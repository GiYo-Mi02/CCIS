import { useState, type ReactNode } from 'react';
import { supabase } from '../../lib/supabase';
import { ROLE_LABELS } from '../../types/database';
import { accountName, accountState, type Account } from '../accounts';
import { useAdmin } from '../AdminContext';
import { refreshAdminActivity } from '../adminActivity';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import Dialog, { ConfirmDialog } from '../ui/Dialog';
import { controlClass, Field } from '../ui/Field';
import { actionError, classLabel, fullTime } from '../ui/format';
import Tag from '../ui/Tag';
import RoleDialog from './RoleDialog';

interface AccountDrawerProps { account: Account; isSelf: boolean; onClose: () => void; onChanged: () => void }

type Step = 'role' | 'ban' | 'profile' | 'delete';

/** Everything about one account, and what can be done with it. */
export default function AccountDrawer({ account, isSelf, onClose, onChanged }: AccountDrawerProps) {
  const { showToast } = useAdmin();
  const [step, setStep] = useState<Step | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const name = accountName(account);
  const state = accountState(account);

  const run = async (key: string, call: () => PromiseLike<{ error: { message?: string } | null }>, done: string, failure: string) => {
    setBusy(key);
    const { error } = await call();
    setBusy(null);
    if (error) {
      showToast(actionError(error, failure), 'error');
      return;
    }
    showToast(done);
    setStep(null);
    refreshAdminActivity();
    onChanged();
  };

  const verify = () => run('verify', () => supabase.rpc('admin_approve_user', { p_user_id: account.id }), `${name} is verified`, `${name} could not be verified. Try again.`);
  const liftBan = () => run('ban', () => supabase.rpc('admin_set_profile_ban', { p_user_id: account.id, p_banned: false, p_banned_until: null }), `${name} can use the portal again`, 'The ban could not be lifted. Try again.');
  const setProfileLock = (locked: boolean) => run(
    'profile',
    () => supabase.rpc('admin_set_profile_completion', { p_user_id: account.id, p_profile_complete: locked }),
    locked ? `${name}'s profile is locked` : `${name} can edit their profile`,
    'The profile could not be changed. Try again.',
  );

  return (
    <>
      <Dialog title="Account" side="right" onClose={onClose}>
        <div className="flex items-center gap-3">
          <Avatar name={name} url={account.avatar_url} />
          <div className="min-w-0">
            <p className="text-base leading-snug font-bold break-words text-ink">{name}</p>
            <p className="text-sm break-all text-ink-soft">{account.email}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Tag tone={account.role === 'student' ? 'neutral' : 'strong'}>{ROLE_LABELS[account.role]}</Tag>
          <Tag tone={state.tone}>{state.label}</Tag>
        </div>

        <dl className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2 text-sm">
          <Detail label="Student number">{account.student_number || 'Not given'}</Detail>
          <Detail label="Class">{classLabel(account) || 'Not given'}</Detail>
          {account.position && <Detail label="Position">{account.position}</Detail>}
          <Detail label="Joined">{fullTime(account.created_at)}</Detail>
          {account.status === 'approved' && account.approved_at && (
            <Detail label="Verified">{fullTime(account.approved_at)}{account.approved_by_name && ` by ${account.approved_by_name}`}</Detail>
          )}
          {account.status === 'rejected' && account.rejection_reason && <Detail label="Returned because">{account.rejection_reason}</Detail>}
          {account.banned && <Detail label="Banned until">{account.banned_until ? fullTime(account.banned_until) : 'Someone lifts it'}</Detail>}
        </dl>

        {isSelf ? (
          <p className="mt-6 rounded-lg bg-admin-bg px-4 py-3 text-sm leading-relaxed text-ink-soft">This is your own account. Another DevCom Head has to change its role, so nobody locks themselves out by accident.</p>
        ) : (
          <div className="mt-6 divide-y divide-line border-y border-line">
            {account.status !== 'approved' && account.profile_complete && (
              <Action title="Verify this student" text="They can use the portal right away and get an email." button="Verify" primary busy={busy === 'verify'} onClick={verify} />
            )}
            <Action
              title={account.role === 'student' ? 'Give a role' : 'Change role'}
              text={account.role === 'student' ? 'Add this person to the team that runs the portal.' : `Now ${ROLE_LABELS[account.role]}.`}
              button={account.role === 'student' ? 'Give a role' : 'Change role'}
              onClick={() => setStep('role')}
            />
            <Action
              title={account.profile_complete ? 'Let them edit their profile' : 'Lock their profile'}
              text={account.profile_complete ? 'Use this when their name, number or section is wrong.' : 'They are still filling it in. Locking it stops further changes.'}
              button={account.profile_complete ? 'Allow editing' : 'Lock profile'}
              busy={busy === 'profile'}
              onClick={() => (account.profile_complete ? setStep('profile') : void setProfileLock(true))}
            />
            {account.banned
              ? <Action title="Lift the ban" text="They can sign in again." button="Lift ban" busy={busy === 'ban'} onClick={liftBan} />
              : <Action title="Ban from the portal" text="For a while, or until you lift it." button="Ban" onClick={() => setStep('ban')} />}
            <Action title="Delete account" text="Erases the account and everything in it. This cannot be undone." button="Delete" danger onClick={() => setStep('delete')} />
          </div>
        )}
      </Dialog>

      {step === 'role' && <RoleDialog account={account} onClose={() => setStep(null)} onDone={() => { setStep(null); onChanged(); }} />}
      {step === 'profile' && (
        <ConfirmDialog title="Let them edit their profile?" confirmLabel="Allow editing" busy={busy === 'profile'} onConfirm={() => void setProfileLock(false)} onClose={() => setStep(null)}>
          <p>The next time <strong>{name}</strong> opens the portal, they are asked to check their details and save them before going on.</p>
        </ConfirmDialog>
      )}
      {step === 'ban' && (
        <BanDialog
          name={name}
          busy={busy === 'ban'}
          onClose={() => setStep(null)}
          onBan={until => void run('ban', () => supabase.rpc('admin_set_profile_ban', { p_user_id: account.id, p_banned: true, p_banned_until: until }), `${name} is banned${until ? ` until ${fullTime(until)}` : ''}`, `${name} could not be banned. Try again.`)}
        />
      )}
      {step === 'delete' && <DeleteDialog account={account} onClose={() => setStep(null)} onDeleted={() => { onClose(); onChanged(); }} />}
    </>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return <><dt className="text-ink-soft">{label}</dt><dd className="font-medium break-words text-ink">{children}</dd></>;
}

interface ActionProps { title: string; text: string; button: string; onClick: () => void; busy?: boolean; primary?: boolean; danger?: boolean }

function Action({ title, text, button, onClick, busy, primary, danger }: ActionProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0 text-sm">
        <p className="font-semibold text-ink">{title}</p>
        <p className="text-ink-soft">{text}</p>
      </div>
      <Button size="sm" variant={danger ? 'dangerQuiet' : primary ? 'primary' : 'secondary'} loading={busy} onClick={onClick}>{button}</Button>
    </div>
  );
}

const DURATIONS = [
  { id: '1', label: '1 day' },
  { id: '7', label: '1 week' },
  { id: '30', label: '30 days' },
  { id: 'forever', label: 'Until I lift it' },
  { id: 'date', label: 'Until a date' },
] as const;

const localDateTime = (value: number) => new Date(value - new Date(value).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

function BanDialog({ name, busy, onBan, onClose }: { name: string; busy: boolean; onBan: (until: string | null) => void; onClose: () => void }) {
  const [duration, setDuration] = useState<typeof DURATIONS[number]['id']>('7');
  const [date, setDate] = useState('');
  const chosen = Date.parse(date);
  const ready = duration !== 'date' || chosen > Date.now();

  const submit = () => {
    if (!ready) return;
    if (duration === 'forever') onBan(null);
    else onBan(new Date(duration === 'date' ? chosen : Date.now() + Number(duration) * 86_400_000).toISOString());
  };

  return (
    <ConfirmDialog title={`Ban ${name}?`} confirmLabel="Ban" danger busy={busy} disabled={!ready} onConfirm={submit} onClose={onClose}>
      <p>They are signed out and cannot sign in. Their tickets and messages are kept.</p>
      <fieldset className="mt-4">
        <legend className="pb-1.5 font-semibold">For how long?</legend>
        <div className="grid grid-cols-2 gap-1.5">
          {DURATIONS.map(option => (
            <label key={option.id} className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 has-focus-visible:outline-2 has-focus-visible:outline-forest ${duration === option.id ? 'border-forest bg-mint font-semibold' : 'border-forest/25 hover:bg-admin-bg'}`}>
              <input type="radio" name="ban-duration" checked={duration === option.id} onChange={() => setDuration(option.id)} className="size-4.5 accent-forest" />
              {option.label}
            </label>
          ))}
        </div>
      </fieldset>
      {duration === 'date' && (
        <Field label="Until" className="mt-3">
          {id => <input id={id} type="datetime-local" className={controlClass} min={localDateTime(Date.now() + 60_000)} value={date} onChange={event => setDate(event.target.value)} />}
        </Field>
      )}
    </ConfirmDialog>
  );
}

function DeleteDialog({ account, onClose, onDeleted }: { account: Account; onClose: () => void; onDeleted: () => void }) {
  const { showToast } = useAdmin();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const name = accountName(account);

  const remove = async () => {
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('delete-user', { body: { userId: account.id } });
    setBusy(false);
    if (error || !data?.deleted) {
      showToast(`${name}'s account could not be deleted. Try again.`, 'error');
      return;
    }
    showToast(`${name}'s account was deleted`);
    onDeleted();
  };

  return (
    <ConfirmDialog title="Delete this account?" confirmLabel="Delete account" danger busy={busy} disabled={typed.trim().toLowerCase() !== 'delete'} onConfirm={remove} onClose={onClose}>
      <p><strong>{name}</strong> ({account.email}) loses their profile, tickets, photos and messages. This cannot be undone.</p>
      <p className="mt-2">If they only need to be kept out, ban them instead.</p>
      <Field label="Type delete to confirm" className="mt-4">
        {id => <input id={id} className={controlClass} value={typed} autoComplete="off" onChange={event => setTyped(event.target.value)} />}
      </Field>
    </ConfirmDialog>
  );
}
