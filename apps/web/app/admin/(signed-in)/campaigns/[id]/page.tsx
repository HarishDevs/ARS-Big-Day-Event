'use client';
import { CAMPAIGN_NEXT, type CampaignDetail, type CampaignStatus } from '@bigday/shared-types';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { DealerPicker } from '@/components/dealer-picker';
import { DeleteDialog, useMayDelete } from '@/components/delete-dialog';
import { Dialog, Toast, useForm, useUnsaved } from '@/components/form';
import { Icon } from '@/components/icon';
import { api, messageOf } from '@/lib/api';
import { showDate } from '@/lib/dates';
import { useAdmin } from '../../layout';
import { CampaignForm } from '../campaign-form';
import { CampaignBadge } from '../status';
import { StockPanel } from './stock-panel';
import { WheelEditor } from './wheel-editor';

const ACTIONS: Record<CampaignStatus, { label: string; explain: string }> = {
  DRAFT: { label: 'Back to draft', explain: 'It will not start by itself until you schedule it again.' },
  SCHEDULED: { label: 'Schedule', explain: 'It will start and end by itself at the times you set.' },
  ACTIVE: { label: 'Start now', explain: 'Customers will be able to take part straight away.' },
  PAUSED: { label: 'Pause', explain: 'Customers cannot take part until you resume it.' },
  COMPLETED: { label: 'Complete', explain: 'This ends the campaign for good. It cannot be started or changed again.' },
  ARCHIVED: { label: 'Archive', explain: 'The campaign is kept for records only. This cannot be undone.' },
};

export default function CampaignPage() {
  const { id } = useParams<{ id: string }>();
  const { permissions } = useAdmin();
  const manage = permissions.includes('campaigns.manage');
  const mayPause = permissions.includes('campaigns.pause');
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const clear = useCallback(() => setNotice(''), []);
  const router = useRouter();
  const mayDelete = useMayDelete();
  const [deleting, setDeleting] = useState(false);
  const [next, setNext] = useState<CampaignStatus | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    api<CampaignDetail>(`/admin/campaigns/${id}`, { signal: stop.signal }).then(setCampaign, e => { if (!stop.signal.aborted) setError(messageOf(e)); });
    return () => stop.abort();
  }, [id]);
  const reload = () => api<CampaignDetail>(`/admin/campaigns/${id}`).then(setCampaign, e => setError(messageOf(e)));
  const saved = (message: string) => (c: CampaignDetail) => { setCampaign(c); setNotice(message); };

  if (!campaign) return error ? <p className="error" role="alert">{error}</p> : <p role="status">Loading…</p>;
  const editable = manage && !['COMPLETED', 'ARCHIVED'].includes(campaign.status);
  const label = (s: CampaignStatus) => (s === 'ACTIVE' && campaign.status === 'PAUSED' ? 'Resume' : ACTIONS[s].label);
  return (
    <>
      <Link className="back" href="/admin/campaigns">All campaigns</Link>
      <div className="title-row">
        <div><h1>{campaign.name}</h1><p>Code {campaign.code}, from {showDate(campaign.startsAt)} to {showDate(campaign.endsAt)}</p><CampaignBadge status={campaign.status} /></div>
        <div className="dialog-actions">
          <Link className="button quiet" href={`/admin/campaigns/${id}/qr`}><Icon name="print" />QR codes</Link>
          {manage && <Link className="button quiet" href={`/admin/campaigns/${id}/copy`}><Icon name="copy" />Copy to dealers</Link>}
          {permissions.includes('inventory.view') && <Link className="button quiet" href={`/admin/stock?campaignId=${id}`}><Icon name="stock" />Stock</Link>}
          {permissions.includes('reports.view') && <Link className="button quiet" href={`/admin/reports/performance?campaignId=${id}`}><Icon name="report" />Report</Link>}
          {(manage ? CAMPAIGN_NEXT[campaign.status] : mayPause ? CAMPAIGN_NEXT[campaign.status].filter(s => s === 'PAUSED' || (s === 'ACTIVE' && campaign.status === 'PAUSED')) : []).map((s, i) => <button key={s} type="button" className={`button ${i ? 'quiet' : ''}`} onClick={() => setNext(s)}>{label(s)}</button>)}
          {mayDelete && <button type="button" className="link danger" onClick={() => setDeleting(true)}><Icon name="remove" />Delete campaign</button>}
        </div>
      </div>
      <Toast message={notice} onDone={clear} />
      {manage && (campaign.status === 'DRAFT' || campaign.status === 'SCHEDULED') && <Ready campaign={campaign} />}
      {manage && <CampaignForm campaign={campaign} disabled={!editable} onSaved={saved('Details saved.')} />}
      {editable && <DealersPanel key={campaign.dealers.map(d => d.id + d.status).join()} campaign={campaign} onSaved={saved('Dealer saved.')} onReload={reload} />}
      <WheelEditor campaign={campaign} editable={editable} onSaved={() => { void api<CampaignDetail>(`/admin/campaigns/${id}`).then(saved('Gifts saved.'), e => setError(messageOf(e))); }} />
      {permissions.includes('central.view') && <StockPanel campaign={campaign} manage={permissions.includes('central.manage')} onSaved={message => { void api<CampaignDetail>(`/admin/campaigns/${id}`).then(saved(message), e => setError(messageOf(e))); }} />}
      {next && <StatusDialog campaign={campaign} status={next} label={label(next)} onClose={() => setNext(null)} onSaved={c => { setNext(null); saved('Status changed.')(c); }} />}
      {deleting && <DeleteDialog kind="campaigns" id={id} onClose={() => setDeleting(false)} onDeleted={() => router.replace('/admin/campaigns')} />}
    </>
  );
}

