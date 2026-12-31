'use client';
import type { CampaignDetail, StockRow } from '@bigday/shared-types';
import { stockCountSchema, stockRequestSchema, stockTransferSchema } from '@bigday/validation';
import { useEffect, useState } from 'react';
import { Dialog, Input, useForm } from '@/components/form';
import { api, messageOf } from '@/lib/api';

export type StockAction = 'ask' | 'count' | 'transfer';
const TITLE = { ask: 'Ask for more', count: 'Count stock', transfer: 'Move stock' };

export function StockDialog({ row, action, onClose, onSaved }: { row: StockRow; action: StockAction; onClose: () => void; onSaved: (message: string) => void }) {
  const form = useForm();
  // Kept while this form is open, so pressing Save again after a lost connection cannot count twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const [typed, setTyped] = useState('');
  const present = row.available + row.reserved;
  const target = { requestId, campaignId: row.campaign.id, dealerId: row.dealer.id, giftId: row.gift.id };

  function submit(data: FormData) {
    const reason = data.get('reason');
    // Digits only: a stray space would otherwise count as 0.
    const number = (name: string) => { const text = String(data.get(name) ?? '').trim(); return /^\d{1,9}$/.test(text) ? Number(text) : undefined; };
    if (action === 'ask') {
      const body = form.check(stockRequestSchema, { ...target, quantity: number('quantity'), note: reason });
      if (body) void form.run(async () => { await api('/admin/stock-requests', { method: 'POST', body }); onSaved(`Asked for ${body.quantity} ${row.gift.name}. You see the answer under Stock requests.`); });
    } else if (action === 'count') {
      const body = form.check(stockCountSchema, { ...target, counted: number('counted'), expected: present, reason });
      if (body) void form.run(async () => { await api('/admin/inventory/count', { method: 'POST', body }); onSaved(body.counted === present ? 'The count matches.' : `${row.gift.name} corrected to ${body.counted}.`); });
    } else {
      const quantity = number('quantity');
      if (!quantity || quantity > row.available) { form.fail({ quantity: `Enter a whole number from 1 to ${row.available}.` }); return; }
      const body = form.check(stockTransferSchema, { requestId, campaignId: row.campaign.id, fromDealerId: row.dealer.id, toDealerId: data.get('toDealerId'), items: [{ giftId: row.gift.id, quantity }], reason });
      if (body) void form.run(async () => { const { reference } = await api<{ reference: string }>('/admin/inventory/transfers', { method: 'POST', body }); onSaved(`Moved ${quantity}. Reference ${reference}.`); });
    }
  }
  const n = /^\s*\d{1,9}\s*$/.test(typed) ? Number(typed) : null;
  const after = n === null || action === 'ask' ? '' : action === 'transfer' ? (n > 0 && n <= row.available ? `${row.available - n} will be left here.` : '')
    : n === present ? 'This matches our records.' : `That is ${Math.abs(n - present)} ${n > present ? 'more' : 'fewer'} than our records say.`;
  return (
    <Dialog title={TITLE[action]} form={form} onSubmit={submit} onClose={onClose} action={{ ask: 'Ask', count: 'Save', transfer: 'Move' }[action]}>
      <p><b>{row.gift.name}</b><br />{row.dealer.name}, {row.campaign.name}<br />{row.available} available, {row.reserved} reserved for winners</p>
      {action === 'count'
        ? <Input form={form} name="counted" inputMode="numeric" autoComplete="off" label="How many are at the dealer now?" hint={`Include the ${row.reserved} reserved for winners. Our records say ${present}.`} onInput={e => setTyped(e.currentTarget.value)} autoFocus />
        : <Input form={form} name="quantity" inputMode="numeric" autoComplete="off" label={action === 'ask' ? 'How many more do you need?' : 'How many to move?'} onInput={e => setTyped(e.currentTarget.value)} autoFocus />}
      <p role="status" className="muted">{after}</p>
      {action === 'transfer' && <ToDealer row={row} error={form.errors.toDealerId} />}
      <Input form={form} name="reason" label={action === 'count' ? 'Reason' : 'Note (optional)'} maxLength={500} />
    </Dialog>
  );
}

function ToDealer({ row, error }: { row: StockRow; error: string | undefined }) {
  const [dealers, setDealers] = useState<CampaignDetail['dealers'] | null>(null);
  const [failure, setFailure] = useState('');
  useEffect(() => {
    const stop = new AbortController();
    api<CampaignDetail>(`/admin/campaigns/${row.campaign.id}`, { signal: stop.signal }).then(c => setDealers(c.dealers.filter(d => d.status === 'ACTIVE' && d.id !== row.dealer.id)), e => { if (!stop.signal.aborted) setFailure(messageOf(e)); });
    return () => stop.abort();
  }, [row]);
  return (
    <div className="field">
      <label htmlFor="to-dealer">Move to</label>
      <select id="to-dealer" name="toDealerId" defaultValue="" aria-invalid={!!error} aria-describedby="to-dealer-error"><option value="">{dealers ? 'Choose a dealer' : 'Loading…'}</option>{dealers?.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      {dealers?.length === 0 && <small>No other dealer you manage takes part in this campaign.</small>}
      <span id="to-dealer-error" className="error">{error ?? failure}</span>
    </div>
  );
}
