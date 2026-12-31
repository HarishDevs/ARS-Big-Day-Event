'use client';
import type { CampaignStatus, StockOverview } from '@bigday/shared-types';
import Link from 'next/link';
import { Icon, type IconName } from '@/components/icon';
import { useQuery } from '@/components/list';
import { LengthChart, MonthChart } from '@/components/stock-charts';
import { showNumber } from '@/lib/amounts';

const STATUS: Record<CampaignStatus, string> = { DRAFT: 'Draft', SCHEDULED: 'Scheduled', ACTIVE: 'Active', PAUSED: 'Paused', COMPLETED: 'Completed', ARCHIVED: 'Archived' };
const [GIVEN, LEFT, BACK, LOST] = ['var(--blue)', '#d98200', '#8a97a5', 'var(--alarm)'];
const rupees = (n: number) => n.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const PARTS = [{ label: 'Given to people', colour: GIVEN }, { label: 'Still at the campaign', colour: LEFT }, { label: 'Returned', colour: BACK }, { label: 'Damaged or missing', colour: LOST }];

export default function OverviewPage() {
  const { result: d, error, loading, reload } = useQuery<StockOverview>('/admin/central/overview', {});
  const tiles: [string, number, string, IconName, boolean?][] = d ? [
    ['Gift categories', d.totals.categories, '/admin/gifts', 'ticket'], ['Active gifts', d.totals.gifts, '/admin/gifts?status=ACTIVE', 'gift'],
    ['In house', d.totals.inHouse, '/admin/in-house', 'store'], ['To campaigns', d.totals.allocated, '/admin/reports/stock-allocations', 'campaign'],
    ['To people', d.totals.given, '/admin/reports/stock-use', 'users'], ['Returned', d.totals.returned, '/admin/reports/stock-returns', 'back'],
    ['Damaged', d.totals.damaged, '/admin/reports/stock-ledger?choice=LOST', 'alert', true], ['Low stock', d.totals.low, '/admin/reports/stock-in-house?choice=LOW', 'info', true],
  ] : [];
  return (
    <>
      <div className="title-row"><h1>Stock overview</h1><div className="dialog-actions">
        <Link className="button quiet" href="/admin/reports/stock-ledger"><Icon name="calendar" />Stock ledger</Link>
        <button type="button" className="button quiet" disabled={loading} onClick={reload}><Icon name="spin" />Refresh</button>
      </div></div>
      {error && <p className="error" role="alert">{error} <button type="button" className="link" onClick={reload}>Try again</button></p>}
      {!d && loading && <p role="status">Loading…</p>}
      {d && <div className="dashboard" aria-busy={loading}>
        <dl className="figures four" aria-label="Totals">{tiles.map(([label, value, href, icon, alert]) => (
          <div key={label} className={alert && value ? 'alert' : undefined}><dt><Link href={href}>{label}</Link></dt><dd>{showNumber(value)}<span className="figure-icon"><Icon name={icon} /></span></dd></div>
        ))}</dl>
        <section className="panel" aria-labelledby="used"><h2 id="used">{d.totals.allocated ? `${d.used}% of what campaigns got has reached people` : 'No gifts have been given to campaigns yet'}</h2>
          <div className={`split ${d.totals.allocated ? '' : 'none'}`} aria-hidden="true">{[d.totals.given, d.totals.remaining, d.totals.returned].map((n, i) => n > 0 && <i key={i} style={{ flexGrow: n, background: PARTS[i]!.colour }} />)}</div>
          <dl className="split-key">{[d.totals.given, d.totals.remaining, d.totals.returned].map((n, i) => <div key={i}><i aria-hidden="true" style={{ background: PARTS[i]!.colour }} /><dd>{showNumber(n)}</dd><dt>{PARTS[i]!.label}</dt></div>)}</dl>
        </section>
        <div className="columns">
          <LengthChart id="gifts" title="Most in house" text="The gifts with the most available" empty="Nothing is in house." rows={d.gifts.map(g => ({ id: g.id, name: g.name, href: `/admin/in-house/history?giftId=${g.id}`, parts: [g.available], note: showNumber(g.available) }))} />
          <LengthChart id="campaign-gifts" title="Gifts by campaign" text="The length is what the campaign got" keys={PARTS} empty="No campaign has gifts yet." rows={d.campaigns.slice(0, 10).map(c => ({ id: c.id, name: c.name, href: `/admin/campaigns/${c.id}#stock`, parts: [c.given, c.remaining, c.returned, c.lost], note: `${showNumber(c.given)} of ${showNumber(c.allocated)} given` }))} />
          <MonthChart id="trend" title="Bought and given" text="Gifts per month, in the last 12 months" empty="Nothing was bought or given yet." months={d.months.map(m => m.month)} series={[{ label: 'Bought', colour: LEFT!, values: d.months.map(m => m.bought) }, { label: 'Given to people', colour: GIVEN!, values: d.months.map(m => m.given) }]} />
          <MonthChart id="spent" title="Spent on gifts" text="Purchases per month, with tax and without cancelled ones" empty="No purchases yet." months={d.months.map(m => m.month)} series={[{ label: 'Spent', colour: GIVEN!, values: d.months.map(m => m.spent) }]} show={rupees} />
        </div>
        <section className="panel" aria-labelledby="campaigns"><h2 id="campaigns">Campaigns</h2>
          {!d.campaigns.length ? <p>No campaign has gifts yet.</p> : <div className="table-wrapper" role="region" aria-label="Campaigns" tabIndex={0}><table>
            <thead><tr>{['Campaign', 'Got', 'Given to people', 'Remaining', 'Returned', 'Damaged or missing', 'Status'].map(c => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{d.campaigns.map(c => <tr key={c.id}><th scope="row"><Link href={`/admin/campaigns/${c.id}#stock`}>{c.name}</Link></th><td data-label="Got">{showNumber(c.allocated)}</td><td data-label="Given to people">{showNumber(c.given)}</td><td data-label="Remaining">{showNumber(c.remaining)}</td><td data-label="Returned">{showNumber(c.returned)}</td><td data-label="Damaged or missing">{showNumber(c.lost)}</td>
              <td data-label="Status">{STATUS[c.status]}{c.closed ? ', stock closed' : c.status === 'COMPLETED' || c.status === 'ARCHIVED' ? ', stock not closed' : ''}</td></tr>)}</tbody>
          </table></div>}
          <p><Link href="/admin/reports/stock-reconciliation">All campaigns, gift by gift</Link></p>
        </section>
      </div>}
    </>
  );
}
