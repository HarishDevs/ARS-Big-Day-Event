'use client';
import { CAMPAIGN_NEXT, type CampaignDetail, type CampaignStatus } from '@bigday/shared-types';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { DealerPicker } from '@/components/dealer-picker';
import { DeleteDialog, useMayDelete, type Doomed } from '@/components/delete-dialog';
import { Dialog, Toast, useForm } from '@/components/form';
import { Icon } from '@/components/icon';
import { api, messageOf } from '@/lib/api';
import { showDate } from '@/lib/dates';
import { useAdmin } from '../../layout';
import { CampaignForm } from '../campaign-form';
import { CampaignBadge } from '../status';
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
  const manage = useAdmin().permissions.includes('campaigns.manage');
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
          {manage && CAMPAIGN_NEXT[campaign.status].map((s, i) => <button key={s} type="button" className={`button ${i ? 'quiet' : ''}`} onClick={() => setNext(s)}>{label(s)}</button>)}
          {mayDelete && <button type="button" className="link danger" onClick={() => setDeleting(true)}><Icon name="remove" />Delete campaign</button>}
        </div>
      </div>
      <Toast message={notice} onDone={clear} />
      {manage && <CampaignForm campaign={campaign} disabled={!editable} onSaved={saved('Details saved.')} />}
      {editable && <DealersPanel key={campaign.dealers.map(d => d.id + d.status).join()} campaign={campaign} onSaved={saved('Dealers saved.')} />}
      <WheelEditor campaign={campaign} editable={editable} onSaved={() => { void api<CampaignDetail>(`/admin/campaigns/${id}`).then(saved('Gifts saved.'), e => setError(messageOf(e))); }} />
      {next && <StatusDialog campaign={campaign} status={next} label={label(next)} onClose={() => setNext(null)} onSaved={c => { setNext(null); saved('Status changed.')(c); }} />}
      {deleting && <DeleteDialog kind="campaigns" id={id} onClose={() => setDeleting(false)} onDeleted={() => router.replace('/admin/campaigns')} />}
    </>
  );
}

function StatusDialog({ campaign, status, label, onClose, onSaved }: { campaign: CampaignDetail; status: CampaignStatus; label: string; onClose: () => void; onSaved: (c: CampaignDetail) => void }) {
  const form = useForm();
  return (
    <Dialog title={`${label}: ${campaign.name}`} form={form} action={label} onClose={onClose}
      onSubmit={() => void form.run(async () => onSaved(await api<CampaignDetail>(`/admin/campaigns/${campaign.id}/status`, { method: 'PUT', body: { status } })))}>
      <p>{ACTIONS[status].explain}</p>
    </Dialog>
  );
}

function DealersPanel({ campaign, onSaved }: { campaign: CampaignDetail; onSaved: (c: CampaignDetail) => void }) {
  const form = useForm();
  const [chosen, setChosen] = useState(campaign.dealers.filter(d => d.status === 'ACTIVE').map(({ id, code, name }) => ({ id, code, name })));
  return (
    <form className="panel" aria-label="Dealers" onSubmit={e => {
      e.preventDefault();
      void form.run(async () => onSaved(await api<CampaignDetail>(`/admin/campaigns/${campaign.id}/dealers`, { method: 'PUT', body: { dealerIds: chosen.map(d => d.id) } })));
    }}>
      <h2>Dealers</h2>
      <DealerPicker legend={`Taking part (${chosen.length})`} activeOnly chosen={chosen} onChange={setChosen} />
      <p className="error" role="alert">{form.failure}</p>
      <div className="dialog-actions"><button className="button" disabled={form.busy}>{form.busy ? 'Saving…' : 'Save dealers'}</button></div>
    </form>
  );
}
