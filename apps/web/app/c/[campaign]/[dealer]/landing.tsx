import type { PlayPage } from '@bigday/shared-types';
import { Blade } from '@/components/blade';
import { WheelPreview } from '@/components/wheel-preview';
import { imageUrl } from '@/lib/api';
import { showDate } from '@/lib/dates';
import { Privacy, Terms } from './step-title';

export const SOLD_OUT = 'All gifts are currently out of stock. Please contact the campaign coordinator.';

/** The top of the page: the campaign, the wheel coming up over the horizon, and the way in. */
export function Intro({ page: { campaign, dealer, branding, wheel, state }, onStart }: { page: PlayPage; onStart: () => void }) {
  const closed = {
    OPEN: wheel.some(g => g.inStock) ? '' : SOLD_OUT, UPCOMING: `This campaign starts on ${showDate(campaign.startsAt)}.`,
    PAUSED: 'This campaign is paused for the moment. Please try again later.', ENDED: 'This campaign has ended. Thank you for your interest.',
  }[state];
  return (
    <>
      <div className="intro">
        <h1>{campaign.name}</h1>
        <p className="dealer">At {dealer.name}{dealer.city && `, ${dealer.city}`}</p>
        {branding.welcomeMessage && <p className="long">{branding.welcomeMessage}</p>}
      </div>
      {wheel.length > 0 && <div className="sunrise"><WheelPreview gifts={wheel} theme={branding.theme} /></div>}
      <div className="horizon">
        <Blade colour={branding.theme.secondary} ground="var(--deep)" />
        {closed ? <p className="closed" role="status">{closed}</p> : <button type="button" className="button big" onClick={onStart}>Start</button>}
      </div>
    </>
  );
}

export function Landing({ page: { campaign, branding, wheel, texts } }: { page: PlayPage }) {
  return (
    <div className="sheet about">
      {branding.banner && <img className="banner" src={imageUrl(branding.banner)} alt="" />}
      {wheel.length > 0 && (
        <section>
          <h2>Gifts to win</h2>
          <ul className="gifts">{wheel.map((g, i) => (
            <li key={i} className={g.inStock ? undefined : 'out'}><img src={g.image ? imageUrl(g.image) : '/brand/gift.webp'} alt="" loading="lazy" /><span>{g.name}{!g.inStock && <small>Out of stock</small>}</span></li>
          ))}</ul>
        </section>
      )}
      <section>
        <h2>How to take part</h2>
        {branding.instructions ? <p className="long">{branding.instructions}</p>
          : <ol><li>Enter your mobile number and the code we send you.</li><li>Fill in your details.</li><li>Spin the wheel and show your result to the staff.</li></ol>}
        <p>One entry for each mobile number in this campaign, at any dealer.</p>
        <p>Open from {showDate(campaign.startsAt)} to {showDate(campaign.endsAt)}.</p>
        {campaign.description && <p className="long">{campaign.description}</p>}
        <div className="small-print"><Terms text={campaign.termsAndConditions} /><Privacy text={texts.privacy} /></div>
      </section>
    </div>
  );
}
