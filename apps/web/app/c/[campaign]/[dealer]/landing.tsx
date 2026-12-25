import type { PlayPage } from '@bigday/shared-types';
import { WheelPreview } from '@/components/wheel-preview';
import { imageUrl } from '@/lib/api';
import { showDate } from '@/lib/dates';
import { Privacy, Terms } from './step-title';

export const SOLD_OUT = 'All gifts are currently out of stock. Please contact the campaign coordinator.';

export function Landing({ page: { campaign, dealer, branding, wheel, state }, onStart }: { page: PlayPage; onStart: () => void }) {
  const closed = {
    OPEN: wheel.some(g => g.inStock) ? '' : SOLD_OUT, UPCOMING: `This campaign starts on ${showDate(campaign.startsAt)}.`,
    PAUSED: 'This campaign is paused for the moment. Please try again later.', ENDED: 'This campaign has ended. Thank you for your interest.',
  }[state];
  return (
    <>
      {branding.banner && <img className="banner" src={imageUrl(branding.banner)} alt="" />}
      <section className="card">
        <h1>{campaign.name}</h1>
        <p><b>{dealer.name}</b>{dealer.city && `, ${dealer.city}`}</p>
        {branding.welcomeMessage && <p className="long">{branding.welcomeMessage}</p>}
        {wheel.length > 0 && <WheelPreview gifts={wheel} theme={branding.theme} />}
        {closed ? <p className="closed" role="status">{closed}</p> : <button type="button" className="button big" onClick={onStart}>Start</button>}
      </section>
      <section className="card left">
        {campaign.description && <p className="long">{campaign.description}</p>}
        <h2>How to take part</h2>
        {branding.instructions ? <p className="long">{branding.instructions}</p>
          : <ol><li>Enter your mobile number and the code we send you.</li><li>Fill in your details.</li><li>Spin the wheel and show your result to the staff.</li></ol>}
        <p>One entry for each mobile number in this campaign, at any dealer.</p>
        <p>{showDate(campaign.startsAt)} to {showDate(campaign.endsAt)}</p>
        <Terms text={campaign.termsAndConditions} />
        <Privacy />
      </section>
    </>
  );
}
