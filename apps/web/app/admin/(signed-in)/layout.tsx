'use client';
import type { AdminProfile, PermissionCode } from '@bigday/shared-types';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError, messageOf } from '@/lib/api';

const AdminContext = createContext<AdminProfile | null>(null);
export const useAdmin = () => useContext(AdminContext)!;

/** Any one of the permissions is enough. */
const PAGES: { href: string; label: string; permission?: PermissionCode | PermissionCode[] }[] = [
  { href: '/admin', label: 'Home' },
  { href: '/admin/collections', label: 'Gift collection', permission: 'collections.issue' },
  { href: '/admin/stock', label: 'Stock', permission: 'inventory.view' },
  { href: '/admin/reports', label: 'Reports', permission: ['reports.view', 'salesforce.view', 'audit.view'] },
  { href: '/admin/campaigns', label: 'Campaigns', permission: 'campaigns.view' },
  { href: '/admin/gifts', label: 'Gifts', permission: 'gifts.view' },
  { href: '/admin/dealers', label: 'Dealers', permission: 'dealers.view' },
  { href: '/admin/branding', label: 'Branding', permission: 'branding.manage' },
  { href: '/admin/salesforce', label: 'Salesforce', permission: 'salesforce.view' },
  { href: '/admin/users', label: 'Users', permission: 'users.manage' },
];

/** Hides what the person cannot use. The API is what actually refuses it. */
export default function SignedInLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const stop = new AbortController();
    api<AdminProfile>('/admin/auth/me', { signal: stop.signal }).then(setAdmin, failure => {
      if (stop.signal.aborted) return;
      if (failure instanceof ApiError && failure.code === 'UNAUTHENTICATED') router.replace('/admin/login');
      else setError(messageOf(failure));
    });
    return () => stop.abort();
  }, [router, path, attempt]);

  async function signOut() {
    try {
      await api('/admin/auth/logout', { method: 'POST' });
    } catch (failure) {
      if (!(failure instanceof ApiError && failure.code === 'UNAUTHENTICATED')) { setError(messageOf(failure)); return; }
    }
    router.replace('/admin/login');
  }

  if (!admin) return (
    <main className="notice">
      {error
        ? <div className="card"><p role="alert">{error}</p><button className="button" type="button" onClick={() => { setError(''); setAttempt(n => n + 1); }}>Try again</button></div>
        : <p role="status">Loading…</p>}
    </main>
  );
  const pages = PAGES.filter(p => !p.permission || [p.permission].flat().some(code => admin.permissions.includes(code)));
  const current = PAGES.find(p => p.href === path || (p.href !== '/admin' && path.startsWith(`${p.href}/`)));
  const allowed = !current || pages.includes(current);
  return (
    <AdminContext value={admin}>
      <div className="shell">
        <header className="side">
          <Image src="/brand/ars-green-steel.png" alt="ARS Green Steel" width={120} height={60} priority />
          <nav aria-label="Admin">
            {pages.map(p => <Link key={p.href} href={p.href} aria-current={p === current ? 'page' : undefined}>{p.label}</Link>)}
          </nav>
          <div className="me"><span>{admin.name}</span><button type="button" className="link" onClick={signOut}>Sign out</button></div>
        </header>
        <main className="content">
          {error && <p className="error" role="alert">{error}</p>}
          {allowed ? children : <><h1>No access</h1><p>Ask a Super Admin if you need this page.</p></>}
        </main>
      </div>
    </AdminContext>
  );
}
