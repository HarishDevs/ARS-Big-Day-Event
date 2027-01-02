'use client';
import type { CampaignsTogether, CampaignStatus, TogetherCampaign } from '@bigday/shared-types';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Dialog, Input, useForm, useUnsaved } from '@/components/form';
import { Icon } from '@/components/icon';
import { showNumber, wholeNumber } from '@/lib/amounts';
import { api, ApiError, messageOf } from '@/lib/api';
import { showDate } from '@/lib/dates';
import { CampaignBadge, STATUS_LABEL } from '../status';

const many = (n: number) => `${showNumber(n)} ${n === 1 ? 'campaign' : 'campaigns'}`;
const names = (list: string[]) => (list.length > 5 ? `${list.slice(0, 4).join(', ')} and ${list.length - 4} more` : list.join(', '));
const placeOf = (c: TogetherCampaign) => c.dealer?.name ?? c.name;
const has = (c: TogetherCampaign, giftId: string) => c.gifts.find(g => g.giftId === giftId)?.has ?? 0;
/** Why this cannot be done with a campaign, or null. The API decides again. */
function obstacle(c: TogetherCampaign, to: 'SCHEDULED' | 'ACTIVE'): string | null {
  if (to === 'SCHEDULED' ? c.status !== 'DRAFT' : !['DRAFT', 'SCHEDULED'].includes(c.status)) return `is ${STATUS_LABEL[c.status].toLowerCase()} already`;
  if (!c.dealer) return 'has no dealer or several';
  if (!c.hasTerms) return 'has no terms and conditions';
  if (!c.gifts.length) return 'has no gifts on the wheel';
  if (Date.parse(c.endsAt) <= Date.now()) return 'has an end that has passed';
  if (to === 'ACTIVE' && c.status === 'DRAFT' && Date.parse(c.startsAt) > Date.now()) return `starts on ${showDate(c.startsAt)}, so schedule it instead`;
  return null;
}
type Outcome = { text: string; failed: { id: string; name: string; why: string }[] };

