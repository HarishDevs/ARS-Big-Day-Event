'use client';
import type { OtpSent } from '@bigday/shared-types';
import { otpSendSchema, otpVerifySchema } from '@bigday/validation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Input } from '@/components/form';
import { Icon, Working } from '@/components/icon';
import { PhoneBox } from '@/components/phone-box';
import { api } from '@/lib/api';
import { useCustomerForm, useWords } from '@/lib/language';
import { codePending, keepPending, type Pending } from './pending';
import { StepTitle } from './step-title';

export function Verify({ campaign, dealer, onVerified, onBack }: { campaign: string; dealer: string; onVerified: (mobile: string) => Promise<void>; onBack: () => void }) {
  const form = useCustomerForm();
  const { t } = useWords();
  const [mobile, setMobile] = useState('');
  const [sent, setSent] = useState<Pending | null>(() => codePending(campaign, dealer));
  const [wait, setWait] = useState(0);
  // The code works once. If the connection drops right after it, Continue must not send it again.
  const verified = useRef('');
  useEffect(() => {
    if (!sent) return;
    const count = () => setWait(Math.max(0, Math.ceil((sent.resendAt - Date.now()) / 1000)));
    count();
    const timer = setInterval(count, 1000);
    return () => clearInterval(timer);
  }, [sent]);

  const send = (number: string) => form.run(async () => {
    const reply = await api<OtpSent>('/auth/otp/send', { method: 'POST', body: { campaignCode: campaign, dealerCode: dealer, mobile: number } });
    const next = { verificationId: reply.verificationId, last4: number.slice(-4), resendAt: Date.now() + reply.resendInSeconds * 1000, expiresAt: Date.now() + reply.expiresInSeconds * 1000 };
    keepPending(campaign, dealer, next);
    setMobile(number);
    setSent(next);
  });
  function change() { keepPending(campaign, dealer, null); setSent(null); }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (!sent) {
      const input = form.check(otpSendSchema.pick({ mobile: true }), { mobile: data.get('mobile') });
      if (input) void send(input.mobile);
      return;
    }
    if (verified.current === sent.verificationId) { void form.run(() => onVerified(mobile)); return; }
    const body = form.check(otpVerifySchema, { verificationId: sent.verificationId, code: data.get('code') });
    if (body) void form.run(async () => {
      await api('/auth/otp/verify', { method: 'POST', body });
      verified.current = body.verificationId;
      keepPending(campaign, dealer, null);
      await onVerified(mobile || `Ending in ${sent.last4}`);
    });
  }
  return (
    <form key={sent?.verificationId ?? 'mobile'} className="card stack" onSubmit={submit} noValidate>
      <StepTitle icon={sent ? 'shield' : 'phone'}>{sent ? t('Enter your code') : t('Your mobile number')}</StepTitle>
      {sent
        ? <Input form={form} name="code" id="code" label={t('6-digit code')} hint={t('Sent by SMS to the number ending {last4}.', { last4: sent.last4 })} inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
        : <div className="field">
            <label htmlFor="mobile">{t('Mobile number')}</label>
            <small id="mobile-hint">{t('We send you a code by SMS to check it.')}</small>
            <PhoneBox id="mobile" name="mobile" defaultValue={mobile.slice(-10)} placeholder={t('Enter your mobile number')} aria-invalid={!!form.errors.mobile} aria-describedby="mobile-hint mobile-error" />
            <span id="mobile-error" className="error">{form.errors.mobile}</span>
          </div>}
      <p className={`error ${form.failure && form.failure === form.errors.code ? 'heard' : ''}`} role="alert">{form.failure}</p>
      <button className="button big" disabled={form.busy}>{form.busy ? <><Working />{t('Please wait…')}</> : sent ? <>{t('Continue')}<Icon name="next" /></> : <><Icon name="send" />{t('Send code')}</>}</button>
      {sent
        ? <div className="links">
            {mobile && <button type="button" className="link" disabled={form.busy || wait > 0} onClick={() => void send(mobile)}>{wait > 0 ? t('Send a new code in {n} s', { n: wait }) : t('Send a new code')}</button>}
            <button type="button" className="link" disabled={form.busy} onClick={change}><Icon name="edit" />{t('Change number')}</button>
          </div>
        : <button type="button" className="link" onClick={onBack}><Icon name="back" />{t('Back')}</button>}
    </form>
  );
}
