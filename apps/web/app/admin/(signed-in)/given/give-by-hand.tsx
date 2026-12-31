'use client';
import { RECIPIENT_TYPES } from '@bigday/shared-types';
import { distributionSchema } from '@bigday/validation';
import { useState } from 'react';
import { CampaignChoice, useChosenDealer } from '@/components/campaign-choice';
import { Dialog, Input, useForm } from '@/components/form';
import { showNumber, wholeNumber } from '@/lib/amounts';
import { api, ApiError } from '@/lib/api';
import { today } from '@/lib/dates';

/** Records a gift that somebody got without a spin. */
export function GiveByHand({ campaignId: first = '', onClose, onSaved }: { campaignId?: string; onClose: () => void; onSaved: (message: string) => void }) {
  const form = useForm();
  // Kept while this form is open, so pressing Save again after a lost connection cannot count twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const [place, setPlace] = useState({ campaignId: first, dealerId: '' });
  const [giftId, setGiftId] = useState('');
  const dealer = useChosenDealer(place.campaignId, place.dealerId), gift = dealer?.gifts.find(g => g.id === giftId);
  function submit(data: FormData) {
    const wrong = { ...(!place.campaignId && { campaignId: 'Choose a campaign.' }), ...(place.campaignId && !dealer && { dealerId: 'Choose a dealer.' }), ...(dealer && !gift && { giftId: 'Choose a gift.' }) };
    if (Object.keys(wrong).length) { form.fail(wrong); return; }
    const quantity = wholeNumber(data.get('quantity'));
    if (!quantity) { form.fail({ quantity: 'Enter a whole number, at least 1.' }); return; }
    if (quantity > gift!.available) { form.fail({ quantity: gift!.available ? `Only ${showNumber(gift!.available)} left.` : 'None left.' }); return; }
    const plain = (errors: Record<string, string>) => Object.fromEntries(Object.entries(errors).map(([place, text]) => [place.replace(/^items\.0\./, ''), text]));
    const parsed = distributionSchema.safeParse({ campaignId: place.campaignId, dealerId: dealer!.id, items: [{ requestId, giftId, quantity, ...Object.fromEntries(['givenOn', 'recipientName', 'recipientType', 'recipientReference', 'mobile', 'remarks'].map(k => [k, data.get(k)])) }] });
    if (!parsed.success) { form.fail(plain(Object.fromEntries(parsed.error.issues.map(i => [i.path.join('.'), i.message])))); return; }
    void form.run(async () => {
      try { await api('/admin/distributions', { method: 'POST', body: parsed.data }); } catch (e) { throw e instanceof ApiError ? new ApiError(e.code, e.message, plain(e.fields)) : e; }
      onSaved(`Saved: ${showNumber(quantity)} ${gift!.name}.`);
    });
  }
  return (
    <Dialog title="Give without a spin" form={form} onSubmit={submit} onClose={onClose}>
      <CampaignChoice form={form} {...place} fixed={!!first} onChange={part => { setPlace({ ...place, ...part }); setGiftId(''); }} />
      <div className="field"><label htmlFor="given-gift">Gift</label>
        <select id="given-gift" value={giftId} disabled={!dealer} aria-invalid={!!form.errors.giftId} aria-describedby="given-gift-error" onChange={e => setGiftId(e.target.value)}>
          <option value="">Choose a gift</option>{dealer?.gifts.map(g => <option key={g.id} value={g.id} disabled={!g.available}>{g.name}: {g.available ? `${showNumber(g.available)} left` : 'none left'}</option>)}
        </select>
        <span id="given-gift-error" className="error">{form.errors.giftId}</span></div>
      <Input form={form} name="quantity" label="How many" inputMode="numeric" defaultValue="1" />
      <Input form={form} name="recipientName" label="Name of the person" maxLength={120} />
      <label className="field">Who is it?<select name="recipientType" defaultValue="CUSTOMER">{Object.entries(RECIPIENT_TYPES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></label>
      <Input form={form} name="mobile" label="Mobile number (optional)" type="tel" inputMode="tel" maxLength={24} />
      <Input form={form} name="recipientReference" label="Their reference (optional)" hint="Such as an employee or invoice number." maxLength={80} />
      <Input form={form} name="givenOn" label="Given on" type="date" defaultValue={today()} max={today()} />
      <Input form={form} name="remarks" label="Remarks (optional)" maxLength={500} />
    </Dialog>
  );
}
