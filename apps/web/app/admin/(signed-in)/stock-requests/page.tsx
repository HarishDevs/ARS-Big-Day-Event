'use client';
import type { StockRequest, StockRequestStatus } from '@bigday/shared-types';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Dialog, Toast, useForm } from '@/components/form';
import { GiveDialog } from '@/components/give-dialog';
import { Filter, Results, useList } from '@/components/list';
import { ReasonDialog } from '@/components/reason-dialog';
import { showNumber } from '@/lib/amounts';
import { api } from '@/lib/api';
import { showDate } from '@/lib/dates';
import { useAdmin } from '../layout';

const STATUS: Record<StockRequestStatus, string> = { OPEN: 'Waiting', GIVEN: 'Given', DECLINED: 'Declined', WITHDRAWN: 'Withdrawn' };
const COLOUR: Record<StockRequestStatus, string> = { OPEN: 'warn', GIVEN: 'good', DECLINED: 'bad', WITHDRAWN: '' };

export default function StockRequestsPage() {
  const { permissions } = useAdmin();
  const [give, ask] = [permissions.includes('central.manage'), permissions.includes('inventory.manage')];
  const list = useList<StockRequest>('/admin/stock-requests', { status: 'OPEN' });
  const [open, setOpen] = useState<{ request: StockRequest; what: 'give' | 'decline' | 'withdraw' } | null>(null);
  const [notice, setNotice] = useState('');
  const clear = useCallback(() => setNotice(''), []);
  const saved = (message: string) => { setOpen(null); setNotice(message); list.reload(); };
  const close = () => setOpen(null), r = open?.request;
  return (
    <>
      <h1>Stock requests</h1>
      <p>{give ? 'What coordinators ask for. Giving takes it from in-house stock.' : 'What was asked for at your dealers. To ask for more of a gift, choose "Ask for more" on the '}{!give && <Link href="/admin/stock">Stock page</Link>}{!give && '.'}</p>
      <div className="filters"><Filter list={list} name="status" label="Status" all="All" options={STATUS} /></div>
      <Toast message={notice} onDone={clear} />
      <Results list={list} label="Stock requests" columns={['Gift', 'Campaign', 'Asked for', ...(give ? ['In house'] : []), 'Status']} empty={list.query.status === 'OPEN' ? 'No request is waiting.' : 'No requests match.'} row={x => {
        const act = (what: 'give' | 'decline' | 'withdraw', text: string) => <button type="button" className="link" aria-label={`${text}: ${x.gift.name} for ${x.dealer.name}`} onClick={() => setOpen({ request: x, what })}>{text}</button>;
        const finished = x.campaign.status === 'COMPLETED' || x.campaign.status === 'ARCHIVED';
        return (
          <tr key={x.id}>
            <th scope="row">{x.gift.name}<small>{x.reference}</small></th>
            <td data-label="Campaign">{x.campaign.name}<small>{x.dealer.name}</small></td>
            <td data-label="Asked for"><span><b>{showNumber(x.quantity)}</b><small>{showDate(x.at)}, {x.by ?? 'deleted user'}</small>{x.note && <small>{x.note}</small>}</span></td>
            {give && <td data-label="In house">{showNumber(x.inHouse ?? 0)}</td>}
            <td data-label="Status"><span><span className={`badge ${COLOUR[x.status]}`}>{STATUS[x.status]}</span>{x.given !== null && <small>{showNumber(x.given)} given</small>}{x.answer && <small>{x.answer}</small>}{x.answeredBy && x.status !== 'WITHDRAWN' && <small>{x.answeredBy}</small>}</span></td>
            <td className="actions">
              {x.status === 'OPEN' && give && !finished && act('give', 'Give')}
              {x.status === 'OPEN' && give && act('decline', 'Decline')}
              {x.status === 'OPEN' && ask && act('withdraw', 'Withdraw')}
            </td>
          </tr>
        );
      }} />
      {r && open.what === 'give' && <GiveDialog campaign={r.campaign} dealer={r.dealer} gifts={[{ id: r.gift.id, name: r.gift.name, inHouse: r.inHouse ?? 0, asked: r }]} onClose={close} onSaved={saved} />}
      {r && open.what === 'decline' && <ReasonDialog title="Decline this request?" text={`${showNumber(r.quantity)} ${r.gift.name} for ${r.dealer.name}. The coordinator can read your reason.`} path={`/admin/stock-requests/${r.id}/decline`} action="Decline" onClose={close} onSaved={() => saved('Request declined.')} />}
      {r && open.what === 'withdraw' && <Withdraw request={r} onClose={close} onSaved={() => saved('Request withdrawn.')} />}
    </>
  );
}

function Withdraw({ request, onClose, onSaved }: { request: StockRequest; onClose: () => void; onSaved: () => void }) {
  const form = useForm();
  return (
    <Dialog title="Withdraw this request?" form={form} action="Withdraw" back="Keep it" onClose={onClose} onSubmit={() => void form.run(async () => { await api(`/admin/stock-requests/${request.id}/withdraw`, { method: 'POST', body: {} }); onSaved(); })}>
      <p>{showNumber(request.quantity)} {request.gift.name} for {request.dealer.name}. You can ask again at any time.</p>
    </Dialog>
  );
}
