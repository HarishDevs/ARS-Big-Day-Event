'use client';
import type { Collection, CollectionStatus } from '@bigday/shared-types';
import { collectionCancelSchema, collectionIssueSchema } from '@bigday/validation';
import { useCallback, useState } from 'react';
import { Dialog, Input, Toast, useForm } from '@/components/form';
import { Filter, Results, Search, useList } from '@/components/list';
import { ScopeFilters } from '@/components/scope-filters';
import { api } from '@/lib/api';
import { showDate } from '@/lib/dates';
import { useAdmin } from '../layout';

const STATUS: Record<CollectionStatus, string> = { RESERVED: 'Waiting', ISSUED: 'Given', CANCELLED: 'Cancelled', EXPIRED: 'Not collected in time' };
type Action = 'issue' | 'cancel';

export default function CollectionsPage() {
  const mayCancel = useAdmin().permissions.includes('collections.cancel');
  const list = useList<Collection>('/admin/collections', { search: '', campaignId: '', dealerId: '', status: 'RESERVED' });
  const [open, setOpen] = useState<{ item: Collection; action: Action } | null>(null);
  const [notice, setNotice] = useState('');
  const clear = useCallback(() => setNotice(''), []);
  return (
    <>
      <h1>Gift collection</h1>
      <div className="filters">
        <Search list={list} placeholder="Name, reference or full mobile number" />
        <ScopeFilters list={list} />
        <Filter list={list} name="status" label="Status" all="All" options={STATUS} />
      </div>
      <Toast message={notice} onDone={clear} />
      <Results list={list} label="Won gifts" columns={['Customer', 'Gift', 'Reference', 'Dealer', 'Won', 'Status']} empty="No gifts match." row={c => (
        <tr key={c.id}>
          <th scope="row">{c.customer}<small>{c.mobile}</small></th>
          <td data-label="Gift">{c.gift}</td>
          <td data-label="Reference">{c.reference}</td>
          <td data-label="Dealer">{c.dealer}<small>{c.campaign}</small></td>
          <td data-label="Won">{showDate(c.reservedAt)}</td>
          <td data-label="Status">
            <span className={`badge ${c.status === 'ISSUED' ? 'good' : ''}`}>{STATUS[c.status]}</span>
            {c.status === 'RESERVED' && c.expiresAt && <small>Collect by {showDate(c.expiresAt)}</small>}
            {c.closedAt && <small>{showDate(c.closedAt)}{c.closedBy && `, ${c.closedBy}`}</small>}
            {c.remarks && <small>{c.remarks}</small>}
          </td>
          <td className="actions">
            {c.status === 'RESERVED' && <button type="button" className="link" aria-label={`Give gift to ${c.customer}`} onClick={() => setOpen({ item: c, action: 'issue' })}>Give gift</button>}
            {c.status === 'RESERVED' && mayCancel && <button type="button" className="link" aria-label={`Cancel gift for ${c.customer}`} onClick={() => setOpen({ item: c, action: 'cancel' })}>Cancel</button>}
          </td>
        </tr>
      )} />
      {open && <CloseDialog {...open} onClose={() => setOpen(null)} onSaved={message => { setOpen(null); setNotice(message); list.reload(); }} />}
    </>
  );
}

function CloseDialog({ item, action, onClose, onSaved }: { item: Collection; action: Action; onClose: () => void; onSaved: (message: string) => void }) {
  const form = useForm();
  const give = action === 'issue';
  function submit(data: FormData) {
    const body = form.check(give ? collectionIssueSchema : collectionCancelSchema, { remarks: data.get('remarks') });
    if (body) void form.run(async () => {
      await api(`/admin/collections/${item.id}/${action}`, { method: 'POST', body });
      onSaved(give ? `${item.gift} given to ${item.customer}.` : `Cancelled. ${item.gift} is back in stock.`);
    });
  }
  return (
    <Dialog title={give ? 'Give this gift?' : 'Cancel this gift?'} form={form} onSubmit={submit} onClose={onClose} action={give ? 'Gift given' : 'Cancel gift'} back="Go back">
      <dl className="facts plain">
        <div><dt>Gift</dt><dd>{item.gift}</dd></div>
        <div><dt>Customer</dt><dd>{item.customer}, {item.mobile}</dd></div>
        <div><dt>Reference</dt><dd>{item.reference}</dd></div>
      </dl>
      <p>{give ? 'Check the reference and the last four digits of the mobile number first. This cannot be undone.' : 'The customer loses this gift and it returns to stock. They cannot spin again in this campaign. This cannot be undone.'}</p>
      <Input form={form} name="remarks" label={give ? 'Note (optional)' : 'Reason'} maxLength={500} />
    </Dialog>
  );
}
