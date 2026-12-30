'use client';
import type { PurchaseDetail, PurchaseReceipt } from '@bigday/shared-types';
import { reasonSchema } from '@bigday/validation';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useId, useState } from 'react';
import { Dialog, Input, Toast, useForm } from '@/components/form';
import { Icon } from '@/components/icon';
import { showMoney, showNumber } from '@/lib/amounts';
import { api, ApiError, messageOf } from '@/lib/api';
import { showDate, showDay } from '@/lib/dates';
import { shrinkImage } from '@/lib/image';
import { useAdmin } from '../../layout';
import { PurchaseForm } from '../purchase-form';
import { PurchaseBadge } from '../status';
import { DeliveryDialog } from './delivery-dialog';

export default function PurchasePage() {
  const { id } = useParams<{ id: string }>();
  const manage = useAdmin().permissions.includes('central.manage');
  const [purchase, setPurchase] = useState<PurchaseDetail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const clear = useCallback(() => setNotice(''), []);
  const [open, setOpen] = useState<'edit' | 'delivery' | 'cancel' | PurchaseReceipt | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    api<PurchaseDetail>(`/admin/purchases/${id}`, { signal: stop.signal }).then(setPurchase, e => { if (!stop.signal.aborted) setError(messageOf(e)); });
    return () => stop.abort();
  }, [id]);
  const back = <Link className="back" href="/admin/purchases">All purchases</Link>;
  if (!purchase) return <>{back}<h1>Purchase</h1>{error ? <p className="error" role="alert">{error}</p> : <p role="status">Loading…</p>}</>;
  const p = purchase;
  const saved = (message: string) => (now: PurchaseDetail) => { setPurchase(now); setOpen(null); setNotice(message); };
  const inStock = p.receipts.some(r => !r.reversed);
  return (
    <>
      {back}
      <div className="title-row"><h1>{p.number}</h1><PurchaseBadge status={p.status} />
        {manage && open !== 'edit' && p.status !== 'CANCELLED' && <div className="dialog-actions">
          {!inStock && <button type="button" className="button quiet" onClick={() => setOpen('cancel')}>Cancel purchase</button>}
          <button type="button" className="button quiet" onClick={() => setOpen('edit')}><Icon name="edit" />Edit</button>
          {p.items.some(i => i.accepted < i.quantity) && <button type="button" className="button" onClick={() => setOpen('delivery')}><Icon name="truck" />Record delivery</button>}
        </div>}
      </div>
      <Toast message={notice} onDone={clear} />
      {p.cancelReason && <p className="notice-line bad">Cancelled: {p.cancelReason}</p>}
      {open === 'edit' ? <PurchaseForm purchase={p} onSaved={saved('Purchase saved.')} onCancel={() => setOpen(null)} /> : <>
        <section className="panel" aria-label="Purchase details">
          <dl className="facts row">
            {([['Supplier', p.supplier.name], ['Purchase date', showDay(p.date)], ['Invoice number', p.invoiceNumber], ['Invoice date', p.invoiceDate && showDay(p.invoiceDate)], ['Your reference', p.reference], ['Entered by', p.by ?? 'Deleted user'], ['Remarks', p.remarks]] as const)
              .filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          <Invoice purchase={p} manage={manage} onSaved={() => { setPurchase({ ...p, hasInvoice: true }); setNotice('Invoice saved.'); }} />
        </section>
        <h2>Gifts</h2>
        <div className="table-wrapper" role="region" aria-label="Gifts" tabIndex={0}>
          <table>
            <thead><tr>{['Gift', 'Ordered', 'Good', 'Damaged', 'Still to come', 'Price each', 'Tax', 'Total'].map(c => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{p.items.map(i => (
              <tr key={i.id}>
                <th scope="row">{i.gift.name}<small>{i.gift.code}</small></th>
                <td data-label="Ordered">{showNumber(i.quantity)}</td>
                <td data-label="Good">{showNumber(i.accepted)}</td>
                <td data-label="Damaged">{showNumber(i.damaged)}</td>
                <td data-label="Still to come">{p.status === 'CANCELLED' ? '–' : showNumber(Math.max(0, i.quantity - i.accepted))}</td>
                <td data-label="Price each">{showMoney(i.unitPrice)}</td>
                <td data-label="Tax">{showMoney(i.tax)}</td>
                <td data-label="Total">{showMoney(i.total)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="sum">Total: <b>{showMoney(p.total)}</b></p>
        <section className="panel" aria-label="Deliveries">
          <h2>Deliveries</h2>
          {!p.receipts.length && <p>Nothing was delivered yet.</p>}
          {p.receipts.map(r => (
            <div key={r.id} className={`receipt ${r.reversed ? 'undone' : ''}`}>
              <p><b>{showDay(r.receivedOn)}</b>, {r.reference}: {r.items.map(i => `${showNumber(i.received)} ${i.gift}${i.damaged ? ` (${showNumber(i.damaged)} damaged)` : ''}`).join('; ')}</p>
              <p className="muted">Entered by {r.by ?? 'a deleted user'}, {showDate(r.createdAt)}{r.remarks && `. ${r.remarks}`}</p>
              {r.reversed
                ? <p>Reversed by {r.reversed.by ?? 'a deleted user'}, {showDate(r.reversed.at)}. {r.reversed.reason}</p>
                : manage && <button type="button" className="link" aria-label={`Reverse delivery ${r.reference}`} onClick={() => setOpen(r)}>Reverse this delivery</button>}
            </div>
          ))}
        </section>
      </>}
      {open === 'delivery' && <DeliveryDialog purchase={p} onClose={() => setOpen(null)} onSaved={saved('Delivery saved. The good gifts are in stock.')} />}
      {open === 'cancel' && <ReasonDialog title={`Cancel ${p.number}?`} text="It stays in the list as cancelled. This cannot be undone." path={`/admin/purchases/${id}/cancel`} action="Cancel purchase" onClose={() => setOpen(null)} onSaved={saved('Purchase cancelled.')} />}
      {typeof open === 'object' && open && <ReasonDialog title={`Reverse delivery ${open.reference}?`} text="Its gifts are taken out of in-house stock again. Both entries stay in the history." path={`/admin/purchases/${id}/receipts/${open.id}/reverse`} action="Reverse delivery" onClose={() => setOpen(null)} onSaved={saved('Delivery reversed.')} />}
    </>
  );
}

function ReasonDialog({ title, text, path, action, onClose, onSaved }: { title: string; text: string; path: string; action: string; onClose: () => void; onSaved: (p: PurchaseDetail) => void }) {
  const form = useForm();
  return (
    <Dialog title={title} form={form} danger action={action} back="Keep it" onClose={onClose} onSubmit={data => {
      const body = form.check(reasonSchema, { reason: data.get('reason') });
      if (body) void form.run(async () => onSaved(await api<PurchaseDetail>(path, { method: 'POST', body })));
    }}>
      <p>{text}</p>
      <Input form={form} name="reason" label="Reason" maxLength={500} autoFocus />
    </Dialog>
  );
}

const LIMIT = 1_000_000;
function Invoice({ purchase, manage, onSaved }: { purchase: PurchaseDetail; manage: boolean; onSaved: () => void }) {
  const id = useId();
  const path = `/admin/purchases/${purchase.id}/invoice`;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true); setError('');
    try {
      const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      if (pdf && file.size > LIMIT) throw new ApiError('VALIDATION_FAILED', 'This PDF is larger than 1 MB. Use a smaller one, or a photo of the invoice.');
      const body = pdf ? new Blob([file], { type: 'application/pdf' })
        : await shrinkImage(file, 2000).catch(() => { throw new ApiError('VALIDATION_FAILED', 'This file could not be read. Use a PDF, PNG, JPEG or WebP file.'); });
      await api(path, { method: 'PUT', body });
      onSaved();
    } catch (e) { setError(messageOf(e)); }
    setBusy(false);
    // Lets the same file be chosen again.
    input.value = '';
  }
  return (
    <div className="field">
      {purchase.hasInvoice && <a className="link" href={process.env.NEXT_PUBLIC_API_URL + path} download><Icon name="download" />Download the invoice</a>}
      {manage && <><label htmlFor={id}>{purchase.hasInvoice ? 'Replace the invoice' : 'Copy of the invoice (optional)'}</label>
        <input id={id} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" disabled={busy} aria-describedby={`${id}-error`} onChange={e => void choose(e.currentTarget)} /></>}
      <span role="status">{busy ? 'Uploading…' : ''}</span>
      <span id={`${id}-error`} className="error" role="alert">{error}</span>
    </div>
  );
}
