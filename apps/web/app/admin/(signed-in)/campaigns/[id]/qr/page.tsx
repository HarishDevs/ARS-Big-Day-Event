'use client';
import type { CampaignDetail } from '@bigday/shared-types';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { renderSVG } from 'uqr';
import { Icon } from '@/components/icon';
import { api, messageOf } from '@/lib/api';

export default function QrPage() {
  const { id } = useParams<{ id: string }>();
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const stop = new AbortController();
    api<CampaignDetail>(`/admin/campaigns/${id}`, { signal: stop.signal }).then(setCampaign, e => { if (!stop.signal.aborted) setError(messageOf(e)); });
    return () => stop.abort();
  }, [id]);
  if (!campaign) return error ? <p className="error" role="alert">{error}</p> : <p role="status">Loading…</p>;
  const dealers = campaign.dealers.filter(d => d.status === 'ACTIVE');
  return (
    <>
      <Link className="screen-only back" href={`/admin/campaigns/${id}`}>Back to {campaign.name}</Link>
      <div className="title-row screen-only">
        <div><h1>QR codes</h1><p>Each code opens this campaign for one dealer. Print one page per dealer, or download the code for your own design.</p></div>
        {dealers.length > 0 && <button type="button" className="button" onClick={() => print()}><Icon name="print" />Print {dealers.length === 1 ? 'the page' : `all ${dealers.length} pages`}</button>}
      </div>
      {dealers.length === 0 && <p>Add a dealer to this campaign first.</p>}
      <div className="posters">
        {dealers.map(d => {
          const address = `${location.origin}/c/${campaign.code}/${d.code}`.toLowerCase();
          const picture = `data:image/svg+xml,${encodeURIComponent(renderSVG(address, { ecc: 'M', border: 4 }))}`;
          return (
            <article key={d.id} className="poster">
              <div className="poster-top"><img className="logo" src="/brand/ars-green-steel.svg" alt="" /><p className="call">Scan to Spin &amp; Win</p><h2>{campaign.name}</h2><img className="poster-gifts" src="/brand/poster-gifts.webp" alt="" /></div>
              <img className="qr" src={picture} alt={`QR code for ${d.name}`} />
              <p className="poster-dealer"><Icon name="pin" /><b>{d.name}</b></p>
              <p className="address">{address}</p>
              <p className="screen-only"><a className="link" href={address} target="_blank" rel="noopener"><Icon name="open" />Open<span className="hidden"> the page for {d.name}</span></a> <a className="link" href={picture} download={`${campaign.code}-${d.code}.svg`}><Icon name="download" />Download<span className="hidden"> the code for {d.name}</span></a></p>
            </article>
          );
        })}
      </div>
    </>
  );
}
