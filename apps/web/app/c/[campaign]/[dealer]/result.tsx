'use client';
import type { WinResult } from '@bigday/shared-types';
import { useRef, useState, type CSSProperties } from 'react';
import { Icon } from '@/components/icon';
import { imageUrl } from '@/lib/api';
import { useWords } from '@/lib/language';
import { Crown, Laurel, Rays, Ribbon } from './honours';
import { StepTitle } from './step-title';

const COLOURS = ['#f6bd4b', '#ffd98a', '#4db2ff', '#e59a22', '#d9ecff'];

/** Shows only what the server recorded: the gift, its reference and whether it can still be collected. */
export function Result({ result, name, justNow, onFinish }: { result: WinResult; name: string; justNow: boolean; onFinish: () => Promise<void> }) {
  const { t, date, nameOf } = useWords();
  const [busy, setBusy] = useState(false);
  const lost = result.status === 'CANCELLED' || result.status === 'EXPIRED';
  return (
    <section className={`result ${justNow ? 'now' : ''} ${lost ? 'lost' : ''}`}>
      {justNow && !lost && <Confetti />}
      <div className="cheer">
        {!lost && <><Crown /><Laurel /></>}
        <StepTitle wordy={name.split(' ').some(w => w.length > 11)}>{t(lost ? 'Your gift, {name}' : 'Congratulations, {name}!', { name })}</StepTitle>
        {!lost && <Laurel right />}
      </div>
      <div className="prize">
        {!lost && <Rays />}
        <Ribbon>{t('You won')}</Ribbon>
        <img className="won" src={result.image ? imageUrl(result.image) : '/brand/gift.webp'} alt="" width="300" height="300" />
        <img className="podium" src="/brand/podium.webp" alt="" width="1086" height="327" />
        <p className="gift">{nameOf({ name: result.gift, names: result.names })}</p>
      </div>
      <div className="tag">
        <span><Icon name="ticket" />{t('Your reference')}</span>
        <div><b className="reference">{result.reference}</b><CopyButton text={result.reference} /></div>
        <span><Icon name="calendar" />{result.dealer}, {date(result.wonAt)}</span>
      </div>
      {result.status === 'RESERVED' && <div className="collect">
        <p><Icon name="pin" /><b>{result.collectBy
          ? t('Show this reference to the staff at {dealer} to collect your gift by {date}.', { dealer: result.dealer, date: date(result.collectBy) })
          : t('Show this reference to the staff at {dealer} to collect your gift.', { dealer: result.dealer })}</b></p>
        <p>{t('Take a screenshot or write the reference down before you finish. This page cannot be opened again.')}</p>
      </div>}
      {result.status === 'ISSUED' && <p className="collect"><b>{t('This gift has been collected.')}</b></p>}
      {result.status === 'CANCELLED' && <p className="collect"><b>{t('This gift was cancelled. Please ask the staff at the dealer.')}</b></p>}
      {result.status === 'EXPIRED' && <p className="collect"><b>{t('The time to collect this gift has passed.')}</b></p>}
      <button type="button" className="button big" disabled={busy} onClick={() => { setBusy(true); void onFinish(); }}><Icon name="done" />{t('Finish')}</button>
    </section>
  );
}

function CopyButton({ text }: { text: string }) {
  const { t } = useWords();
  const [state, setState] = useState<'' | 'Copied' | 'Could not copy. Please write it down.'>('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  async function copy() {
    clearTimeout(timer.current);
    try { await navigator.clipboard.writeText(text); setState('Copied'); }
    catch { setState('Could not copy. Please write it down.'); }
    timer.current = setTimeout(() => setState(''), 4000);
  }
  return <><button type="button" className="copy" aria-label={t('Copy the reference')} onClick={() => void copy()}><Icon name={state === 'Copied' ? 'check' : 'copy'} /></button><small role="status">{state && t(state)}</small></>;
}

/** Falls once, and only for people who have not asked for less motion. */
function Confetti() {
  const [pieces] = useState(() => Array.from({ length: 44 }, (_, i) => ({ left: `${Math.random() * 100}%`, background: COLOURS[i % COLOURS.length], '--wait': `${Math.random() * 1.2}s`, '--turn': `${Math.random() * 900 - 450}deg`, '--drift': `${Math.random() * 120 - 60}px` }) as CSSProperties));
  return <div className="confetti" aria-hidden="true">{pieces.map((style, i) => <i key={i} style={style} />)}</div>;
}
