'use client';
import { ROLES, type AdminUser } from '@bigday/shared-types';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Icon } from '@/components/icon';
import { DeleteDialog, useMayDelete, type Doomed } from '@/components/delete-dialog';
import { Toast } from '@/components/form';
import { ACTIVE_OPTIONS, Badge, Filter, Results, Search, useList } from '@/components/list';
import { showDate } from '@/lib/dates';
import { useAdmin } from '../layout';
import { UserDialog } from './user-dialog';

export default function UsersPage() {
  const list = useList<AdminUser>('/admin/users', { search: '', role: '', status: '' });
  const mayDelete = useMayDelete();
  const [doomed, setDoomed] = useState<Doomed | null>(null);
  const me = useAdmin().id;
  const [editing, setEditing] = useState<AdminUser | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const clear = useCallback(() => setNotice(''), []);
  return (
    <>
      <div className="title-row"><h1>Users</h1><div className="dialog-actions"><Link className="button quiet" href="/admin/users/import"><Icon name="report" />From a file</Link><button className="button" type="button" onClick={() => setEditing('new')}><Icon name="add" />Add user</button></div></div>
      <div className="filters">
        <Search list={list} placeholder="Name, email or full mobile number" />
        <Filter list={list} name="role" label="Role" all="All roles" options={ROLES} />
        <Filter list={list} name="status" label="Status" all="All" options={ACTIVE_OPTIONS} />
      </div>
      <Toast message={notice} onDone={clear} />
      <Results list={list} label="Users" columns={['Name', 'Mobile', 'Role', 'Dealers', 'Status', 'Last sign-in']} empty="No users match." row={user => (
        <tr key={user.id}>
          <th scope="row">{user.name}{user.email && <small>{user.email}</small>}</th>
          <td data-label="Mobile">{user.mobile}</td>
          <td data-label="Role">{user.roles.map(r => ROLES[r]).join(', ')}</td>
          <td data-label="Dealers">{user.roles.includes('SUPER_ADMIN') ? 'All' : user.dealers.map(d => d.name).join(', ') || 'None'}</td>
          <td data-label="Status"><Badge status={user.status} /></td>
          <td data-label="Last sign-in">{user.lastLoginAt ? showDate(user.lastLoginAt) : 'Never'}</td>
          <td className="actions"><button type="button" className="link" aria-label={`Edit ${user.name}`} onClick={() => setEditing(user)}><Icon name="edit" />Edit</button>{mayDelete && user.id !== me && <button type="button" className="link danger" aria-label={`Delete ${user.name}`} onClick={() => setDoomed({ kind: 'users', id: user.id })}><Icon name="remove" />Delete</button>}</td>
        </tr>
      )} />
      {editing && <UserDialog user={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={message => { setEditing(null); setNotice(message); list.reload(); }} />}
      {doomed && <DeleteDialog {...doomed} onClose={() => setDoomed(null)} onDeleted={message => { setDoomed(null); setNotice(message); list.reload(); }} />}
    </>
  );
}
