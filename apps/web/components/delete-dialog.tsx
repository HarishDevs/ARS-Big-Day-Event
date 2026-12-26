'use client';
import type { DeleteKind, DeletePreview } from '@bigday/shared-types';
import { useEffect, useState } from 'react';
import { useAdmin } from '@/app/admin/(signed-in)/layout';
import { Dialog, Input, useForm } from '@/components/form';
import { api, messageOf } from '@/lib/api';

export type Doomed = { kind: DeleteKind; id: string };
export const useMayDelete = () => useAdmin().permissions.includes('data.delete');
const WHAT: Record<DeleteKind, string> = { campaigns: 'campaign', dealers: 'dealer', gifts: 'gift', users: 'user', customers: 'customer' };

/** Shows everything that goes with it, and asks for the name before deleting. */
export function DeleteDialog({ kind, id, onClose, onDeleted }: Doomed & { onClose: () => void; onDeleted: (message: string) => void }) {
  const form = useForm();
  const [item, setItem] = useState<DeletePreview | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const stop = new AbortController();
    api<DeletePreview>(`/admin/delete/${kind}/${id}`, { signal: stop.signal }).then(setItem, e => { if (!stop.signal.aborted) setError(messageOf(e)); });
    return () => stop.abort();
  }, [kind, id]);
  return (
    <Dialog title={item ? `Delete ${item.name}?` : `Delete this ${WHAT[kind]}?`} form={form} danger ready={!!item} action="Delete for good" onClose={onClose}
      onSubmit={data => void form.run(async () => {
        await api(`/admin/delete/${kind}/${id}`, { method: 'POST', body: { confirm: String(data.get('confirm') ?? '') } });
        onDeleted(`${item!.name} was deleted.`);
      })}>
      {error && <p className="error" role="alert">{error}</p>}
      {!item && !error && <p role="status">Counting what belongs to it…</p>}
      {item && <>
        <p><b>This cannot be undone.</b>{!!item.counts.length && ' These go with it:'}</p>
        {!!item.counts.length && <dl className="rows">{item.counts.map(c => <div key={c.label}><dt>{c.label}</dt><dd>{c.count.toLocaleString('en-IN')}</dd></div>)}</dl>}
        {item.notes.map(n => <p key={n}>{n}</p>)}
        <Input form={form} name="confirm" label="Type the name to confirm" hint={item.name} maxLength={200} autoCorrect="off" autoCapitalize="none" spellCheck={false} autoFocus />
      </>}
    </Dialog>
  );
}