/** Gives stock to many campaigns and schedules or starts them. Each campaign is saved by itself. */
export default function TogetherPage() {
  const [data, setData] = useState<CampaignsTogether | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<CampaignStatus | ''>('DRAFT');
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [next, setNext] = useState<'SCHEDULED' | 'ACTIVE' | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const form = useForm(), { clear } = form;
  useEffect(clear, [chosen, clear]);
  // The same gifts for the same campaign keep their ID until it is known that they arrived, so that a lost reply cannot count twice.
  const ids = useRef(new Map<string, string>());
  useUnsaved(!!progress || Object.values(amounts).some(a => a.trim()));
  const load = useCallback((signal?: AbortSignal) => api<CampaignsTogether>('/admin/campaigns/together', signal ? { signal } : {}).then(d => { setData(d); setError(''); }, e => { if (!signal?.aborted) setError(messageOf(e)); }), []);
  useEffect(() => { const stop = new AbortController(); void load(stop.signal); return () => stop.abort(); }, [load]);
  if (!data) return error ? <p className="error" role="alert">{error}</p> : <p role="status">Loading…</p>;

  const words = search.toLowerCase().trim();
  const shown = data.campaigns.filter(c => (!status || c.status === status) && (!words || [c.name, c.code, c.dealer?.name, c.dealer?.code].some(t => t?.toLowerCase().includes(words))));
  const picked = data.campaigns.filter(c => chosen.has(c.id)), busy = !!progress;
  const allShown = shown.length > 0 && shown.every(c => chosen.has(c.id));
  const toggle = (id: string) => setChosen(now => { const all = new Set(now); if (!all.delete(id)) all.add(id); return all; });
  const gifts = data.gifts.filter(g => picked.some(c => c.dealer && c.gifts.some(x => x.giftId === g.id)));
  /** How many a campaign still needs to have the number that was typed. */
  const lacks = (c: TogetherCampaign, giftId: string, wanted: number) => (c.dealer && c.gifts.some(g => g.giftId === giftId) ? Math.max(0, wanted - has(c, giftId)) : 0);
  const needed = (giftId: string) => picked.reduce((n, c) => n + lacks(c, giftId, wholeNumber(amounts[giftId] ?? '') ?? 0), 0);

  async function each(list: TogetherCampaign[], word: string, work: (c: TogetherCampaign) => Promise<unknown>): Promise<Outcome['failed']> {
    const failed: Outcome['failed'] = [];
    setOutcome(null);
    for (const [i, c] of list.entries()) {
      setProgress(`${word} ${showNumber(i + 1)} of ${showNumber(list.length)}…`);
      try { await work(c); } catch (e) {
        failed.push({ id: c.id, name: placeOf(c), why: messageOf(e) });
        // Without a connection or after the session ended, the others would fail in the same way.
        if (e instanceof ApiError && ['OFFLINE', 'UNAUTHENTICATED'].includes(e.code)) { failed.push(...list.slice(i + 1).map(x => ({ id: x.id, name: placeOf(x), why: 'Not tried.' }))); break; }
      }
    }
    await load();
    setProgress('');
    return failed;
  }
  function give(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const wrong: Record<string, string> = {}, wanted: [string, number][] = [];
    for (const g of gifts) {
      const text = (amounts[g.id] ?? '').trim();
      if (!text || /^0+$/.test(text)) continue;
      const n = wholeNumber(text);
      if (!n) wrong[`gift.${g.id}`] = 'Enter a whole number.';
      else if (needed(g.id) > g.inHouse) wrong[`gift.${g.id}`] = `${showNumber(needed(g.id))} are needed, and ${showNumber(g.inHouse)} are in house.`;
      else wanted.push([g.id, n]);
    }
    if (Object.keys(wrong).length) { form.fail(wrong); return; }
    const todo = picked.flatMap(c => { const items = wanted.map(([giftId, n]) => ({ giftId, quantity: lacks(c, giftId, n) })).filter(i => i.quantity); return items.length ? [{ c, items }] : []; });
    if (!todo.length) { form.fail({ [`gift.${gifts[0]!.id}`]: wanted.length ? 'All chosen campaigns have this many already.' : 'Enter how many each campaign should have.' }); return; }
    void form.run(async () => {
      const failed = await each(todo.map(t => t.c), 'Giving gifts,', async c => {
        const { items } = todo.find(t => t.c.id === c.id)!, key = JSON.stringify([c.id, items]);
        if (!ids.current.has(key)) ids.current.set(key, crypto.randomUUID());
        await api('/admin/central/allocations', { method: 'POST', body: { requestId: ids.current.get(key), campaignId: c.id, dealerId: c.dealer!.id, items, reason: null } });
        ids.current.delete(key);
      });
      setOutcome({ text: `${many(todo.length - failed.length)} got gifts.`, failed });
      if (!failed.length) setAmounts({});
    });
  }
  async function change(to: 'SCHEDULED' | 'ACTIVE') {
    const list = picked.filter(c => !obstacle(c, to));
    setNext(null);
    const failed = await each(list, to === 'ACTIVE' ? 'Starting' : 'Scheduling', c => api(`/admin/campaigns/${c.id}/status`, { method: 'PUT', body: { status: to } }));
    setOutcome({ text: `${many(list.length - failed.length)} ${to === 'ACTIVE' ? 'started' : 'scheduled'}.`, failed });
  }
  return (
    <>
      <Link className="back" href="/admin/campaigns">All campaigns</Link>
      <h1>Many campaigns together</h1>
      <p>Choose campaigns, give them gifts from in-house stock, then schedule or start them.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <section className="panel" aria-labelledby="one"><h2 id="one">1. Campaigns ({showNumber(picked.length)} chosen)</h2>
        <div className="filters">
          <label className="field">Search<span className="search-box"><Icon name="search" /><input type="search" value={search} placeholder="Name, code or dealer" onChange={e => setSearch(e.target.value)} /></span></label>
          <label className="field">Status<select value={status} onChange={e => setStatus(e.target.value as CampaignStatus | '')}><option value="">All</option>{(['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED'] as const).map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select></label>
        </div>
        <div className="dialog-actions">
          <button type="button" className="link" disabled={busy || !shown.length || allShown} onClick={() => setChosen(new Set([...chosen, ...shown.map(c => c.id)]))}>Choose all {showNumber(shown.length)} shown</button>
          <button type="button" className="link" disabled={busy || !chosen.size} onClick={() => setChosen(new Set())}>Choose none</button>
        </div>
        {!shown.length ? <p>No campaigns match.</p> : <div className="table-wrapper together" role="region" aria-label="Campaigns" tabIndex={0}><table>
          <thead><tr><th>Dealer</th><th>Campaign</th><th>Starts</th><th>Status</th><th>Gifts it has</th></tr></thead>
          <tbody>{shown.map(c => (
            <tr key={c.id}>
              <th scope="row"><label className="check"><input type="checkbox" checked={chosen.has(c.id)} disabled={busy} aria-label={`${placeOf(c)}, ${c.code}`} onChange={() => toggle(c.id)} />{c.dealer?.name ?? 'No dealer, or several'}</label></th>
              <td data-label="Campaign"><Link href={`/admin/campaigns/${c.id}`}>{c.name}</Link> ({c.code})</td>
              <td data-label="Starts">{showDate(c.startsAt)}</td>
              <td data-label="Status"><CampaignBadge status={c.status} /></td>
              <td data-label="Gifts it has">{c.gifts.some(g => g.has) ? data.gifts.filter(g => has(c, g.id)).map(g => `${showNumber(has(c, g.id))} ${g.name}`).join(', ') : 'None yet'}</td>
            </tr>
          ))}</tbody>
        </table></div>}
      </section>
      <p role="status">{progress}</p>
      {outcome && <div className={`notice-line ${outcome.failed.length ? 'bad' : ''}`} role="alert">
        <p>{outcome.text}{outcome.failed.length > 0 && ` ${showNumber(outcome.failed.length)} did not work:`}</p>
        {outcome.failed.length > 0 && <ul>{outcome.failed.map(f => <li key={f.id}><Link href={`/admin/campaigns/${f.id}`}>{f.name}</Link>: {f.why}</li>)}</ul>}
      </div>}
      <form className="panel" onSubmit={give} noValidate aria-labelledby="two"><h2 id="two">2. Gifts from in-house stock</h2>
        {!gifts.length ? <p>{picked.length ? 'The chosen campaigns have no active gifts on their wheels.' : 'Choose campaigns first.'}</p> : <>
          <p>Enter how many each campaign should have, with those already won there. Each one gets only what it lacks, so nothing is given twice.</p>
          <div className="pair">{gifts.map(g => {
            const n = needed(g.id);
            return <div key={g.id}><Input form={form} name={`gift.${g.id}`} inputMode="numeric" label={g.name} hint={`${showNumber(g.inHouse)} in house${n ? `, ${showNumber(n)} needed` : ''}`} value={amounts[g.id] ?? ''} disabled={busy} onChange={e => { form.clear(); setAmounts({ ...amounts, [g.id]: e.target.value }); }} /></div>;
          })}</div>
          <p className="error" role="alert">{form.failure}</p>
          <div className="dialog-actions"><button className="button" disabled={busy}><Icon name="gift" />Give gifts to {many(picked.length)}</button></div>
        </>}
      </form>
      <section className="panel" aria-labelledby="three"><h2 id="three">3. Schedule or start</h2>
        <p>Scheduled campaigns start and end by themselves at their own times.</p>
        <div className="dialog-actions">
          {(['ACTIVE', 'SCHEDULED'] as const).map(to => <button key={to} type="button" className={`button ${to === 'ACTIVE' ? 'quiet' : ''}`} disabled={busy || !picked.length} onClick={() => setNext(to)}>{to === 'ACTIVE' ? 'Start now' : 'Schedule'}</button>)}
        </div>
      </section>
      {next && <Confirm to={next} picked={picked} onClose={() => setNext(null)} onYes={() => void change(next)} />}
    </>
  );
}

function Confirm({ to, picked, onClose, onYes }: { to: 'SCHEDULED' | 'ACTIVE'; picked: TogetherCampaign[]; onClose: () => void; onYes: () => void }) {
  const form = useForm(), word = to === 'ACTIVE' ? 'Start' : 'Schedule';
  const ready = picked.filter(c => !obstacle(c, to)), blocked = picked.filter(c => obstacle(c, to));
  const bare = ready.filter(c => !c.gifts.some(g => g.available)), early = to === 'ACTIVE' ? ready.filter(c => Date.parse(c.startsAt) > Date.now()) : [];
  return (
    <Dialog title={ready.length ? `${word} ${many(ready.length)}?` : `None of these can be ${to === 'ACTIVE' ? 'started' : 'scheduled'}`} form={form} action={word} ready={ready.length > 0} onClose={onClose} onSubmit={onYes}>
      {ready.length > 0 && <p>{to === 'ACTIVE' ? 'Customers will be able to take part straight away.' : 'They will start and end by themselves at the times set in each campaign.'}</p>}
      {early.length > 0 && <p>{many(early.length)} {early.length === 1 ? 'was' : 'were'} planned for later. The start changes to this moment.</p>}
      {bare.length > 0 && <p className="notice-line bad">No gifts in stock at {names(bare.map(placeOf))}. Customers there cannot take part until gifts are given.</p>}
      {blocked.length > 0 && <div><p>Left out:</p><ul>{blocked.slice(0, 20).map(c => <li key={c.id}>{placeOf(c)} {obstacle(c, to)}.</li>)}{blocked.length > 20 && <li>and {showNumber(blocked.length - 20)} more.</li>}</ul></div>}
    </Dialog>
  );
}
