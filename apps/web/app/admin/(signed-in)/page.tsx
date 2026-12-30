'use client';
import { ROLES, type Dashboard } from '@bigday/shared-types';
import Link from 'next/link';
import { Icon, type IconName } from '@/components/icon';
import { DailyChart } from '@/components/daily-chart';
import { useQuery } from '@/components/list';
import { ScopeFilters } from '@/components/scope-filters';
import { useAdmin } from './layout';

function Tile({ label, value, href, alert, icon }: { label: string; value: number; href?: string; alert?: boolean; icon?: IconName }) {
  return (
    <div className={alert && value ? 'alert' : undefined}>
      <dt>{href ? <Link href={href}>{label}</Link> : label}</dt>
      <dd>{value.toLocaleString('en-IN')}{icon && <span className="figure-icon"><Icon name={icon} /></span>}</dd>
    </div>
  );
}
/** Every spin wins one gift, so the three parts add up to the spins. */
function WonGifts({ activity: { spins, waiting, given, returned }, to }: { activity: NonNullable<Dashboard['activity']>; to: (kind: string, choice?: string) => string }) {
  const parts = [
    { label: 'Waiting for collection', value: waiting, href: to('customers', 'RESERVED'), colour: '#d98200' },
    { label: 'Given', value: given, href: to('customers', 'ISSUED'), colour: 'var(--blue)' },
    { label: 'Cancelled or not collected', value: returned, href: to('performance'), colour: '#8a97a5' },
  ];
  return (
    <section className="panel" aria-labelledby="won">
      <h2 id="won">{spins ? `Where the ${spins.toLocaleString('en-IN')} won ${spins === 1 ? 'gift is' : 'gifts are'} now` : 'No gifts won yet'}</h2>
      <div className={`split ${spins ? '' : 'none'}`} aria-hidden="true">{parts.map(p => p.value > 0 && <i key={p.label} title={`${p.label}: ${p.value.toLocaleString('en-IN')}`} style={{ flexGrow: p.value, background: p.colour }} />)}</div>
      <dl className="split-key">{parts.map(p => (
        <div key={p.label}><i aria-hidden="true" style={{ background: p.colour }} /><dd>{p.value.toLocaleString('en-IN')}</dd><dt><Link href={p.href}>{p.label}</Link></dt></div>
      ))}</dl>
    </section>
  );
}
const CODES = { OFF: 'Off: no SMS gateway is connected', TEST: 'Test only: codes are written to a file', ON: 'On' };

