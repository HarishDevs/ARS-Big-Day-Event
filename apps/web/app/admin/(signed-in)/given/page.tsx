'use client';
import { RECIPIENT_TYPES, type Distribution } from '@bigday/shared-types';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Attachment } from '@/components/attachment';
import { Dialog, Toast, useForm } from '@/components/form';
import { Icon } from '@/components/icon';
import { Filter, Results, Search, useList } from '@/components/list';
import { ReasonDialog } from '@/components/reason-dialog';
import { ScopeFilters } from '@/components/scope-filters';
import { showNumber } from '@/lib/amounts';
import { showDay } from '@/lib/dates';
import { useAdmin } from '../layout';
import { GiveByHand } from './give-by-hand';

export default function GivenPage() {
  const { permissions } = useAdmin();
  const undo = permissions.includes('collections.cancel') || permissions.includes('central.manage');
  const list = useList<Distribution>('/admin/distributions', { search: '', campaignId: '', dealerId: '', state: '', from: '', to: '' });
  const [open, setOpen] = useState<'give' | { entry: Distribution; what: 'undo' | 'file' } | null>(null);
  const [notice, setNotice] = useState('');
  const clear = useCallback(() => setNotice(''), []);
  const saved = (message: string) => { setOpen(null); setNotice(message); list.reload(); };
  const date = (name: 'from' | 'to', label: string) => <label className="field">{label}<input type="date" value={list.query[name] ?? ''} onChange={e => list.filter({ [name]: e.target.value })} /></label>;
  return (
    <>
      <div className="title-row"><h1>Gifts without a spin</h1><div className="dialog-actions">
        <Link className="button quiet" href="/admin/given/import"><Icon name="report" />Enter from a file</Link>
        <button type="button" className="button" onClick={() => setOpen('give')}><Icon name="gift" />Give a gift</button>
      </div></div>
      <p>Gifts that people got from a campaign’s stock without playing. Gifts won on the wheel are under Gift collection.</p>
      <div className="filters">
        <Search list={list} placeholder="Name, mobile, gift or reference" />
        <ScopeFilters list={list} />
        <Filter list={list} name="state" label="Status" all="All" options={{ GIVEN: 'Given', UNDONE: 'Undone' }} />
        {date('from', 'From')}{date('to', 'To')}
      </div>
      <Toast message={notice} onDone={clear} />
      <Results list={list} label="Gifts without a spin" columns={['Person', 'Gift', 'Campaign', 'Given on', 'Status']} empty="Nothing matches." row={d => (
        <tr key={d.id}>
          <th scope="row">{d.recipientName}<small>{[RECIPIENT_TYPES[d.recipientType], d.mobile, d.recipientReference].filter(Boolean).join(', ')}</small></th>
          <td data-label="Gift"><span><b>{showNumber(d.quantity)}</b> {d.gift.name}{d.remarks && <small>{d.remarks}</small>}</span></td>
          <td data-label="Campaign"><span>{d.campaign.name}<small>{d.dealer.name}</small></span></td>
          <td data-label="Given on"><span>{showDay(d.givenOn)}<small>{d.reference}, {d.by ?? 'deleted user'}</small></span></td>
          <td data-label="Status"><span><span className={`badge ${d.reversed ? '' : 'good'}`}>{d.reversed ? 'Undone' : 'Given'}</span>{d.reversed && <small>{[d.reversed.reason, d.reversed.by].filter(Boolean).join(', ')}</small>}</span></td>
          <td className="actions">
            <button type="button" className="link" aria-label={`${d.hasAttachment ? 'Document' : 'Add a document'}: ${d.recipientName}`} onClick={() => setOpen({ entry: d, what: 'file' })}>{d.hasAttachment ? 'Document' : 'Add document'}</button>
            {undo && !d.reversed && !d.closed && <button type="button" className="link danger" aria-label={`Undo: ${d.recipientName}`} onClick={() => setOpen({ entry: d, what: 'undo' })}>Undo</button>}
          </td>
        </tr>
      )} />
      {open === 'give' && <GiveByHand onClose={() => setOpen(null)} onSaved={saved} />}
      {open && open !== 'give' && open.what === 'undo' && <ReasonDialog title="Undo this entry?" action="Undo" onClose={() => setOpen(null)} onSaved={() => saved('Undone. The gift is back in the campaign’s stock.')}
        path={`/admin/distributions/${open.entry.id}/reverse`} text={`${showNumber(open.entry.quantity)} ${open.entry.gift.name} for ${open.entry.recipientName} goes back to the campaign’s stock. The entry stays in the list, with your reason.`} />}
      {open && open !== 'give' && open.what === 'file' && <FileDialog entry={open.entry} onClose={() => setOpen(null)} onSaved={() => saved('Document saved.')} />}
    </>
  );
}
function FileDialog({ entry, onClose, onSaved }: { entry: Distribution; onClose: () => void; onSaved: () => void }) {
  const form = useForm();
  return (
    <Dialog title="Document" form={form} action="Done" back="Close" onClose={onClose} onSubmit={onClose}>
      <p>{showNumber(entry.quantity)} {entry.gift.name} for {entry.recipientName}. For example a signed receipt or a photo.</p>
      <Attachment path={`/admin/distributions/${entry.id}/file`} has={entry.hasAttachment} manage what="document" onSaved={onSaved} />
    </Dialog>
  );
}
