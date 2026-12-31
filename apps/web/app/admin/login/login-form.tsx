'use client';
import type { AdminSignInWays, OtpSent } from '@bigday/shared-types';
import { normalizeMobile } from '@bigday/validation';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Icon, Working } from '@/components/icon';
import { PhoneBox } from '@/components/phone-box';
import { api, messageOf } from '@/lib/api';
import type { ConfirmationResult } from '@/lib/firebase';
import { BUILT_IN } from '@/lib/firebase-settings';

type Sent = { mobile: string } & ({ by: 'sms' | 'whatsapp'; verificationId: string } | { by: 'firebase'; confirmation: ConfirmationResult });

/** Where the person was when they had to sign in. Only pages of this admin site: the address could have been made by anybody. */
function target() {
  const next = new URLSearchParams(location.search).get('next') ?? '';
  return /^\/admin(?![^/?])(?!.*(?:\/\/|\\|\.\.))/.test(next) && !next.startsWith('/admin/login') ? next : '/admin';
}
async function loadFirebase(ways: AdminSignInWays) {
  const firebase = await import('@/lib/firebase');
  firebase.connect(ways.firebase ?? BUILT_IN);
  return firebase;
}

export function LoginForm() {
  const router = useRouter();
  const captcha = useRef<HTMLDivElement>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [number, setNumber] = useState('');
  const [ways, setWays] = useState<AdminSignInWays | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    // If the server cannot say, offer SMS: pressing it then shows what is wrong.
    api<AdminSignInWays>('/admin/auth/ways').then(found => {
      const able = !!(found.firebase ?? BUILT_IN).apiKey;
      const next = { ...found, google: found.google && able, phone: found.phone && able };
      setWays(next);
      // Ready before the click, because a browser only allows Google's window straight after one.
      if (next.google || next.phone) loadFirebase(next).catch(() => {});
    }, () => setWays({ sms: true, whatsapp: false, google: false, phone: false, firebase: null }));
  }, []);

  async function withGoogle() {
    if (busy || !ways) return;
    setBusy(true);
    setError('');
    let firebase: Awaited<ReturnType<typeof loadFirebase>> | undefined;
    try {
      firebase = await loadFirebase(ways);
      await api('/admin/auth/firebase/verify', { method: 'POST', body: { idToken: await firebase.google() } });
      router.replace(target());
    } catch (failure) {
      setError(firebase?.firebaseMessage(failure) ?? messageOf(failure));
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !ways) return;
    const value = String(new FormData(event.currentTarget).get(sent ? 'code' : 'mobile')).trim();
    const mobile = sent ? sent.mobile : normalizeMobile(value);
    if (!mobile) { setError('Enter a valid 10-digit mobile number.'); return; }
    if (sent && !/^\d{6}$/.test(value)) { setError('Enter the 6-digit code.'); return; }
    // Which button was pressed. Pressing Enter uses the first one.
    const by = sent?.by ?? ((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ?? (ways.sms ? 'sms' : ways.whatsapp ? 'whatsapp' : 'firebase')) as Sent['by'];
    setNumber(mobile.slice(-10));
    setBusy(true);
    setError('');
    let firebase: Awaited<ReturnType<typeof loadFirebase>> | undefined;
    try {
      if (by === 'firebase') firebase = await loadFirebase(ways);
      if (!sent) {
        setSent(by === 'firebase'
          ? { mobile, by: 'firebase', confirmation: await firebase!.sendCode(mobile, captcha.current!) }
          : { mobile, by, verificationId: (await api<OtpSent>('/admin/auth/otp/send', { method: 'POST', body: { mobile, by } })).verificationId });
      } else {
        if (sent.by === 'firebase') await api('/admin/auth/firebase/verify', { method: 'POST', body: { idToken: await firebase!.confirmCode(sent.confirmation, value) } });
        else await api('/admin/auth/otp/verify', { method: 'POST', body: { verificationId: sent.verificationId, code: value } });
        router.replace(target());
        return;
      }
    } catch (failure) {
      setError(firebase?.firebaseMessage(failure) ?? messageOf(failure));
    }
    setBusy(false);
  }

  const described = `${sent ? 'code' : 'mobile'}-hint${error ? ' login-error' : ''}`;
  return (
    <form key={sent ? 'code' : 'mobile'} className="stack" onSubmit={submit} noValidate>
      {sent ? (
        <div className="field">
          <label htmlFor="code">Verification code</label>
          <small id="code-hint">{sent.by === 'firebase' ? 'A code was sent by SMS.' : `If this number has admin access, a code was sent to it ${sent.by === 'sms' ? 'by SMS' : 'on WhatsApp'}.`} The number ends in {sent.mobile.slice(-4)}.</small>
          <input id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus aria-invalid={!!error} aria-describedby={described} />
        </div>
      ) : (
        <div className="field">
          <label htmlFor="mobile">Mobile number</label>
          <small id="mobile-hint">Use the number registered for your admin account.</small>
          <PhoneBox id="mobile" name="mobile" defaultValue={number} aria-invalid={!!error} aria-describedby={described} />
        </div>
      )}
      <p id="login-error" className="error" role="alert">{error}</p>
      {sent ? (
        <>
          <button className="button" type="submit" disabled={busy}>{busy ? <><Working />Please wait…</> : 'Sign in'}</button>
          <button className="link" type="button" disabled={busy} onClick={() => { setSent(null); setError(''); }}><Icon name="back" />Change number or send a new code</button>
        </>
      ) : (
        <>
          {ways?.sms !== false && <button className="button" type="submit" value="sms" disabled={busy || !ways}>{busy ? <><Working />Please wait…</> : <><Icon name="send" />Send code by SMS</>}</button>}
          {ways?.whatsapp && <button className={`button${ways.sms ? ' quiet' : ''}`} type="submit" value="whatsapp" disabled={busy}><Icon name="chat" />Send code on WhatsApp</button>}
          {ways?.phone && <button className="link" type="submit" value="firebase" disabled={busy}>Send code with Firebase</button>}
          {ways?.google && <>
            {(ways.sms || ways.whatsapp || ways.phone) && <p className="or">or</p>}
            <button className="button quiet" type="button" disabled={busy} onClick={withGoogle}>Sign in with Google</button>
          </>}
        </>
      )}
      <div ref={captcha} />
    </form>
  );
}