/** Dealers where customers could not win anything now. */
const without = (campaign: CampaignDetail) => campaign.dealers.filter(d => d.status === 'ACTIVE' && !d.inStock).map(d => d.name);
const some = (names: string[]) => (names.length > 5 ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more` : names.join(', '));

/** What is left to do before customers can take part. */
function Ready({ campaign }: { campaign: CampaignDetail }) {
  const dealers = campaign.dealers.filter(d => d.status === 'ACTIVE');
  const bare = dealers.filter(d => !d.giftCount).map(d => d.name), empty = without(campaign);
  const steps = [
    { done: !!campaign.termsAndConditions?.trim(), label: 'Terms and conditions', missing: 'Write them under Details.', to: '#details' },
    { done: dealers.length > 0, label: 'Dealer', missing: 'Choose who takes part.', to: '#dealers' },
    { done: dealers.length > 0 && !bare.length, label: 'Gifts on the wheel', missing: bare.length ? `None yet for ${some(bare)}.` : 'Choose a dealer first.', to: '#wheel' },
    { done: dealers.length > 0 && !empty.length, label: 'Gift stock', missing: `${empty.length ? `None yet at ${some(empty)}. ` : ''}Give gifts from in-house stock.`, to: '#stock' },
  ];
  const left = steps.filter(s => !s.done).length;
  return (
    <section className="panel" aria-labelledby="ready">
      <h2 id="ready">{left ? `Before customers can take part: ${left} of ${steps.length} left` : 'Everything is ready'}</h2>
      <ol className="ready">{steps.map(s => <li key={s.label} className={s.done ? 'done' : ''}><Icon name={s.done ? 'done' : 'alert'} /><span>{s.to && !s.done ? <Link href={s.to}>{s.label}</Link> : <b>{s.label}</b>}{s.done ? <span className="hidden"> (done)</span> : <small>{s.missing}</small>}</span></li>)}</ol>
    </section>
  );
}

function StatusDialog({ campaign, status, label, onClose, onSaved }: { campaign: CampaignDetail; status: CampaignStatus; label: string; onClose: () => void; onSaved: (c: CampaignDetail) => void }) {
  const form = useForm();
  const early = status === 'ACTIVE' && Date.parse(campaign.startsAt) > Date.now();
  const empty = status === 'ACTIVE' || status === 'SCHEDULED' ? without(campaign) : [];
  return (
    <Dialog title={`${label}: ${campaign.name}`} form={form} action={label} onClose={onClose}
      onSubmit={() => void form.run(async () => onSaved(await api<CampaignDetail>(`/admin/campaigns/${campaign.id}/status`, { method: 'PUT', body: { status } })))}>
      <p>{ACTIONS[status].explain}</p>
      {early && <p>{campaign.status === 'DRAFT'
        ? `It is planned to start on ${showDate(campaign.startsAt)}, and a draft cannot start before that. Choose Schedule, or schedule it first and then choose Start now.`
        : `It was planned for ${showDate(campaign.startsAt)}. The start changes to this moment.`}</p>}
      {empty.length > 0 && <p className="notice-line bad">No gifts in stock at {some(empty)}. Customers there cannot take part until gifts are given to the campaign.</p>}
    </Dialog>
  );
}

/** One dealer per campaign. Campaigns from before that rule can keep or lose dealers, but not get others. */
function DealersPanel({ campaign, onSaved, onReload }: { campaign: CampaignDetail; onSaved: (c: CampaignDetail) => void; onReload: () => void }) {
  const form = useForm();
  const now = campaign.dealers.filter(d => d.status === 'ACTIVE').map(({ id, code, name }) => ({ id, code, name }));
  const single = now.length < 2;
  const [chosen, setChosen] = useState(now);
  const removed = now.filter(d => !chosen.some(c => c.id === d.id)).map(d => d.name);
  useUnsaved(removed.length > 0 || chosen.length !== now.length);
  return (
    <form className="panel" id="dealers" aria-label={single ? 'Dealer' : 'Dealers'} onSubmit={e => {
      e.preventDefault();
      void form.run(async () => onSaved(await api<CampaignDetail>(`/admin/campaigns/${campaign.id}/dealers`, { method: 'PUT', body: { dealerIds: chosen.map(d => d.id), seenIds: now.map(d => d.id) } })));
    }}>
      <h2>{single ? 'Dealer' : 'Dealers'}</h2>
      {!single && <p>New campaigns have one dealer. This one is from before and can keep its dealers, but gets no others.</p>}
      <DealerPicker legend={single ? 'Who takes part' : `Taking part (${chosen.length})`} single={single} activeOnly chosen={chosen} onChange={setChosen} error={form.errors.dealerIds} />
      {removed.length > 0 && <p className="notice-line">When you save, the QR codes of {some(removed)} stop working for this campaign.</p>}
      <p className="error" role="alert">{form.failure}</p>
      {form.errors.seenIds && <div><button type="button" className="button quiet" onClick={onReload}>Show who takes part now</button></div>}
      <div className="dialog-actions"><button className="button" disabled={form.busy}>{form.busy ? 'Saving…' : single ? 'Save dealer' : 'Save dealers'}</button></div>
    </form>
  );
}
