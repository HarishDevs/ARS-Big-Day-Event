import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icon';

/** A page with a single message or form, on the ARS scene. */
export function Notice({ title, icon = 'info', top, children }: { title: string; icon?: IconName; top?: ReactNode; children: ReactNode }) {
  return (
    <main className="scene stage">
      <span className="plate"><img src="/brand/ars-green-steel.svg" alt="ARS Green Steel" width="96" height="50" /></span>
      {top}
      <span className="gap" />
      <div className="card">
        <div className="card-title"><Icon name={icon} /><h1>{title}</h1></div>
        {children}
      </div>
      <span className="gap" />
    </main>
  );
}
