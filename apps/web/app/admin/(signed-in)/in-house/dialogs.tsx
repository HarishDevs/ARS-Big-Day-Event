'use client';
import type { CentralStockRow, Supplier } from '@bigday/shared-types';
import { centralChangeSchema, giftStockSchema } from '@bigday/validation';
import { useState } from 'react';
import { Dialog, Input, useForm } from '@/components/form';
import { useAll } from '@/lib/all';
import { showNumber, wholeNumber } from '@/lib/amounts';
import { api } from '@/lib/api';

type Props = { row: CentralStockRow; onClose: () => void; onSaved: (message: string) => void };
type Kind = 'OPENING' | 'ADJUST' | 'DAMAGE' | 'WRITE_OFF' | 'DISPOSE';
const KINDS: Record<Exclude<Kind, 'OPENING'>, string> = { ADJUST: 'I counted the stock', DAMAGE: 'Some are damaged', WRITE_OFF: 'Some are missing', DISPOSE: 'Damaged ones were thrown away' };
const QUESTION: Record<Kind, string> = { OPENING: 'How many are in the store now?', ADJUST: 'How many good ones are in the store?', DAMAGE: 'How many are damaged?', WRITE_OFF: 'How many are missing?', DISPOSE: 'How many were thrown away?' };

export function ChangeDialog({ row, onClose, onSaved }: Props) {
  const form = useForm();
  // Kept while this form is open, so pressing Save again after a lost connection cannot count twice.
  const [requestId] = useState(() => crypto.randomUUID());
  // What the person saw when they opened the form, even if the list behind it is loaded again.
  const [seen] = useState(row);
  const [kind, setKind] = useState<Kind>(row.isNew ? 'OPENING' : 'ADJUST');
  const [typed, setTyped] = useState('');
  const { gift, available, damaged } = seen;
  const n = wholeNumber(typed);
  const most = kind === 'DISPOSE' ? damaged : available;
  const after = n === undefined ? ''
    : kind === 'OPENING' ? '' : kind === 'ADJUST' ? (n === available ? 'This matches our records.' : `That is ${showNumber(Math.abs(n - available))} ${n > available ? 'more' : 'fewer'} than our records say.`)
    : n > most ? `Our records say only ${showNumber(most)}.` : `${showNumber(most - n)} ${kind === 'DISPOSE' ? 'damaged ones' : 'good ones'} will be left.`;
  function submit(data: FormData) {
    const body = form.check(centralChangeSchema, { kind, requestId, giftId: gift.id, quantity: wholeNumber(data.get('quantity')), reason: data.get('reason'), ...(kind === 'ADJUST' && { expected: available }) });
    if (body) void form.run(async () => {
      const now = await api<{ available: number }>('/admin/central/change', { method: 'POST', body });
      onSaved(`${gift.name}: ${showNumber(now.available)} available.`);
    });
  }
  return (
    <Dialog title={kind === 'OPENING' ? 'Opening stock' : 'Correct stock'} form={form} onSubmit={submit} onClose={onClose}>
      <p><b>{gift.name}</b><br />{showNumber(available)} available, {showNumber(damaged)} damaged</p>
      {kind === 'OPENING'
        ? <p>For gifts you already had before using this page. Enter gifts you buy from now on under Purchases.</p>
        : <label className="field">What happened?<select value={kind} onChange={e => setKind(e.target.value as Kind)}>{Object.entries(KINDS).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>}
      <Input form={form} name="quantity" inputMode="numeric" label={QUESTION[kind]} onInput={e => setTyped(e.currentTarget.value)} autoFocus={kind === 'OPENING'} />
      <p role="status" className="muted">{after}</p>
      <Input form={form} name="reason" label={kind === 'OPENING' ? 'Note (optional)' : 'Reason'} maxLength={500} />
    </Dialog>
  );
}

export function DetailsDialog({ row, onClose, onSaved }: Props) {
  const form = useForm();
  const suppliers = useAll<Supplier>('/admin/suppliers?status=ACTIVE');
  const [supplierId, setSupplierId] = useState(row.supplier?.id ?? '');
  // The present supplier stays in the list, also when it is inactive or the list is still loading.
  const options = [...(row.supplier && !suppliers.items?.some(s => s.id === row.supplier!.id) ? [row.supplier] : []), ...suppliers.items ?? []];
  function submit(data: FormData) {
    const body = form.check(giftStockSchema, { unit: data.get('unit'), unitCost: data.get('unitCost'), supplierId, minimum: wholeNumber(data.get('minimum')) });
    if (body) void form.run(async () => { await api(`/admin/central/gifts/${row.gift.id}`, { method: 'PUT', body }); onSaved('Details saved.'); });
  }
  return (
    <Dialog title={row.gift.name} form={form} onSubmit={submit} onClose={onClose}>
      <Input form={form} name="minimum" inputMode="numeric" label="Warn at this number or below" hint="0 means no warning." defaultValue={row.minimum} />
      <div className="pair">
        <Input form={form} name="unit" label="Unit" hint="Such as Nos, Box or Set." defaultValue={row.unit} maxLength={20} />
        <Input form={form} name="unitCost" inputMode="decimal" label="Usual price (optional)" hint="In rupees, for one unit." defaultValue={row.unitCost ?? ''} maxLength={14} />
      </div>
      <label className="field">Usual supplier (optional)<select value={supplierId} onChange={e => setSupplierId(e.target.value)}><option value="">None</option>{options.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select><span className="error">{form.errors.supplierId ?? suppliers.error}</span></label>
    </Dialog>
  );
}
