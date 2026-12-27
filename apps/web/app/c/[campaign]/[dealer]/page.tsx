'use client';
import type { PlayPage, PlayState, WinResult } from '@bigday/shared-types';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { Icon, Working } from '@/components/icon';
import { BUTTON_RADIUS, readableOn } from '@/components/wheel-preview';
import { api, ApiError, imageUrl, messageOf } from '@/lib/api';
import { LanguagePicker, useWords } from '@/lib/language';
import { Journey } from './journey';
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
  const { t, say, typed } = useWords();
  const [page, setPage] = useState<PlayPage | null>(null);
  const [error, setError] = useState('');
  const [step, setStep] = useState<Step>('START');
  const [me, setMe] = useState<PlayState | null>(null);
  // As typed, to show it back. It is not kept anywhere, so a reload forgets it.
  const [mobile, setMobile] = useState('');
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
    <main className="scene stage play">
      <span className="plate"><img src="/brand/ars-green-steel.svg" alt="ARS Green Steel" width="96" height="50" /></span>
      <span className="gap" />
      {error
        ? <div className="card"><div className="card-title"><Icon name="alert" /><h1>{t('This page did not open')}</h1></div><p role="alert">{say(error)}</p><button className="button big" type="button" onClick={() => location.reload()}><Icon name="spin" />{t('Try again')}</button></div>
        : <p className="opening" role="status"><Working />{t('Loading…')}</p>}
      <span className="gap" />
    </main>
  );

  const { theme, companyLogo, campaignLogo } = page.branding;
  const onBlue = readableOn(theme.primary);
  // Away from the text colour, so that text on it stays readable.
  const deep = `color-mix(in srgb, ${theme.primary} 72%, ${onBlue === '#ffffff' ? '#000' : '#fff'})`;
  const number = NUMBER[step];
  const name = typed(page.campaign.translations, 'name', page.campaign.name);
  const look = { '--blue': theme.primary, '--on-blue': onBlue, '--deep': deep, '--panel': theme.background, '--on-panel': readableOn(theme.background), '--button-radius': BUTTON_RADIUS[theme.buttons], '--result': theme.result, '--on-result': readableOn(theme.result) } as CSSProperties;
  /** The number has to be verified again, for example after 30 minutes. */
  const expired = () => { setMe(null); setStep('VERIFY'); };
  async function finish() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    // Clears everything about this customer, for the next person on a shared device.
    location.reload();
  }
  return (
    <main className={`scene play ${step.toLowerCase()}`} style={look}>
      <header>
        <span className="plate"><img src={companyLogo ? imageUrl(companyLogo) : '/brand/ars-green-steel.svg'} alt="ARS Green Steel" /></span>
        {step !== 'START' && <p className="where"><b>{name}</b><span>{t('At {dealer}', { dealer: page.dealer.name })}</span></p>}
        {campaignLogo ? <img className="badge-logo" src={imageUrl(campaignLogo)} alt={name} /> : <p className="mark"><Icon name="gift" />{t('Dealer Campaign')}</p>}
      </header>
      {number && <Journey at={number} />}
      {step === 'START' && <Intro page={page} onStart={() => setStep('VERIFY')} />}
      {step === 'START' && <Landing page={page} />}
      {step === 'VERIFY' && <Verify campaign={campaign} dealer={dealer} onVerified={async typed => { const state = await api<PlayState>('/play/me'); setMobile(typed); follow(state); }} onBack={() => setStep('START')} />}
      {step === 'REGISTER' && <Register page={page} mobile={mobile} onDone={follow} onExpired={expired} />}
      {step === 'SPIN' && <Spin page={page} name={me?.name ?? ''} onStock={load} onExpired={expired} onWon={result => { setWon({ result, justNow: true }); setStep('DONE'); }} />}
      {step === 'DONE' && won && <Result {...won} name={me?.name ?? ''} onFinish={finish} />}
      {step !== 'START' && <LanguagePicker />}
    </main>
  );
}
