'use client';
import type { PlayPage, PlayState, RegistrationField } from '@bigday/shared-types';
import { registrationSchema } from '@bigday/validation';
import { useId, type FormEvent } from 'react';
import { Input, useForm, type Form } from '@/components/form';
import { Icon, Working } from '@/components/icon';
import { api, ApiError } from '@/lib/api';
import { Privacy, StepTitle, Terms } from './step-title';

const AUTOFILL: Record<string, string> = { city: 'address-level2', email: 'email' };

export function Register({ page: { campaign, texts }, mobile, onDone, onExpired }: { page: PlayPage; mobile: string; onDone: (state: PlayState) => void; onExpired: () => void }) {
  const form = useForm();
  const fields = campaign.registrationFields;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const data = new FormData(element);
    const body = form.check(registrationSchema(fields), { ...Object.fromEntries(fields.map(f => [f.key, data.get(f.key) ?? ''])), name: data.get('name'), consent: data.has('consent') });
    if (!body) { requestAnimationFrame(() => element.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()); return; }
    void form.run(async () => {
      try { onDone(await api<PlayState>('/play/register', { method: 'POST', body })); }
      catch (e) { if (e instanceof ApiError && e.code === 'UNAUTHENTICATED') onExpired(); else throw e; }
    });
  }
  return (
    <form className="card stack" onSubmit={submit} noValidate>
      <StepTitle icon="person">Your details</StepTitle>
      <Input form={form} name="name" label="Your name" autoComplete="name" maxLength={120} />
      {/* Only shown: the server already knows which number was verified. */}
      {mobile && <div className="field"><label htmlFor="verified">Verified number</label><input id="verified" value={mobile} disabled /></div>}
      {fields.map(f => (f.type === 'choice'
        ? <Choice key={f.key} field={f} form={form} />
        : <Input key={f.key} form={form} name={f.key} label={f.required ? f.label : `${f.label} (optional)`} long={f.type === 'longtext'} maxLength={f.type === 'longtext' ? 1000 : 120} autoComplete={AUTOFILL[f.key] ?? 'off'} />))}
      <div className="field">
        <label className="check"><input type="checkbox" name="consent" aria-invalid={!!form.errors.consent} aria-describedby="consent-error" /><span>{texts.consent}</span></label>
        <span id="consent-error" className="error">{form.errors.consent}</span>
      </div>
      <Terms text={campaign.termsAndConditions} />
      <Privacy text={texts.privacy} />
      <p className="error" role="alert">{form.failure}</p>
      <button className="button big" disabled={form.busy}>{form.busy ? <><Working />Please wait…</> : <>Continue to the wheel<Icon name="next" /></>}</button>
    </form>
  );
}

function Choice({ field, form }: { field: RegistrationField; form: Form }) {
  const id = useId();
  const error = form.errors[field.key];
  return (
    <div className="field">
      <label htmlFor={id}>{field.required ? field.label : `${field.label} (optional)`}</label>
      <select id={id} name={field.key} defaultValue="" aria-invalid={!!error} aria-describedby={`${id}-error`}><option value="">Choose</option>{field.options.map(o => <option key={o}>{o}</option>)}</select>
      <span id={`${id}-error`} className="error">{error}</span>
    </div>
  );
}
