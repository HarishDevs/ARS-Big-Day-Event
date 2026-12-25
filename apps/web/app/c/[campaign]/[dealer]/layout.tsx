import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './play.css';

export const metadata: Metadata = { title: 'Spin & Win', robots: { index: false } };

export default function PlayLayout({ children }: { children: ReactNode }) {
  return children;
}
