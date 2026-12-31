'use client';
import type { Allocation, CampaignDetail, CampaignStock, Page, StockRequest, StockReturn } from '@bigday/shared-types';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Attachment } from '@/components/attachment';
import { Dialog, Input, useForm } from '@/components/form';
import { GiveDialog } from '@/components/give-dialog';
import { Icon } from '@/components/icon';
import { ReasonDialog } from '@/components/reason-dialog';
import { showNumber } from '@/lib/amounts';
import { api, messageOf } from '@/lib/api';
import { showDate, showDay } from '@/lib/dates';
import { ReturnDialog } from './return-dialog';

type Data = { stock: CampaignStock; given: Page<Allocation>; asked: Page<StockRequest>; back: Page<StockReturn> };

/** What the campaign has of its gifts, what it was given, and giving more. */
export function StockPanel({ campaign, manage, onSaved }: { campaign: CampaignDetail; manage: boolean; onSaved: (message: string) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [taking, setTaking] = useState<string | null>(null);
  const [undo, setUndo] = useState<StockReturn | null>(null);
  const [closing, setClosing] = useState(false);
  // Loads again whenever the campaign was loaded again: its dealer or its gifts may be others now.
  useEffect(() => {
    const stop = new AbortController(), { signal } = stop;
    Promise.all([
      api<CampaignStock>(`/admin/campaigns/${campaign.id}/stock`, { signal }), api<Page<Allocation>>(`/admin/central/allocations?campaignId=${campaign.id}&pageSize=20`, { signal }),
      api<Page<StockRequest>>(`/admin/stock-requests?campaignId=${campaign.id}&status=OPEN&pageSize=100`, { signal }),
      api<Page<StockReturn>>(`/admin/central/returns?campaignId=${campaign.id}&pageSize=20`, { signal }),
    ]).then(([stock, given, asked, back]) => { setData({ stock, given, asked, back }); setError(''); }, e => { if (!signal.aborted) setError(messageOf(e)); });
    return () => stop.abort();
  }, [campaign]);
  const row = data?.stock.dealers.find(d => d.dealer.id === open);
  const from = data?.stock.dealers.find(d => d.dealer.id === taking);
  const saved = (message: string) => { setOpen(null); setTaking(null); setUndo(null); setClosing(false); onSaved(message); };
  const ended = data && (data.stock.status === 'COMPLETED' || data.stock.status === 'ARCHIVED'), closed = data?.stock.closed;
  const sum = (part: 'total' | 'available' | 'reserved' | 'issued' | 'distributed' | 'returned' | 'damaged' | 'missing') => data?.stock.dealers.reduce((n, d) => d.gifts.reduce((m, g) => m + g[part], n), 0) ?? 0;
  const back = sum('returned') + sum('damaged') + sum('missing') > 0;
  const askedFor = (dealerId: string, giftId: string) => data?.asked.items.find(r => r.dealer.id === dealerId && r.gift.id === giftId);
  return (
    <section className="panel" id="stock" aria-labelledby="campaign-stock">
      <h2 id="campaign-stock">Gift stock</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {!data ? !error && <p role="status">Loading…</p> : <>
        {closed && <p className="notice-line"><Icon name="done" /> Closed on {showDate(closed.at)} by {closed.by ?? 'a deleted user'}. Every gift is accounted for. {manage && <button type="button" className="link" onClick={() => setClosing(true)}>Open it again</button>}</p>}
        {ended && !closed && sum('total') > 0 && <div className="notice-line" role="note"><p>{sum('available') > 0 ? `The campaign has ended and ${showNumber(sum('available'))} gifts are still at the dealer. Take them back.` : sum('reserved') > 0 ? `${showNumber(sum('reserved'))} won gifts are still waiting. They must be handed over, cancelled or run out of time before the stock can be closed.` : 'Every gift is accounted for. You can close the stock.'}</p>
          {manage && !sum('available') && !sum('reserved') && <button type="button" className="button" onClick={() => setClosing(true)}><Icon name="done" />Close the stock</button>}</div>}
        {!data.stock.dealers.length && <p>Choose a dealer first.</p>}
        {data.stock.dealers.map(({ dealer, active, gifts }) => {
          const possible = gifts.filter(g => g.onWheel && g.gift.status === 'ACTIVE');
          return (
            <div key={dealer.id}>
              <div className="title-row"><h3>{dealer.name}{!active && ' (no longer takes part)'}</h3>
                {manage && !closed && <div className="dialog-actions">
                  {gifts.some(g => g.available > 0) && <button type="button" className="button quiet" aria-label={`Take gifts back from ${dealer.name}`} onClick={() => setTaking(dealer.id)}><Icon name="back" />Take back</button>}
                  {active && !ended && possible.length > 0 && <button type="button" className="button" aria-label={`Give gifts to ${dealer.name}`} onClick={() => setOpen(dealer.id)}><Icon name="gift" />Give gifts</button>}
                </div>}
              </div>
              {!gifts.length ? <p>Add gifts to the wheel first, and save them.</p> : (
                <div className="table-wrapper" role="region" aria-label={`Gift stock at ${dealer.name}`} tabIndex={0}>
                  <table className="wrap">
                    <thead><tr>{['Gift', 'In house', 'Given to the campaign', 'Available', 'Reserved', 'Handed over', ...(back ? ['Returned', 'Damaged or missing'] : [])].map(c => <th key={c}>{c}</th>)}</tr></thead>
                    <tbody>{gifts.map(g => {
                      const asked = askedFor(dealer.id, g.gift.id);
                      return (
                        <tr key={g.gift.id}>
                          <th scope="row">{g.gift.name}{!g.onWheel && <small>Not on the wheel</small>}{asked && <small>{showNumber(asked.quantity)} more asked for{asked.note && `: ${asked.note}`}</small>}</th>
                          <td data-label="In house">{showNumber(g.inHouse)}</td>
                          <td data-label="Given to the campaign">{showNumber(g.total)}</td>
                          <td data-label="Available">{g.available ? <b>{showNumber(g.available)}</b> : ended ? 0 : <span className="badge bad">Out of stock</span>}</td>
                          <td data-label="Reserved">{showNumber(g.reserved)}</td>
                          <td data-label="Handed over"><span>{showNumber(g.issued + g.distributed)}{g.distributed > 0 && <small>{showNumber(g.distributed)} without a spin</small>}</span></td>
                          {back && <><td data-label="Returned">{showNumber(g.returned)}</td><td data-label="Damaged or missing">{showNumber(g.damaged + g.missing)}</td></>}
                        </tr>
                      );
                    })}</tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
        {data.given.items.length > 0 && <details>
          <summary>What was given ({showNumber(data.given.total)})</summary>
          {data.given.items.map(a => (
            <div key={a.id} className="receipt">
              <p><b>{showDate(a.at)}</b>, {a.reference}: {a.items.map(i => `${showNumber(i.quantity)} ${i.gift.name}`).join('; ')}</p>
              <p className="muted">{a.kind === 'FIRST' ? 'First gifts' : 'Additional gifts'}, given by {a.by ?? 'a deleted user'}{a.reason && `. ${a.reason}`}</p>
            </div>
          ))}
          {data.given.total > data.given.items.length && <p>These are the latest {data.given.items.length}. <Link href="/admin/in-house/history?type=ALLOCATE">See all in the history</Link></p>}
        </details>}
        {data.back.items.length > 0 && <details>
          <summary>What came back ({showNumber(data.back.total)})</summary>
          {data.back.items.map(r => (
            <div key={r.id} className={`receipt ${r.reversed ? 'undone' : ''}`}>
              <p><b>{showDay(r.returnedOn)}</b>, {r.reference}: {r.items.map(i => `${i.gift.name}: ${[i.returned && `${showNumber(i.returned)} good`, i.damaged && `${showNumber(i.damaged)} damaged`, i.missing && `${showNumber(i.missing)} missing`].filter(Boolean).join(', ')}, of ${showNumber(i.expected)}`).join('; ')}</p>
              <p className="muted">{r.dealer.name}, entered by {r.by ?? 'a deleted user'}{r.returnedBy && `, brought by ${r.returnedBy}`}{r.remarks && `. ${r.remarks}`}</p>
              {r.reversed && <p>Undone on {showDate(r.reversed.at)}{r.reversed.by && ` by ${r.reversed.by}`}: {r.reversed.reason}</p>}
              {manage && !r.reversed && !closed && <button type="button" className="link danger" aria-label={`Undo ${r.reference}`} onClick={() => setUndo(r)}>Undo</button>}
              {!r.reversed && <Attachment path={`/admin/central/returns/${r.id}/file`} has={r.hasAttachment} manage={manage} what="photo or document" onSaved={() => saved('Document saved.')} />}
            </div>
          ))}
          {data.back.total > data.back.items.length && <p>These are the latest {data.back.items.length}. <Link href={`/admin/reports/stock-returns?campaignId=${campaign.id}`}>See all in the report</Link></p>}
        </details>}
        {sum('total') > 0 && <p className="jump"><Link href={`/admin/given?campaignId=${campaign.id}`}>Gifts without a spin</Link><Link href={`/admin/reports/stock-reconciliation?campaignId=${campaign.id}`}>Stock check</Link><Link href={`/admin/reports/stock-ledger?campaignId=${campaign.id}`}>All movements</Link></p>}
      </>}
      {row && <GiveDialog campaign={campaign} dealer={row.dealer} onClose={() => setOpen(null)} onSaved={saved}
        gifts={row.gifts.filter(g => g.onWheel && g.gift.status === 'ACTIVE').map(g => { const asked = askedFor(row.dealer.id, g.gift.id); return { id: g.gift.id, name: g.gift.name, inHouse: g.inHouse, unit: g.unit, asked }; })} />}
      {from && <ReturnDialog campaign={campaign} dealer={from.dealer} gifts={from.gifts} onClose={() => setTaking(null)} onSaved={saved} />}
      {undo && <ReasonDialog title="Undo this return?" text="The gifts leave in-house stock again and are back at the campaign. The entry stays in the list, with your reason." path={`/admin/central/returns/${undo.id}/reverse`} action="Undo" onClose={() => setUndo(null)} onSaved={() => saved('Return undone.')} />}
      {closing && data && <CloseDialog id={campaign.id} close={!closed} facts={[['Given to the campaign', sum('total')], ['Handed over', sum('issued') + sum('distributed')], ['Returned', sum('returned')], ['Damaged', sum('damaged')], ['Missing', sum('missing')]]} onClose={() => setClosing(false)} onSaved={saved} />}
    </section>
  );
}

function CloseDialog({ id, close, facts, onClose, onSaved }: { id: string; close: boolean; facts: [string, number][]; onClose: () => void; onSaved: (message: string) => void }) {
  const form = useForm();
  return (
    <Dialog title={close ? 'Close the stock?' : 'Open the stock again?'} form={form} action={close ? 'Close the stock' : 'Open it'} onClose={onClose} onSubmit={data => {
      const reason = String(data.get('reason') ?? '').trim();
      if (!close && reason.length < 3) { form.fail({ reason: 'Say why it is opened again.' }); return; }
      void form.run(async () => { await api(`/admin/campaigns/${id}/stock/closed`, { method: 'PUT', body: { closed: close, reason: reason || null } }); onSaved(close ? 'The stock is closed.' : 'The stock is open again.'); });
    }}>
      <dl className="rows">{facts.map(([label, n]) => <div key={label}><dt>{label}</dt><dd>{showNumber(n)}</dd></div>)}</dl>
      <p>{close ? 'Afterwards nothing can be given, counted, returned or undone in this campaign, unless it is opened again.' : 'Afterwards entries can be corrected. Close it again when you are done.'}</p>
      {!close && <Input form={form} name="reason" label="Reason" maxLength={500} />}
    </Dialog>
  );
}
