'use client';
import { Notice } from '@/app/notice';
import { LanguagePicker, useWords } from '@/lib/language';
import { useLinks } from '../use-links';

/** The group button of the WhatsApp message leads here, because WhatsApp refuses buttons that link to WhatsApp itself. */
export default function JoinPage() {
  const { links, error, retry } = useLinks();
  const { t, say } = useWords();
  return (
    <Notice title={t('Join us on WhatsApp')} icon="chat" top={<LanguagePicker />}>
      {error ? <><p role="alert">{say(error)}</p><button type="button" className="button" onClick={retry}>{t('Try again')}</button></>
        : !links ? <p role="status">{t('Loading…')}</p>
        : links.community ? <><p>{t('Others in the group can see your number.')}</p><a className="button" href={links.community} rel="noreferrer">{t('Open in WhatsApp')}</a></>
        : <p>{t('This link is not ready yet. Please ask the dealer.')}</p>}
    </Notice>
  );
}
