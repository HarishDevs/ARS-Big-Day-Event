'use client';
import type { CampaignSummary, DealerSummary, Page } from '@bigday/shared-types';
import { useEffect, useState } from 'react';
import { api, changes } from '@/lib/api';
import { useAdmin } from '@/app/admin/(signed-in)/layout';
import { campaignLabel } from '@/lib/campaigns';
import { Filter, type Filters } from './list';

type Named = { id: string; name: string; code: string };
async function all<T>(path: string): Promise<T[]> {
  const found: T[] = [];
  for (let page = 1; page <= 10; page++) {
    const next = await api<Page<T>>(`${path}?pageSize=100&page=${page}`);
    found.push(...next.items);
    if (found.length >= next.total) break;
  }
  return found;
}
/** The same lists are needed on most pages. They are kept for a minute, for this person only, and until something is saved in this window. */
const kept = new Map<string, { at: number; changes: number; list: Promise<unknown[]> }>();
function keep<T>(person: string, path: string): Promise<T[]> {
  const key = `${person} ${path}`, old = kept.get(key);
  if (old && old.changes === changes && Date.now() - old.at < 60_000) return old.list as Promise<T[]>;
  const list = all<T>(path);
  kept.set(key, { at: Date.now(), changes, list });
  list.catch(() => kept.delete(key));
  return list;
}
/** Campaign and dealer choices, limited to what this person may see. The dealer choice is left out when there is only one. */
export function ScopeFilters({ list }: { list: Filters }) {
  const { id: me, dealers: mine } = useAdmin();
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [dealers, setDealers] = useState<Named[]>(mine === 'ALL' ? [] : mine);
  useEffect(() => {
    let gone = false;
    // The page still works without these choices, and the list itself reports connection problems.
    keep<CampaignSummary>(me, '/admin/campaigns').then(c => { if (!gone) setCampaigns(c); }, () => {});
    if (mine === 'ALL') keep<DealerSummary>(me, '/admin/dealers').then(d => { if (!gone) setDealers(d); }, () => {});
    return () => { gone = true; };
  }, [me, mine]);
  const options = (items: Named[]) => Object.fromEntries(items.map(i => [i.id, `${i.name} (${i.code})`]));
  return (
    <>
      <Filter list={list} name="campaignId" label="Campaign" all="All campaigns" options={Object.fromEntries(campaigns.map(c => [c.id, campaignLabel(c)]))} />
      {dealers.length > 1 && <Filter list={list} name="dealerId" label="Dealer" all="All dealers" options={options(dealers)} />}
    </>
  );
}
