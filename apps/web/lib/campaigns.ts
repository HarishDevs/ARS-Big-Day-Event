import type { CampaignSummary } from '@bigday/shared-types';

/** Campaigns of several dealers can share a name, so the dealer stands with it. */
export const campaignLabel = (c: Pick<CampaignSummary, 'name' | 'code' | 'dealerName'>) => `${c.name} (${[c.code, c.dealerName].filter(Boolean).join(', ')})`;
