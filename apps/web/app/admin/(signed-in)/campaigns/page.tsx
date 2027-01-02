'use client';
import type { CampaignSummary } from '@bigday/shared-types';
import Link from 'next/link';
import { Icon } from '@/components/icon';
import { Filter, Results, Search, useList } from '@/components/list';
import { showDate } from '@/lib/dates';
import { useAdmin } from '../layout';
import { CampaignBadge, STATUS_LABEL } from './status';

export default function CampaignsPage() {
  const { permissions } = useAdmin(), manage = permissions.includes('campaigns.manage');
  const list = useList<CampaignSummary>('/admin/campaigns', { search: '', status: '' });
  return (
    <>
      <div className="title-row"><h1>Campaigns</h1>{manage && <div className="dialog-actions">{permissions.includes('central.manage') && <Link className="button quiet" href="/admin/campaigns/together"><Icon name="gift" />Many together</Link>}<Link className="button" href="/admin/campaigns/new"><Icon name="add" />Add campaign</Link></div>}</div>
      <div className="filters">
        <Search list={list} placeholder="Name, code or dealer" />
        <Filter list={list} name="status" label="Status" all="All" options={STATUS_LABEL} />
      </div>
      <Results list={list} label="Campaigns" columns={['Name', 'Code', 'Starts', 'Ends', 'Dealer', 'Status']} empty="No campaigns match." row={c => (
        <tr key={c.id}>
          <th scope="row">{c.name}</th>
          <td data-label="Code">{c.code}</td>
          <td data-label="Starts">{showDate(c.startsAt)}</td>
          <td data-label="Ends">{showDate(c.endsAt)}</td>
          <td data-label="Dealer">{c.dealerName ?? (c.dealerCount ? `${c.dealerCount} dealers` : '–')}</td>
          <td data-label="Status"><CampaignBadge status={c.status} /></td>
          <td><Link className="link" href={`/admin/campaigns/${c.id}`} aria-label={`Open ${c.name}`}>Open</Link></td>
        </tr>
      )} />
    </>
  );
}
