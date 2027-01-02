'use client';
import { LANGUAGES, OTHER_LANGUAGES, SECRET_SETTINGS, SETTING_LIMITS, SETTING_SECTIONS, STANDARD_TEXTS, type SecretSetting, type SettingName, type SettingSection, type SettingsView } from '@bigday/shared-types';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Input, Toast, useForm, useUnsaved } from '@/components/form';
import { api, messageOf } from '@/lib/api';
import { BUILT_IN } from '@/lib/firebase-settings';

/** per: how many of the stored unit make one of the shown unit, such as 60 seconds in a minute. */
interface Field { label: string; hint?: string; per?: number; long?: boolean; on?: string }
const standard = (text: string) => `Standard text: ${text}`;
const FIELDS: Record<Exclude<SettingName, 'SMS_PROVIDER'>, Field> = {
  ADMIN_SMS: { label: 'Code by SMS' }, ADMIN_WHATSAPP: { label: 'Code on WhatsApp' }, ADMIN_GOOGLE: { label: 'Google' }, ADMIN_FIREBASE_PHONE: { label: 'Code by SMS through Firebase' },
  OTP_EXPIRY_SECONDS: { label: 'A code works for (minutes)', per: 60 },
  OTP_RESEND_SECONDS: { label: 'Wait before a new code (seconds)' },
  OTP_MAX_ATTEMPTS: { label: 'Wrong tries for one code' },
  OTP_HOURLY_PER_MOBILE: { label: 'Codes per number in an hour' },
  OTP_HOURLY_PER_IP: { label: 'Customer codes per internet connection in an hour', hint: 'Keep this high. Everyone at a dealer may share one connection.' },
  ADMIN_SIGN_INS_PER_15_MINUTES: { label: 'Admin sign-in tries per connection in 15 minutes' },
  ADMIN_SESSION_HOURS: { label: 'Admins stay signed in for (hours)', hint: 'Applies from the next sign-in.' },
  ADMIN_IDLE_MINUTES: { label: 'Admins are signed out when idle for (minutes)' },
  CUSTOMER_SESSION_MINUTES: { label: 'Customers have this long after their code (minutes)' },
  SMS_RELAY_URL: { label: 'Address of the relay', hint: 'The full address of bigday-sms.php on your cPanel.', on: 'relay' },
  SMS_RELAY_KEY: { label: 'Relay key', hint: 'The same key as in the settings file on cPanel.', on: 'relay' },
  KEEP_CODES_DAYS: { label: 'Delete used codes and ended customer sessions after (days)', hint: 'They hold mobile numbers. Customers, entries and gifts stay.' },
  SMARTPING_USERNAME: { label: 'SmartPing user name', on: 'smartping' }, SMARTPING_PASSWORD: { label: 'SmartPing password', on: 'smartping' },
  SMARTPING_SENDER_ID: { label: 'Sender ID', on: 'smartping' }, SMARTPING_TEMPLATE_ID: { label: 'DLT template ID', on: 'smartping' },
  SMARTPING_ENTITY_ID: { label: 'DLT entity ID (optional)', on: 'smartping' },
  SMARTPING_TEXT: { label: 'Message', hint: 'Exactly the text approved for the template, with {code} where the code goes.', long: true, on: 'smartping' },
  CEOITBOX_API_KEY: { label: 'CEOITBox API key' }, CEOITBOX_PHONE_ID: { label: 'Phone ID (optional)' }, CEOITBOX_TEMPLATE: { label: 'Template name' }, CEOITBOX_LANGUAGE: { label: 'Template language' },
  GIFT_MESSAGE: { label: 'Send a WhatsApp message when a gift is given' },
  GIFT_MESSAGE_TEMPLATE: { label: 'Template name', hint: 'The approved template. It gets four values: name, campaign, gift, and the campaign again.' }, GIFT_MESSAGE_LANGUAGE: { label: 'Template language', hint: 'Such as en or en_US, as it was approved.' },
  COMMUNITY_LINK: { label: 'WhatsApp group or community', hint: 'Only if the template has a button for it. The invitation link, which starts with https://chat.whatsapp.com/' }, WEBSITE_LINK: { label: 'ARS website', hint: 'The full address, with https://' },
  FIREBASE_PROJECT_ID: { label: 'Project ID' }, FIREBASE_WEB_API_KEY: { label: 'Web API key' }, FIREBASE_AUTH_DOMAIN: { label: 'Auth domain', hint: 'Ends in .firebaseapp.com.' },
  SALESFORCE_LOGIN_URL: { label: 'My Domain address', hint: 'Such as https://yourcompany.my.salesforce.com' }, SALESFORCE_CLIENT_ID: { label: 'Client ID' }, SALESFORCE_CLIENT_SECRET: { label: 'Client secret' },
  SALESFORCE_API_VERSION: { label: 'API version' }, LEAD_WAIT_MINUTES: { label: 'Send a customer who has not spun after (minutes)', hint: 'After a spin the lead is sent straight away.' },
  CONSENT_TEXT: { label: 'What customers agree to', hint: 'Shown beside the tick box.', long: true },
  PRIVACY_TEXT: { label: 'How your details are used', hint: 'It should keep saying that dealer staff can see the name and mobile number, because they can. They can also see all answers.', long: true },
  CONSENT_TEXT_TA: { label: 'Consent in Tamil', hint: standard(STANDARD_TEXTS.ta.consent), long: true }, PRIVACY_TEXT_TA: { label: 'Use of details in Tamil', hint: standard(STANDARD_TEXTS.ta.privacy), long: true },
  CONSENT_TEXT_ML: { label: 'Consent in Malayalam', hint: standard(STANDARD_TEXTS.ml.consent), long: true }, PRIVACY_TEXT_ML: { label: 'Use of details in Malayalam', hint: standard(STANDARD_TEXTS.ml.privacy), long: true },
  CONSENT_TEXT_KN: { label: 'Consent in Kannada', hint: standard(STANDARD_TEXTS.kn.consent), long: true }, PRIVACY_TEXT_KN: { label: 'Use of details in Kannada', hint: standard(STANDARD_TEXTS.kn.privacy), long: true },
  CONSENT_TEXT_TE: { label: 'Consent in Telugu', hint: standard(STANDARD_TEXTS.te.consent), long: true }, PRIVACY_TEXT_TE: { label: 'Use of details in Telugu', hint: standard(STANDARD_TEXTS.te.privacy), long: true },
};
const SECTIONS: Record<SettingSection, { title: string; about: string }> = {
  texts: { title: 'Texts for customers', about: 'Shown on the registration page of every campaign. Leave a box empty to use the standard text. If you change an English text, also fill in the other languages: until then, customers see the changed English text there. Each campaign’s own texts, colours and terms are under Branding.' },
  'sign-in': { title: 'Signing in and codes', about: 'Which ways admins can choose, and the limits for codes and sessions.' },
  sms: { title: 'SMS', about: 'For customers’ codes, and for admins who choose SMS.' },
  whatsapp: { title: 'WhatsApp', about: 'For admins who choose WhatsApp. It goes through CEOITBox.' },
  'gift-message': { title: 'Thank-you message', about: 'A WhatsApp message to the customer when staff mark a gift as given. It uses the CEOITBox connection above. The buttons in the template must lead to /join and /website on this site; where those go is set here and can be changed at any time.' },
  google: { title: 'Google and Firebase', about: 'The web settings of the Firebase project that admins sign in with. A wrong value stops Google sign-in, so make sure that SMS or WhatsApp works first.' },
  salesforce: { title: 'Salesforce connection', about: 'The connected app that receives the leads.' },
};
const ORDER: SettingSection[] = ['texts', 'sign-in', 'sms', 'whatsapp', 'gift-message', 'google', 'salesforce'];
const PROVIDERS = { none: 'Switched off', relay: 'SmartPing, through the relay on cPanel', smartping: 'SmartPing, directly' };
const FALLBACK: Partial<Record<SettingName, string>> = { FIREBASE_PROJECT_ID: BUILT_IN.projectId, FIREBASE_WEB_API_KEY: BUILT_IN.apiKey, FIREBASE_AUTH_DOMAIN: BUILT_IN.authDomain };
const isSecret = (name: SettingName): name is SecretSetting => (SECRET_SETTINGS as readonly string[]).includes(name);

