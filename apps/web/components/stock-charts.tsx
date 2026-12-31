'use client';
import Link from 'next/link';
import { useState } from 'react';
import { showNumber } from '@/lib/amounts';
import { ceiling } from './daily-chart';

const short = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' });
const full = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const at = (month: string) => new Date(`${month}-01T00:00:00Z`);

export interface Series { label: string; colour: string; values: number[] }
/** One or two columns for each month, with the numbers as a table below. */
export function MonthChart({ id, title, text, months, series, show = showNumber, empty }: { id: string; title: string; text: string; months: string[]; series: Series[]; show?: (n: number) => string; empty: string }) {
  const [on, setOn] = useState<number | null>(null);
  const top = ceiling(Math.max(...series.flatMap(s => s.values), 0)), some = series.some(s => s.values.some(Boolean));
  return (
    <section className="panel" aria-labelledby={id}>
      <div><h2 id={id}>{title}</h2><p className="muted">{text}</p></div>
      {!some ? <p>{empty}</p> : <>
        {series.length > 1 && <p className="chart-key" aria-hidden="true">{series.map(s => <span key={s.label}><i style={{ background: s.colour }} />{s.label}</span>)}</p>}
        <div className="chart" role="img" aria-label={`${series.map(s => `${s.label}: ${show(s.values.reduce((a, b) => a + b, 0))}`).join(', ')} in ${months.length} months. The table below has every month.`}>
          <div className="scale" aria-hidden="true"><span>{show(top)}</span><span>{show(top / 2)}</span><span>0</span></div>
          <div className="plot" onPointerLeave={() => setOn(null)}>
            {months.map((m, i) => (
              <div key={m} className={`day ${on === i ? 'on' : ''}`} onPointerEnter={() => setOn(i)} onPointerDown={() => setOn(i)}>
                {series.map(s => <div key={s.label} className="bar" style={{ height: `${(Math.max(0, s.values[i]!) / top) * 100}%`, background: s.colour }} />)}
                {(months.length - 1 - i) % 2 === 0 && <span className="tick">{short.format(at(m))}</span>}
              </div>
            ))}
            {on !== null && <div className="tip" style={{ left: `clamp(110px, ${((on + 0.5) / months.length) * 100}%, calc(100% - 110px))` }}>{short.format(at(months[on]!))}: {series.map(s => <span key={s.label}><b>{show(s.values[on]!)}</b> {series.length > 1 && `${s.label.toLowerCase()} `}</span>)}</div>}
          </div>
        </div>
        <details><summary>Show as a table</summary>
          <table className="small-table"><thead><tr><th>Month</th>{series.map(s => <th key={s.label}>{s.label}</th>)}</tr></thead>
            <tbody>{months.map((m, i) => <tr key={m}><th scope="row">{full.format(at(m))}</th>{series.map(s => <td key={s.label}>{show(s.values[i]!)}</td>)}</tr>)}</tbody></table></details>
      </>}
    </section>
  );
}

/** Bars side by side in length, each with its number, so that no hovering is needed. */
export function LengthChart({ id, title, text, rows, keys, empty }: { id: string; title: string; text: string; rows: { id: string; name: string; href: string; parts: number[]; note: string }[]; keys?: { label: string; colour: string }[]; empty: string }) {
  const most = Math.max(1, ...rows.map(r => r.parts.reduce((a, b) => a + b, 0)));
  return (
    <section className="panel" aria-labelledby={id}>
      <div><h2 id={id}>{title}</h2><p className="muted">{text}</p></div>
      {!rows.length ? <p>{empty}</p> : <>
        {keys && <p className="chart-key" aria-hidden="true">{keys.map(k => <span key={k.label}><i style={{ background: k.colour }} />{k.label}</span>)}</p>}
        <ul className="lengths">{rows.map(r => (
          <li key={r.id}><Link href={r.href}>{r.name}</Link><span>{r.note}</span>
            <div aria-hidden="true">{r.parts.map((n, i) => n > 0 && <i key={i} style={{ width: `${(n / most) * 100}%`, background: keys?.[i]?.colour ?? 'var(--blue)' }} />)}</div></li>
        ))}</ul>
      </>}
    </section>
  );
}
