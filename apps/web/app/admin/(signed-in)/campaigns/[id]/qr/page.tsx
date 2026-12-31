'use client';
import { LANGUAGES, type CampaignDetail, type Language } from '@bigday/shared-types';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { renderSVG } from 'uqr';
import { Icon } from '@/components/icon';
import { api, messageOf } from '@/lib/api';
import { chosen, translate } from '@/lib/translate';

export default function QrPage() {
  const { id } = useParams<{ id: string }>();
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [error, setError] = useState('');
  const [only, setOnly] = useState('');
  const [copied, setCopied] = useState('');
  const [language, setLanguage] = useState<Language>('en');
  useEffect(() => {
    const stop = new AbortController();
    api<CampaignDetail>(`/admin/campaigns/${id}`, { signal: stop.signal }).then(setCampaign, e => { if (!stop.signal.aborted) setError(messageOf(e)); });
    return () => stop.abort();
  }, [id]);
  useEffect(() => {
    const done = () => setOnly('');
    window.addEventListener('afterprint', done);
    return () => window.removeEventListener('afterprint', done);
  }, []);
  async function copy(address: string, id: string) {
    try { await navigator.clipboard.writeText(address); setCopied(id); } catch { setCopied(''); prompt('Copy this link:', address); }
  }
  if (!campaign) return error ? <p className="error" role="alert">{error}</p> : <p role="status">Loading…</p>;
  const dealers = campaign.dealers.filter(d => d.status === 'ACTIVE');
  return (
    <>
      <Link className="screen-only back" href={`/admin/campaigns/${id}`}>Back to {campaign.name}</Link>
      <div className="title-row screen-only">
        <div><h1>QR codes</h1><p>Each code opens this campaign directly. Customers can also type the campaign code on the main page. Print one page per dealer, or download the code for your own design.</p></div>
        {dealers.length > 0 && <button type="button" className="button" onClick={() => print()}><Icon name="print" />Print {dealers.length === 1 ? 'the page' : `all ${dealers.length} pages`}</button>}
      </div>
      {dealers.length > 0 && <label className="field narrow screen-only">Language of the posters<small>The code opens the page in this language. Customers can still choose another one.</small>
        <select value={language} onChange={e => setLanguage(e.target.value as Language)}>{Object.entries(LANGUAGES).map(([l, { name, own }]) => <option key={l} value={l}>{l === 'en' ? name : `${name} (${own})`}</option>)}</select>
      </label>}
      {dealers.length === 0 && <p>Add a dealer to this campaign first.</p>}
      <div className="posters">
        {dealers.map(d => {
          const address = `${location.origin}/c/${campaign.code}/${d.code}`.toLowerCase();
          // English is not fixed, so that a phone set to another language still opens in that one.
          const target = language === 'en' ? address : `${address}?lang=${language}`;
          const picture = `data:image/svg+xml,${encodeURIComponent(renderSVG(target, { ecc: 'M', border: 4 }))}`;
          return (
            <article key={d.id} className={`poster ${only && only !== d.id ? 'screen-only' : ''}`} lang={language}>
              <div className="poster-top"><img className="logo" src="/brand/ars-green-steel.svg" alt="" /><p className="call">{translate(language, 'Scan to Spin & Win')}</p><h2>{chosen(language, campaign.translations, 'name', campaign.name)}</h2><img className="poster-gifts" src="/brand/poster-gifts.webp" alt="" /></div>
              <img className="qr" src={picture} alt={`QR code for ${d.name}`} />
              <p className="poster-dealer"><Icon name="pin" /><b>{d.name}</b></p>
              <p className="address">{translate(language, 'Or enter this code at {address}', { address: location.host })}<b>{campaign.code}</b></p>
              <p className="screen-only"><button type="button" className="link" onClick={() => { flushSync(() => setOnly(d.id)); print(); }}><Icon name="print" />Print<span className="hidden"> the page for {d.name}</span></button> <button type="button" className="link" onClick={() => void copy(target, d.id)}><Icon name={copied === d.id ? 'check' : 'copy'} />Copy link<span className="hidden"> for {d.name}</span></button><small role="status">{copied === d.id && 'Copied'}</small> <a className="link" href={target} target="_blank" rel="noopener"><Icon name="open" />Open<span className="hidden"> the page for {d.name}</span></a> <a className="link" href={picture} download={`${campaign.code}-${d.code}${language === 'en' ? '' : `-${language}`}.svg`}><Icon name="download" />Download<span className="hidden"> the code for {d.name}</span></a></p>
            </article>
          );
        })}
      </div>
    </>
  );
}
