import type { PlayPage } from '@bigday/shared-types';
import { Icon } from '@/components/icon';
import { WheelPreview } from '@/components/wheel-preview';
import { imageUrl } from '@/lib/api';
import { showDate } from '@/lib/dates';
import { Privacy, Terms } from './step-title';

export const SOLD_OUT = 'All gifts are currently out of stock. Please contact the campaign coordinator.';

/** The name of the campaign, with its last word in light blue. */
function Name({ children }: { children: string }) {
  const cut = children.trimEnd().lastIndexOf(' ');
  return <h1>{cut > 0 ? <>{children.slice(0, cut + 1)}<span>{children.slice(cut + 1)}</span></> : children}</h1>;
}

/** The first screen: the campaign, the wheel and the way in. */
export function Intro({ page: { campaign, dealer, branding, wheel, state }, onStart }: { page: PlayPage; onStart: () => void }) {
  const closed = {
    OPEN: wheel.some(g => g.inStock) ? '' : SOLD_OUT, UPCOMING: `This campaign starts on ${showDate(campaign.startsAt)}.`,
    PAUSED: 'This campaign is paused for the moment. Please try again later.', ENDED: 'This campaign has ended. Thank you for your interest.',
  }[state];
  return (
    <section className="intro">
      <p className="house">ARS Green Steel</p>
      <Name>{campaign.name}</Name>
      <p className="dealer">At {dealer.name}{dealer.city && `, ${dealer.city}`}</p>
      {branding.welcomeMessage && <p className="long">{branding.welcomeMessage}</p>}
      {wheel.length > 0 && <WheelPreview gifts={wheel} theme={branding.theme} />}
      {closed ? <p className="closed" role="status"><Icon name="info" /><span>{closed}</span></p> : <button type="button" className="button big bright" onClick={onStart}><Icon name="play" />Start</button>}
    </section>
  );
}

export function Landing({ page: { campaign, branding, wheel, texts } }: { page: PlayPage }) {
  return (
    <div className="about">
      {branding.banner && <img className="banner" src={imageUrl(branding.banner)} alt="" />}
      {wheel.length > 0 && (
        <section>
          <h2><Icon name="gift" />Gifts to win</h2>
          <ul className="gifts">{wheel.map((g, i) => (
            <li key={i} className={g.inStock ? undefined : 'out'}><img src={g.image ? imageUrl(g.image) : '/brand/gift.webp'} alt="" width="120" height="96" loading="lazy" /><span>{g.name}{!g.inStock && <small>Out of stock</small>}</span></li>
          ))}</ul>
        </section>
      )}
      <section>
        <h2><Icon name="info" />How to take part</h2>
        {branding.instructions ? <p className="long">{branding.instructions}</p>
          : <ol className="ways"><li>Enter your mobile number and the code we send you.</li><li>Fill in your details.</li><li>Spin the wheel and show your result to the staff.</li></ol>}
        <p>One entry for each mobile number in this campaign, at any dealer.</p>
        <p>Open from {showDate(campaign.startsAt)} to {showDate(campaign.endsAt)}.</p>
        {campaign.description && <p className="long">{campaign.description}</p>}
        <div className="small-print"><Terms text={campaign.termsAndConditions} /><Privacy text={texts.privacy} /></div>
      </section>
    </div>
  );
}
