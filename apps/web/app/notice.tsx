import Image from 'next/image';
import type { ReactNode } from 'react';

/** A single centred message with the ARS logo. */
export function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="notice">
      <div className="card">
        <Image src="/brand/ars-green-steel.png" alt="ARS Green Steel" width={180} height={90} priority />
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  );
}
