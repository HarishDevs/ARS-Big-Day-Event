import type { CampaignStock, Page, StockRow } from '@bigday/shared-types';
import { useEffect, useState } from 'react';
import { useAdmin } from '@/app/admin/(signed-in)/layout';
import { api, messageOf } from '@/lib/api';

export interface DealerGifts { id: string; name: string; gifts: { id: string; code: string; name: string; available: number }[] }
/** What each dealer has of a campaign. Branding sees every dealer, coordinators see their own. */
export function useCampaignGifts(campaignId: string): { dealers: DealerGifts[] | null; error: string } {
  const all = useAdmin().permissions.includes('central.view');
  const [state, setState] = useState<{ id: string; dealers: DealerGifts[] | null; error: string }>({ id: '', dealers: null, error: '' });
  useEffect(() => {
    if (!campaignId) return;
    const stop = new AbortController();
    void (async () => {
      let dealers: DealerGifts[];
      if (all) dealers = (await api<CampaignStock>(`/admin/campaigns/${campaignId}/stock`, { signal: stop.signal })).dealers.map(d => ({ ...d.dealer, gifts: d.gifts.map(g => ({ id: g.gift.id, code: g.gift.code, name: g.gift.name, available: g.available })) }));
      else {
        const found = new Map<string, DealerGifts>();
        for (let page = 1, left = 1; left > 0; page++) {
          const { items, total } = await api<Page<StockRow>>(`/admin/inventory?campaignId=${campaignId}&pageSize=100&page=${page}`, { signal: stop.signal });
          for (const { dealer, gift, available } of items) { const d = found.get(dealer.id) ?? { id: dealer.id, name: dealer.name, gifts: [] }; found.set(dealer.id, d); d.gifts.push({ id: gift.id, code: gift.code, name: gift.name, available }); }
          left = items.length ? total - page * 100 : 0;
        }
        dealers = [...found.values()];
      }
      setState({ id: campaignId, dealers, error: '' });
    })().catch(e => { if (!stop.signal.aborted) setState({ id: campaignId, dealers: null, error: messageOf(e) }); });
    return () => stop.abort();
  }, [campaignId, all]);
  return state.id === campaignId ? state : { dealers: null, error: '' };
}
