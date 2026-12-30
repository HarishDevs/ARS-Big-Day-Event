'use client';
import { useEffect } from 'react';
import { Notice } from '@/app/notice';
import { useWords } from '@/lib/language';
import { useLinks } from '../use-links';

/** The website button of the WhatsApp message leads here, so the address can change without a new approval by WhatsApp. */
export default function WebsitePage() {
  const { links, error, retry } = useLinks();
  const { t, say } = useWords();
  const address = links?.website;
  useEffect(() => { if (address) location.replace(address); }, [address]);
  return (
    <Notice title="ARS Green Steel" icon="info">
      {error ? <><p role="alert">{say(error)}</p><button type="button" className="button" onClick={retry}>{t('Try again')}</button></>
        : links && !address ? <p>{t('This link is not ready yet. Please ask the dealer.')}</p>
        : <p role="status">{t('Loading…')}</p>}
    </Notice>
  );
}
