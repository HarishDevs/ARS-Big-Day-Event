'use client';
import type { Gift, PurchaseDetail, Supplier } from '@bigday/shared-types';
import { lineTotal, purchaseCreateSchema, purchaseUpdateSchema, rupees } from '@bigday/validation';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { Input, useForm, useUnsaved } from '@/components/form';
import { Icon } from '@/components/icon';
import { useAll } from '@/lib/all';
import { showMoney, wholeNumber } from '@/lib/amounts';
import { api } from '@/lib/api';
import { today } from '@/lib/dates';

interface Line { key: number; giftId: string; quantity: string; unitPrice: string; tax: string }
const AMOUNT = /^\d{1,8}(\.\d{1,2})?$/;
const clean = (text: string) => text.trim().replaceAll(',', '');
/** In paise, or null while something is missing or wrong. */
function costOf(line: Line): bigint | null {
  const quantity = wholeNumber(line.quantity), unitPrice = clean(line.unitPrice), tax = clean(line.tax) || '0';
  return quantity && AMOUNT.test(unitPrice) && AMOUNT.test(tax) ? lineTotal({ quantity, unitPrice, tax }) : null;
}

export function PurchaseForm({ purchase, onSaved, onCancel }: { purchase: PurchaseDetail | null; onSaved: (p: PurchaseDetail) => void; onCancel?: () => void }) {
  const form = useForm();
  // Kept while this form is open, so pressing Save again after a lost connection cannot save it twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const gifts = useAll<Gift>('/admin/gifts?status=ACTIVE'), suppliers = useAll<Supplier>('/admin/suppliers?status=ACTIVE');
  const locked = !!purchase?.receipts.length;
  const [supplierId, setSupplierId] = useState(purchase?.supplier.id ?? '');
  const next = useRef(purchase?.items.length ?? 1);
  const [lines, setLines] = useState<Line[]>(() => purchase?.items.map((i, key) => ({ key, giftId: i.gift.id, quantity: String(i.quantity), unitPrice: i.unitPrice, tax: Number(i.tax) ? i.tax : '' })) ?? [{ key: 0, giftId: '', quantity: '', unitPrice: '', tax: '' }]);
  const [touched, setTouched] = useState(false);
  useUnsaved(touched);
  // Whoever is already in the purchase stays in the boxes, also when inactive by now.
  const withOwn = <T extends { id: string; name: string }>(own: T[], all: T[] | null) => [...own.filter(o => !all?.some(a => a.id === o.id)), ...all ?? []];
  const giftOptions = withOwn<{ id: string; name: string; code: string }>(purchase?.items.map(i => i.gift) ?? [], gifts.items);
  const supplierOptions = withOwn<{ id: string; name: string }>(purchase ? [purchase.supplier] : [], suppliers.items);
  const change = (key: number, part: Partial<Line>) => { setTouched(true); setLines(all => all.map(l => (l.key === key ? { ...l, ...part } : l))); };
  const costs = lines.map(costOf);
  const total = costs.reduce<bigint>((n, c) => n + (c ?? 0n), 0n);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input = {
      supplierId, purchaseDate: data.get('purchaseDate') ?? purchase?.date, invoiceNumber: data.get('invoiceNumber'), invoiceDate: data.get('invoiceDate'), reference: data.get('reference'), remarks: data.get('remarks'),
      items: lines.map(l => ({ giftId: l.giftId, quantity: wholeNumber(l.quantity), unitPrice: l.unitPrice, tax: l.tax })),
    };
    const body = purchase ? form.check(purchaseUpdateSchema, input) : form.check(purchaseCreateSchema, { requestId, ...input });
    if (body) void form.run(async () => {
      const saved = await api<PurchaseDetail>(purchase ? `/admin/purchases/${purchase.id}` : '/admin/purchases', { method: purchase ? 'PUT' : 'POST', body });
      setTouched(false);
      onSaved(saved);
    });
  }
  const box = (line: Line, i: number, name: 'quantity' | 'unitPrice' | 'tax', label: string) => {
    const error = form.errors[`items.${i}.${name}`], id = `line-${line.key}-${name}`;
    return <div className="field"><label htmlFor={id}>{label}</label><input id={id} inputMode={name === 'quantity' ? 'numeric' : 'decimal'} autoComplete="off" maxLength={14} disabled={locked} value={line[name]} aria-invalid={!!error} aria-describedby={`${id}-error`} onChange={e => change(line.key, { [name]: e.target.value })} /><span id={`${id}-error`} className="error">{error}</span></div>;
  };
  return (
    <form className="panel" onSubmit={submit} onChange={() => setTouched(true)} noValidate aria-label="Purchase">
      {locked && <p className="notice-line">Something was already delivered, so only the invoice, reference and remarks can still be changed.</p>}
      <div className="pair">
        <div className="field"><label htmlFor="supplier">Supplier</label>
          <select id="supplier" value={supplierId} disabled={locked} aria-invalid={!!form.errors.supplierId} aria-describedby="supplier-error" onChange={e => setSupplierId(e.target.value)}><option value="">{suppliers.items ? 'Choose a supplier' : 'Loading…'}</option>{supplierOptions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          {suppliers.items?.length === 0 && <small>There is no supplier yet. <Link href="/admin/suppliers">Add one</Link></small>}
          <span id="supplier-error" className="error">{form.errors.supplierId ?? suppliers.error}</span>
        </div>
        <Input form={form} name="purchaseDate" type="date" label="Purchase date" defaultValue={purchase?.date ?? today()} disabled={locked} />
        <Input form={form} name="invoiceNumber" label="Invoice number (optional)" defaultValue={purchase?.invoiceNumber ?? ''} maxLength={80} />
        <Input form={form} name="invoiceDate" type="date" label="Invoice date (optional)" defaultValue={purchase?.invoiceDate ?? ''} />
      </div>
      <fieldset>
        <legend>Gifts</legend>
        {lines.map((line, i) => {
          const error = form.errors[`items.${i}.giftId`], id = `line-${line.key}-gift`;
          return (
            <div key={line.key} className="question top" role="group" aria-label={`Gift ${i + 1}`}>
              <div className="field"><label htmlFor={id}>Gift</label>
                <select id={id} value={line.giftId} disabled={locked} aria-invalid={!!error} aria-describedby={`${id}-error`} onChange={e => change(line.key, { giftId: e.target.value })}><option value="">{gifts.items ? 'Choose a gift' : 'Loading…'}</option>{giftOptions.map(g => <option key={g.id} value={g.id}>{g.name} ({g.code})</option>)}</select>
                <span id={`${id}-error`} className="error">{error}</span>
              </div>
              {box(line, i, 'quantity', 'Quantity')}{box(line, i, 'unitPrice', 'Price each (₹)')}{box(line, i, 'tax', 'Tax for all (₹)')}
              <p className="sum wide">{costs[i] == null ? '' : showMoney(rupees(costs[i]!))} {!locked && lines.length > 1 && <button type="button" className="link" aria-label={`Remove gift ${i + 1}`} onClick={() => { setTouched(true); setLines(all => all.filter(l => l.key !== line.key)); }}>Remove</button>}</p>
            </div>
          );
        })}
        {!locked && <button type="button" className="link" disabled={lines.length >= 50} onClick={() => setLines(all => [...all, { key: next.current++, giftId: '', quantity: '', unitPrice: '', tax: '' }])}><Icon name="add" />Add another gift</button>}
        <p className="error">{gifts.error}</p>
        <p className="sum" role="status">Total: <b>{showMoney(rupees(total))}</b></p>
      </fieldset>
      <Input form={form} name="reference" label="Your reference (optional)" defaultValue={purchase?.reference ?? ''} maxLength={120} />
      <Input form={form} name="remarks" label="Remarks (optional)" long defaultValue={purchase?.remarks ?? ''} maxLength={500} />
      <p className="error" role="alert">{form.failure}</p>
      <div className="dialog-actions">
        {onCancel && <button type="button" className="button quiet" disabled={form.busy} onClick={onCancel}>Cancel</button>}
        <button type="submit" className="button" disabled={form.busy}>{form.busy ? 'Please wait…' : 'Save purchase'}</button>
      </div>
    </form>
  );
}
