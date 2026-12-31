'use client';
import type { PurchaseDetail } from '@bigday/shared-types';
import { receiptSchema } from '@bigday/validation';
import { useState } from 'react';
import { Dialog, Input, useForm } from '@/components/form';
import { showNumber, wholeNumber } from '@/lib/amounts';
import { api } from '@/lib/api';
import { today } from '@/lib/dates';

export function DeliveryDialog({ purchase, onClose, onSaved }: { purchase: PurchaseDetail; onClose: () => void; onSaved: (p: PurchaseDetail) => void }) {
  const form = useForm();
  // Kept while this form is open, so pressing Save again after a lost connection cannot count twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const open = purchase.items.filter(i => i.accepted < i.quantity);
  function submit(data: FormData) {
    const body = form.check(receiptSchema, {
      requestId, receivedOn: data.get('receivedOn'), remarks: data.get('remarks'),
      items: open.map((item, i) => ({ itemId: item.id, received: wholeNumber(data.get(`items.${i}.received`)), damaged: String(data.get(`items.${i}.damaged`) ?? '').trim() ? wholeNumber(data.get(`items.${i}.damaged`)) ?? null : 0 })),
    });
    if (body) void form.run(async () => onSaved(await api<PurchaseDetail>(`/admin/purchases/${purchase.id}/receipts`, { method: 'POST', body })));
  }
  return (
    <Dialog title="Record delivery" form={form} onSubmit={submit} onClose={onClose} action="Save delivery">
      <Input form={form} name="receivedOn" type="date" label="Delivered on" defaultValue={today()} max={today()} />
      {open.map((item, i) => (
        <fieldset key={item.id}>
          <legend>{item.gift.name}</legend>
          <div className="pair">
            <Input form={form} name={`items.${i}.received`} inputMode="numeric" label="How many arrived?" hint={`${showNumber(item.quantity - item.accepted)} still to come.`} defaultValue={item.quantity - item.accepted} autoFocus={!i} />
            <Input form={form} name={`items.${i}.damaged`} inputMode="numeric" label="Of these, damaged" hint="Kept apart from the good ones." defaultValue={0} />
          </div>
        </fieldset>
      ))}
      <Input form={form} name="remarks" label="Remarks (optional)" maxLength={500} />
    </Dialog>
  );
}
