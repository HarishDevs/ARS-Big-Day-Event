'use client';
import type { ImageRef } from '@bigday/shared-types';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import type { z } from 'zod';
import { api, ApiError, imageUrl, messageOf } from '@/lib/api';
import { shrinkImage } from '@/lib/image';

/** Checks, saves and reports errors in the same way on every form. */
export function useForm() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(work: () => Promise<unknown>) {
    setBusy(true); setFailure(''); setErrors({});
    try {
      await work();
    } catch (error) {
      setErrors(error instanceof ApiError ? error.fields : {});
      setFailure(messageOf(error));
    }
    setBusy(false);
  }
  // Takes the person to the first box that needs attention; on a phone it is often out of sight.
  useEffect(() => {
    if (Object.keys(errors).length) (document.querySelector('dialog[open]') ?? document.activeElement?.closest('form') ?? document).querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  function fail(found: Record<string, string>) { setErrors(found); setFailure('Please check the highlighted fields.'); }
  /** For numbers that depend on each other: what was wrong may be right now. */
  const clear = useCallback(() => { setErrors({}); setFailure(''); }, []);
  /** Returns the cleaned values, or null after showing what is wrong. */
  function check<S extends z.ZodType>(schema: S, input: unknown): z.output<S> | null {
    const result = schema.safeParse(input);
    if (result.success) return result.data;
    const found: Record<string, string> = {};
    // Also by the full place, such as items.0.quantity, as the API names them.
    for (const issue of result.error.issues) for (const place of [String(issue.path[0]), issue.path.join('.')]) found[place] ??= issue.message;
    fail(found);
    return null;
  }
  return { errors, failure, busy, run, check, fail, clear };
}
/** left: how many characters still fit, in the language of the page. */
export type Form = ReturnType<typeof useForm> & { left?: (n: number) => string };

let unsaved = 0;
/** False if there is unsaved work and the person wants to keep it. */
export const mayLeave = () => !unsaved || confirm('You have changes that are not saved. Leave without saving them?');
const leave = (event: BeforeUnloadEvent) => event.preventDefault();
function follow(event: MouseEvent) {
  const link = (event.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
  if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
  if (link.pathname === location.pathname && link.hash) return;
  if (!mayLeave()) { event.preventDefault(); event.stopPropagation(); }
}
/** Asks before a page with unsaved work is left by a link, a refresh or closing the window. Browsers do not let a page stop their Back button. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    unsaved++;
    // Adding the same function again changes nothing, so several forms on a page ask only once.
    window.addEventListener('beforeunload', leave);
    // Before the link itself hears of the click.
    document.addEventListener('click', follow, true);
    return () => { if (--unsaved) return; window.removeEventListener('beforeunload', leave); document.removeEventListener('click', follow, true); };
  }, [dirty]);
}

type InputProps = { form: Form; name: string; label: string; hint?: string; long?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, 'form' | 'name'>;
/** One labelled box with its hint and error. */
export function Input({ form, name, label, hint, long, ...rest }: InputProps) {
  const auto = useId();
  const id = rest.id ?? auto;
  const error = form.errors[name];
  const shared = { id, name, 'aria-invalid': !!error, 'aria-describedby': `${id}-hint ${id}-left ${id}-error` };
  // The box silently stops at its limit, so say so shortly before.
  const [used, setUsed] = useState(0);
  const max = rest.maxLength ?? 0, near = max >= 80 && used >= max * 0.9;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && <small id={`${id}-hint`}>{hint}</small>}
      {long
        ? <textarea {...shared} defaultValue={rest.defaultValue} maxLength={rest.maxLength} rows={3} onInput={e => setUsed(e.currentTarget.value.length)} />
        : <input autoComplete="off" onInput={e => setUsed(e.currentTarget.value.length)} {...rest} {...shared} />}
      {near && <small id={`${id}-left`} role={used >= max ? 'status' : undefined}>{form.left?.(max - used) ?? `${max - used} characters left.`}</small>}
      <span id={`${id}-error`} className="error">{error}</span>
    </div>
  );
}

