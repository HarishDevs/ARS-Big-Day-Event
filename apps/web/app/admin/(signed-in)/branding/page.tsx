'use client';
import type { BrandingValues, BrandingView, CampaignSummary, ImageRef, Page, Theme } from '@bigday/shared-types';
import { brandingSchema } from '@bigday/validation';
import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { ImagePicker, Input, mayLeave, Toast, useForm, useUnsaved } from '@/components/form';
import { TranslationFields } from '@/components/translations';
import { BUTTON_RADIUS, readableOn, WheelPreview } from '@/components/wheel-preview';
import { api, imageUrl, messageOf } from '@/lib/api';

const COLOURS = { primary: 'Buttons', secondary: 'Pointer of the wheel', background: 'Panel with gifts and instructions', wheelA: 'Wheel colour 1', wheelB: 'Wheel colour 2', result: 'Reference on the winner screen' } as const;
const SAMPLE = ['Gift 1', 'Gift 2', 'Gift 3', 'Gift 4'].map(name => ({ id: name, name, image: null }));

export default function BrandingPage() {
  const [scope, setScope] = useState('');
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [view, setView] = useState<BrandingView | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const clear = useCallback(() => setNotice(''), []);
  const url = scope ? `/admin/branding/campaigns/${scope}` : '/admin/branding/default';
  useEffect(() => {
    const stop = new AbortController();
    api<Page<CampaignSummary>>('/admin/campaigns?pageSize=100', { signal: stop.signal }).then(p => setCampaigns(p.items), e => { if (!stop.signal.aborted) setError(messageOf(e)); });
    return () => stop.abort();
  }, []);
  useEffect(() => {
    const stop = new AbortController();
    setView(null);
    api<BrandingView>(url, { signal: stop.signal }).then(v => { setView(v); setError(''); }, e => { if (!stop.signal.aborted) setError(messageOf(e)); });
    return () => stop.abort();
  }, [url]);
  const campaign = campaigns.find(c => c.id === scope);
  return (
    <>
      <h1>Branding</h1>
      <label className="field narrow">Edit the look of
        <select value={scope} onChange={e => { if (!mayLeave()) return; setScope(e.target.value); setNotice(''); }}>
          <option value="">All campaigns (default)</option>
          {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <Toast message={notice} onDone={clear} />
      <p className="error" role="alert">{error}</p>
      {!view && !error && <p role="status">Loading…</p>}
      {view && <BrandingForm key={url} url={url} view={view} campaign={campaign} onSaved={v => { setView(v); setNotice('Branding saved.'); }} />}
    </>
  );
}

function BrandingForm({ url, view, campaign, onSaved }: { url: string; view: BrandingView; campaign: CampaignSummary | undefined; onSaved: (view: BrandingView) => void }) {
  const form = useForm();
  const [own, setOwn] = useState<BrandingValues>(view.own);
  const closed = campaign?.status === 'COMPLETED' || campaign?.status === 'ARCHIVED';
  const [welcome, setWelcome] = useState(view.own.welcomeMessage);
  const [typed, setTyped] = useState(false);
  useUnsaved(typed || JSON.stringify(own) !== JSON.stringify(view.own));
  const { fallback } = view;
  const theme = { ...fallback.theme, ...own.theme } as Theme;
  const setTheme = (key: keyof Theme, value: string | undefined) => setOwn(o => { const next = { ...o.theme, [key]: value }; if (value === undefined) delete next[key]; return { ...o, theme: next as Partial<Theme> }; });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { termsAndConditions: terms, ...data } = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    // Terms that were not touched here are not sent: somebody may have changed them on the page of the campaign since.
    const changed = terms !== undefined && terms.trim() !== (view.termsAndConditions ?? '').replace(/\r\n/g, '\n').trim();
    const body = form.check(brandingSchema, { ...data, ...(changed && { termsAndConditions: terms }), translations: own.translations, theme: own.theme, companyLogoId: own.companyLogo?.id ?? null, campaignLogoId: own.campaignLogo?.id ?? null, bannerId: own.banner?.id ?? null });
    if (body) void form.run(async () => { const saved = await api<BrandingView>(url, { method: 'PUT', body }); setOwn(saved.own); setTyped(false); onSaved(saved); });
  }
  const image = (key: 'companyLogo' | 'campaignLogo' | 'banner', label: string, maxSide: number) =>
    <ImagePicker label={label} value={own[key]} maxSide={maxSide} onChange={(v: ImageRef | null) => setOwn(o => ({ ...o, [key]: v }))} error={form.errors[`${key}Id`]} />;
  return (
    <div className="branding-layout">
      <form className="panel" onSubmit={submit} noValidate aria-label="Branding"
        onInput={e => { setTyped(true); const box = e.target as HTMLTextAreaElement; if (box.name === 'welcomeMessage') setWelcome(box.value); }}>
        <fieldset className="plain" disabled={closed}>
          {closed && <p>This campaign is finished and can no longer be changed.</p>}
          {campaign && <p>Anything you leave empty follows the default look.</p>}
          {image('companyLogo', 'Company logo', 800)}
          {image('campaignLogo', 'Campaign logo', 800)}
          {image('banner', 'Banner', 2000)}
          <fieldset>
            <legend>Colours</legend>
            {(Object.keys(COLOURS) as (keyof typeof COLOURS)[]).map(key => (
              <div key={key} className="check">
                <input type="color" id={`colour-${key}`} value={theme[key]} onChange={e => setTheme(key, e.target.value)} />
                <label htmlFor={`colour-${key}`}>{COLOURS[key]}</label>
                {own.theme[key] !== undefined && <button type="button" className="link push" aria-label={`Use the default: ${COLOURS[key]}`} onClick={() => setTheme(key, undefined)}>Use default</button>}
              </div>
            ))}
          </fieldset>
          <label className="field">Button shape
            <select value={own.theme.buttons ?? ''} onChange={e => setTheme('buttons', e.target.value || undefined)}>
              <option value="">Default</option><option value="pill">Fully rounded</option><option value="rounded">Slightly rounded</option><option value="square">Square</option>
            </select>
          </label>
          <Input form={form} name="welcomeMessage" label="Welcome message" defaultValue={view.own.welcomeMessage ?? ''} maxLength={500} long />
          <Input form={form} name="instructions" label="How to take part" defaultValue={view.own.instructions ?? ''} maxLength={5000} long />
          {campaign && <Input form={form} name="termsAndConditions" label="Terms and conditions" defaultValue={view.termsAndConditions ?? ''} maxLength={20000} long />}
          {campaign && <p>Translations of the campaign name and the terms are on the page of the campaign.</p>}
          <TranslationFields form={form} value={own.translations} onChange={translations => setOwn(o => ({ ...o, translations }))}
            fields={[{ key: 'welcomeMessage', label: 'Welcome message', max: 500, long: true }, { key: 'instructions', label: 'How to take part', max: 5000, long: true }]} />
          <p className="error" role="alert">{form.failure}</p>
          {!closed && <div className="dialog-actions"><button className="button" disabled={form.busy}>{form.busy ? 'Saving…' : 'Save branding'}</button></div>}
        </fieldset>
      </form>
      <Preview theme={theme} name={campaign?.name ?? 'Campaign name'} logo={own.companyLogo ?? fallback.companyLogo} campaignLogo={own.campaignLogo ?? fallback.campaignLogo} banner={own.banner ?? fallback.banner} welcome={welcome?.trim() || fallback.welcomeMessage} />
    </div>
  );
}

