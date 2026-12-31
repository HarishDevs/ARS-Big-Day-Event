'use client';
import type { CentralCheck, CentralStockRow, StockLevel } from '@bigday/shared-types';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Toast } from '@/components/form';
import { Icon } from '@/components/icon';
import { ACTIVE_OPTIONS, Filter, Results, Search, useList } from '@/components/list';
import { showNumber } from '@/lib/amounts';
import { api, imageUrl, messageOf } from '@/lib/api';
import { useAdmin } from '../layout';
import { ChangeDialog, DetailsDialog } from './dialogs';

const LEVEL: Record<StockLevel, string> = { OK: 'Enough', LOW: 'Low', OUT: 'Out of stock' };
const COLOUR: Record<StockLevel, string> = { OK: 'good', LOW: 'warn', OUT: 'bad' };

export default function InHousePage() {
  const manage = useAdmin().permissions.includes('central.manage');
  const list = useList<CentralStockRow>('/admin/central/stock', { search: '', level: '', status: '' });
  const [open, setOpen] = useState<{ row: CentralStockRow; what: 'change' | 'details' } | null>(null);
  // The list may still be loading the numbers after the last change when a form is opened.
  const latest = (row: CentralStockRow) => list.result?.items.find(r => r.gift.id === row.gift.id) ?? row;
  const [notice, setNotice] = useState('');
  const [check, setCheck] = useState('');
  const clear = useCallback(() => setNotice(''), []);
  const saved = (message: string) => { setOpen(null); setNotice(message); list.reload(); };

  async function runCheck() {
    setCheck('Checking…');
    try {
      const { checked, wrong } = await api<CentralCheck>('/admin/central/check');
      setCheck(wrong.length ? `${wrong.length} of ${checked} do not match their history: ${wrong.slice(0, 10).join('; ')}. Please report this to IT.` : `All ${checked} stock records match their history.`);
    } catch (e) { setCheck(messageOf(e)); }
  }
  return (
    <>
      <div className="title-row"><h1>In-house stock</h1><div className="dialog-actions">
        <button type="button" className="button quiet" onClick={() => void runCheck()}><Icon name="done" />Check records</button>
        <Link className="button quiet" href="/admin/in-house/history"><Icon name="calendar" />History</Link>
        {manage && <Link className="button" href="/admin/purchases/new"><Icon name="add" />Add purchase</Link>}
      </div></div>
      <p>Gifts that were bought and are not yet with a campaign.</p>
      <div className="filters">
        <Search list={list} placeholder="Name, code, SKU or category" />
        <Filter list={list} name="level" label="Stock" all="All" options={LEVEL} />
        <Filter list={list} name="status" label="Gift status" all="All" options={ACTIVE_OPTIONS} />
      </div>
      <p role="status">{check}</p>
      <Toast message={notice} onDone={clear} />
      <Results list={list} label="In-house stock" columns={['Gift', 'Available', 'Stock', 'Damaged', 'Bought', 'Given to campaigns', 'Came back']} empty="No gifts match." row={r => {
        const { gift } = r;
        return (
          <tr key={gift.id}>
            <th scope="row"><span className="with-thumb"><span className="thumb">{gift.image ? <img src={imageUrl(gift.image)} alt="" loading="lazy" /> : <Icon name="gift" />}</span><span>{gift.name}<small>{[gift.code, gift.category, gift.status === 'INACTIVE' && 'Inactive'].filter(Boolean).join(', ')}</small></span></span></th>
            <td data-label="Available"><b>{showNumber(r.available)}</b> {r.unit}</td>
            <td data-label="Stock"><span className={`badge ${COLOUR[r.level]}`}>{LEVEL[r.level]}</span></td>
            <td data-label="Damaged">{showNumber(r.damaged)}</td>
            <td data-label="Bought">{showNumber(r.received)}</td>
            <td data-label="Given to campaigns">{showNumber(r.allocated)}</td>
            <td data-label="Came back">{showNumber(r.returned)}</td>
            <td className="actions">
              {manage && !(r.isNew && gift.status === 'INACTIVE') && <button type="button" className="link" aria-label={`${r.isNew ? 'Enter opening stock' : 'Correct'}: ${gift.name}`} onClick={() => setOpen({ row: r, what: 'change' })}>{r.isNew ? 'Opening stock' : 'Correct'}</button>}
              {manage && <button type="button" className="link" aria-label={`Details: ${gift.name}`} onClick={() => setOpen({ row: r, what: 'details' })}><Icon name="edit" />Details</button>}
              <Link className="link" aria-label={`History: ${gift.name}`} href={`/admin/in-house/history?giftId=${gift.id}`}><Icon name="calendar" />History</Link>
            </td>
          </tr>
        );
      }} />
      {open?.what === 'change' && <ChangeDialog row={latest(open.row)} onClose={() => setOpen(null)} onSaved={saved} />}
      {open?.what === 'details' && <DetailsDialog row={latest(open.row)} onClose={() => setOpen(null)} onSaved={saved} />}
    </>
  );
}
