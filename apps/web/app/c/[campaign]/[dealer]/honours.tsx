// The drawings around a win: laurels, crown, ribbon and rays.
import type { ReactNode } from 'react';

const LEAF = 'M0 0C7-3 11-10 9-19 1-16-3-8 0 0Z';
/** Leaves along a curved stem. */
const LEAVES = Array.from({ length: 8 }, (_, i) => { const t = i / 7, a = 2.75 - 2 * t; return { x: 66 + 58 * Math.cos(a + 1.05), y: 76 + 66 * Math.sin(a + 1.05), turn: (a * 180) / Math.PI - 98, size: 0.72 + 0.4 * Math.sin(Math.PI * (0.15 + t * 0.7)) }; });
export const Laurel = ({ right }: { right?: boolean }) => (
  <svg className={`laurel ${right ? 'right' : ''}`} viewBox="-8 4 82 150" aria-hidden="true">
    <path d={LEAVES.map((l, i) => `${i ? 'L' : 'M'}${l.x.toFixed(1)} ${l.y.toFixed(1)}`).join('')} fill="none" stroke="#e9ab36" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
    {LEAVES.map((l, i) => <g key={i} transform={`translate(${l.x.toFixed(1)} ${l.y.toFixed(1)}) rotate(${l.turn.toFixed(0)}) scale(${l.size.toFixed(2)})`}><path d={LEAF} fill="#f6bd4b" transform="rotate(38)" /><path d={LEAF} fill="#ffd98a" transform="scale(-1 1) rotate(38)" /></g>)}
  </svg>
);
export const Crown = () => (
  <svg className="crown" viewBox="0 0 60 46" aria-hidden="true">
    <path d="M6 14l12 10L30 5l12 19 12-10-5 25H11z" fill="#f6bd4b" /><path d="M30 5l12 19 12-10-5 25H30z" fill="#e59a22" /><path d="M11 39h38v5H11z" fill="#ffd98a" />
    <circle cx="6" cy="12" r="4" fill="#ffd98a" /><circle cx="30" cy="4" r="4" fill="#ffd98a" /><circle cx="54" cy="12" r="4" fill="#ffd98a" />
  </svg>
);
export const Ribbon = ({ children }: { children: ReactNode }) => (
  <p className="ribbon">
    <svg viewBox="0 0 320 78" aria-hidden="true">
      <path d="M2 22h66v50H2l17-25zM318 22h-66v50h66l-17-25z" fill="#d98a1a" /><path d="M40 60l28 12V60zM280 60l-28 12V60z" fill="#8a5208" />
      <path d="M40 8q120-13 240 0v52q-120-13-240 0z" fill="#f6bd4b" /><path d="M40 8q120-13 240 0v5q-120-13-240 0z" fill="#ffe0a0" />
    </svg>
    <span>{children}</span>
  </p>
);
export const Rays = () => <span className="rays" aria-hidden="true" />;
