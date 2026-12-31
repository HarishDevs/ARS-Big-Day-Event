'use client';
import type { CentralLedgerRow, CentralMovement } from '@bigday/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { Filter, Results, Search, useList } from '@/components/list';
import { showNumber } from '@/lib/amounts';
import { showDate } from '@/lib/dates';

const MOVEMENT: Record<CentralMovement, string> = {
  OPENING: 'Opening stock', RECEIVE: 'Delivered', RECEIVE_REVERSAL: 'Delivery reversed', ADJUST: 'Counted', DAMAGE: 'Damaged', WRITE_OFF: 'Missing', DISPOSE: 'Thrown away', ALLOCATE: 'Given to a campaign',
};
const signed = (n: number) => (n < 0 ? `−${showNumber(-n)}` : n ? `+${showNumber(n)}` : '0');

function History() {
  const list = useList<CentralLedgerRow>('/admin/central/ledger', { search: '', giftId: '', type: '', from: '', to: '' });
  const date = (name: 'from' | 'to', label: string) => <label className="field">{label}<input type="date" value={list.query[name] ?? ''} onChange={e => list.filter({ [name]: e.target.value })} /></label>;
  return (
    <>
      <Link className="back" href="/admin/in-house">Back to in-house stock</Link>
      <h1>In-house stock history</h1>
      <div className="filters">
        <Search list={list} placeholder="Gift, campaign or reference" />
        <Filter list={list} name="type" label="Movement" all="All" options={MOVEMENT} />
        {date('from', 'From')}{date('to', 'To')}
      </div>
      {list.query.giftId && <p>Showing one gift only. <button type="button" className="link" onClick={() => list.filter({ giftId: '' })}>Show all gifts</button></p>}
      <Results list={list} label="In-house stock history" columns={['When', 'Movement', 'Gift', 'Change', 'Available after', 'Damaged', 'By', 'Details']} empty="No movements match." row={r => (
        <tr key={r.id}>
          <th scope="row" className="date">{showDate(r.at)}</th>
          <td data-label="Movement">{MOVEMENT[r.type]}</td>
          <td data-label="Gift">{r.gift}</td>
          <td data-label="Change">{signed(r.availableChange)}</td>
          <td data-label="Available after">{showNumber(r.availableAfter)}</td>
          <td data-label="Damaged">{r.damagedChange ? `${signed(r.damagedChange)}, now ${showNumber(r.damagedAfter)}` : showNumber(r.damagedAfter)}</td>
          <td data-label="By">{r.by ?? 'Deleted user'}</td>
          <td data-label="Details"><span>{r.purchaseId ? <Link href={`/admin/purchases/${r.purchaseId}`}>{r.reference}</Link> : r.reference}{r.campaign && <small>{r.campaign}</small>}{r.reason && <small>{r.reason}</small>}</span></td>
          <td />
        </tr>
      )} />
    </>
  );
}
export default function HistoryPage() {
  return <Suspense fallback={<p role="status">Loading…</p>}><History /></Suspense>;
}
