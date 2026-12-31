'use client';
import { reportInfo, REPORTS, type ReportKind } from '@bigday/shared-types';
import Link from 'next/link';
import { Fragment } from 'react';
import { Icon } from '@/components/icon';
import { useAdmin } from '../layout';

/** Parts of the reports above that people look for by name. */
const CHOSEN = [
  { href: '/admin/reports/stock-in-house?choice=LOW', label: 'Low stock', about: 'Gifts at or below the level at which to warn.' },
  { href: '/admin/reports/stock-ledger?choice=CORRECTED', label: 'Stock corrections', about: 'Every count that changed a number, with its reason.' },
  { href: '/admin/reports/stock-ledger?choice=LOST', label: 'Damaged and missing gifts', about: 'What was lost, in house and at campaigns.' },
];

export default function ReportsPage() {
  const { permissions } = useAdmin();
  const kinds = (Object.keys(REPORTS) as ReportKind[]).filter(k => permissions.includes(reportInfo(k).permission));
  const lines = (stock: boolean) => kinds.filter(k => k.startsWith('stock-') === stock).map(k => ({ href: `/admin/reports/${k}`, label: reportInfo(k).label as string, about: reportInfo(k).about as string }));
  const buying = lines(true);
  const groups = ([['Campaigns and customers', lines(false)], ['Gift buying and stock', buying.length ? [...buying, ...CHOSEN] : []]] as const).filter(([, list]) => list.length);
  return (
    <>
      <h1>Reports</h1>
      {groups.map(([title, list]) => <Fragment key={title}>
        {groups.length > 1 && <h2>{title}</h2>}
        <ul className="report-list">{list.map(r => <li key={r.href}><Icon name="report" /><h3><Link href={r.href}>{r.label}</Link></h3><p>{r.about}</p></li>)}</ul>
      </Fragment>)}
    </>
  );
}
