'use client';
import { reasonSchema } from '@bigday/validation';
import { Dialog, Input, useForm } from '@/components/form';
import { api } from '@/lib/api';

/** Asks why, and sends the reason. */
export function ReasonDialog<T>({ title, text, path, action, onClose, onSaved }: { title: string; text: string; path: string; action: string; onClose: () => void; onSaved: (result: T) => void }) {
  const form = useForm();
  return (
    <Dialog title={title} form={form} danger action={action} back="Keep it" onClose={onClose} onSubmit={data => {
      const body = form.check(reasonSchema, { reason: data.get('reason') });
      if (body) void form.run(async () => onSaved(await api<T>(path, { method: 'POST', body })));
    }}>
      <p>{text}</p>
      <Input form={form} name="reason" label="Reason" maxLength={500} autoFocus />
    </Dialog>
  );
}
