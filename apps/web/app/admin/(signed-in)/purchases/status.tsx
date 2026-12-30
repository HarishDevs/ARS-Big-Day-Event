import type { PurchaseStatus } from '@bigday/shared-types';

export const PURCHASE_STATUS: Record<PurchaseStatus, string> = { ORDERED: 'Ordered', PARTLY_RECEIVED: 'Partly delivered', RECEIVED: 'Delivered', CANCELLED: 'Cancelled' };
export const PurchaseBadge = ({ status }: { status: PurchaseStatus }) => <span className={`badge ${{ ORDERED: '', PARTLY_RECEIVED: 'warn', RECEIVED: 'good', CANCELLED: 'bad' }[status]}`}>{PURCHASE_STATUS[status]}</span>;
