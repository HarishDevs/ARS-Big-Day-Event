'use client';
import type { PlayPage, PlayState, WinResult } from '@bigday/shared-types';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { BUTTON_RADIUS, readableOn } from '@/components/wheel-preview';
import { api, ApiError, imageUrl, messageOf } from '@/lib/api';
import { Intro, Landing } from './landing';
import { codePending } from './pending';
import { Register } from './register';
import { Result } from './result';
import { Spin } from './spin';
import { Verify } from './verify';

type Step = 'START' | 'VERIFY' | PlayState['step'];
/** The steps that the customer counts. */
const NUMBER: Partial<Record<Step, number>> = { VERIFY: 1, REGISTER: 2, SPIN: 3 };

export default function CustomerPage() {
  const { campaign, dealer } = useParams<{ campaign: string; dealer: string }>();
  const [page, setPage] = useState<PlayPage | null>(null);
  const [error, setError] = useState('');
  const [step, setStep] = useState<Step>('START');
  const [me, setMe] = useState<PlayState | null>(null);
  const [won, setWon] = useState<{ result: WinResult; justNow: boolean } | null>(null);

  const load = useCallback(async () => setPage(await api<PlayPage>(`/play/campaigns/${campaign}/${dealer}`)), [campaign, dealer]);
  const follow = useCallback((state: PlayState) => {
    setMe(state);
    if (state.result) setWon({ result: state.result, justNow: false });
    setStep(state.step);
  }, []);

  useEffect(() => {
    let gone = false;
    (async () => {
      try {
        const [, state] = await Promise.all([load(), api<PlayState>('/play/me').catch(e => { if (e instanceof ApiError && e.code !== 'OFFLINE') return null; throw e; })]);
        // The verified number may belong to another campaign or dealer.
        if (!gone && state && state.campaignCode === campaign.toUpperCase() && state.dealerCode === dealer.toUpperCase()) follow(state);
        else if (!gone && codePending(campaign, dealer)) setStep('VERIFY');
      } catch (e) { if (!gone) setError(messageOf(e)); }
    })();
    return () => { gone = true; };
  }, [campaign, dealer, load, follow]);

  if (!page) return (
    <main className="loading">
      <img src="/brand/ars-green-steel.png" alt="ARS Green Steel" width={180} />
      {error ? <><p role="alert">{error}</p><button className="button" type="button" onClick={() => location.reload()}>Try again</button></> : <p role="status">Loading…</p>}
    </main>
  );

  const { theme, companyLogo, campaignLogo } = page.branding;
  const onBlue = readableOn(theme.primary);
  // Away from the text colour, so that text on it stays readable.
  const deep = `color-mix(in srgb, ${theme.primary} 78%, ${onBlue === '#ffffff' ? '#000' : '#fff'})`;
  const number = NUMBER[step];
  const look = { '--blue': theme.primary, '--on-blue': onBlue, '--deep': deep, '--page': theme.background, '--on-page': readableOn(theme.background), '--button-radius': BUTTON_RADIUS[theme.buttons], '--result': theme.result, '--on-result': readableOn(theme.result) } as CSSProperties;
  /** The number has to be verified again, for example after 30 minutes. */
  const expired = () => { setMe(null); setStep('VERIFY'); };
  async function finish() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    // Clears everything about this customer, for the next person on a shared device.
    location.reload();
  }
  return (
    <main className={`play ${step.toLowerCase()}`} style={look}>
      <div className="hero">
      <header>
        <img src={companyLogo ? imageUrl(companyLogo) : '/brand/ars-green-steel.png'} alt="ARS Green Steel" />
        {campaignLogo && <img src={imageUrl(campaignLogo)} alt={page.campaign.name} />}
      </header>
      {step === 'START' ? <Intro page={page} onStart={() => setStep('VERIFY')} /> : <p className="where"><b>{page.campaign.name}</b>{page.dealer.name}</p>}
      {number && <div className="progress">{[1, 2, 3].map(n => <i key={n} className={n <= number ? 'done' : undefined} />)}<span>Step {number} of 3</span></div>}
      </div>
      {step === 'START' && <Landing page={page} />}
      {step === 'VERIFY' && <Verify campaign={campaign} dealer={dealer} onVerified={async () => follow(await api<PlayState>('/play/me'))} onBack={() => setStep('START')} />}
      {step === 'REGISTER' && <Register page={page} onDone={follow} onExpired={expired} />}
      {step === 'SPIN' && <Spin page={page} name={me?.name ?? ''} onStock={load} onExpired={expired} onWon={result => { setWon({ result, justNow: true }); setStep('DONE'); }} />}
      {step === 'DONE' && won && <Result {...won} name={me?.name ?? ''} onFinish={finish} />}
    </main>
  );
}
