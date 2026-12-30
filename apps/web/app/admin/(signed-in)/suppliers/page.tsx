'use client';
import type { Supplier } from '@bigday/shared-types';
import { supplierSchema } from '@bigday/validation';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Dialog, Input, StatusSelect, Toast, useForm } from '@/components/form';
import { Icon } from '@/components/icon';
import { ACTIVE_OPTIONS, Badge, Filter, Results, Search, useList } from '@/components/list';
import { api } from '@/lib/api';
import { useAdmin } from '../layout';

export default function SuppliersPage() {
  const manage = useAdmin().permissions.includes('central.manage');
  const list = useList<Supplier>('/admin/suppliers', { search: '', status: '' });
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const clear = useCallback(() => setNotice(''), []);
  return (
    <>
      <div className="title-row"><h1>Suppliers</h1>{manage && <button type="button" className="button" onClick={() => setEditing('new')}><Icon name="add" />Add supplier</button>}</div>
      <div className="filters">
        <Search list={list} placeholder="Name or contact" />
        <Filter list={list} name="status" label="Status" all="All" options={ACTIVE_OPTIONS} />
      </div>
      <Toast message={notice} onDone={clear} />
      <Results list={list} label="Suppliers" columns={['Name', 'Contact', 'Phone', 'Email', 'Status']} empty="No suppliers match." row={s => (
        <tr key={s.id}>
          <th scope="row">{s.name}</th>
          <td data-label="Contact">{s.contactPerson ?? '–'}</td>
          <td data-label="Phone">{s.phone ? <a href={`tel:${s.phone.replace(/[^\d+]/g, '')}`}>{s.phone}</a> : '–'}</td>
          <td data-label="Email">{s.email ? <a href={`mailto:${s.email}`}>{s.email}</a> : '–'}</td>
          <td data-label="Status"><Badge status={s.status} /></td>
          <td className="actions">{manage && <button type="button" className="link" aria-label={`Edit ${s.name}`} onClick={() => setEditing(s)}><Icon name="edit" />Edit</button>}<Link className="link" aria-label={`Purchases from ${s.name}`} href={`/admin/purchases?supplierId=${s.id}`}><Icon name="purchase" />Purchases</Link></td>
        </tr>
      )} />
      {editing && <SupplierDialog supplier={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={message => { setEditing(null); setNotice(message); list.reload(); }} />}
    </>
  );
}

function SupplierDialog({ supplier, onClose, onSaved }: { supplier: Supplier | null; onClose: () => void; onSaved: (message: string) => void }) {
  const form = useForm();
  function submit(data: FormData) {
    const body = form.check(supplierSchema, Object.fromEntries(data));
    if (body) void form.run(async () => {
      await api(supplier ? `/admin/suppliers/${supplier.id}` : '/admin/suppliers', { method: supplier ? 'PUT' : 'POST', body });
      onSaved(supplier ? 'Supplier updated.' : 'Supplier added.');
    });
  }
  return (
    <Dialog title={supplier ? `Edit ${supplier.name}` : 'Add supplier'} form={form} onSubmit={submit} onClose={onClose}>
      <Input form={form} name="name" label="Supplier name" defaultValue={supplier?.name} maxLength={160} autoFocus />
      <div className="pair">
        <Input form={form} name="contactPerson" label="Contact person (optional)" defaultValue={supplier?.contactPerson ?? ''} maxLength={120} />
        <Input form={form} name="phone" type="tel" label="Phone (optional)" defaultValue={supplier?.phone ?? ''} maxLength={24} />
      </div>
      <Input form={form} name="email" type="email" label="Email (optional)" defaultValue={supplier?.email ?? ''} maxLength={190} />
      <Input form={form} name="address" label="Address (optional)" long defaultValue={supplier?.address ?? ''} maxLength={500} />
      <StatusSelect value={supplier?.status ?? 'ACTIVE'} />
    </Dialog>
  );
}