function Preview({ theme, name, logo, campaignLogo, banner, welcome }: { theme: Theme; name: string; logo: ImageRef | null; campaignLogo: ImageRef | null; banner: ImageRef | null; welcome: string | null }) {
  // The scene behind the pages is always the ARS one; these colours are used on it.
  const style = { '--preview': theme.primary, '--on-preview': readableOn(theme.primary), '--preview-radius': BUTTON_RADIUS[theme.buttons] } as CSSProperties;
  return (
    <section className="preview" aria-label="Preview" style={style}>
      <h2>Preview</h2>
      <div className="phone">
        <div className="phone-top">
          <div className="logos"><img src={logo ? imageUrl(logo) : '/brand/ars-green-steel.svg'} alt="Company logo" />{campaignLogo && <img src={imageUrl(campaignLogo)} alt="Campaign logo" />}</div>
          <h3>{name}</h3>
          {welcome && <p>{welcome}</p>}
          <WheelPreview gifts={SAMPLE} theme={theme} />
          <span className="sample-button">Send code</span>
        </div>
        <div className="phone-page" style={{ background: theme.background, color: readableOn(theme.background) }}>{banner ? <img src={imageUrl(banner)} alt="Banner" /> : 'Gifts to win'}</div>
        <div className="phone-win"><span>You won: Gift 1</span><b style={{ background: theme.result, color: readableOn(theme.result) }}>BD-1234ABCD</b></div>
      </div>
    </section>
  );
}
