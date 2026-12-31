'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PurchaseForm } from '../purchase-form';

export default function NewPurchasePage() {
  const router = useRouter();
  return (
    <>
      <Link className="back" href="/admin/purchases">All purchases</Link>
      <h1>Add purchase</h1>
      <p>Saving this does not change the stock. The gifts count when you record their delivery.</p>
      <PurchaseForm purchase={null} onSaved={p => router.replace(`/admin/purchases/${p.id}`)} />
    </>
  );
}
