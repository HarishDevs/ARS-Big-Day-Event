'use client';
import type { StockCheck, StockRow } from '@bigday/shared-types';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Toast } from '@/components/form';
import { Filter, Results, Search, useList } from '@/components/list';
import { ScopeFilters } from '@/components/scope-filters';
import { Icon } from '@/components/icon';
import { api, imageUrl, messageOf } from '@/lib/api';
import { useAdmin } from '../layout';
import { StockDialog, type StockAction } from './stock-dialog';

export default function StockPage() {
  const { permissions } = useAdmin();
  const manage = permissions.includes('inventory.manage');
  const list = useList<StockRow>('/admin/inventory', { search: '', campaignId: '', dealerId: '', stock: '' });
  const [open, setOpen] = useState<{ row: StockRow; action: StockAction } | null>(null);
  // The list may still be loading the numbers after the last change when a form is opened.
  const latest = (row: StockRow) => list.result?.items.find(r => r.campaign.id === row.campaign.id && r.dealer.id === row.dealer.id && r.gift.id === row.gift.id) ?? row;
  const [notice, setNotice] = useState('');
  const [check, setCheck] = useState('');
  const clear = useCallback(() => setNotice(''), []);

  async function runCheck() {
    setCheck('Checking…');
    try {
      const { checked, wrong } = await api<StockCheck>('/admin/inventory/check');
      setCheck(wrong.length
        ? `${wrong.length} of ${checked} do not match their history: ${wrong.slice(0, 10).map(w => `${w.gift} at ${w.dealer} (${w.campaign})`).join('; ')}. Please report this to IT.`
        : `All ${checked} stock records match their history.`);
    } catch (e) { setCheck(messageOf(e)); }
  }
  return (
    <>
      <div className="title-row"><h1>Stock</h1><div className="dialog-actions">
        {manage && <button type="button" className="button quiet" onClick={() => void runCheck()}><Icon name="done" />Check records</button>}
        <Link className="button quiet" href="/admin/stock/history"><Icon name="calendar" />History</Link>
      </div></div>
      <div className="filters">
        <Search list={list} placeholder="Gift name or code" />
        <ScopeFilters list={list} />
        <Filter list={list} name="stock" label="Stock" all="All" options={{ IN: 'In stock', OUT: 'Out of stock' }} />
      </div>
      <p role="status">{check}</p>
      <Toast message={notice} onDone={clear} />
      <Results list={list} label="Stock" columns={['Gift', 'Campaign', 'Dealer', 'Available', 'Reserved', 'Given']} empty="No gifts match." row={r => {
        const finished = r.campaign.status === 'COMPLETED' || r.campaign.status === 'ARCHIVED';
        const act = (action: StockAction, text: string) => <button type="button" className="link" aria-label={`${text}: ${r.gift.name} at ${r.dealer.name}`} onClick={() => setOpen({ row: r, action })}>{text}</button>;
        return (
          <tr key={`${r.campaign.id}${r.dealer.id}${r.gift.id}`}>
            <th scope="row"><span className="with-thumb"><span className="thumb">{r.gift.image ? <img src={imageUrl(r.gift.image)} alt="" loading="lazy" /> : <Icon name="gift" />}</span><span>{r.gift.name}{!r.onWheel && <small>Not on the wheel</small>}</span></span></th>
            <td data-label="Campaign">{r.campaign.name}</td>
            <td data-label="Dealer">{r.dealer.name}</td>
            <td data-label="Available">{r.available ? <b>{r.available}</b> : <span className="badge bad">Out of stock</span>}</td>
            <td data-label="Reserved">{r.reserved}</td>
            <td data-label="Given">{r.issued + r.distributed}</td>
            <td className="actions">
              {manage && !finished && r.onWheel && act('ask', 'Ask for more')}
              {manage && act('count', 'Count')}
              {permissions.includes('inventory.transfer') && !finished && r.available > 0 && act('transfer', 'Move')}
              <Link className="link" aria-label={`History: ${r.gift.name} at ${r.dealer.name}`} href={`/admin/stock/history?${new URLSearchParams({ campaignId: r.campaign.id, dealerId: r.dealer.id, giftId: r.gift.id })}`}><Icon name="calendar" />History</Link>
            </td>
          </tr>
        );
      }} />
      {open && <StockDialog action={open.action} row={latest(open.row)} onClose={() => setOpen(null)} onSaved={message => { setOpen(null); setNotice(message); list.reload(); }} />}
    </>
  );
}
