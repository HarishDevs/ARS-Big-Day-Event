'use client';
import { useState } from 'react';

const short = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const full = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const number = (n: number) => n.toLocaleString('en-IN');
/** The next round number, always even so that the middle line is a whole number too. */
export function ceiling(max: number): number {
  if (max <= 2) return 2;
  const unit = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 6, 8, 10].map(n => n * unit).find(n => n >= max && n % 2 === 0) ?? 10 * unit;
}

export function DailyChart({ days }: { days: { day: string; customers: number }[] }) {
  const [on, setOn] = useState<number | null>(null);
  const top = ceiling(Math.max(...days.map(d => d.customers)));
  const best = days.reduce((a, b) => (b.customers > a.customers ? b : a));
  const total = days.reduce((sum, d) => sum + d.customers, 0);
  const shown = on === null ? null : days[on]!;
  return (
    <section className="panel" aria-labelledby="daily-title">
      <div><h2 id="daily-title">Customers per day</h2><p className="muted">Registrations in the last {days.length} days</p></div>
      <div className="chart" role="img" aria-label={total ? `${number(total)} customers in ${days.length} days. The busiest day was ${full.format(new Date(best.day))} with ${number(best.customers)}.` : `No customers in the last ${days.length} days.`}>
        <div className="scale" aria-hidden="true"><span>{number(top)}</span><span>{number(top / 2)}</span><span>0</span></div>
        <div className="plot" onPointerLeave={() => setOn(null)}>
          {days.map((d, i) => (
            <div key={d.day} className={`day ${on === i ? 'on' : ''}`} onPointerEnter={() => setOn(i)} onPointerDown={() => setOn(i)}>
              <div className="bar" style={{ height: `${(d.customers / top) * 100}%` }} />
              {(days.length - 1 - i) % 3 === 0 && <span className="tick">{short.format(new Date(d.day))}</span>}
            </div>
          ))}
          {shown && <div className="tip" style={{ left: `clamp(60px, ${((on! + 0.5) / days.length) * 100}%, calc(100% - 60px))` }}><b>{number(shown.customers)}</b> {full.format(new Date(shown.day))}</div>}
        </div>
      </div>
      <details>
        <summary>Show as a table</summary>
        <table className="small-table"><thead><tr><th>Day</th><th>Customers</th></tr></thead>
          <tbody>{days.map(d => <tr key={d.day}><th scope="row">{full.format(new Date(d.day))}</th><td>{number(d.customers)}</td></tr>)}</tbody></table>
      </details>
    </section>
  );
}