export function StatusSelect({ value, inactive = 'Inactive' }: { value: string; inactive?: string }) {
  return <label className="field">Status<select name="status" defaultValue={value}><option value="ACTIVE">Active</option><option value="INACTIVE">{inactive}</option></select></label>;
}

export function Dialog({ title, form, onSubmit, onClose, action = 'Save', back = 'Cancel', danger, ready = true, children }: { title: string; form: Form; onSubmit: (data: FormData) => void; onClose: () => void; action?: string; back?: string; danger?: boolean; ready?: boolean; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit(new FormData(event.currentTarget));
  }
  return (
    <dialog ref={dialog} aria-labelledby={id} onClose={onClose} onCancel={e => { if (form.busy) e.preventDefault(); }}>
      <form onSubmit={submit} noValidate>
        <h1 id={id}>{title}</h1>
        <div className="dialog-body">{children}</div>
        <p className="error" role="alert">{form.failure}</p>
        <div className="dialog-actions">
          <button type="button" className="button quiet" disabled={form.busy} onClick={() => dialog.current?.close()}>{back}</button>
          <button type="submit" className={`button ${danger ? 'danger' : ''}`} disabled={form.busy || !ready}>{form.busy ? 'Please wait…' : action}</button>
        </div>
      </form>
    </dialog>
  );
}

/** maxSide is the largest width or height kept, in pixels. */
export function ImagePicker({ label, value, onChange, maxSide = 800, error, ready }: { label: string; value: ImageRef | null; onChange: (image: ImageRef | null) => void; maxSide?: number; error?: string | undefined; ready?: Record<string, string> }) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  /** One of the pictures that come with the site is saved like any other. */
  async function take(address: string) {
    setBusy(true); setFailure('');
    try {
      const reply = await fetch(address).catch(() => null);
      if (!reply?.ok) throw new ApiError('OFFLINE', 'The picture could not be loaded. Please try again.');
      onChange(await api<ImageRef>('/admin/files', { method: 'POST', body: await reply.blob() }));
    } catch (e) { setFailure(messageOf(e)); }
    setBusy(false);
  }
  async function choose(file: File | undefined) {
    if (!file) return;
    setBusy(true); setFailure('');
    try {
      const blob = await shrinkImage(file, maxSide).catch(() => { throw new ApiError('VALIDATION_FAILED', 'This picture could not be read. Use a PNG, JPEG or WebP file.'); });
      onChange(await api<ImageRef>('/admin/files', { method: 'POST', body: blob }));
    } catch (e) { setFailure(messageOf(e)); }
    setBusy(false);
    // Lets the same file be chosen again.
    if (input.current) input.current.value = '';
  }
  return (
    <div className="field image-picker">
      <label htmlFor={id}>{label}</label>
      <div className="image-row">
        <span className="thumb">{value && <img src={imageUrl(value)} alt="" />}</span>
        <input ref={input} id={id} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} aria-describedby={`${id}-error`} onChange={e => void choose(e.target.files?.[0])} />
        {value && <button type="button" className="link" disabled={busy} onClick={() => onChange(null)} aria-label={`Remove: ${label}`}>Remove</button>}
      </div>
      {ready && <details><summary>Use a ready-made picture</summary>
        <div className="ready-made">{Object.entries(ready).map(([name, address]) => (
          <button key={address} type="button" disabled={busy} onClick={() => void take(address)}><img src={address} alt="" width="64" height="64" loading="lazy" />{name}</button>
        ))}</div>
      </details>}
      <span role="status">{busy ? 'Uploading…' : ''}</span>
      <span id={`${id}-error`} className="error" role="alert">{failure || error}</span>
    </div>
  );
}

/** Confirms a save on long pages, wherever the person has scrolled to. */
export function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onDone, 6000);
    return () => clearTimeout(timer);
  }, [message, onDone]);
  return <p role="status" className="toast">{message}</p>;
}
