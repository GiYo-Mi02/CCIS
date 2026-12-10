import { useId, useState, type FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { ROLE_LABELS, type UserRole } from '../../types/database';
import { accountName, roleOpens, STAFF_ROLES, type Account } from '../accounts';
import { useAdmin } from '../AdminContext';
import Button from '../ui/Button';
import Dialog, { ConfirmDialog } from '../ui/Dialog';
import { controlClass, Field } from '../ui/Field';
import { actionError } from '../ui/format';
import Notice from '../ui/Notice';

interface RoleDialogProps {
  account: Account;
  /** The role to start on, when the person was added from that role's row. */
  initialRole?: UserRole;
  onClose: () => void;
  onDone: () => void;
}

/** Gives, changes or takes away an account's admin role. The server checks the caller again. */
export default function RoleDialog({ account, initialRole, onClose, onDone }: RoleDialogProps) {
  const { showToast } = useAdmin();
  const isStaff = account.role !== 'student';
  const [role, setRole] = useState<UserRole | null>(isStaff ? account.role : initialRole ?? null);
  const [position, setPosition] = useState(account.position ?? '');
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const formId = useId();
  const name = accountName(account);
  const unverified = account.status !== 'approved';

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!role) return;
    setBusy(true);
    // A role does nothing until the account is verified, so both happen together.
    const verified = unverified ? await supabase.rpc('admin_approve_user', { p_user_id: account.id }) : null;
    const { error } = verified?.error ? verified : await supabase.rpc('admin_update_profile_role', {
      p_user_id: account.id,
      p_role: role,
      p_position: position.trim() || 'Committee member',
    });
    setBusy(false);
    if (error) {
      showToast(actionError(error, `${name}'s role could not be saved. Try again.`), 'error');
      return;
    }
    showToast(isStaff && role === account.role ? `${name} was updated` : `${name} now has the ${ROLE_LABELS[role]} role`);
    onDone();
  };

  const remove = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('admin_update_profile_role', { p_user_id: account.id, p_role: 'student', p_position: null });
    setBusy(false);
    if (error) {
      showToast(actionError(error, `${name} could not be removed from the team. Try again.`), 'error');
      return;
    }
    showToast(`${name} is a student account again`);
    onDone();
  };

  if (removing) {
    return (
      <ConfirmDialog title="Remove from the team?" confirmLabel="Remove" danger busy={busy} onConfirm={remove} onClose={() => setRemoving(false)}>
        <p><strong>{name}</strong> loses access to the admin and becomes a regular student account. You can give the role back later.</p>
      </ConfirmDialog>
    );
  }

  return (
    <Dialog
      title={isStaff ? `${name}'s role` : `Give ${name} a role`}
      onClose={onClose}
      footer={<>
        {isStaff && <Button variant="dangerQuiet" className="mr-auto" onClick={() => setRemoving(true)}>Remove role</Button>}
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" type="submit" form={formId} loading={busy} disabled={!role}>{unverified ? 'Verify and save' : 'Save'}</Button>
      </>}
    >
      <form id={formId} onSubmit={save} className="space-y-4">
        <p className="text-sm text-ink-soft">{account.email}</p>
        {unverified && <Notice>This account is not verified yet. Saving verifies it too, because a role does not work without that.</Notice>}
        <fieldset>
          <legend className="pb-1.5 text-sm font-semibold text-ink">Role</legend>
          <div className="space-y-1.5">
            {STAFF_ROLES.map(option => (
              <label key={option} className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 has-focus-visible:outline-2 has-focus-visible:outline-forest ${role === option ? 'border-forest bg-mint' : 'border-forest/25 hover:bg-admin-bg'}`}>
                <input type="radio" name="staff-role" value={option} checked={role === option} onChange={() => setRole(option)} className="mt-0.5 size-4.5 shrink-0 accent-forest" />
                <span className="text-sm">
                  <span className="block font-semibold text-ink">{ROLE_LABELS[option]}</span>
                  <span className="block text-ink-soft">Opens: {roleOpens(option)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {role === 'devcom_head' && account.role !== 'devcom_head' && <Notice>A DevCom Head can do everything you can, including changing your account.</Notice>}
        <Field label="Position title" hint="Shown to the team only, for example Lead Developer.">
          {id => <input id={id} className={controlClass} value={position} maxLength={80} placeholder="Committee member" onChange={event => setPosition(event.target.value)} />}
        </Field>
      </form>
    </Dialog>
  );
}
