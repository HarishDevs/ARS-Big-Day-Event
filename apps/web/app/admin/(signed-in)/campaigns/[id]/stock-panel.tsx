'use client';
import type { Allocation, CampaignDetail, CampaignStock, Page, StockRequest } from '@bigday/shared-types';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GiveDialog } from '@/components/give-dialog';
import { Icon } from '@/components/icon';
import { showNumber } from '@/lib/amounts';
import { api, messageOf } from '@/lib/api';
import { showDate } from '@/lib/dates';

type Data = { stock: CampaignStock; given: Page<Allocation>; asked: Page<StockRequest> };

/** What the campaign has of its gifts, what it was given, and giving more. */
export function StockPanel({ campaign, manage, onSaved }: { campaign: CampaignDetail; manage: boolean; onSaved: (message: string) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  // Loads again whenever the campaign was loaded again: its dealer or its gifts may be others now.
  useEffect(() => {
    const stop = new AbortController(), { signal } = stop;
    Promise.all([
      api<CampaignStock>(`/admin/campaigns/${campaign.id}/stock`, { signal }), api<Page<Allocation>>(`/admin/central/allocations?campaignId=${campaign.id}&pageSize=20`, { signal }),
      api<Page<StockRequest>>(`/admin/stock-requests?campaignId=${campaign.id}&status=OPEN&pageSize=100`, { signal }),
    ]).then(([stock, given, asked]) => { setData({ stock, given, asked }); setError(''); }, e => { if (!signal.aborted) setError(messageOf(e)); });
    return () => stop.abort();
  }, [campaign]);
  const row = data?.stock.dealers.find(d => d.dealer.id === open);
  const askedFor = (dealerId: string, giftId: string) => data?.asked.items.find(r => r.dealer.id === dealerId && r.gift.id === giftId);
  return (
    <section className="panel" id="stock" aria-labelledby="campaign-stock">
      <h2 id="campaign-stock">Gift stock</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {!data ? !error && <p role="status">Loading…</p> : <>
        {!data.stock.dealers.length && <p>Choose a dealer first.</p>}
        {data.stock.dealers.map(({ dealer, active, gifts }) => {
          const possible = gifts.filter(g => g.onWheel && g.gift.status === 'ACTIVE');
          return (
            <div key={dealer.id}>
              <div className="title-row"><h3>{dealer.name}{!active && ' (no longer takes part)'}</h3>
                {manage && active && possible.length > 0 && <div className="dialog-actions"><button type="button" className="button" aria-label={`Give gifts to ${dealer.name}`} onClick={() => setOpen(dealer.id)}><Icon name="gift" />Give gifts</button></div>}
              </div>
              {!gifts.length ? <p>Add gifts to the wheel first, and save them.</p> : (
                <div className="table-wrapper" role="region" aria-label={`Gift stock at ${dealer.name}`} tabIndex={0}>
                  <table>
                    <thead><tr>{['Gift', 'In house', 'Given to the campaign', 'Available', 'Reserved', 'Handed over'].map(c => <th key={c}>{c}</th>)}</tr></thead>
                    <tbody>{gifts.map(g => {
                      const asked = askedFor(dealer.id, g.gift.id);
                      return (
                        <tr key={g.gift.id}>
                          <th scope="row">{g.gift.name}{!g.onWheel && <small>Not on the wheel</small>}{asked && <small>{showNumber(asked.quantity)} more asked for{asked.note && `: ${asked.note}`}</small>}</th>
                          <td data-label="In house">{showNumber(g.inHouse)}</td>
                          <td data-label="Given to the campaign">{showNumber(g.total)}</td>
                          <td data-label="Available">{g.available ? <b>{showNumber(g.available)}</b> : <span className="badge bad">Out of stock</span>}</td>
                          <td data-label="Reserved">{showNumber(g.reserved)}</td>
                          <td data-label="Handed over">{showNumber(g.issued)}</td>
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
      </>}
      {row && <GiveDialog campaign={campaign} dealer={row.dealer} onClose={() => setOpen(null)} onSaved={message => { setOpen(null); onSaved(message); }}
        gifts={row.gifts.filter(g => g.onWheel && g.gift.status === 'ACTIVE').map(g => { const asked = askedFor(row.dealer.id, g.gift.id); return { id: g.gift.id, name: g.gift.name, inHouse: g.inHouse, unit: g.unit, asked }; })} />}
    </section>
  );
}
