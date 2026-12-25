'use client';
import type { CampaignDetail, RegistrationField } from '@bigday/shared-types';
import { campaignCreateSchema, campaignUpdateSchema } from '@bigday/validation';
import { useState, type FormEvent } from 'react';
import { Input, useForm } from '@/components/form';
import { api } from '@/lib/api';
import { fromInput, toInput } from '@/lib/dates';

type Question = Omit<RegistrationField, 'key' | 'options'> & { id: number; key: string; options: string };
/** Saved answers are stored under the key, so it is made once and then kept, even if the question is reworded. */
function withKeys(questions: Question[]): RegistrationField[] {
  const used = new Set(['name', 'mobile', 'consent', ...questions.map(q => q.key)]);
  return questions.map(({ id: _id, options, ...q }) => {
    let key = q.key;
    if (!key) {
      const words = q.label.toLowerCase().match(/[a-z0-9]+/g) ?? [];
      const made = words.map((w, i) => (i ? w[0]!.toUpperCase() + w.slice(1) : w)).join('').slice(0, 30);
      const stem = /^[a-z][a-z0-9]/i.test(made) ? made : 'question';
      key = stem;
      for (let n = 2; used.has(key); n++) key = `${stem}${n}`;
      used.add(key);
    }
    return { ...q, key, options: options.split('\n').map(o => o.trim()).filter(Boolean) };
  });
}

export function CampaignForm({ campaign, disabled = false, onSaved }: { campaign: CampaignDetail | null; disabled?: boolean; onSaved: (campaign: CampaignDetail) => void }) {
  const form = useForm();
  const [questions, setQuestions] = useState<Question[]>(() => (campaign?.registrationFields ?? []).map((q, id) => ({ ...q, id, options: q.options.join('\n') })));
  const change = (id: number, part: Partial<Question>) => setQuestions(all => all.map(q => (q.id === id ? { ...q, ...part } : q)));
  const started = campaign?.status === 'ACTIVE' || campaign?.status === 'PAUSED';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const body = form.check(campaign ? campaignUpdateSchema : campaignCreateSchema, {
      ...data, startsAt: started ? campaign.startsAt : fromInput(data.startsAt ?? ''), endsAt: fromInput(data.endsAt ?? ''),
      reservationDays: data.reservationDays ? Number(data.reservationDays) : null, registrationFields: withKeys(questions),
    });
    if (body) void form.run(async () => {
      const saved = await api<CampaignDetail>(campaign ? `/admin/campaigns/${campaign.id}` : '/admin/campaigns', { method: campaign ? 'PUT' : 'POST', body });
      setQuestions(saved.registrationFields.map((q, id) => ({ ...q, id, options: q.options.join('\n') })));
      onSaved(saved);
    });
  }
  return (
    <form className="panel" onSubmit={submit} noValidate aria-label="Campaign details">
      <fieldset className="plain" disabled={disabled}>
        <h2>Details</h2>
        <Input form={form} name="name" label="Campaign name" defaultValue={campaign?.name} maxLength={160} />
        {!campaign && <Input form={form} name="code" label="Code" hint="Used in links and QR codes, such as BIGDAY-2027. It cannot be changed later." maxLength={40} />}
        <div className="pair">
          <Input form={form} name="startsAt" type="datetime-local" label="Starts" hint={started ? 'Already started.' : 'India time'} defaultValue={campaign ? toInput(campaign.startsAt) : ''} disabled={started} />
          <Input form={form} name="endsAt" type="datetime-local" label="Ends" hint="India time" defaultValue={campaign ? toInput(campaign.endsAt) : ''} />
        </div>
        <Input form={form} name="description" label="Description (optional)" long defaultValue={campaign?.description ?? ''} maxLength={5000} />
        <Input form={form} name="termsAndConditions" label="Terms and conditions" hint="Needed before the campaign can start." long defaultValue={campaign?.termsAndConditions ?? ''} maxLength={20000} />
        <div className="pair">
          <label className="field">How the winner is chosen
            <select name="winningStrategy" defaultValue={campaign?.winningStrategy ?? 'UNIFORM_ELIGIBLE'}>
              <option value="UNIFORM_ELIGIBLE">Equal chance for every gift in stock</option>
              <option value="WEIGHTED">Chance set per gift</option>
            </select>
          </label>
          <Input form={form} name="reservationDays" type="number" min={1} max={365} label="Days to collect a gift (optional)" defaultValue={campaign?.reservationDays ?? ''} />
        </div>
        <fieldset>
          <legend>Extra registration questions</legend>
          <p>Name, mobile number and consent are always asked.</p>
          {questions.map((q, i) => (
            <div key={q.id} className="question" role="group" aria-label={`Question ${i + 1}`}>
              <label className="field">Question<input value={q.label} maxLength={80} onChange={e => change(q.id, { label: e.target.value })} /></label>
              <label className="field">Answer
                <select value={q.type} onChange={e => change(q.id, { type: e.target.value as Question['type'] })}><option value="text">Short text</option><option value="longtext">Long text</option><option value="choice">Choose from a list</option></select>
              </label>
              <label className="check"><input type="checkbox" checked={q.required} onChange={e => change(q.id, { required: e.target.checked })} />Must be answered</label>
              <button type="button" className="link" aria-label={`Remove question ${i + 1}`} onClick={() => setQuestions(all => all.filter(x => x.id !== q.id))}>Remove</button>
              {q.type === 'choice' && <label className="field wide">Choices, one per line<textarea rows={3} value={q.options} onChange={e => change(q.id, { options: e.target.value })} /></label>}
            </div>
          ))}
          {questions.length < 10 && <button type="button" className="link" onClick={() => setQuestions(all => [...all, { id: Math.max(-1, ...all.map(q => q.id)) + 1, key: '', label: '', type: 'text', required: false, options: '' }])}>Add a question</button>}
          <p className="error">{form.errors.registrationFields}</p>
        </fieldset>
        <p className="error" role="alert">{form.failure}</p>
        {!disabled && <div className="dialog-actions"><button className="button" disabled={form.busy}>{form.busy ? 'Saving…' : campaign ? 'Save details' : 'Add campaign'}</button></div>}
      </fieldset>
    </form>
  );
}
