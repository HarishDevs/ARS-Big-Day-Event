import type { CampaignStatus } from '@bigday/shared-types';

export const STATUS_LABEL: Record<CampaignStatus, string> = { DRAFT: 'Draft', SCHEDULED: 'Scheduled', ACTIVE: 'Active', PAUSED: 'Paused', COMPLETED: 'Completed', ARCHIVED: 'Archived' };
export const CampaignBadge = ({ status }: { status: CampaignStatus }) => <span className={`badge ${status === 'ACTIVE' ? 'good' : ''}`}>{STATUS_LABEL[status]}</span>;
