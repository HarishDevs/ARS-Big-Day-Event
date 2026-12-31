import type { Page } from '@bigday/shared-types';
import { useEffect, useState } from 'react';
import { api, messageOf } from '@/lib/api';

/** Every entry of a list, for a box to choose from. Fetches page after page, so that none is missing without notice. */
export function useAll<T>(path: string): { items: T[] | null; error: string } {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const stop = new AbortController();
    void (async () => {
      const all: T[] = [];
      for (let page = 1; ; page++) {
        const part = await api<Page<T>>(`${path}${path.includes('?') ? '&' : '?'}pageSize=100&page=${page}`, { signal: stop.signal });
        all.push(...part.items);
        if (!part.items.length || all.length >= part.total) break;
      }
      setItems(all);
    })().catch(e => { if (!stop.signal.aborted) setError(messageOf(e)); });
    return () => stop.abort();
  }, [path]);
  return { items, error };
}
