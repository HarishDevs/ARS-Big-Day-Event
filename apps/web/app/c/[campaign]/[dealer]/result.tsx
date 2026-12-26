'use client';
import type { WinResult } from '@bigday/shared-types';
import { useState, type CSSProperties } from 'react';
import { imageUrl } from '@/lib/api';
import { showDate } from '@/lib/dates';
import { StepTitle } from './step-title';

const COLOURS = ['#d8182d', '#005abb', '#ffcd57', '#14633a', '#ff7a1a'];

export function Result({ result, name, justNow, onFinish }: { result: WinResult; name: string; justNow: boolean; onFinish: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <section className="sheet">
      {justNow && <Confetti />}
      <StepTitle>Congratulations, {name}!</StepTitle>
      <div className="prize">
        <p>You won</p>
        <img src={result.image ? imageUrl(result.image) : '/brand/gift.webp'} alt="" />
        <p className="gift">{result.gift}</p>
      </div>
      <div className="tag"><span>Your reference</span><b className="reference">{result.reference}</b><small>{result.dealer}, {showDate(result.wonAt)}</small></div>
      {result.status === 'RESERVED' && <>
        <p><b>Show this reference to the staff at {result.dealer} to collect your gift{result.collectBy ? ` by ${showDate(result.collectBy)}` : ''}.</b></p>
        <p>Take a screenshot or write the reference down before you finish. This page cannot be opened again.</p>
      </>}
      {result.status === 'ISSUED' && <p><b>This gift has been collected.</b></p>}
      {result.status === 'CANCELLED' && <p><b>This gift was cancelled. Please ask the staff at the dealer.</b></p>}
      {result.status === 'EXPIRED' && <p><b>The time to collect this gift has passed.</b></p>}
      <button type="button" className="button big" disabled={busy} onClick={() => { setBusy(true); void onFinish(); }}>Finish</button>
    </section>
  );
}

/** Falls once, and only for people who have not asked for less motion. */
function Confetti() {
  const [pieces] = useState(() => Array.from({ length: 40 }, (_, i) => ({ left: `${Math.random() * 100}%`, background: COLOURS[i % COLOURS.length], '--wait': `${Math.random() * 0.8}s`, '--turn': `${Math.random() * 900 - 450}deg` }) as CSSProperties));
  return <div className="confetti" aria-hidden="true">{pieces.map((style, i) => <i key={i} style={style} />)}</div>;
}
