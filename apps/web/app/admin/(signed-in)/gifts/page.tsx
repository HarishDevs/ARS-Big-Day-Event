'use client';
import type { Gift } from '@bigday/shared-types';
import { giftCreateSchema, giftUpdateSchema } from '@bigday/validation';
import { useCallback, useState } from 'react';
import { DeleteDialog, useMayDelete, type Doomed } from '@/components/delete-dialog';
import { Dialog, ImagePicker, Input, StatusSelect, Toast, useForm } from '@/components/form';
import { ACTIVE_OPTIONS, Badge, Filter, Results, Search, useList } from '@/components/list';
import { Icon } from '@/components/icon';
import { TranslationFields } from '@/components/translations';
import { api, imageUrl } from '@/lib/api';
import { useAdmin } from '../layout';

export default function GiftsPage() {
  const manage = useAdmin().permissions.includes('gifts.manage');
  const list = useList<Gift>('/admin/gifts', { search: '', status: '' });
  const mayDelete = useMayDelete();
  const [doomed, setDoomed] = useState<Doomed | null>(null);
  const [editing, setEditing] = useState<Gift | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const clear = useCallback(() => setNotice(''), []);
  return (
    <>
      <div className="title-row"><h1>Gifts</h1>{manage && <button className="button" type="button" onClick={() => setEditing('new')}><Icon name="add" />Add gift</button>}</div>
      <div className="filters">
        <Search list={list} placeholder="Name, code or category" />
        <Filter list={list} name="status" label="Status" all="All" options={ACTIVE_OPTIONS} />
      </div>
      <Toast message={notice} onDone={clear} />
      <Results list={list} label="Gifts" columns={['Name', 'Code', 'Category', 'Status']} empty="No gifts match." row={g => (
        <tr key={g.id}>
          <th scope="row"><span className="with-thumb"><span className="thumb">{g.image && <img src={imageUrl(g.image)} alt="" loading="lazy" />}{!g.image && <Icon name="gift" />}</span>{g.name}</span></th>
          <td data-label="Code">{g.code}</td>
          <td data-label="Category">{g.category ?? '–'}</td>
          <td data-label="Status"><Badge status={g.status} /></td>
          <td className="actions">{manage && <button type="button" className="link" aria-label={`Edit ${g.name}`} onClick={() => setEditing(g)}><Icon name="edit" />Edit</button>}{mayDelete && <button type="button" className="link danger" aria-label={`Delete ${g.name}`} onClick={() => setDoomed({ kind: 'gifts', id: g.id })}><Icon name="remove" />Delete</button>}</td>
        </tr>
      )} />
      {editing && <GiftDialog gift={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={message => { setEditing(null); setNotice(message); list.reload(); }} />}
      {doomed && <DeleteDialog {...doomed} onClose={() => setDoomed(null)} onDeleted={message => { setDoomed(null); setNotice(message); list.reload(); }} />}
    </>
  );
}

const PICTURES = Object.fromEntries(Object.entries({ Chocolate: 'gifts/chocolate', 'Gift box': 'gift', 'Gift boxes': 'gifts/boxes', Bag: 'gifts/bag', Bottle: 'gifts/bottle', Cap: 'gifts/cap', Mug: 'gifts/mug', 'Polo shirt': 'gifts/polo', 'Tape measure': 'gifts/tape', 'Tool box': 'gifts/toolbox', Umbrella: 'gifts/umbrella' }).map(([name, file]) => [name, `/brand/${file}.webp`]));

function GiftDialog({ gift, onClose, onSaved }: { gift: Gift | null; onClose: () => void; onSaved: (message: string) => void }) {
  const form = useForm();
  const [image, setImage] = useState(gift?.image ?? null);
  const [translations, setTranslations] = useState(gift?.translations ?? {});
  function submit(data: FormData) {
    const body = form.check(gift ? giftUpdateSchema : giftCreateSchema, { ...Object.fromEntries(data), imageId: image?.id ?? null, translations });
    if (body) void form.run(async () => {
      await api(gift ? `/admin/gifts/${gift.id}` : '/admin/gifts', { method: gift ? 'PUT' : 'POST', body });
      onSaved(gift ? 'Gift updated.' : 'Gift added.');
    });
  }
  return (
    <Dialog title={gift ? `Edit ${gift.name}` : 'Add gift'} form={form} onSubmit={submit} onClose={onClose}>
      <Input form={form} name="name" label="Gift name" defaultValue={gift?.name} maxLength={120} autoFocus />
      {gift ? <p>Code: <b>{gift.code}</b></p> : <Input form={form} name="code" label="Code" hint="A short name of your own, such as MIXER-01. It cannot be changed later." maxLength={40} />}
      <ImagePicker label="Picture" value={image} onChange={setImage} error={form.errors.imageId} ready={PICTURES} />
        <Input form={form} name="category" label="Category (optional)" defaultValue={gift?.category ?? ''} maxLength={80} />
        <Input form={form} name="description" label="Description (optional)" long defaultValue={gift?.description ?? ''} maxLength={500} />
        <div className="pair">
          <Input form={form} name="sku" label="SKU (optional)" defaultValue={gift?.sku ?? ''} maxLength={80} />
          <Input form={form} name="externalReference" label="Other reference (optional)" defaultValue={gift?.externalReference ?? ''} maxLength={120} />
        </div>
        <TranslationFields form={form} value={translations} onChange={setTranslations} fields={[{ key: 'name', label: 'Gift name', max: 120 }]} />
        <StatusSelect value={gift?.status ?? 'ACTIVE'} />
        {gift && <p className="muted">An inactive gift stays on the wheels it is on and looks the same there, but nobody can win it. To take it off a wheel, open the campaign.</p>}
    </Dialog>
  );
}
