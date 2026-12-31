'use client';
import type { CampaignStock } from '@bigday/shared-types';
import { stockReturnSchema } from '@bigday/validation';
import { useState } from 'react';
import { Dialog, Input, useForm } from '@/components/form';
import { showNumber, wholeNumber } from '@/lib/amounts';
import { api, ApiError } from '@/lib/api';
import { today } from '@/lib/dates';

type DealerStock = CampaignStock['dealers'][number];
const KINDS = [['returned', 'Good'], ['damaged', 'Damaged'], ['missing', 'Missing']] as const;

/** What came back from a dealer. Whatever is not entered stays with the campaign, for a later return. */
export function ReturnDialog({ campaign, dealer, gifts, onClose, onSaved }: { campaign: { id: string; name: string }; dealer: DealerStock['dealer']; gifts: DealerStock['gifts']; onClose: () => void; onSaved: (message: string) => void }) {
  const form = useForm();
  // Kept while this form is open, so pressing Save again after a lost connection cannot count twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const [here] = useState(() => gifts.filter(g => g.available > 0));
  const [typed, setTyped] = useState<Record<string, string>>({});
  const place = (giftId: string, kind: string) => `${giftId}.${kind}`;
  const read = (giftId: string, kind: string) => { const text = (typed[place(giftId, kind)] ?? '').trim(); return text ? wholeNumber(text) : 0; };
  const left = (g: DealerStock['gifts'][number]) => KINDS.reduce((n, [kind]) => n - (read(g.gift.id, kind) ?? 0), g.available);
  function submit(data: FormData) {
    const wrong: Record<string, string> = {};
    for (const g of here) {
      for (const [kind] of KINDS) if (read(g.gift.id, kind) === undefined) wrong[place(g.gift.id, kind)] = 'Enter a whole number.';
      if (left(g) < 0) wrong[place(g.gift.id, 'returned')] = `Together at most ${showNumber(g.available)}.`;
    }
    const items = here.map(g => ({ giftId: g.gift.id, expected: g.available, returned: read(g.gift.id, 'returned') ?? 0, damaged: read(g.gift.id, 'damaged') ?? 0, missing: read(g.gift.id, 'missing') ?? 0 })).filter(i => i.returned + i.damaged + i.missing > 0);
    if (!Object.keys(wrong).length && !items.length) wrong[place(here[0]!.gift.id, 'returned')] = 'Enter how many came back.';
    if (Object.keys(wrong).length) { form.fail(wrong); return; }
    const body = form.check(stockReturnSchema, { requestId, campaignId: campaign.id, dealerId: dealer.id, items, returnedOn: data.get('returnedOn'), returnedBy: data.get('returnedBy'), remarks: data.get('remarks') });
    if (body) void form.run(async () => {
      try {
        const { reference } = await api<{ reference: string }>('/admin/central/returns', { method: 'POST', body });
        onSaved(`Return saved. Reference ${reference}.`);
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        // The API counts only the gifts that were sent.
        throw new ApiError(e.code, e.message, Object.fromEntries(Object.entries(e.fields).map(([at, text]) => { const m = /^items\.(\d+)\.(\w+)/.exec(at), item = m && items[Number(m[1])]; return [item ? place(item.giftId, m[2]!) : at, text]; })));
      }
    });
  }
  return (
    <Dialog title="Take gifts back" form={form} onSubmit={submit} onClose={onClose}>
      <p><b>{campaign.name}</b><br />{dealer.name}</p>
      <p>Count what came back. Good gifts go to in-house stock. What you leave out stays with the campaign.</p>
      {here.map(g => (
        <fieldset key={g.gift.id} className="return-gift">
          <legend>{g.gift.name}</legend>
          <p className="muted">{showNumber(g.available)} should be there. <button type="button" className="link" aria-label={`All ${g.gift.name} came back in good order`} onClick={() => setTyped({ ...typed, [place(g.gift.id, 'returned')]: String(g.available), [place(g.gift.id, 'damaged')]: '', [place(g.gift.id, 'missing')]: '' })}>All came back</button></p>
          <div className="three">{KINDS.map(([kind, label]) => <Input key={kind} form={form} name={place(g.gift.id, kind)} label={label} inputMode="numeric" value={typed[place(g.gift.id, kind)] ?? ''} onChange={e => setTyped({ ...typed, [place(g.gift.id, kind)]: e.target.value })} />)}</div>
          <p role="status" className="muted">{left(g) > 0 ? `${showNumber(left(g))} stay with the campaign.` : left(g) === 0 ? 'All are accounted for.' : ''}</p>
        </fieldset>
      ))}
      <Input form={form} name="returnedOn" label="Returned on" type="date" defaultValue={today()} max={today()} />
      <Input form={form} name="returnedBy" label="Brought by (optional)" maxLength={120} />
      <Input form={form} name="remarks" label="Remarks" hint="Needed if something is damaged or missing." maxLength={500} />
    </Dialog>
  );
}
