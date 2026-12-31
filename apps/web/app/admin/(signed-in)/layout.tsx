'use client';
import type { AdminProfile, PermissionCode, StockAlerts } from '@bigday/shared-types';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { mayLeave } from '@/components/form';
import { Icon, Working, type IconName } from '@/components/icon';
import { api, ApiError, messageOf, SIGNED_OUT } from '@/lib/api';

const AdminContext = createContext<AdminProfile | null>(null);
export const useAdmin = () => useContext(AdminContext)!;

/** Any one of the permissions is enough. */
type NavPage = { href: string; label: string; icon: IconName; permission?: PermissionCode | PermissionCode[] };
const GROUPS: { label: string; pages: NavPage[] }[] = [
  { label: 'Event', pages: [
    { href: '/admin', label: 'Home', icon: 'home' },
    { href: '/admin/collections', label: 'Gift collection', icon: 'gift', permission: 'collections.issue' },
    { href: '/admin/given', label: 'Gifts without a spin', icon: 'person', permission: ['collections.issue', 'central.view'] },
    { href: '/admin/stock', label: 'Stock', icon: 'stock', permission: 'inventory.view' },
    { href: '/admin/stock-requests', label: 'Stock requests', icon: 'send', permission: 'stock_requests.view' },
    { href: '/admin/reports', label: 'Reports', icon: 'report', permission: ['reports.view', 'salesforce.view', 'audit.view', 'central.view'] },
  ] },
  { label: 'Set-up', pages: [
    { href: '/admin/campaigns', label: 'Campaigns', icon: 'campaign', permission: 'campaigns.view' },
    { href: '/admin/gifts', label: 'Gifts', icon: 'wheel', permission: 'gifts.view' },
    { href: '/admin/dealers', label: 'Dealers', icon: 'dealer', permission: 'dealers.view' },
    { href: '/admin/branding', label: 'Branding', icon: 'brand', permission: 'branding.manage' },
  ] },
  { label: 'Gift buying', pages: [
    { href: '/admin/overview', label: 'Stock overview', icon: 'report', permission: 'central.view' },
    { href: '/admin/in-house', label: 'In-house stock', icon: 'store', permission: 'central.view' },
    { href: '/admin/purchases', label: 'Purchases', icon: 'purchase', permission: 'central.view' },
    { href: '/admin/suppliers', label: 'Suppliers', icon: 'truck', permission: 'central.view' },
  ] },
  { label: 'System', pages: [
    { href: '/admin/salesforce', label: 'Salesforce', icon: 'cloud', permission: 'salesforce.view' },
    { href: '/admin/users', label: 'Users', icon: 'users', permission: 'users.manage' },
    { href: '/admin/settings', label: 'Settings', icon: 'settings', permission: 'settings.manage' },
  ] },
];

/** The sign-in page, which brings the person back to where they are now. */
const signIn = () => { const here = location.pathname + location.search; return here === '/admin' ? '/admin/login' : `/admin/login?next=${encodeURIComponent(here)}`; };

/** Hides what the person cannot use. The API is what actually refuses it. */
export default function SignedInLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [ended, setEnded] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const end = () => setEnded(true);
    window.addEventListener(SIGNED_OUT, end);
    return () => window.removeEventListener(SIGNED_OUT, end);
  }, []);
  const current = GROUPS.flatMap(g => g.pages).find(p => p.href === path || (p.href !== '/admin' && path.startsWith(`${p.href}/`)));
  useEffect(() => { if (menu.current?.matches(':popover-open')) menu.current.hidePopover(); }, [path]);

  useEffect(() => {
    const stop = new AbortController();
    api<AdminProfile>('/admin/auth/me', { signal: stop.signal }).then(setAdmin, failure => {
      if (stop.signal.aborted) return;
      if (failure instanceof ApiError && failure.code === 'UNAUTHENTICATED') router.replace(signIn());
      else setError(messageOf(failure));
    });
    return () => stop.abort();
  }, [router, path, attempt]);

  // How many requests wait for an answer, next to their name in the menu. Without it the menu still works.
  const [requests, setRequests] = useState(0);
  const answers = !!admin?.permissions.includes('central.manage');
  useEffect(() => {
    if (!answers) return;
    const stop = new AbortController();
    api<StockAlerts>('/admin/stock-alerts', { signal: stop.signal }).then(a => setRequests(a.requests), () => {});
    return () => stop.abort();
  }, [answers, path]);

  async function signOut() {
    if (!mayLeave()) return;
    try {
      await api('/admin/auth/logout', { method: 'POST' });
    } catch (failure) {
      if (!(failure instanceof ApiError && failure.code === 'UNAUTHENTICATED')) { setError(messageOf(failure)); return; }
    }
    router.replace('/admin/login');
  }

  if (!admin) return (
    <main className="loading">
      {error
        ? <><p role="alert">{error}</p><button className="button" type="button" onClick={() => { setError(''); setAttempt(n => n + 1); }}>Try again</button></>
        : <p role="status" className="busy-line"><Working />Loading…</p>}
    </main>
  );
  const mayOpen = (p: NavPage) => !p.permission || [p.permission].flat().some(code => admin.permissions.includes(code));
  const groups = GROUPS.map(g => ({ ...g, pages: g.pages.filter(mayOpen) })).filter(g => g.pages.length);
  const allowed = !current || mayOpen(current);
  return (
    <AdminContext value={admin}>
      <div className="shell">
        <header className="side">
          <span className="plate"><img src="/brand/ars-green-steel.svg" alt="ARS Green Steel" width="96" height="50" /></span>
          <span className="here" aria-hidden="true">{current?.label}</span>
          <button type="button" className="menu-button" popoverTarget="admin-menu"><Icon name="menu" />Menu</button>
          {/* On a phone the button opens this as a popover. On a wide screen the stylesheet keeps it in place. */}
          <div id="admin-menu" popover="auto" ref={menu}>
            <nav aria-label="Admin">
              {groups.map(g => (
                <div key={g.label} className="nav-group"><p>{g.label}</p>
                  {g.pages.map(p => <Link key={p.href} href={p.href} aria-current={p === current ? 'page' : undefined}><Icon name={p.icon} />{p.label}{p.href === '/admin/stock-requests' && requests > 0 && <span className="count"><span className="hidden">, waiting: </span>{requests}</span>}</Link>)}
                </div>
              ))}
            </nav>
            <div className="me"><Icon name="person" /><span>{admin.name}</span><button type="button" className="link" onClick={signOut}><Icon name="out" />Sign out</button></div>
          </div>
        </header>
        <main className="content">
          {error && <p className="error" role="alert">{error}</p>}
          {/* What was typed stays on the page, so nothing is lost without warning. */}
          {ended && <p className="notice-line bad" role="alert">Your session has ended. <Link href={signIn()}>Sign in</Link> to continue.</p>}
          {allowed ? children : <><h1>No access</h1><p>Ask a Super Admin if you need this page.</p></>}
        </main>
      </div>
    </AdminContext>
  );
}
