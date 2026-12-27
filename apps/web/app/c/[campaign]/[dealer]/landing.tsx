'use client';
import type { PlayPage } from '@bigday/shared-types';
import { Icon } from '@/components/icon';
import { WheelPreview } from '@/components/wheel-preview';
import { imageUrl } from '@/lib/api';
import { LanguagePicker, useWords } from '@/lib/language';
import { Privacy, Terms } from './step-title';

export const SOLD_OUT = 'All gifts are currently out of stock. Please contact the campaign coordinator.' as const;

/** The name of the campaign, with its last word in light blue. */
function Name({ children }: { children: string }) {
  const cut = children.trimEnd().lastIndexOf(' ');
  return <h1>{cut > 0 ? <>{children.slice(0, cut + 1)}<span>{children.slice(cut + 1)}</span></> : children}</h1>;
}

/** The first screen: the campaign, the wheel and the way in. */
export function Intro({ page: { campaign, dealer, branding, wheel, state }, onStart }: { page: PlayPage; onStart: () => void }) {
  const { t, date, typed, nameOf } = useWords();
  const closed = {
    OPEN: wheel.some(g => g.inStock) ? '' : t(SOLD_OUT), UPCOMING: t('This campaign starts on {date}.', { date: date(campaign.startsAt) }),
    PAUSED: t('This campaign is paused for the moment. Please try again later.'), ENDED: t('This campaign has ended. Thank you for your interest.'),
  }[state];
  return (
    <section className="intro">
      <LanguagePicker />
      <p className="house">ARS Green Steel</p>
      <Name>{typed(campaign.translations, 'name', campaign.name)}</Name>
      <p className="dealer">{t('At {dealer}', { dealer: `${dealer.name}${dealer.city ? `, ${dealer.city}` : ''}` })}</p>
      {branding.welcomeMessage && <p className="long">{typed(branding.translations, 'welcomeMessage', branding.welcomeMessage)}</p>}
      {wheel.length > 0 && <WheelPreview gifts={wheel.map(g => ({ ...g, name: nameOf(g) }))} theme={branding.theme} t={t} />}
      {closed ? <p className="closed" role="status"><Icon name="info" /><span>{closed}</span></p> : <button type="button" className="button big bright" onClick={onStart}><Icon name="play" />{t('Start')}</button>}
    </section>
  );
}

export function Landing({ page: { campaign, branding, wheel, texts } }: { page: PlayPage }) {
  const { language, t, date, typed, nameOf } = useWords();
  const privacy = language === 'en' ? texts.privacy : texts.translations[language].privacy;
  return (
    <div className="about">
      {branding.banner && <img className="banner" src={imageUrl(branding.banner)} alt="" />}
      {wheel.length > 0 && (
        <section>
          <h2><Icon name="gift" />{t('Gifts to win')}</h2>
          <ul className="gifts">{wheel.map((g, i) => (
            <li key={i} className={g.inStock ? undefined : 'out'}><img src={g.image ? imageUrl(g.image) : '/brand/gift.webp'} alt="" width="120" height="96" loading="lazy" /><span>{nameOf(g)}{!g.inStock && <small>{t('Out of stock')}</small>}</span></li>
          ))}</ul>
        </section>
      )}
      <section>
        <h2><Icon name="info" />{t('How to take part')}</h2>
        {branding.instructions ? <p className="long">{typed(branding.translations, 'instructions', branding.instructions)}</p>
          : <ol className="ways"><li>{t('Enter your mobile number and the code we send you.')}</li><li>{t('Fill in your details.')}</li><li>{t('Spin the wheel and show your result to the staff.')}</li></ol>}
        <p>{t('One entry for each mobile number in this campaign, at any dealer.')}</p>
        <p>{t('Open from {from} to {to}.', { from: date(campaign.startsAt), to: date(campaign.endsAt) })}</p>
        {campaign.description && <p className="long">{typed(campaign.translations, 'description', campaign.description)}</p>}
        <div className="small-print"><Terms text={campaign.termsAndConditions && typed(campaign.translations, 'termsAndConditions', campaign.termsAndConditions)} /><Privacy text={privacy} /></div>
      </section>
    </div>
  );
}
