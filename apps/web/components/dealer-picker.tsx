'use client';
import type { DealerSummary, Page } from '@bigday/shared-types';
import { useEffect, useState } from 'react';
import { api, messageOf } from '@/lib/api';

export type PickedDealer = Pick<DealerSummary, 'id' | 'code' | 'name'>;
export function DealerPicker({ legend, single = false, activeOnly = false, chosen, onChange, error }: { legend: string; single?: boolean; activeOnly?: boolean; chosen: PickedDealer[]; onChange: (dealers: PickedDealer[]) => void; error?: string | undefined }) {
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<Page<DealerSummary> | null>(null);
  const [failure, setFailure] = useState('');
  useEffect(() => {
    const stop = new AbortController();
    const timer = setTimeout(() => {
      api<Page<DealerSummary>>(`/admin/dealers?${new URLSearchParams({ search, pageSize: '20', ...(activeOnly && { status: 'ACTIVE' }) })}`, { signal: stop.signal })
        .then(page => { setFound(page); setFailure(''); }, e => { if (!stop.signal.aborted) setFailure(messageOf(e)); });
    }, search ? 250 : 0);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [search, activeOnly]);
  const has = (id: string) => chosen.some(d => d.id === id);
  // Dealers that are or were chosen stay listed, even when the search does not match them: one that was unticked by mistake must not vanish.
  const [first] = useState(chosen);
  const kept = [...first, ...chosen.filter(d => !first.some(f => f.id === d.id))];
  const list = [...kept, ...(found?.items.filter(d => !kept.some(k => k.id === d.id)) ?? [])];
  return (
    <fieldset>
      <legend>{legend}</legend>
      <input type="search" aria-label="Search dealers" placeholder="Search dealers" value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }} />
      <div className="options">
        {list.map(({ id, code, name }) => (
          <label key={id} className="check">
            <input type="checkbox" checked={has(id)} onChange={() => onChange(has(id) ? chosen.filter(d => d.id !== id) : single ? [{ id, code, name }] : [...chosen, { id, code, name }])} />{name} ({code})
          </label>
        ))}
        {found && !list.length && <p>{search ? 'No dealers match.' : 'There are no dealers yet.'}</p>}
        {found && found.total > found.items.length && <p>Search to see more dealers.</p>}
        {failure && <p className="error" role="alert">{failure}</p>}
      </div>
      <p className="error" role="alert">{error}</p>
    </fieldset>
  );
}
