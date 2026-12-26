'use client';
import { reportInfo, REPORTS, type ReportKind } from '@bigday/shared-types';
import Link from 'next/link';
import { Icon } from '@/components/icon';
import { useAdmin } from '../layout';

export default function ReportsPage() {
  const { permissions } = useAdmin();
  const kinds = (Object.keys(REPORTS) as ReportKind[]).filter(k => permissions.includes(reportInfo(k).permission));
  return (
    <>
      <h1>Reports</h1>
      <ul className="report-list">{kinds.map(k => <li key={k}><Icon name="report" /><h2><Link href={`/admin/reports/${k}`}>{reportInfo(k).label}</Link></h2><p>{reportInfo(k).about}</p></li>)}</ul>
    </>
  );
}
