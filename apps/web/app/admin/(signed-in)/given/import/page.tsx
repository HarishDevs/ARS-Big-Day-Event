'use client';
import Link from 'next/link';
import { useId, useState } from 'react';
import { CampaignChoice, useChosenDealer } from '@/components/campaign-choice';
import { useForm, useUnsaved } from '@/components/form';
import { Icon } from '@/components/icon';
import { showNumber } from '@/lib/amounts';
import { api, ApiError, messageOf } from '@/lib/api';
import { today } from '@/lib/dates';
import { FILE_COLUMNS, parts, readGivenFile, type FileItem, type FileLine } from '@/lib/given-file';

const cell = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
const safe = (text: string) => cell(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);
function save(name: string, rows: string[][]) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(r => r.map(safe).join(',')).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
type Result = { saved: number; already: number; stopped: string | null };

export default function ImportPage() {
  const form = useForm(), id = useId();
  const [place, setPlace] = useState({ campaignId: '', dealerId: '' });
  const [lines, setLines] = useState<FileLine[] | null>(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const dealer = useChosenDealer(place.campaignId, place.dealerId);
  const good = lines?.filter((l): l is FileLine & { item: FileItem } => !!l.item) ?? [], bad = lines?.filter(l => !l.item) ?? [];
  useUnsaved(progress !== null || (!!good.length && !result));

  async function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    setLines(null); setError(''); setResult(null);
    if (!file || !dealer) return;
    try {
      if (file.size > 3_000_000) throw new Error('This file is larger than 3 MB.');
      setLines(await readGivenFile(await file.text(), { campaignId: place.campaignId, dealerId: dealer.id, gifts: dealer.gifts, today: today() }));
    } catch (e) { setError(e instanceof Error ? e.message : messageOf(e)); }
    input.value = '';
  }
  /** Part by part. What is saved stays saved, and is not counted again when the same file is sent again. */
  async function send() {
    const done: Result = { saved: 0, already: 0, stopped: null };
    setProgress(0); setResult(null); setError('');
    let sent = 0;
    for (const part of parts(good)) {
      try {
        const reply = await api<{ saved: number; already: number }>('/admin/distributions', { method: 'POST', body: { campaignId: place.campaignId, dealerId: dealer!.id, items: part.map(l => l.item) } });
        done.saved += reply.saved; done.already += reply.already; sent += part.length;
        setProgress(sent);
      } catch (e) {
        const where = e instanceof ApiError ? Object.entries(e.fields).slice(0, 5).map(([place, text]) => { const line = part[Number(/^items\.(\d+)/.exec(place)?.[1])]; return line ? `Line ${line.line}: ${text}` : text; }) : [];
        done.stopped = [messageOf(e), ...where].join(' ');
        break;
      }
    }
    setProgress(null); setResult(done);
  }
  return (
    <>
      <Link className="back" href="/admin/given">Back to gifts without a spin</Link>
      <h1>Enter from a file</h1>
      <p>For many gifts at once, such as a list kept on paper or in Excel.</p>
      <section className="panel" aria-labelledby="one"><h2 id="one">1. Campaign</h2>
        <CampaignChoice form={form} {...place} onChange={part => { setPlace({ ...place, ...part }); setLines(null); setResult(null); setError(''); }} />
      </section>
      <section className="panel" aria-labelledby="two"><h2 id="two">2. File</h2>
        {!dealer ? <p>Choose the campaign first.</p> : <>
          <p>Fill in the template and save it as “CSV UTF-8”. Dates look like 31-12-2026. Type is Customer, Employee, Dealer staff, Guest or Other.</p>
          <div><button type="button" className="button quiet" onClick={() => save('big-day-gifts-given.csv', [[...FILE_COLUMNS]])}><Icon name="download" />Download the template</button></div>
          <details><summary>Gift codes of this campaign</summary>
            <table className="small-table"><thead><tr><th>Gift</th><th>Code</th><th>Left</th></tr></thead><tbody>{dealer.gifts.map(g => <tr key={g.id}><th scope="row">{g.name}</th><td>{g.code}</td><td>{showNumber(g.available)}</td></tr>)}</tbody></table></details>
          <div className="field"><label htmlFor={id}>Your file</label><input id={id} type="file" accept=".csv,text/csv" disabled={progress !== null} aria-describedby={`${id}-error`} onChange={e => void choose(e.currentTarget)} />
            <span id={`${id}-error`} className="error" role="alert">{error}</span></div>
        </>}
      </section>
      {lines && <section className="panel" aria-labelledby="three"><h2 id="three">3. Check and save</h2>
        <p role="status"><b>{showNumber(good.length)}</b> of {showNumber(lines.length)} lines are fine{good.length > 0 && `, ${showNumber(good.reduce((n, l) => n + l.item.quantity, 0))} gifts in all`}.{bad.length > 0 && ` ${showNumber(bad.length)} cannot be saved.`}</p>
        {bad.length > 0 && <>
          <div className="table-wrapper" role="region" aria-label="Lines with mistakes" tabIndex={0}><table>
            <thead><tr><th>Line</th><th>Name</th><th>What is wrong</th></tr></thead>
            <tbody>{bad.slice(0, 50).map(l => <tr key={l.line}><th scope="row">{l.line}</th><td data-label="Name">{l.cells[3] || '–'}</td><td data-label="What is wrong">{l.errors.join(' ')}</td></tr>)}</tbody>
          </table></div>
          {bad.length > 50 && <p className="muted">These are the first 50.</p>}
          <div><button type="button" className="button quiet" onClick={() => save('big-day-lines-to-correct.csv', [[...FILE_COLUMNS, 'What is wrong'], ...bad.map(l => [...l.cells, l.errors.join(' ')])])}><Icon name="download" />Download these lines</button></div>
        </>}
        {result && <p className={`notice-line ${result.stopped ? 'bad' : ''}`} role="alert">{showNumber(result.saved)} saved{result.already > 0 && `, ${showNumber(result.already)} were already saved before`}.{result.stopped && ` The rest was not saved. ${result.stopped} Correct it and choose the file again: what is saved does not count twice.`}</p>}
        {good.length > 0 && !(result && !result.stopped) && <div><button type="button" className="button" disabled={progress !== null} onClick={() => void send()}>{progress === null ? `Save ${showNumber(good.length)} ${good.length === 1 ? 'line' : 'lines'}` : `Saving, ${showNumber(progress)} of ${showNumber(good.length)}…`}</button></div>}
        {result && !result.stopped && <p><Link href="/admin/given">See the list</Link></p>}
      </section>}
    </>
  );
}
