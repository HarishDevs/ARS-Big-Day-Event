'use client';
import type { Page } from '@bigday/shared-types';
import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icon';
import { api, messageOf } from '@/lib/api';

/** Loads something and loads it again when a filter changes. */
export function useQuery<R>(path: string, start: Record<string, string>) {
  const [query, setQuery] = useState({ ...start, page: '1' } as Record<string, string>);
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
  return {
    query, result, loading, error,
    filter: (change: Record<string, string>) => setQuery(q => ({ ...q, page: '1', ...change })),
    goTo: (page: number) => setQuery(q => ({ ...q, page: String(page) })),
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

export function Results<T>({ list, label, columns, empty, row }: { list: List<T>; label: string; columns: string[]; empty: string; row: (item: T, index: number) => ReactNode }) {
  const { result, loading, error } = list;
  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  // The last item of the last page can go away, such as a gift that was handed over.
  const beyond = !!result && !loading && result.page > pages;
  useEffect(() => { if (beyond) list.goTo(pages); }, [beyond, pages]);
  return (
    <>
      {error && <p className="error" role="alert">{error} <button type="button" className="link" onClick={list.reload}>Try again</button></p>}
      {result && (
        <div className="table-wrapper" role="region" aria-label={label} aria-busy={loading} tabIndex={0}>
          <table>
            <thead><tr>{columns.map(c => <th key={c}>{c}</th>)}<th><span className="hidden">Actions</span></th></tr></thead>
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
