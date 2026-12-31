'use client';
import type { CampaignEntry } from '@bigday/shared-types';
import { codeSchema } from '@bigday/validation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Notice } from '@/app/notice';
import { Input } from '@/components/form';
import { Icon, Working } from '@/components/icon';
import { api } from '@/lib/api';
import { LanguagePicker, useCustomerForm, useWords } from '@/lib/language';

const addressOf = (campaign: string, dealer: string) => `/c/${campaign}/${dealer}`.toLowerCase();

/** The main page: customers type the code of their campaign, and it opens. */
export function CodeEntry() {
  const form = useCustomerForm();
  const { t, typed } = useWords();
  const router = useRouter();
  const [found, setFound] = useState<CampaignEntry | null>(null);
  const [opening, setOpening] = useState(false);
  const busy = form.busy || opening;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Phones like to add a space.
    const text = String(new FormData(event.currentTarget).get('code')).replace(/\s/g, '');
    if (!text) { form.fail({ code: 'Enter the campaign code.' }); return; }
    const code = codeSchema.safeParse(text);
    if (!code.success) { form.fail({ code: 'No campaign has this code. Please check it and try again.' }); return; }
    void form.run(async () => {
      const campaign = await api<CampaignEntry>(`/play/campaigns/${code.data}`);
      if (campaign.dealers.length > 1) { setFound(campaign); return; }
      setOpening(true);
      router.push(addressOf(campaign.code, campaign.dealers[0]!.code));
    });
  }
  if (found) return (
    <Notice key="dealers" title={t('Choose your dealer')} icon="dealer" top={<LanguagePicker />}>
      <p>{typed(found.translations, 'name', found.name)}</p>
      <ul className="choices">{found.dealers.map(d => <li key={d.code}><Link className="button quiet" href={addressOf(found.code, d.code)}>{d.name}{d.city && `, ${d.city}`}</Link></li>)}</ul>
      <button type="button" className="link" onClick={() => setFound(null)}><Icon name="back" />{t('Back')}</button>
    </Notice>
  );
  return (
    <Notice key="code" title={t('Enter your campaign code')} icon="ticket" top={<LanguagePicker />}>
      <form className="stack" onSubmit={submit} noValidate>
        <Input form={form} name="code" label={t('Campaign code')} hint={t('It is on the poster at the dealer. You can also scan the QR code there.')} className="code-box" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="go" maxLength={60} />
        <p className={`error ${form.errors.code ? 'heard' : ''}`} role="alert">{form.failure}</p>
        <button className="button big" disabled={busy}>{busy ? <><Working />{t('Please wait…')}</> : <>{t('Open campaign')}<Icon name="next" /></>}</button>
      </form>
    </Notice>
  );
}
