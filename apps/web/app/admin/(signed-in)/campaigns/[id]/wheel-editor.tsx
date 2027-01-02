'use client';
import { DEFAULT_THEME, type CampaignDetail, type Gift, type Page, type WheelGift } from '@bigday/shared-types';
import { MAX_WHEEL_GIFTS, wheelSchema } from '@bigday/validation';
import { useEffect, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { ImagePicker, useForm, useUnsaved } from '@/components/form';
import { WheelPreview } from '@/components/wheel-preview';
import { api, imageUrl, messageOf } from '@/lib/api';

export function WheelEditor({ campaign, editable, onSaved }: { campaign: CampaignDetail; editable: boolean; onSaved: () => void }) {
  const form = useForm();
  const dealers = campaign.dealers.filter(d => d.status === 'ACTIVE');
  const [picked, setPicked] = useState('');
  const dealerId = dealers.some(d => d.id === picked) ? picked : dealers[0]?.id ?? '';
  const [saved, setSaved] = useState<WheelGift[] | null>(null);
  const [gifts, setGifts] = useState<WheelGift[]>([]);
  const [copyToAll, setCopyToAll] = useState(false);
  const [error, setError] = useState('');
  const [said, setSaid] = useState('');
  const url = `/admin/campaigns/${campaign.id}/dealers/${dealerId}/gifts`;
  const dirty = saved !== null && JSON.stringify(saved) !== JSON.stringify(gifts);
  useUnsaved(dirty);
  const load = (list: WheelGift[]) => { setSaved(list); setGifts(list); setCopyToAll(false); setError(''); };

  useEffect(() => {
    if (!dealerId) return;
    const stop = new AbortController();
    setSaved(null);
    api<WheelGift[]>(url, { signal: stop.signal }).then(load, e => { if (!stop.signal.aborted) setError(messageOf(e)); });
    return () => stop.abort();
  }, [url, dealerId]);

  const change = (id: string, part: Partial<WheelGift>) => setGifts(all => all.map(g => (g.giftId === id ? { ...g, ...part } : g)));
  function move(index: number, by: 1 | -1) {
    const target = index + by;
    if (target < 0 || target >= gifts.length) return;
    const next = [...gifts];
    [next[index], next[target]] = [next[target]!, next[index]!];
    flushSync(() => { setGifts(next); setSaid(`${next[target]!.name} is now number ${target + 1} of ${next.length}.`); });
    // Moving an item in the page can drop the focus.
    document.getElementById(`${by < 0 ? 'up' : 'down'}-${next[target]!.giftId}`)?.focus();
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const sent = (list: WheelGift[]) => list.map(g => ({ giftId: g.giftId, displayName: g.displayName, displayImageId: g.displayImage?.id ?? null, weight: g.weight, status: g.status, maxPerDay: g.maxPerDay }));
    const body = form.check(wheelSchema, { copyToAll, gifts: sent(gifts), seen: sent(saved ?? []) });
    if (body) void form.run(async () => { load(await api<WheelGift[]>(url, { method: 'PUT', body })); onSaved(); });
  }
  const active = gifts.filter(g => g.status === 'ACTIVE');
  return (
    <form className="panel" onSubmit={submit} noValidate id="wheel" aria-label="Gifts on the wheel">
      <h2>Gifts on the wheel</h2>
      {!dealers.length ? <p>Choose and save dealers first.</p> : <>
        <label className="field">Dealer
          <select value={dealerId} disabled={dirty || form.busy} onChange={e => setPicked(e.target.value)}>{dealers.map(d => <option key={d.id} value={d.id}>{d.name} ({d.giftCount} {d.giftCount === 1 ? 'gift' : 'gifts'})</option>)}</select>
          {dirty && <small>Save or undo your changes to see another dealer.</small>}
        </label>
        <p className="error" role="alert">{error}</p>
        {!saved && !error && <p role="status">Loading…</p>}
        {saved && <div className="wheel-layout">
          <div className="stack">
            <p className="hidden" role="status">{said}</p>
            <ol className="gift-list">
              {gifts.map((g, i) => {
                const image = g.displayImage ?? g.image;
                return (
                  <li key={g.giftId} className={g.status === 'ACTIVE' ? '' : 'off'}>
                    <span className="thumb">{image && <img src={imageUrl(image)} alt="" />}</span>
                    <div><b>{g.displayName || g.name}</b><small>{g.code}{campaign.winningStrategy === 'WEIGHTED' && `, weight ${g.weight}`}{g.maxPerDay && `, at most ${g.maxPerDay} a day`}{g.status === 'INACTIVE' ? ', not on the wheel' : g.giftStatus === 'INACTIVE' && ', inactive: shown, but never won'}</small></div>
                    {editable && <div className="row-actions">
                      <button type="button" className="icon" id={`up-${g.giftId}`} aria-disabled={i === 0} aria-label={`Move ${g.name} up`} onClick={() => move(i, -1)}>↑</button>
                      <button type="button" className="icon" id={`down-${g.giftId}`} aria-disabled={i === gifts.length - 1} aria-label={`Move ${g.name} down`} onClick={() => move(i, 1)}>↓</button>
                    </div>}
                    {editable && <details>
                      <summary>Options<span className="hidden"> for {g.name}</span></summary>
                      <div className="stack">
                        <label className="field">Name in this campaign<input value={g.displayName ?? ''} maxLength={120} placeholder={g.name} onChange={e => change(g.giftId, { displayName: e.target.value || null })} /></label>
                        <ImagePicker label="Picture in this campaign" value={g.displayImage} onChange={displayImage => change(g.giftId, { displayImage })} />
                        {campaign.winningStrategy === 'WEIGHTED' && <label className="field">Weight<small>A gift with weight 2 wins twice as often as one with weight 1.</small><input type="number" min={1} max={1000} value={g.weight || ''} onChange={e => change(g.giftId, { weight: Number(e.target.value) })} /></label>}
                        <label className="field">Most per day (optional)<small>When this many have been won today, the gift is greyed out until midnight. Empty means no limit.</small><input type="number" min={1} max={10000} value={g.maxPerDay ?? ''} onChange={e => change(g.giftId, { maxPerDay: e.target.value === '' ? null : Number(e.target.value) })} /></label>
                        <label className="check"><input type="checkbox" checked={g.status === 'ACTIVE'} onChange={e => change(g.giftId, { status: e.target.checked ? 'ACTIVE' : 'INACTIVE' })} />Show on the wheel</label>
                        <div><button type="button" className="link" onClick={() => setGifts(all => all.filter(x => x.giftId !== g.giftId))}>Remove {g.name}</button></div>
                      </div>
                    </details>}
                  </li>
                );
              })}
            </ol>
            {!gifts.length && <p>No gifts yet.</p>}
            {editable && active.length < MAX_WHEEL_GIFTS && <GiftAdder taken={gifts.map(g => g.giftId)} onAdd={g => { setGifts(all => [...all, { giftId: g.id, code: g.code, name: g.name, image: g.image, displayName: null, displayImage: null, weight: 1, status: 'ACTIVE', maxPerDay: null, giftStatus: 'ACTIVE' }]); setSaid(`${g.name} added.`); }} />}
          </div>
          {active.length > 0 && <WheelPreview theme={DEFAULT_THEME} gifts={active.map(g => ({ id: g.giftId, name: g.displayName || g.name, image: g.displayImage ?? g.image }))} />}
        </div>}
        <p className="error" role="alert">{form.errors.gifts ?? form.failure}</p>
        {form.errors.seen && <div><button type="button" className="button quiet" disabled={form.busy} onClick={() => void form.run(async () => { load(await api<WheelGift[]>(url)); onSaved(); })}>Show the current gifts</button></div>}
        {editable && saved && <>
          {dealers.length > 1 && <label className="check"><input type="checkbox" checked={copyToAll} onChange={e => setCopyToAll(e.target.checked)} />Use exactly these gifts for all {dealers.length} dealers, replacing what they have</label>}
          <div className="dialog-actions">
            {dirty && <button type="button" className="button quiet" disabled={form.busy} onClick={() => load(saved)}>Undo changes</button>}
            <button className="button" disabled={form.busy || (!dirty && !copyToAll)}>{form.busy ? 'Saving…' : 'Save gifts'}</button>
          </div>
        </>}
      </>}
    </form>
  );
}

function GiftAdder({ taken, onAdd }: { taken: string[]; onAdd: (gift: Gift) => void }) {
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<Page<Gift> | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const stop = new AbortController();
    const timer = setTimeout(() => {
      api<Page<Gift>>(`/admin/gifts?${new URLSearchParams({ search, status: 'ACTIVE', pageSize: '50' })}`, { signal: stop.signal }).then(p => { setFound(p); setError(''); }, e => { if (!stop.signal.aborted) setError(messageOf(e)); });
    }, search ? 250 : 0);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [search]);
  const list = found?.items.filter(g => !taken.includes(g.id)) ?? [];
  return (
    <fieldset>
      <legend>Add gifts</legend>
      <input type="search" aria-label="Search gifts" placeholder="Search gifts" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} />
      <div className="options">
        {list.map(g => <div key={g.id} className="check"><span className="thumb">{g.image && <img src={imageUrl(g.image)} alt="" />}</span><span>{g.name}</span><button type="button" className="link push" aria-label={`Add ${g.name}`} onClick={() => onAdd(g)}>Add</button></div>)}
        {found && !list.length && <p>{search ? 'No other gifts match.' : 'No other gifts. Add more on the Gifts page.'}</p>}
        {found && found.total > found.items.length && <p>Search to see more gifts.</p>}
        <p className="error" role="alert">{error}</p>
      </div>
    </fieldset>
  );
}
