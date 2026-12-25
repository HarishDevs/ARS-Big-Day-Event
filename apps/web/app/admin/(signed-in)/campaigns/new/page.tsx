'use client';
import { useRouter } from 'next/navigation';
import { useAdmin } from '../../layout';
import { CampaignForm } from '../campaign-form';

export default function NewCampaignPage() {
  const router = useRouter();
  if (!useAdmin().permissions.includes('campaigns.manage')) return <><h1>No access</h1><p>Ask a Super Admin if you need this page.</p></>;
  return <><h1>Add campaign</h1><p>It starts as a draft. You choose dealers and gifts next.</p><CampaignForm campaign={null} onSaved={c => router.replace(`/admin/campaigns/${c.id}`)} /></>;
}
