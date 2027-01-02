'use client';
import type { CampaignDetail, CopyReply, CopyTarget } from '@bigday/shared-types';
import { campaignCopySchema } from '@bigday/validation';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Input, useForm, useUnsaved } from '@/components/form';
import { showNumber } from '@/lib/amounts';
import { api, messageOf } from '@/lib/api';
import { fromInput, toInput } from '@/lib/dates';
import { parts } from '@/lib/given-file';

const PART = 10;
const many = (n: number) => `${showNumber(n)} ${n === 1 ? 'dealer' : 'dealers'}`;

/** One draft per dealer, because a campaign has one dealer. */
export default function CopyPage() {
  const { id } = useParams<{ id: string }>();
  const form = useForm();
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [dealers, setDealers] = useState<CopyTarget[]>([]);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<number | null>(null);
  const [made, setMade] = useState<CopyReply | null>(null);
  // The same dealer keeps its ID until it is done, so that trying again after a lost reply makes no second copy.
  const ids = useRef(new Map<string, string>());
  useUnsaved(progress !== null || chosen.size > 0);
  useEffect(() => {
    const stop = new AbortController(), get = { signal: stop.signal };
    Promise.all([api<CampaignDetail>(`/admin/campaigns/${id}`, get), api<CopyTarget[]>(`/admin/campaigns/${id}/copies`, get)])
      .then(([c, d]) => { setCampaign(c); setDealers(d); }, e => { if (!stop.signal.aborted) setError(messageOf(e)); });
    return () => stop.abort();
  }, [id]);
  if (!campaign) return error ? <p className="error" role="alert">{error}</p> : <p role="status">Loading…</p>;

  const words = search.toLowerCase().trim();
  const shown = dealers.filter(d => !words || [d.name, d.code, d.city].some(t => t?.toLowerCase().includes(words)));
  const open = shown.filter(d => !d.taken && !chosen.has(d.id));
  const toggle = (dealer: string) => setChosen(now => { const next = new Set(now); if (!next.delete(dealer)) next.add(dealer); return next; });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    const body = (some: string[]) => ({ name: data.name, startsAt: fromInput(data.startsAt ?? ''), endsAt: fromInput(data.endsAt ?? ''), copies: some.map(dealerId => {
      if (!ids.current.has(dealerId)) ids.current.set(dealerId, crypto.randomUUID());
      return { id: ids.current.get(dealerId)!, dealerId };
    }) });
    const all = [...chosen];
    if (!form.check(campaignCopySchema, body(all.slice(0, PART)))) return;
    void form.run(async () => {
      const total: CopyReply = { copies: [...(made?.copies ?? [])], leftOut: [] };
      let done = 0;
      try {
        for (const part of parts(all, PART)) {
          setProgress(done);
          const reply = await api<CopyReply>(`/admin/campaigns/${id}/copies`, { method: 'POST', body: body(part) });
          done += part.length;
          total.copies.push(...reply.copies); total.leftOut = reply.leftOut;
          const ready = new Set(part);
          part.forEach(d => ids.current.delete(d));
          setMade({ ...total, copies: [...total.copies] });
          setDealers(now => now.map(d => (ready.has(d.id) ? { ...d, taken: true } : d)));
          setChosen(now => new Set([...now].filter(d => !ready.has(d))));
        }
      } finally { setProgress(null); }
    });
  }
  const nameOf = (dealer: string) => dealers.find(d => d.id === dealer)?.name ?? '';
  return (
    <>
      <Link className="back" href={`/admin/campaigns/${id}`}>{campaign.name}</Link>
      <h1>Copy to other dealers</h1>
      <p>Each dealer gets a campaign of its own, as a draft, with its own code and QR code. Details, questions, terms, look and the gifts on the wheel are copied. Stock and customers are not.</p>
      {made && <section className="panel" aria-labelledby="made"><h2 id="made">{made.copies.length === 1 ? '1 campaign was made' : `${showNumber(made.copies.length)} campaigns were made`}</h2>
        {made.leftOut.length > 0 && <p className="notice-line">Left out, because these gifts are inactive: {made.leftOut.join(', ')}.</p>}
        <p role="status">They are drafts. Next: <Link href="/admin/campaigns/together">give them gifts and start them together</Link>.</p>
        <ul className="options">{made.copies.map(c => <li key={c.id}><Link href={`/admin/campaigns/${c.id}`}>{nameOf(c.dealerId)}</Link>, code {c.code}</li>)}</ul>
      </section>}
      <form className="panel" onSubmit={submit} noValidate aria-label="Copies">
        <Input form={form} name="name" label="Campaign name" hint="Customers see it. It can be the same for all dealers." defaultValue={campaign.name} maxLength={160} />
        <div className="pair">
          <Input form={form} name="startsAt" type="datetime-local" label="Starts" hint="India time" defaultValue={toInput(campaign.startsAt)} />
          <Input form={form} name="endsAt" type="datetime-local" label="Ends" hint="India time" defaultValue={toInput(campaign.endsAt)} />
        </div>
        <fieldset aria-describedby="copies-error"><legend>Dealers ({showNumber(chosen.size)} chosen)</legend>
          <input type="search" aria-label="Search dealers" placeholder="Name, code or city" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} />
          <div className="dialog-actions">
            <button type="button" className="link" disabled={!open.length} onClick={() => setChosen(new Set([...chosen, ...open.map(d => d.id)]))}>Choose {many(open.length)} without this campaign</button>
            <button type="button" className="link" disabled={!chosen.size} onClick={() => setChosen(new Set())}>Choose none</button>
          </div>
          <div className="options">
            {shown.map(d => <label key={d.id} className="check"><input type="checkbox" checked={chosen.has(d.id)} disabled={progress !== null} onChange={() => toggle(d.id)} />{d.name} ({d.code}){d.taken && <small>has “{campaign.name}” already</small>}</label>)}
            {!shown.length && <p>{search ? 'No dealers match.' : 'There are no active dealers.'}</p>}
          </div>
          <span id="copies-error" className="error">{form.errors.copies}</span>
        </fieldset>
        <p className="error" role="alert">{form.failure}</p>
        {form.failure && made && !!chosen.size && <p>The dealers that are still chosen have no copy yet. You can try again.</p>}
        <div className="dialog-actions"><button className="button" disabled={form.busy || !chosen.size}>{progress === null ? `Make ${showNumber(chosen.size)} ${chosen.size === 1 ? 'copy' : 'copies'}` : `Copying, ${showNumber(progress)} of ${showNumber(progress + chosen.size)}…`}</button></div>
      </form>
    </>
  );
}
