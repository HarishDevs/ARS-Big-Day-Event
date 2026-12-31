'use client';
import type { LedgerRow, StockMovement } from '@bigday/shared-types';
import Link from 'next/link';
import { Suspense } from 'react';
import { Filter, Results, useList } from '@/components/list';
import { ScopeFilters } from '@/components/scope-filters';
import { showDate } from '@/lib/dates';

const MOVEMENT: Record<StockMovement, string> = {
  ALLOCATE: 'First stock', RECEIVE: 'More stock', ADJUST: 'Corrected', TRANSFER_IN: 'Moved in', TRANSFER_OUT: 'Moved out', RESERVE: 'Won', ISSUE: 'Given', RELEASE: 'Back to available', GIVE: 'Given without a spin', RETURN: 'Back in house', DAMAGE: 'Damaged', MISSING: 'Missing',
};
const OUT = new Set<StockMovement>(['RESERVE', 'TRANSFER_OUT', 'GIVE', 'RETURN', 'DAMAGE', 'MISSING']);
/** The change to available stock. Giving a gift changes nothing here, because it left when it was won. */
const effect = ({ type, quantity }: LedgerRow) => (type === 'ISSUE' ? '0' : OUT.has(type) ? (quantity < 0 ? `+${-quantity}` : `−${quantity}`) : quantity < 0 ? `−${-quantity}` : `+${quantity}`);

function History() {
  const list = useList<LedgerRow>('/admin/inventory/ledger', { campaignId: '', dealerId: '', giftId: '', type: '' });
  return (
    <>
      <Link className="back" href="/admin/stock">Back to stock</Link>
      <h1>Stock history</h1>
      <div className="filters">
        <ScopeFilters list={list} />
        <Filter list={list} name="type" label="Movement" all="All" options={MOVEMENT} />
      </div>
      {list.query.giftId && <p>Showing one gift only. <button type="button" className="link" onClick={() => list.filter({ giftId: '' })}>Show all gifts</button></p>}
      <Results list={list} label="Stock history" columns={['When', 'Movement', 'Gift', 'Dealer', 'Change', 'Available after', 'By', 'Details']} empty="No movements match." row={r => (
        <tr key={r.id}>
          <th scope="row" className="date">{showDate(r.at)}</th>
          <td data-label="Movement">{MOVEMENT[r.type]}{OUT.has(r.type) && r.quantity < 0 && <small>Undone</small>}</td>
          <td data-label="Gift">{r.gift}</td>
          <td data-label="Dealer">{r.dealer}<small>{r.campaign}</small></td>
          <td data-label="Change">{effect(r)}</td>
          <td data-label="Available after">{r.availableAfter}</td>
          <td data-label="By">{r.by ?? (r.type === 'RESERVE' ? 'Customer' : 'System')}</td>
          <td data-label="Details">{[r.reference, r.reason].filter(Boolean).join(', ') || '–'}</td>
          <td />
        </tr>
      )} />
    </>
  );
}
export default function HistoryPage() {
  return <Suspense fallback={<p role="status">Loading…</p>}><History /></Suspense>;
}
