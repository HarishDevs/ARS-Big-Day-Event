'use client';
import type { PurchaseSummary } from '@bigday/shared-types';
import Link from 'next/link';
import { Icon } from '@/components/icon';
import { Filter, Results, Search, useList } from '@/components/list';
import { showMoney, showNumber } from '@/lib/amounts';
import { showDay } from '@/lib/dates';
import { useAdmin } from '../layout';
import { PURCHASE_STATUS, PurchaseBadge } from './status';

export default function PurchasesPage() {
  const manage = useAdmin().permissions.includes('central.manage');
  const list = useList<PurchaseSummary>('/admin/purchases', { search: '', status: '', supplierId: '' });
  return (
    <>
      <div className="title-row"><h1>Purchases</h1>{manage && <Link className="button" href="/admin/purchases/new"><Icon name="add" />Add purchase</Link>}</div>
      <div className="filters">
        <Search list={list} placeholder="Number, invoice, supplier or gift" />
        <Filter list={list} name="status" label="Status" all="All" options={PURCHASE_STATUS} />
      </div>
      {list.query.supplierId && <p>Showing one supplier only. <button type="button" className="link" onClick={() => list.filter({ supplierId: '' })}>Show all suppliers</button></p>}
      <Results list={list} label="Purchases" columns={['Purchase', 'Date', 'Supplier', 'Invoice', 'In stock', 'Total', 'Status']} empty="No purchases match." row={p => (
        <tr key={p.id}>
          <th scope="row"><Link href={`/admin/purchases/${p.id}`}>{p.number}</Link></th>
          <td data-label="Date">{showDay(p.date)}</td>
          <td data-label="Supplier">{p.supplier.name}</td>
          <td data-label="Invoice">{p.invoiceNumber ?? '–'}</td>
          <td data-label="In stock">{showNumber(p.accepted)} of {showNumber(p.ordered)}</td>
          <td data-label="Total">{showMoney(p.total)}</td>
          <td data-label="Status"><PurchaseBadge status={p.status} /></td>
          <td className="actions"><Link className="link" aria-label={`Open ${p.number}`} href={`/admin/purchases/${p.id}`}><Icon name="open" />Open</Link></td>
        </tr>
      )} />
    </>
  );
}
