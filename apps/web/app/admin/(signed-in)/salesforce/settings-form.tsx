'use client';
import { SALESFORCE_SOURCES, type SalesforceField, type SalesforceOverview, type SalesforceSettings, type SalesforceSource } from '@bigday/shared-types';
import { salesforceSettingsSchema } from '@bigday/validation';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import { Input, useForm, useUnsaved } from '@/components/form';
import { api } from '@/lib/api';

type Row = SalesforceField & { key: number };

export function SettingsForm({ settings, connection, onSaved }: { settings: SalesforceSettings; connection: NonNullable<SalesforceOverview['connection']>; onSaved: (message: string) => Promise<void> }) {
  const form = useForm();
  const next = useRef(settings.fields.length);
  const [rows, setRows] = useState<Row[]>(() => settings.fields.map((f, key) => ({ ...f, key })));
  const [checked, setChecked] = useState<string[] | null>(null);
  const [touched, setTouched] = useState(false);
  useUnsaved(touched);
  const change = (key: number, part: Partial<SalesforceField>) => { setChecked(null); setRows(all => all.map(r => (r.key === key ? { ...r, ...part } : r))); };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setChecked(null);
    const data = new FormData(event.currentTarget);
    const onlyCheck = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'check';
    const input = { enabled: data.has('enabled'), externalIdField: data.get('externalIdField'), maxAttempts: data.get('maxAttempts'), fields: rows.map(({ key: _, ...r }) => ({ ...r, value: r.source === 'fixed' ? r.value : null })) };
    const body = form.check(salesforceSettingsSchema, input);
    if (body) void form.run(async () => {
      if (onlyCheck) { setChecked((await api<{ problems: string[] }>('/admin/salesforce/check', { method: 'POST', body })).problems); return; }
      await api('/admin/salesforce/settings', { method: 'PUT', body });
      setTouched(false);
      await onSaved('Salesforce settings saved.');
    });
  }
  return (
    <form className="panel" onSubmit={submit} onChange={() => setTouched(true)} noValidate aria-label="Salesforce settings">
      <h2>Settings</h2>
      <p>{connection.ready
        ? <>Connected app for <b>{connection.address}</b>, version {connection.apiVersion}.</>
        : <><b>The connection is not set up yet.</b> Fill in the address, client ID and client secret under <Link href="/admin/settings#salesforce">Settings</Link>.</>}</p>
      <label className="check"><input type="checkbox" name="enabled" defaultChecked={settings.enabled} />Send customers to Salesforce</label>
      <div className="pair">
        <Input form={form} name="externalIdField" label="External ID field on Lead" hint="Holds our reference, so one customer never becomes two leads." defaultValue={settings.externalIdField ?? ''} maxLength={80} spellCheck={false} />
        <Input form={form} name="maxAttempts" label="Tries before a lead is marked failed" hint="The wait doubles each time, starting at 5 minutes." inputMode="numeric" defaultValue={settings.maxAttempts} maxLength={2} />
      </div>
      <fieldset>
        <legend>What goes into each Salesforce field</legend>
        {rows.map((r, i) => (
          <div key={r.key} className="question">
            <label className="field">Salesforce field<input value={r.field} maxLength={80} spellCheck={false} autoComplete="off" onChange={e => change(r.key, { field: e.target.value })} /></label>
            <label className="field">Filled with
              <select value={r.source} onChange={e => change(r.key, { source: e.target.value as SalesforceSource })}>{Object.entries(SALESFORCE_SOURCES).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select>
            </label>
            {r.source === 'fixed' && <label className="field">Text<input value={r.value ?? ''} maxLength={255} autoComplete="off" onChange={e => change(r.key, { value: e.target.value })} /></label>}
            <button type="button" className="link" aria-label={`Remove field ${r.field || i + 1}`} onClick={() => { setTouched(true); setChecked(null); setRows(all => all.filter(x => x.key !== r.key)); }}>Remove</button>
          </div>
        ))}
        <button type="button" className="link" disabled={rows.length >= 40} onClick={() => setRows(all => [...all, { key: next.current++, field: '', source: 'fixed', value: null }])}>Add a field</button>
        <span className="error" role="alert">{form.errors.fields}</span>
      </fieldset>
      <div role="status">
        {checked && (checked.length ? <><p className="error">Please correct these points:</p><ul>{checked.map(p => <li key={p}>{p}</li>)}</ul></> : <p className="status">The connection works and every field fits.</p>)}
      </div>
      <p className="error" role="alert">{form.failure}</p>
      <div className="dialog-actions">
        <button type="submit" value="check" className="button quiet" disabled={form.busy || !connection.ready}>Check connection</button>
        <button type="submit" value="save" className="button" disabled={form.busy}>{form.busy ? 'Please wait…' : 'Save settings'}</button>
      </div>
    </form>
  );
}
