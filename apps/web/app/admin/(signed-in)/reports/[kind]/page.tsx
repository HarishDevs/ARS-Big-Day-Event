'use client';
import { reportInfo, REPORTS, type ReportCell, type ReportColumn, type ReportFile, type ReportKind, type ReportPage } from '@bigday/shared-types';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useState } from 'react';
import { DeleteDialog, useMayDelete, type Doomed } from '@/components/delete-dialog';
import { Toast } from '@/components/form';
import { Filter, Results, Search, useQuery } from '@/components/list';
import { ScopeFilters } from '@/components/scope-filters';
import { Icon } from '@/components/icon';
import { api, messageOf } from '@/lib/api';
import { showDate } from '@/lib/dates';
import { useAdmin } from '../../layout';

const show = (value: ReportCell, { type }: ReportColumn) => (value === null || value === '' ? '–' : type === 'date' ? showDate(String(value)) : typeof value === 'number' ? value.toLocaleString('en-IN') : value);

function Report({ kind }: { kind: ReportKind }) {
  const info = reportInfo(kind);
  const params = useSearchParams();
  const start = (name: string) => params.get(name) ?? '';
  const list = useQuery<ReportPage>(`/admin/reports/${kind}`, {
    search: '', ...(info.dates && { from: '', to: '' }), ...(info.scope && { campaignId: start('campaignId'), dealerId: start('dealerId') }),
    ...(info.choice && { choice: start('choice') || (info.choice.all ? '' : Object.keys(info.choice.options)[0]!) }),
  });
  const mayDelete = useMayDelete();
  const [doomed, setDoomed] = useState<Doomed | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const clear = useCallback(() => setNotice(''), []);

  async function download() {
    setBusy(true); setError('');
    try {
      const { page: _, ...filters } = list.query;
      const file = await api<ReportFile>(`/admin/reports/${kind}/export`, { method: 'POST', body: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([file.content], { type: 'text/csv;charset=utf-8' }));
      link.download = file.fileName;
      link.click();
      // Some browsers start the download a moment later.
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      setNotice(`Downloaded ${file.rows.toLocaleString('en-IN')} ${file.rows === 1 ? 'line' : 'lines'}.`);
    } catch (e) { setError(messageOf(e)); }
    setBusy(false);
  }
  const columns = list.result?.columns ?? [];
  return (
    <>
      <Link className="back" href="/admin/reports">All reports</Link>
      <div className="title-row"><h1>{info.label}</h1>
        <button type="button" className="button quiet" disabled={busy || !list.result?.total} onClick={() => void download()}>{busy ? 'Preparing…' : <><Icon name="download" />Download for Excel</>}</button></div>
      <p className="muted">{info.about}{info.mobiles && ' It has customers’ full mobile numbers, so share the download with care.'}</p>
      <div className="filters">
        <Search list={list} placeholder={info.search} />
        {info.scope && <ScopeFilters list={list} />}
        {info.choice && <Filter list={list} name="choice" label={info.choice.label} all={info.choice.all} options={info.choice.options} />}
        {info.dates && <>
          <label className="field">{info.dates} from<input type="date" value={list.query.from ?? ''} max={list.query.to || undefined} onChange={e => list.filter({ from: e.target.value })} /></label>
          <label className="field">{info.dates} until<input type="date" value={list.query.to ?? ''} min={list.query.from || undefined} onChange={e => list.filter({ to: e.target.value })} /></label>
        </>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <Toast message={notice} onDone={clear} />
      {list.result && <p role="status">{list.result.total.toLocaleString('en-IN')} {list.result.total === 1 ? 'line' : 'lines'}</p>}
      <div className={`report ${columns.length > 8 ? 'many' : ''}`}>
        <Results list={list} label={info.label} columns={columns.map(c => c.label)} empty="Nothing matches." row={(cells: ReportCell[], line) => (
          <tr key={line}>
            {cells.map((value, i) => { const column = columns[i]!; return i
              ? <td key={column.label} data-label={column.label} className={column.type}>{show(value, column)}</td>
              : <th key={column.label} scope="row" className={column.type}>{show(value, column)}</th>; })}
            <td className="actions">{mayDelete && list.result?.customers?.[line] && <button type="button" className="link danger" aria-label={`Delete ${cells[0]}`} onClick={() => setDoomed({ kind: 'customers', id: list.result!.customers![line]! })}>Delete</button>}</td>
          </tr>
        )} />
      </div>
      {doomed && <DeleteDialog {...doomed} onClose={() => setDoomed(null)} onDeleted={message => { setDoomed(null); setNotice(message); list.reload(); }} />}
    </>
  );
}
function Chosen() {
  const { kind } = useParams<{ kind: string }>();
  const { permissions } = useAdmin();
  if (!Object.hasOwn(REPORTS, kind) || !permissions.includes(reportInfo(kind as ReportKind).permission)) return <><h1>No such report</h1><p><Link href="/admin/reports">See all reports</Link></p></>;
  return <Report key={kind} kind={kind as ReportKind} />;
}
export default function ReportPageView() {
  return <Suspense fallback={<p role="status">Loading…</p>}><Chosen /></Suspense>;
}
