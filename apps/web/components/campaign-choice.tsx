'use client';
import type { CampaignSummary } from '@bigday/shared-types';
import type { Form } from '@/components/form';
import { useAll } from '@/lib/all';
import { campaignLabel } from '@/lib/campaigns';
import { useCampaignGifts, type DealerGifts } from '@/lib/campaign-gifts';

/** The campaign and, only if it has several, the dealer. */
export function CampaignChoice({ form, campaignId, dealerId, fixed, onChange }: { form: Form; campaignId: string; dealerId: string; fixed?: boolean; onChange: (part: { campaignId?: string; dealerId?: string }) => void }) {
  const campaigns = useAll<CampaignSummary>('/admin/campaigns');
  const { dealers, error } = useCampaignGifts(campaignId);
  return (
    <>
      {!fixed && <div className="field"><label htmlFor="given-campaign">Campaign</label>
        <select id="given-campaign" value={campaignId} aria-invalid={!!form.errors.campaignId} aria-describedby="given-campaign-error" onChange={e => onChange({ campaignId: e.target.value, dealerId: '' })}>
          <option value="">{campaigns.items ? 'Choose a campaign' : 'Loading…'}</option>
          {campaigns.items?.filter(c => c.status !== 'DRAFT' && c.status !== 'ARCHIVED').map(c => <option key={c.id} value={c.id}>{campaignLabel(c)}</option>)}
        </select>
        <span id="given-campaign-error" className="error">{form.errors.campaignId ?? campaigns.error}</span></div>}
      {dealers && dealers.length > 1 && <div className="field"><label htmlFor="given-dealer">Dealer</label>
        <select id="given-dealer" value={dealerId} aria-invalid={!!form.errors.dealerId} aria-describedby="given-dealer-error" onChange={e => onChange({ dealerId: e.target.value })}>
          <option value="">Choose a dealer</option>{dealers.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <span id="given-dealer-error" className="error">{form.errors.dealerId}</span></div>}
      {error && <p className="error" role="alert">{error}</p>}
      {campaignId && dealers && !dealers.some(d => d.gifts.length) && <p>This campaign has no gifts yet.</p>}
    </>
  );
}
export function useChosenDealer(campaignId: string, dealerId: string): DealerGifts | undefined {
  const { dealers } = useCampaignGifts(campaignId);
  return dealers?.length === 1 ? dealers[0] : dealers?.find(d => d.id === dealerId);
}
