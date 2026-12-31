import type { Metadata } from 'next';
import { CodeEntry } from './code-entry';

export const metadata: Metadata = { title: { absolute: 'ARS Big Day' }, robots: { index: true } };

export default function Home() { return <CodeEntry />; }
