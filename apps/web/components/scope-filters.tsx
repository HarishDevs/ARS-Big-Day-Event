'use client';
import type { CampaignSummary, DealerSummary, Page } from '@bigday/shared-types';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useAdmin } from '@/app/admin/(signed-in)/layout';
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
/** Campaign and dealer choices, limited to what this person may see. The dealer choice is left out when there is only one. */
export function ScopeFilters({ list }: { list: Filters }) {
  const mine = useAdmin().dealers;
  const [campaigns, setCampaigns] = useState<Named[]>([]);
  const [dealers, setDealers] = useState<Named[]>(mine === 'ALL' ? [] : mine);
  useEffect(() => {
    let gone = false;
    // The page still works without these choices, and the list itself reports connection problems.
    all<CampaignSummary>('/admin/campaigns').then(c => { if (!gone) setCampaigns(c); }, () => {});
    if (mine === 'ALL') all<DealerSummary>('/admin/dealers').then(d => { if (!gone) setDealers(d); }, () => {});
    return () => { gone = true; };
  }, [mine]);
  const options = (items: Named[]) => Object.fromEntries(items.map(i => [i.id, `${i.name} (${i.code})`]));
  return (
    <>
      <Filter list={list} name="campaignId" label="Campaign" all="All campaigns" options={options(campaigns)} />
      {dealers.length > 1 && <Filter list={list} name="dealerId" label="Dealer" all="All dealers" options={options(dealers)} />}
    </>
  );
}
