'use client';
import { ROLES, type ImportResult } from '@bigday/shared-types';
import { MAX_IMPORT } from '@bigday/validation';
import Link from 'next/link';
import { useId, useState } from 'react';
import { mayLeave, useUnsaved } from '@/components/form';
import { Icon } from '@/components/icon';
import { showNumber } from '@/lib/amounts';
import { api, messageOf } from '@/lib/api';
import { saveCsv } from '@/lib/csv-file';
import { parts } from '@/lib/given-file';
import { LIST_FILES, readListFile, type ListKind, type ListLine } from '@/lib/list-file';

const WORDS = {
  dealers: { one: 'dealer', title: 'Add dealers from a file', known: 'code' },
  users: { one: 'user', title: 'Add users from a file', known: 'mobile number' },
} as const;
type Checked = ListLine & { found?: ImportResult };
type Totals = { added: number; changed: number; failed: Checked[]; stopped: string | null };

/** Adds dealers or users from a CSV file: choose, look at what will happen, save. */
export function ListImport({ kind }: { kind: ListKind }) {
  const { one, title, known } = WORDS[kind], columns = LIST_FILES[kind].columns.map(c => c.label), many = (n: number) => `${showNumber(n)} ${one}${n === 1 ? '' : 's'}`;
  const id = useId();
  const [lines, setLines] = useState<Checked[] | null>(null);
  const [update, setUpdate] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [totals, setTotals] = useState<Totals | null>(null);
  const of = (...results: ImportResult['result'][]) => lines?.filter(l => l.found && results.includes(l.found.result)) ?? [];
  const fresh = of('NEW'), changed = of('CHANGED'), same = of('SAME');
  // A mistake in the line of somebody who is left as they are does not matter.
  const bad = lines?.filter(l => l.errors.length || (l.found?.result === 'ERROR' && (update || !l.found.exists))) ?? [];
  const left = lines?.filter(l => l.found?.exists && !update && l.found.result !== 'SAME').length ?? 0;
  const todo = [...fresh, ...(update ? changed : [])];
  useUnsaved(busy !== null || (!!todo.length && !totals));

  /** Sends the lines part by part. */
  async function send(all: Checked[], check: boolean, word: string, seen: (line: Checked, result: ImportResult) => void) {
    let done = 0;
    for (const part of parts(all, MAX_IMPORT)) {
      setBusy(`${word} ${showNumber(done)} of ${showNumber(all.length)}…`);
      const results = await api<ImportResult[]>(`/admin/${kind}/import`, { method: 'POST', body: { items: part.map(l => l.item), update: check || update, check } });
      part.forEach((line, i) => seen(line, results[i]!));
      done += part.length;
    }
  }
  async function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    if (!mayLeave()) { input.value = ''; return; }
    setLines(null); setError(''); setTotals(null);
    try {
      if (file.size > 3_000_000) throw new Error('This file is larger than 3 MB.');
      const read: Checked[] = readListFile(await file.text(), kind);
      await send(read.filter(l => l.item), true, 'Checking', (line, result) => { line.found = result; if (result.result === 'ERROR') line.errors = []; });
      setLines(read);
    } catch (e) { setError(e instanceof Error ? e.message : messageOf(e)); }
    setBusy(null);
    input.value = '';
  }
  /** What is saved stays saved: sending the same file again adds nobody twice. */
  async function save() {
    const sum: Totals = { added: 0, changed: 0, failed: [], stopped: null };
    setTotals(null);
    try {
      await send(todo, false, 'Saving', (line, result) => {
        if (result.result === 'NEW') sum.added++; else if (result.result === 'CHANGED') sum.changed++; else if (result.result === 'ERROR') sum.failed.push({ ...line, found: result });
      });
    } catch (e) { sum.stopped = messageOf(e); }
    setBusy(null); setTotals(sum);
  }
  const wrong = (l: Checked) => [...l.errors, l.found?.message].filter(Boolean).join(' ');
  return (
    <>
      <Link className="back" href={`/admin/${kind}`}>All {kind}</Link>
      <h1>{title}</h1>
      <section className="panel" aria-labelledby="one"><h2 id="one">1. File</h2>
        <p>Fill in the template and save it as “CSV UTF-8”. {kind === 'dealers' ? 'Only the code and the name are needed. A code cannot be changed later.' : `Role is ${Object.values(ROLES).filter(r => r !== ROLES.SUPER_ADMIN).join(', ')}. Coordinators also need the codes of their dealers, with a space between them. Super Admins are added one by one on the Users page.`}</p>
        <div><button type="button" className="button quiet" onClick={() => saveCsv(`big-day-${kind}.csv`, [columns])}><Icon name="download" />Download the template</button></div>
        <div className="field"><label htmlFor={id}>Your file</label><input id={id} type="file" accept=".csv,text/csv" disabled={busy !== null} aria-describedby={`${id}-error`} onChange={e => void choose(e.currentTarget)} />
          <span id={`${id}-error`} className="error" role="alert">{error}</span></div>
        {!lines && <p role="status">{busy}</p>}
      </section>
      {lines && <section className="panel" aria-labelledby="two"><h2 id="two">2. Check and save</h2>
        <div role="status"><ul>
          <li><b>{many(fresh.length)}</b> will be added.</li>
          {update && <li><b>{many(changed.length)}</b> will be changed.</li>}
          {left > 0 && <li><b>{many(left)}</b> with this {known} {left === 1 ? 'exists already and stays as it is' : 'exist already and stay as they are'}.</li>}
          {same.length > 0 && <li><b>{many(same.length)}</b> {same.length === 1 ? 'is' : 'are'} saved exactly like this already.</li>}
          {bad.length > 0 && <li><b>{showNumber(bad.length)}</b> {bad.length === 1 ? 'line has a mistake and is' : 'lines have mistakes and are'} left out.</li>}
        </ul></div>
        {lines.some(l => l.found?.exists) && !totals && <label className="check"><input type="checkbox" checked={update} disabled={busy !== null} onChange={e => setUpdate(e.target.checked)} />Also change {kind} that exist already. Empty cells change nothing{kind === 'users' && '; dealer codes replace the ones they have'}.</label>}
        <Mistakes lines={bad} wrong={wrong} columns={columns} name={`big-day-${kind}-to-correct.csv`} />
        {!totals && todo.length > 0 && <div><button type="button" className="button" disabled={busy !== null} onClick={() => void save()}>{busy ?? `Save ${many(todo.length)}`}</button></div>}
        {totals && <p className={`notice-line ${totals.stopped || totals.failed.length ? 'bad' : ''}`} role="alert">{many(totals.added)} added{totals.changed > 0 && `, ${showNumber(totals.changed)} changed`}.{totals.failed.length > 0 && ` ${showNumber(totals.failed.length)} could not be saved, see below.`}{totals.stopped && ` The rest was not saved. ${totals.stopped} Choose the file again to go on: nobody is added twice.`}</p>}
        {totals && <Mistakes lines={totals.failed} wrong={wrong} columns={columns} name={`big-day-${kind}-not-saved.csv`} />}
        {totals && <p><Link href={`/admin/${kind}`}>See the list</Link></p>}
      </section>}
    </>
  );
}

function Mistakes({ lines, wrong, columns, name }: { lines: Checked[]; wrong: (line: Checked) => string; columns: string[]; name: string }) {
  if (!lines.length) return null;
  return (
    <>
      <div className="table-wrapper" role="region" aria-label="Lines with mistakes" tabIndex={0}><table>
        <thead><tr><th>Line</th><th>Name</th><th>What is wrong</th></tr></thead>
        <tbody>{lines.slice(0, 50).map(l => <tr key={l.line}><th scope="row">{l.line}</th><td data-label="Name">{l.name || '–'}</td><td data-label="What is wrong">{wrong(l)}</td></tr>)}</tbody>
      </table></div>
      {lines.length > 50 && <p className="muted">These are the first 50.</p>}
      <div><button type="button" className="button quiet" onClick={() => saveCsv(name, [[...columns, 'What is wrong'], ...lines.map(l => [...l.cells, wrong(l)])])}><Icon name="download" />Download these lines</button></div>
    </>
  );
}