export default function AdminHome() {
  const admin = useAdmin();
  const list = useQuery<Dashboard>('/admin/dashboard', { campaignId: '', dealerId: '' });
  const { result: d, error, loading, query } = list;
  /** Opens a report with the same campaign and dealer. */
  const to = (kind: string, choice = '') => `/admin/reports/${kind}?${new URLSearchParams(Object.entries({ choice, campaignId: query.campaignId ?? '', dealerId: query.dealerId ?? '' }).filter(([, v]) => v))}`;
  return (
    <>
      <div className="welcome"><h1>Welcome, {admin.name}</h1>
        <p>{admin.roles.map(r => ROLES[r]).join(', ')}{admin.dealers !== 'ALL' && admin.dealers.length > 0 && ` for ${admin.dealers.map(x => x.name).join(', ')}`}</p></div>
      {admin.permissions.includes('reports.view') && <div className="filters"><ScopeFilters list={list} /></div>}
      {error && <p className="error" role="alert">{error} <button type="button" className="link" onClick={list.reload}>Try again</button></p>}
      {!d && loading && <p role="status">Loading…</p>}
      {d && (
        <div className="dashboard" aria-busy={loading}>
          <dl className="figures" aria-label="Overview">
            <Tile icon="campaign" label="Active campaigns" value={d.campaigns.active} href="/admin/campaigns?status=ACTIVE" />
            {d.activity && <>
              <Tile icon="users" label="Customers" value={d.activity.customers} href={to('customers')} />
              <Tile icon="wheel" label="Spins" value={d.activity.spins} href={to('performance')} />
            </>}
            {d.stock && <Tile icon="gift" label="Gifts available" value={d.stock.available} href={to('gifts')} />}
            {d.setup && !d.activity && <>
              <Tile icon="dealer" label="Active dealers" value={d.setup.dealers} href="/admin/dealers?status=ACTIVE" />
              <Tile icon="gift" label="Active gifts" value={d.setup.gifts} href="/admin/gifts?status=ACTIVE" />
            </>}
          </dl>
          {d.activity && <WonGifts activity={d.activity} to={to} />}
          {(d.activity || d.setup) && <div className="columns lead">
            {d.activity && <DailyChart days={d.activity.daily} />}
            {d.setup && (
              <section className="panel" aria-labelledby="todo"><h2 id="todo">Campaigns that need something</h2>
                {d.setup.attention.length
                  ? <ul className="attention">{d.setup.attention.map(c => <li key={c.id}><Link href={`/admin/campaigns/${c.id}`}>{c.name}</Link><span>{c.problems.join(' ')}</span></li>)}</ul>
                  : <p className="fine"><Icon name="done" />Nothing is missing.</p>}
              </section>
            )}
          </div>}
          <div className="columns">
            {d.stock && (
              <section className="panel" aria-labelledby="stock"><h2 id="stock"><Icon name="stock" />Stock</h2>
                <dl className="rows">
                  <Tile label="Available" value={d.stock.available} href={to('gifts')} />
                  <Tile label="Reserved for winners" value={d.stock.reserved} href={to('gifts')} />
                  <Tile label="Out of stock" value={d.stock.outOfStock} href={to('gifts', 'OUT')} alert />
                </dl>
              </section>
            )}
            {d.setup && (
              <section className="panel" aria-labelledby="setup"><h2 id="setup"><Icon name="settings" />Set-up</h2>
                <dl className="rows">
                  <Tile label="All campaigns" value={d.campaigns.total} href="/admin/campaigns" />
                  <Tile label="Active dealers" value={d.setup.dealers} href="/admin/dealers?status=ACTIVE" />
                  <Tile label="Active gifts" value={d.setup.gifts} href="/admin/gifts?status=ACTIVE" />
                  <Tile label="Gifts without a picture" value={d.setup.giftsWithoutPicture} href="/admin/gifts" alert />
                  {d.system && <Tile label="Active users" value={d.system.users} href="/admin/users?status=ACTIVE" />}
                </dl>
              </section>
            )}
            {d.salesforce && (
              <section className="panel" aria-labelledby="sf"><h2 id="sf"><Icon name="cloud" />Salesforce</h2>
                <dl className="rows">
                  <Tile label="Waiting to be sent" value={d.salesforce.waiting} href={to('salesforce', 'WAITING')} />
                  <Tile label="Failed" value={d.salesforce.failed} href={to('salesforce', 'FAILED')} alert />
                </dl>
              </section>
            )}
            {d.system && (
              <section className="panel" aria-labelledby="system"><h2 id="system"><Icon name="shield" />Connections</h2>
                <dl className="rows">
                  <div><dt>Admin sign-in with Google and Firebase</dt><dd>{d.system.adminSignIn ? 'Set up' : 'Not set up'}</dd></div>
                  <div><dt>Admin codes on WhatsApp</dt><dd>{d.system.whatsapp ? 'On' : 'Off'}</dd></div>
                  <div><dt>Codes by SMS, for customers and admins</dt><dd>{CODES[d.system.customerCodes]}</dd></div>
                  <div><dt>Salesforce sending</dt><dd>{d.system.salesforce ? 'On' : 'Off'}</dd></div>
                </dl>
              </section>
            )}
          </div>
        </div>
      )}
    </>
  );
}
