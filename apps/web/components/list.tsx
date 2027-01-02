'use client';
import type { Page } from '@bigday/shared-types';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icon';
import { api, messageOf } from '@/lib/api';

/** The filters that differ from the standard ones. Never the search text: it can be a customer's name or number, and addresses are kept in histories. */
const addressOf = (query: Record<string, string>, start: Record<string, string>) =>
  new URLSearchParams(Object.entries(query).filter(([k, v]) => k !== 'search' && v !== (k === 'page' ? '1' : start[k]))).toString();
const fromAddress = (address: string, start: Record<string, string>): Record<string, string> => {
  const params = new URLSearchParams(address), page = params.get('page') ?? '';
  return { ...start, ...Object.fromEntries(Object.keys(start).filter(k => k !== 'search' && params.has(k)).map(k => [k, params.get(k)!])), page: /^[1-9]\d{0,5}$/.test(page) ? page : '1' };
};

/** Loads something and loads it again when a filter changes. The filters stand in the address, so that Back, a refresh and a link keep them. */
export function useQuery<R>(path: string, start: Record<string, string>) {
  const address = useSearchParams().toString();
  const [standard] = useState(start);
  const [query, setQuery] = useState(() => fromAddress(address, standard));
  const latest = useRef(query), written = useRef(address);
  function change(next: Record<string, string>) {
    latest.current = next;
    setQuery(next);
    written.current = addressOf(next, standard);
    history.replaceState(null, '', `${location.pathname}${written.current && `?${written.current}`}`);
  }
  // Someone followed a link to this page while it was open, such as its name in the menu.
  useEffect(() => {
    if (address === written.current || address !== new URLSearchParams(location.search).toString()) return;
    written.current = address;
    latest.current = fromAddress(address, standard);
    setQuery(latest.current);
  }, [address, standard]);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<R | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const stop = new AbortController();
    const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value));
    setLoading(true);
    // Waits for a pause in typing.
    const timer = setTimeout(async () => {
      try {
        setResult(await api<R>(`${path}?${params}`, { signal: stop.signal }));
        setError('');
      } catch (failure) {
        if (stop.signal.aborted) return;
        setError(messageOf(failure));
      }
      setLoading(false);
    }, query.search ? 250 : 0);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [path, query, version]);
  // A phone at the counter goes to sleep between customers. What it shows on waking must not be old.
  const loadedAt = useRef(0);
  useEffect(() => { loadedAt.current = Date.now(); }, [result]);
  useEffect(() => {
    const wake = () => { if (document.visibilityState === 'visible' && Date.now() - loadedAt.current > 30_000) setVersion(v => v + 1); };
    document.addEventListener('visibilitychange', wake);
    return () => document.removeEventListener('visibilitychange', wake);
  }, []);
  return {
    query, result, loading, error,
    /** Whether anything but the page differs from how the list opens. */
    filtered: Object.entries(standard).some(([k, v]) => (query[k] ?? '') !== v),
    filter: (part: Record<string, string>) => change({ ...latest.current, page: '1', ...part }),
    clear: () => change({ ...standard, page: '1' }),
    goTo: (page: number) => change({ ...latest.current, page: String(page) }),
    reload: () => setVersion(v => v + 1),
  };
}
export type Query<R> = ReturnType<typeof useQuery<R>>;
export type Filters = Pick<Query<unknown>, 'query' | 'filter'>;
/** One page of a list. */
export const useList = <T,>(path: string, start: Record<string, string>) => useQuery<Page<T>>(path, start);
export type List<T> = Query<Page<T>>;

export function Search({ list, placeholder }: { list: Filters; placeholder: string }) {
  return <label className="field">Search<span className="search-box"><Icon name="search" /><input type="search" value={list.query.search ?? ''} maxLength={100} placeholder={placeholder} onChange={e => list.filter({ search: e.target.value })} /></span></label>;
}
export function Filter({ list, name, label, all, options }: { list: Filters; name: string; label: string; all?: string | undefined; options: Record<string, string> }) {
  return (
    <label className="field">{label}
      <select value={list.query[name] ?? ''} onChange={e => list.filter({ [name]: e.target.value })}>
        {all && <option value="">{all}</option>}
        {Object.entries(options).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
  );
}
export const ACTIVE_OPTIONS = { ACTIVE: 'Active', INACTIVE: 'Inactive' };
export const Badge = ({ status }: { status: 'ACTIVE' | 'INACTIVE' }) => <span className={`badge ${status === 'ACTIVE' ? 'good' : ''}`}>{ACTIVE_OPTIONS[status]}</span>;

export function Results<T>({ list, label, columns, empty, row }: { list: List<T>; label: string; columns: string[]; empty: ReactNode; row: (item: T, index: number) => ReactNode }) {
  const { result, loading, error } = list;
  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  // The last item of the last page can go away, such as a gift that was handed over.
  const beyond = !!result && !loading && result.page > pages;
  useEffect(() => { if (beyond) list.goTo(pages); }, [beyond, pages]);
  return (
    <>
      {error && <p className="error" role="alert">{error} <button type="button" className="link" onClick={list.reload}>Try again</button> {list.filtered && <button type="button" className="link" onClick={list.clear}>Clear filters</button>}</p>}
      {result && (
        <div className="list-head">
          <p role="status">{result.total > 0 && !beyond && `Showing ${((result.page - 1) * result.pageSize + 1).toLocaleString('en-IN')} to ${((result.page - 1) * result.pageSize + result.items.length).toLocaleString('en-IN')} of ${result.total.toLocaleString('en-IN')}`}</p>
          {list.filtered && <button type="button" className="link" onClick={list.clear}><Icon name="close" />Clear filters</button>}
          <button type="button" className="link" disabled={loading} onClick={list.reload}><Icon name="spin" />Refresh</button>
        </div>
      )}
      {result && (
        <div className="table-wrapper" role="region" aria-label={label} aria-busy={loading} tabIndex={0}>
          <table>
            <thead><tr>{columns.map((c, i) => <th key={i}>{c}</th>)}<th><span className="hidden">Actions</span></th></tr></thead>
            <tbody>{result.items.map(row)}</tbody>
          </table>
          {!result.items.length && <p className="empty"><Icon name="search" />{Object.entries(list.query).some(([k, v]) => k !== 'page' && v) ? empty : 'Nothing here yet.'}</p>}
        </div>
      )}
      {!result && loading && <p role="status">Loading…</p>}
      {result && (pages > 1 || result.page > 1) && (
        <nav className="pager" aria-label="Pages">
          <button type="button" className="button quiet" disabled={result.page <= 1} onClick={() => list.goTo(result.page - 1)}><Icon name="back" />Previous</button>
          <span>Page {result.page} of {pages}</span>
          <button type="button" className="button quiet" disabled={result.page >= pages} onClick={() => list.goTo(result.page + 1)}>Next<Icon name="next" /></button>
        </nav>
      )}
    </>
  );
}
