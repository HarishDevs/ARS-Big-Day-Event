'use client';
import { normalizeMobile } from '@bigday/validation';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { api, messageOf } from '@/lib/api';
import type { ConfirmationResult } from '@/lib/firebase';

export function LoginForm() {
  const router = useRouter();
  const captcha = useRef<HTMLDivElement>(null);
  const [sent, setSent] = useState<{ mobile: string; confirmation: ConfirmationResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const value = String(new FormData(event.currentTarget).get(sent ? 'code' : 'mobile')).trim();
    const mobile = sent ? sent.mobile : normalizeMobile(value);
    if (!mobile) { setError('Enter a valid 10-digit mobile number.'); return; }
    if (sent && !/^\d{6}$/.test(value)) { setError('Enter the 6-digit code.'); return; }
    setBusy(true);
    setError('');
    let firebase: typeof import('@/lib/firebase') | undefined;
    try {
      firebase = await import('@/lib/firebase');
      if (!sent) {
        setSent({ mobile, confirmation: await firebase.sendCode(mobile, captcha.current!) });
      } else {
        const idToken = await firebase.confirmCode(sent.confirmation, value);
        await api('/admin/auth/firebase/verify', { method: 'POST', body: { idToken } });
        router.replace('/admin');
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
          <small id="code-hint">Enter the 6-digit code sent to the number ending {sent.mobile.slice(-4)}.</small>
          <input id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus aria-invalid={!!error} aria-describedby={described} />
        </div>
      ) : (
        <div className="field">
          <label htmlFor="mobile">Mobile number</label>
          <small id="mobile-hint">Use the number registered for your admin account.</small>
          <input id="mobile" name="mobile" type="tel" autoComplete="tel" maxLength={18} aria-invalid={!!error} aria-describedby={described} />
        </div>
      )}
      <p id="login-error" className="error" role="alert">{error}</p>
      <button className="button" type="submit" disabled={busy}>{busy ? 'Please wait…' : sent ? 'Sign in' : 'Send code'}</button>
      {sent && <button className="link" type="button" disabled={busy} onClick={() => { setSent(null); setError(''); }}>Change number or send a new code</button>}
      <div ref={captcha} />
    </form>
  );
}