export default function SettingsPage() {
  const [view, setView] = useState<SettingsView | null>(null);
  const [version, setVersion] = useState<Partial<Record<SettingSection, number>>>({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const clear = useCallback(() => setNotice(''), []);
  useEffect(() => {
    const stop = new AbortController();
    api<SettingsView>('/admin/settings', { signal: stop.signal }).then(setView, e => { if (!stop.signal.aborted) setError(messageOf(e)); });
    return () => stop.abort();
  }, []);
  // The page is empty until the settings are here, so the browser could not go to the section in the address by itself.
  const loaded = !!view;
  useEffect(() => { if (loaded && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, [loaded]);
  return (
    <>
      <div><h1>Settings</h1><p className="muted">A change works within a few seconds. Nothing has to be published again.</p></div>
      {view && <nav className="jump" aria-label="Sections">{ORDER.map(s => <a key={s} href={`#${s}`}>{SECTIONS[s].title}</a>)}</nav>}
      <Toast message={notice} onDone={clear} />
      {error && <p className="error" role="alert">{error}</p>}
      {!view && !error && <p role="status">Loading…</p>}
      {view?.ignored && <p className="notice-line bad"><b>What you save here is not used now.</b> IGNORE_SAVED_SETTINGS is on at the hosting page. Remove it there and start the app again.</p>}
      {view && ORDER.map(section => (
        <Section key={`${section}${version[section] ?? 0}`} section={section} view={view}
          onSaved={v => { setView(v); setVersion(all => ({ ...all, [section]: (all[section] ?? 0) + 1 })); setNotice(`${SECTIONS[section].title}: saved.`); }} onTested={setNotice} />
      ))}
      {view && (
        <section className="panel" aria-labelledby="elsewhere"><h2 id="elsewhere">Kept on the hosting page</h2>
          <p>The app needs these before it can read this page: the database connection, the two keys that protect mobile numbers, the website address and the number of proxies. Never change the two keys, or stored mobile numbers cannot be read any more.</p>
        </section>
      )}
    </>
  );
}

function Section({ section, view, onSaved, onTested }: { section: SettingSection; view: SettingsView; onSaved: (view: SettingsView) => void; onTested: (message: string) => void }) {
  const form = useForm();
  const names = SETTING_SECTIONS[section] as readonly SettingName[];
  const value = (name: SettingName) => (isSecret(name) ? null : view.values[name as keyof SettingsView['values']] ?? FALLBACK[name] ?? null);
  const [provider, setProvider] = useState(String(view.values.SMS_PROVIDER));
  const shown = names.filter((n): n is Exclude<SettingName, 'SMS_PROVIDER'> => n !== 'SMS_PROVIDER').filter(n => !FIELDS[n].on || FIELDS[n].on === provider);
  const { title, about } = SECTIONS[section];
  const [touched, setTouched] = useState(false);
  useUnsaved(touched);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    // Boxes that are not on the page keep their values.
    const body: Record<string, unknown> = Object.fromEntries(names.filter(n => !isSecret(n)).map(n => [n, view.values[n as keyof SettingsView['values']]]));
    const wrong: Record<string, string> = {};
    if (section === 'sms') body.SMS_PROVIDER = provider;
    for (const name of shown) {
      if (typeof value(name) === 'boolean') { body[name] = data.has(name); continue; }
      const text = String(data.get(name) ?? '').trim();
      body[name] = text;
      if (!(name in SETTING_LIMITS) || !text) continue;
      const per = FIELDS[name].per ?? 1;
      const [min, max] = SETTING_LIMITS[name as keyof typeof SETTING_LIMITS];
      const number = /^\d+(\.\d+)?$/.test(text) ? Number(text) * per : NaN;
      if (!Number.isInteger(number) || number < min || number > max) wrong[name] = `Enter a number from ${min / per} to ${(max / per).toLocaleString('en-IN')}.`;
      else body[name] = number;
    }
    if (Object.keys(wrong).length) form.fail(wrong);
    else void form.run(async () => onSaved(await api<SettingsView>(`/admin/settings/${section}`, { method: 'PUT', body })));
  }
  const test = () => void form.run(async () => {
    await api(`/admin/settings/test/${section}`, { method: 'POST' });
    onTested(section === 'gift-message' ? 'A test message is on its way to your own number. Try both buttons.' : 'A test code is on its way to your own number. It does not open anything.');
  });
  const input = (name: (typeof shown)[number]) => {
    const { label, hint, per = 1, long } = FIELDS[name];
    const secret = isSecret(name);
    const now = value(name);
    return <Input key={name} form={form} name={name} label={label} {...(long && { long })} {...(secret && { type: 'password', autoComplete: 'new-password' })}
      {...((hint || secret) && { hint: [hint, secret && (view.secrets[name] ? 'Saved. Leave empty to keep it.' : 'Not filled in yet.')].filter(Boolean).join(' ') })}
      {...(name in SETTING_LIMITS && { inputMode: 'decimal' as const })} defaultValue={now === null ? '' : typeof now === 'number' ? String(now / per) : String(now)}
      maxLength={long ? 4000 : 300} autoCorrect="off" autoCapitalize="none" spellCheck={false} />;
  };
  const switches = shown.filter(n => typeof value(n) === 'boolean');
  const boxes = shown.filter(n => !switches.includes(n));
  const channel = section === 'sms' || section === 'whatsapp' || section === 'gift-message';
  return (
    <form className="panel" id={section} aria-labelledby={`${section}-title`} onSubmit={submit} onChange={() => setTouched(true)} noValidate>
      <h2 id={`${section}-title`}>{title}</h2>
      <p className="muted">{about}</p>
      {!!switches.length && <fieldset><legend>{section === 'gift-message' ? 'Sending' : 'Admins can sign in with'}</legend>
        {switches.map(n => <label key={n} className="check"><input type="checkbox" name={n} defaultChecked={value(n) === true} />{FIELDS[n].label}</label>)}
        <small className="muted">{section === 'gift-message' ? 'Try the test message first, then switch this on.' : 'A way is only offered when its connection below is filled in too.'}</small>
      </fieldset>}
      {section === 'sms' && <label className="field narrow">How SMS is sent
        <select value={provider} onChange={e => setProvider(e.target.value)}>
          {Object.entries(PROVIDERS).map(([v, text]) => <option key={v} value={v}>{text}</option>)}
          {view.values.SMS_PROVIDER === 'file' && <option value="file">To a file, for testing on this computer</option>}
        </select>
        <span className="error">{form.errors.SMS_PROVIDER}</span>
      </label>}
      {provider === 'none' && section === 'sms' && <p className="notice-line bad">Customers cannot take part without SMS codes.</p>}
      {section === 'texts' ? <>
        {boxes.filter(n => !/_[A-Z]{2}$/.test(n)).map(input)}
        <fieldset className="translations"><legend>Other languages</legend>
          {OTHER_LANGUAGES.map(l => { const own = boxes.filter(n => n.endsWith(`_${l.toUpperCase()}`)); return (
            <details key={l} open={own.some(n => !!form.errors[n]) || undefined}><summary>{LANGUAGES[l].name} (<span lang={l}>{LANGUAGES[l].own}</span>)<small>{own.some(n => value(n)) ? 'Own text' : 'Standard text'}</small></summary><div className="stack">{own.map(input)}</div></details>
          ); })}
        </fieldset>
      </> : !!boxes.length && <div className="settings">{boxes.map(input)}</div>}
      <p className="error" role="alert">{form.failure}</p>
      <div className="dialog-actions">
        {section === 'salesforce' && <Link className="button quiet" href="/admin/salesforce">Lead fields and sending</Link>}
        {channel && <button type="button" className="button quiet" disabled={form.busy} onClick={test}>{section === 'gift-message' ? 'Send me a test message' : 'Send me a test code'}</button>}
        <button className="button" disabled={form.busy}>{form.busy ? 'Please wait…' : 'Save'}</button>
      </div>
    </form>
  );
}
