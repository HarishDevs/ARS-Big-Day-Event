import Image from 'next/image';
import type { ReactNode } from 'react';
import { Blade } from '@/components/blade';

/** A page with a single message or form. */
export function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="stage">
      <div className="stage-art">
        <span className="plate"><Image src="/brand/ars-green-steel.png" alt="ARS Green Steel" width={120} height={60} priority /></span>
        <Blade />
      </div>
      <div className="stage-text">
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  );
}
