import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import './globals.css';

const body = localFont({ src: [{ path: './fonts/dm-sans-400.woff', weight: '400' }, { path: './fonts/dm-sans-700.woff', weight: '700' }], variable: '--font-body' });
const heading = localFont({ src: './fonts/montserrat-700.woff', weight: '700', variable: '--font-heading' });
// Used only on the result.
const script = localFont({ src: './fonts/script-400.woff', variable: '--font-script', preload: false, adjustFontFallback: false });
// For headings. Text in Indian languages uses the fonts of the device.
const tamil = localFont({ src: './fonts/noto-tamil-700.woff', weight: '700', variable: '--font-tamil', preload: false, adjustFontFallback: false });

export const metadata: Metadata = {
  title: { default: 'ARS Big Day', template: '%s | ARS Big Day' },
  description: 'Spin & Win at participating ARS Green Steel dealers.',
  // For the picture that chat apps show with a link.
  metadataBase: new URL('https://bigday.arssteels.net'),
  openGraph: { siteName: 'ARS Big Day', type: 'website', locale: 'en_IN' },
};
export const viewport: Viewport = { themeColor: '#04173f' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={`${body.variable} ${heading.variable} ${tamil.variable} ${script.variable}`}>
      <body>{children}</body>
    </html>
  );
}
