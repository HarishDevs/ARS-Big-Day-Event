'use client';
import { allocationSchema } from '@bigday/validation';
import { useState } from 'react';
import { Dialog, Input, useForm } from '@/components/form';
import { showNumber, wholeNumber } from '@/lib/amounts';
import { api, ApiError } from '@/lib/api';

/** asked: the open request of a coordinator for this gift. Giving the gift answers it. */
export interface GiftToGive { id: string; name: string; inHouse: number; unit?: string; asked?: { id: string; quantity: number } | undefined }

/** Gives gifts from in-house stock to a campaign. */
export function GiveDialog({ campaign, dealer, gifts, onClose, onSaved }: { campaign: { id: string; name: string }; dealer: { id: string; name: string }; gifts: GiftToGive[]; onClose: () => void; onSaved: (message: string) => void }) {
  const form = useForm();
  // Kept while this form is open, so pressing Give again after a lost connection cannot count twice.
  const [requestId] = useState(() => crypto.randomUUID());
  function submit(data: FormData) {
    const wrong: Record<string, string> = {};
    const chosen = gifts.flatMap((gift, i) => {
      const text = String(data.get(`gift.${gift.id}`) ?? '').trim();
      if (!text || /^0+$/.test(text)) return [];
      const quantity = wholeNumber(text);
      if (!quantity) wrong[`gift.${gift.id}`] = 'Enter a whole number.';
      else if (quantity > gift.inHouse) wrong[`gift.${gift.id}`] = gift.inHouse ? `Only ${showNumber(gift.inHouse)} in house.` : 'None in house.';
      return [{ gift, quantity: quantity ?? 0, i }];
    });
    if (Object.keys(wrong).length) { form.fail(wrong); return; }
    if (!chosen.length) { form.fail({ [`gift.${gifts[0]!.id}`]: 'Enter how many to give.' }); return; }
    const body = form.check(allocationSchema, {
      requestId, campaignId: campaign.id, dealerId: dealer.id, reason: data.get('reason'),
      items: chosen.map(c => ({ giftId: c.gift.id, quantity: c.quantity })), requestIds: chosen.flatMap(c => c.gift.asked?.id ?? []),
    });
    if (body) void form.run(async () => {
      try {
        const { reference } = await api<{ reference: string }>('/admin/central/allocations', { method: 'POST', body });
        onSaved(`Given to ${dealer.name}. Reference ${reference}.`);
      } catch (e) {
        // The API counts only the gifts that were sent; the boxes stand for all.
        if (!(e instanceof ApiError)) throw e;
        throw new ApiError(e.code, e.message, Object.fromEntries(Object.entries(e.fields).map(([place, text]) => { const gift = chosen[Number(/^items\.(\d+)/.exec(place)?.[1])]?.gift; return [gift ? `gift.${gift.id}` : place, text]; })));
      }
    });
  }
  return (
    <Dialog title="Give gifts" form={form} onSubmit={submit} onClose={onClose} action="Give">
      <p><b>{campaign.name}</b><br />{dealer.name}</p>
      {gifts.map((g, i) => (
        <Input key={g.id} form={form} name={`gift.${g.id}`} inputMode="numeric" label={g.name} autoFocus={!i} defaultValue={g.asked && g.inHouse ? Math.min(g.asked.quantity, g.inHouse) : ''}
          hint={[`${showNumber(g.inHouse)}${g.unit ? ` ${g.unit}` : ''} in house`, g.asked && `${showNumber(g.asked.quantity)} asked for`].filter(Boolean).join(', ')} />
      ))}
      <Input form={form} name="reason" label="Note (optional)" hint="The dealer can read it." maxLength={500} />
    </Dialog>
  );
}
