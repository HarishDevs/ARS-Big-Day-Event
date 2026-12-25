import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import './globals.css';

const body = localFont({ src: [{ path: './fonts/dm-sans-400.woff', weight: '400' }, { path: './fonts/dm-sans-700.woff', weight: '700' }], variable: '--font-body' });
const heading = localFont({ src: './fonts/montserrat-700.woff', weight: '700', variable: '--font-heading' });
const tamil = localFont({ src: './fonts/noto-tamil-400.woff', variable: '--font-tamil', preload: false, adjustFontFallback: false });

export const metadata: Metadata = {
  title: { default: 'ARS Big Day', template: '%s | ARS Big Day' },
  description: 'Spin & Win at participating ARS Green Steel dealers.',
};
export const viewport: Viewport = { themeColor: '#edf7ff' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={`${body.variable} ${heading.variable} ${tamil.variable}`}>
      <body>{children}</body>
    </html>
  );
}
