'use client';
import { ROLES, type AdminUser, type RoleCode } from '@bigday/shared-types';
import { userCreateSchema, userUpdateSchema } from '@bigday/validation';
import { useState } from 'react';
import { DealerPicker } from '@/components/dealer-picker';
import { Dialog, Input, StatusSelect, useForm } from '@/components/form';
import { api } from '@/lib/api';
import { useAdmin } from '../layout';

const COORDINATORS: RoleCode[] = ['CENTRAL_COORDINATOR', 'DEALER_COORDINATOR'];

export function UserDialog({ user, onClose, onSaved }: { user: AdminUser | null; onClose: () => void; onSaved: (message: string) => void }) {
  const me = useAdmin();
  const form = useForm();
  const [roles, setRoles] = useState<RoleCode[]>(user?.roles ?? []);
  const [dealers, setDealers] = useState(user?.dealers ?? []);
  const [said, setSaid] = useState('');
  const needsDealers = roles.some(r => COORDINATORS.includes(r));
  const single = roles.includes('DEALER_COORDINATOR');

  function submit(data: FormData) {
    const mobile = String(data.get('mobile')).trim();
    const body = form.check(user ? userUpdateSchema : userCreateSchema, {
      name: data.get('name'), email: String(data.get('email')).trim(), status: data.get('status') ?? 'ACTIVE', roles,
      dealerIds: needsDealers ? dealers.map(d => d.id) : [], ...((mobile || !user) && { mobile }),
    });
    if (body) void form.run(async () => {
      await api(user ? `/admin/users/${user.id}` : '/admin/users', { method: user ? 'PUT' : 'POST', body });
      onSaved(user ? 'User updated.' : 'User added.');
    });
  }
  const signOut = (id: string, name: string) => form.run(async () => {
    const { revoked } = await api<{ revoked: number }>(`/admin/users/${id}/revoke-sessions`, { method: 'POST' });
    // The dialog stays open, so that other changes in it are not lost.
    setSaid(revoked ? `${name} has been signed out.` : `${name} was not signed in.`);
  });
  const toggle = (role: RoleCode) => setRoles(now => (now.includes(role) ? now.filter(r => r !== role) : [...now, role]));

  return (
    <Dialog title={user ? `Edit ${user.name}` : 'Add user'} form={form} onSubmit={submit} onClose={onClose}>
      <Input form={form} name="name" label="Full name" defaultValue={user?.name} maxLength={120} autoFocus />
      <Input form={form} name="mobile" type="tel" label={user ? `New mobile number (now ${user.mobile})` : 'Mobile number'} maxLength={18} placeholder={user ? 'Leave empty to keep it' : undefined} />
      <Input form={form} name="email" type="email" label="Email (optional)" defaultValue={user?.email ?? ''} maxLength={190} />
      <fieldset aria-describedby="roles-error">
        <legend>Roles</legend>
        {(Object.keys(ROLES) as RoleCode[]).map(role => <label key={role} className="check"><input type="checkbox" checked={roles.includes(role)} onChange={() => toggle(role)} />{ROLES[role]}</label>)}
        <span id="roles-error" className="error">{form.errors.roles}</span>
      </fieldset>
      {needsDealers && <DealerPicker legend={single ? 'Dealer (choose one)' : 'Dealers'} single={single} chosen={dealers} onChange={setDealers} error={form.errors.dealerIds} />}
      {user && user.id !== me.id && <>
        <StatusSelect value={user.status} inactive="Inactive (cannot sign in)" />
        <div><button type="button" className="link" disabled={form.busy} onClick={() => void signOut(user.id, user.name)}>Sign this user out everywhere</button><p role="status">{said}</p></div>
      </>}
    </Dialog>
  );
}
