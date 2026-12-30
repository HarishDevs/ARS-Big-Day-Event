import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { LanguageProvider } from '@/lib/language';
import '../c/[campaign]/[dealer]/play.css';

export const metadata: Metadata = { title: 'ARS Green Steel', robots: { index: false } };

export default function LinksLayout({ children }: { children: ReactNode }) {
  return <LanguageProvider>{children}</LanguageProvider>;
}
