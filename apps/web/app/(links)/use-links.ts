'use client';
import type { CustomerLinks } from '@bigday/shared-types';
import { useEffect, useState } from 'react';
import { api, messageOf } from '@/lib/api';

/** The links that a Super Admin saved under Settings. */
export function useLinks() {
  const [links, setLinks] = useState<CustomerLinks | null>(null);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  useEffect(() => {
    const stop = new AbortController();
    setError('');
    api<CustomerLinks>('/play/links', { signal: stop.signal }).then(setLinks, e => { if (!stop.signal.aborted) setError(messageOf(e)); });
    return () => stop.abort();
  }, [round]);
  return { links, error, retry: () => setRound(n => n + 1) };
}
