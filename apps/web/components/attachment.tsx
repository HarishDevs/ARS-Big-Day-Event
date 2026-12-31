'use client';
import { useId, useState } from 'react';
import { Icon } from '@/components/icon';
import { api, ApiError, messageOf } from '@/lib/api';
import { shrinkImage } from '@/lib/image';

const LIMIT = 1_000_000;
/** A PDF or photo that goes with a record: open it, and add or replace it. path takes the file with PUT and gives it with GET. */
export function Attachment({ path, has, manage, what, add = `Add a ${what} (optional)`, onSaved }: { path: string; has: boolean; manage: boolean; what: string; add?: string; onSaved: () => void }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true); setError('');
    try {
      const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      if (pdf && file.size > LIMIT) throw new ApiError('VALIDATION_FAILED', 'This PDF is larger than 1 MB. Use a smaller one, or a photo.');
      const body = pdf ? new Blob([file], { type: 'application/pdf' })
        : await shrinkImage(file, 2000).catch(() => { throw new ApiError('VALIDATION_FAILED', 'This file could not be read. Use a PDF, PNG, JPEG or WebP file.'); });
      await api(path, { method: 'PUT', body });
      onSaved();
    } catch (e) { setError(messageOf(e)); }
    setBusy(false);
    // Lets the same file be chosen again.
    input.value = '';
  }
  return (
    <div className="field">
      {has && <a className="link" href={process.env.NEXT_PUBLIC_API_URL + path} download><Icon name="download" />Download the {what}</a>}
      {manage && <><label htmlFor={id}>{has ? `Replace the ${what}` : add}</label>
        <input id={id} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" disabled={busy} aria-describedby={`${id}-error`} onChange={e => void choose(e.currentTarget)} /></>}
      <span role="status">{busy ? 'Uploading…' : ''}</span>
      <span id={`${id}-error`} className="error" role="alert">{error}</span>
    </div>
  );
}
