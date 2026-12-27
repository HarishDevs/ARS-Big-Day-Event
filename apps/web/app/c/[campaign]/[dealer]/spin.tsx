'use client';
import type { PlayPage, SpinReply, WinResult } from '@bigday/shared-types';
import { useEffect, useRef, useState } from 'react';
import { Icon, Working } from '@/components/icon';
import { WheelPreview } from '@/components/wheel-preview';
import { api, ApiError, messageOf } from '@/lib/api';
import { useWords } from '@/lib/language';
import { chime, setSound, soundOn, tick, wakeSound } from '@/lib/sound';
import { SOLD_OUT } from './landing';
import { StepTitle } from './step-title';

const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** Turns the disc so that this part stops under the pointer. The gift was already decided by the server. */
async function turn(disc: SVGSVGElement, parts: number, winner: number, sound: boolean): Promise<void> {
  const part = 360 / parts;
  const end = 360 * 6 - (winner + 0.5) * part;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    disc.style.transform = `rotate(${end}deg)`;
    return pause(900);
  }
  const spin = disc.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${end}deg)` }], { duration: 5200, easing: 'cubic-bezier(.12,.6,.1,1)', fill: 'forwards' });
  let passed = 0;
  const listen = () => {
    const progress = spin.effect?.getComputedTiming().progress;
    if (spin.playState !== 'running' || progress == null) return;
    const now = Math.floor((progress * end) / part);
    if (now !== passed && sound) tick();
    passed = now;
    requestAnimationFrame(listen);
  };
  requestAnimationFrame(listen);
  // A browser that drops the animation, for example in the background, must not keep the result from the customer.
  await Promise.race([spin.finished.catch(() => {}), pause(7000)]);
  if (sound) chime();
  await pause(900);
}

export function Spin({ page, name, onStock, onWon, onExpired }: { page: PlayPage; name: string; onStock: () => Promise<void>; onWon: (result: WinResult) => void; onExpired: () => void }) {
  const { t, say, nameOf } = useWords();
  const disc = useRef<SVGSVGElement>(null);
  const [wheel, setWheel] = useState(page.wheel);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sound, setSoundState] = useState(true);
  useEffect(() => setSoundState(soundOn()), []);
  useEffect(() => { if (!busy) setWheel(page.wheel); }, [page.wheel, busy]);
  // The page may have been opened a while ago.
  useEffect(() => { onStock().catch(() => {}); }, [onStock]);
  const empty = !wheel.some(g => g.inStock);

  async function spin() {
    if (sound) wakeSound();
    setBusy(true); setError('');
    try {
      const { wheel: drawn, winner, result } = await api<SpinReply>('/play/spin', { method: 'POST' });
      setWheel(drawn);
      if (winner >= 0 && disc.current) await turn(disc.current, drawn.length, winner, sound);
      onWon(result);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'UNAUTHENTICATED') { onExpired(); return; }
      setError(messageOf(e));
      await onStock().catch(() => {});
      setBusy(false);
    }
  }
  return (
    <section className={`ready ${busy ? 'busy' : ''}`}>
      <WheelPreview t={t} gifts={wheel.map(g => ({ ...g, name: nameOf(g) }))} theme={page.branding.theme} disc={disc} />
      <div className="call">
      <StepTitle>{t('Ready, {name}!', { name })}</StepTitle>
      {!empty && <p>{t('You are all set. Spin the wheel to see your gift.')}</p>}
      <p className="error" role="alert">{say(error)}</p>
      {empty && !busy && !error && <p className="closed" role="status"><Icon name="info" /><span>{t(SOLD_OUT)}</span></p>}
      <button type="button" className="button big bright" disabled={busy || empty} onClick={() => void spin()}>{busy ? <><Working />{t('Spinning…')}</> : <><Icon name="spin" />{t('Spin now')}</>}</button>
      {empty && !busy && <button type="button" className="link" onClick={() => { setError(''); void onStock().catch(e => setError(messageOf(e))); }}>{t('Check again')}</button>}
      <button type="button" className="switch" role="switch" aria-checked={sound} onClick={() => { setSound(!sound); setSoundState(!sound); }}><Icon name={sound ? 'sound' : 'mute'} />{t('Sound')}<i aria-hidden="true" /></button>
      </div>
    </section>
  );
}
