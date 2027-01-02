'use client';
import type { DealerDetail, DealerSummary } from '@bigday/shared-types';
import { dealerCreateSchema, dealerUpdateSchema } from '@bigday/validation';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { DeleteDialog, useMayDelete, type Doomed } from '@/components/delete-dialog';
import { Dialog, Input, StatusSelect, Toast, useForm } from '@/components/form';
import { ACTIVE_OPTIONS, Badge, Filter, Results, Search, useList } from '@/components/list';
import { Icon } from '@/components/icon';
import { api, messageOf } from '@/lib/api';
import { useAdmin } from '../layout';

export default function DealersPage() {
  const manage = useAdmin().permissions.includes('dealers.manage');
  const list = useList<DealerSummary>('/admin/dealers', { search: '', status: '' });
  const mayDelete = useMayDelete();
  const [doomed, setDoomed] = useState<Doomed | null>(null);
  const [editing, setEditing] = useState<DealerDetail | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const clear = useCallback(() => setNotice(''), []);
  const [error, setError] = useState('');
  // The list leaves out contact details, so they are fetched when a dealer is opened.
  const open = (id: string) => api<DealerDetail>(`/admin/dealers/${id}`).then(d => { setEditing(d); setError(''); }, e => setError(messageOf(e)));
  return (
    <>
      <div className="title-row"><h1>Dealers</h1>{manage && <div className="dialog-actions"><Link className="button quiet" href="/admin/dealers/import"><Icon name="report" />From a file</Link><button className="button" type="button" onClick={() => setEditing('new')}><Icon name="add" />Add dealer</button></div>}</div>
      <div className="filters">
        <Search list={list} placeholder="Name, code or city" />
        <Filter list={list} name="status" label="Status" all="All" options={ACTIVE_OPTIONS} />
      </div>
      <Toast message={notice} onDone={clear} />
      <p role="alert" className="error">{error}</p>
      <Results list={list} label="Dealers" columns={['Name', 'Code', 'City', 'Status']} empty="No dealers match." row={d => (
        <tr key={d.id}>
          <th scope="row">{d.name}</th>
          <td data-label="Code">{d.code}</td>
          <td data-label="City">{d.city ?? '–'}</td>
          <td data-label="Status"><Badge status={d.status} /></td>
          <td className="actions">{manage && <button type="button" className="link" aria-label={`Edit ${d.name}`} onClick={() => void open(d.id)}><Icon name="edit" />Edit</button>}{mayDelete && <button type="button" className="link danger" aria-label={`Delete ${d.name}`} onClick={() => setDoomed({ kind: 'dealers', id: d.id })}><Icon name="remove" />Delete</button>}</td>
        </tr>
      )} />
      {editing && <DealerDialog dealer={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={message => { setEditing(null); setNotice(message); list.reload(); }} />}
      {doomed && <DeleteDialog {...doomed} onClose={() => setDoomed(null)} onDeleted={message => { setDoomed(null); setNotice(message); list.reload(); }} />}
    </>
  );
}

function DealerDialog({ dealer, onClose, onSaved }: { dealer: DealerDetail | null; onClose: () => void; onSaved: (message: string) => void }) {
  const form = useForm();
  function submit(data: FormData) {
    const body = form.check(dealer ? dealerUpdateSchema : dealerCreateSchema, Object.fromEntries(data));
    if (body) void form.run(async () => {
      await api(dealer ? `/admin/dealers/${dealer.id}` : '/admin/dealers', { method: dealer ? 'PUT' : 'POST', body });
      onSaved(dealer ? 'Dealer updated.' : 'Dealer added.');
    });
  }
  return (
    <Dialog title={dealer ? `Edit ${dealer.name}` : 'Add dealer'} form={form} onSubmit={submit} onClose={onClose}>
      <Input form={form} name="name" label="Dealer name" defaultValue={dealer?.name} maxLength={160} autoFocus />
      {dealer ? <p>Code: <b>{dealer.code}</b></p> : <Input form={form} name="code" label="Code" hint="Used in links and QR codes. It cannot be changed later." maxLength={40} />}
      <Input form={form} name="address" label="Address (optional)" long defaultValue={dealer?.address ?? ''} maxLength={500} />
      <div className="pair">
        <Input form={form} name="city" label="City (optional)" defaultValue={dealer?.city ?? ''} maxLength={100} />
        <Input form={form} name="state" label="State (optional)" defaultValue={dealer?.state ?? ''} maxLength={100} />
      </div>
      <Input form={form} name="contactPerson" label="Contact person (optional)" defaultValue={dealer?.contactPerson ?? ''} maxLength={120} />
      <Input form={form} name="mobile" type="tel" label="Mobile number (optional)" defaultValue={dealer?.mobile ?? ''} maxLength={18} />
      <Input form={form} name="email" type="email" label="Email (optional)" defaultValue={dealer?.email ?? ''} maxLength={190} />
      <StatusSelect value={dealer?.status ?? 'ACTIVE'} />
    </Dialog>
  );
}
