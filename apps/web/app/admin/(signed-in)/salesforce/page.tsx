'use client';
import type { SalesforceOverview, SyncLead, SyncRun, SyncStatus } from '@bigday/shared-types';
import { useCallback, useEffect, useState } from 'react';
import { Toast } from '@/components/form';
import { Filter, Results, Search, useList } from '@/components/list';
import { ScopeFilters } from '@/components/scope-filters';
import { Icon } from '@/components/icon';
import { api, messageOf } from '@/lib/api';
import { showDate } from '@/lib/dates';
import { SettingsForm } from './settings-form';

const STATUS: Record<SyncStatus, string> = { PENDING: 'Waiting', PROCESSING: 'Sending', SUCCESS: 'Sent', RETRY_SCHEDULED: 'Will try again', FAILED: 'Failed' };

export default function SalesforcePage() {
  const list = useList<SyncLead>('/admin/salesforce/leads', { search: '', campaignId: '', dealerId: '', status: '' });
  const [data, setData] = useState<SalesforceOverview | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const clear = useCallback(() => setNotice(''), []);
  const load = useCallback(async () => {
    try { setData(await api<SalesforceOverview>('/admin/salesforce')); setError(''); } catch (e) { setError(messageOf(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function act(work: () => Promise<string>) {
    setBusy(true); setError('');
    try { setNotice(await work()); await load(); list.reload(); } catch (e) { setError(messageOf(e)); }
    setBusy(false);
  }
  const sendNow = () => act(async () => {
    const run = await api<SyncRun>('/admin/salesforce/run', { method: 'POST' });
    return run.error ? 'Sending stopped. See the message above the list.' : run.sent + run.failed + run.later ? `${run.sent} sent, ${run.failed} failed, ${run.later} to try again.` : 'Nothing is due yet.';
  });
  const retry = (path: string) => act(async () => {
    const { queued } = await api<{ queued: number }>(`/admin/salesforce/${path}`, { method: 'POST' });
    return `${queued} ${queued === 1 ? 'lead is' : 'leads are'} waiting to be sent again.`;
  });
  const counts = data?.counts;
  const manage = !!data?.settings;
  return (
    <>
      <div className="title-row">
        <h1>Salesforce</h1>
        {manage && <div className="dialog-actions">
          {!!counts?.FAILED && <button type="button" className="button quiet" disabled={busy} onClick={() => void retry('retry-failed')}>Retry all failed</button>}
          <button type="button" className="button" disabled={busy || !data.enabled} onClick={() => void sendNow()}>{busy ? 'Please wait…' : <><Icon name="send" />Send now</>}</button>
        </div>}
      </div>
      <p>Every registered customer is saved here first, then sent to Salesforce as a lead.</p>
      <p className="error" role="alert">{error}</p>
      {data && counts && <>
        {!data.enabled && <p className="notice-line"><b>Sending is switched off.</b> New customers are kept and will be sent once it is switched on.</p>}
        {data.lastRun?.error && data.enabled && <p className="notice-line bad"><b>The last run stopped on {showDate(data.lastRun.at)}.</b> {data.lastRun.error}</p>}
        <dl className="figures">
          <div><dt>All leads</dt><dd>{Object.values(counts).reduce((a, b) => a + b, 0)}</dd></div>
          <div><dt>Sent</dt><dd>{counts.SUCCESS}</dd></div>
          <div><dt>Waiting</dt><dd>{counts.PENDING + counts.PROCESSING + counts.RETRY_SCHEDULED}</dd></div>
          <div className={counts.FAILED ? 'alert' : undefined}><dt>Failed</dt><dd>{counts.FAILED}</dd></div>
          <div><dt>Last sent</dt><dd className="small">{data.lastSyncedAt ? showDate(data.lastSyncedAt) : 'Never'}</dd></div>
        </dl>
      </>}
      <div className="filters">
        <Search list={list} placeholder="Name, mobile or reference" />
        <ScopeFilters list={list} />
        <Filter list={list} name="status" label="Status" all="All" options={STATUS} />
      </div>
      <Toast message={notice} onDone={clear} />
      <Results list={list} label="Leads" columns={['Customer', 'Dealer', 'Registered', 'Status', 'Tries', 'Salesforce Lead ID']} empty="No leads match." row={l => (
        <tr key={l.id}>
          <th scope="row">{l.customer}<small>{l.mobile}</small><small>{l.reference}</small></th>
          <td data-label="Dealer">{l.dealer}<small>{l.campaign}</small></td>
          <td data-label="Registered">{showDate(l.registeredAt)}</td>
          <td data-label="Status">
            <span className={`badge ${l.status === 'SUCCESS' ? 'good' : l.status === 'FAILED' ? 'bad' : ''}`}>{STATUS[l.status]}</span>
            {l.status === 'SUCCESS' && l.syncedAt && <small>{showDate(l.syncedAt)}</small>}
            {l.nextAttemptAt && data?.enabled && <small>Due {showDate(l.nextAttemptAt)}</small>}
            {l.error && l.status !== 'SUCCESS' && <small>{l.error}</small>}
          </td>
          <td data-label="Tries">{l.attempts}</td>
          <td data-label="Salesforce Lead ID">{l.salesforceLeadId ?? '–'}</td>
          <td className="actions">{manage && (l.status === 'FAILED' || l.status === 'RETRY_SCHEDULED') && <button type="button" className="link" disabled={busy} aria-label={`Retry ${l.customer}`} onClick={() => void retry(`leads/${l.id}/retry`)}>Retry</button>}</td>
        </tr>
      )} />
      {data?.settings && data.connection && <SettingsForm settings={data.settings} connection={data.connection} onSaved={async message => { setNotice(message); await load(); }} />}
    </>
  );
}
