import type { ImageRef, Theme } from '@bigday/shared-types';
import { useId, type Ref } from 'react';
import { imageUrl } from '@/lib/api';
import { translate, type Phrase } from '@/lib/translate';

/** Corners of buttons, as chosen under Branding. */
export const BUTTON_RADIUS: Record<Theme['buttons'], string> = { pill: '99px', rounded: '12px', square: '0' };
/** Black or white, whichever is easier to read on this colour. */
export function readableOn(colour: string): string {
  const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(colour.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (light + 0.05) >= (light + 0.05) / 0.05 ? '#ffffff' : '#000000';
}
const point = (angle: number, radius: number) => `${(radius * Math.sin(angle)).toFixed(2)} ${(-radius * Math.cos(angle)).toFixed(2)}`;
const LATIN = /^[\u0000-\u024f\u2000-\u206f]*$/;
/** Letters as people see them. In Indian scripts one letter can be several characters, which must stay together. */
const lettersOf = (text: string): string[] => (LATIN.test(text) ? [...text] : 'Segmenter' in Intl ? Array.from(new Intl.Segmenter().segment(text), s => s.segment) : [...text]);
/** How wide a letter is, where a Latin one is 1. Letters of Indian scripts are wider, the more so with signs. */
const widthOf = (letter: string) => (LATIN.test(letter) ? 1 : 1.5 + 0.4 * letter.length);
/** How many letters fit from the start. */
function fitting(letters: string[], max: number): number {
  let width = 0;
  const end = letters.findIndex(l => (width += widthOf(l)) > max);
  return end < 0 ? letters.length : end;
}
const cut = (text: string, max: number) => { const letters = lettersOf(text); return fitting(letters, max) < letters.length ? `${letters.slice(0, fitting(letters, max - 1)).join('').trimEnd()}…` : text; };
/** One line if it fits, otherwise two. */
function linesOf(name: string, max: number): string[] {
  const letters = lettersOf(name), fit = fitting(letters, max);
  if (fit === letters.length) return [name];
  const space = letters.lastIndexOf(' ', fit);
  return space < 1 ? [cut(name, max)] : [letters.slice(0, space).join(''), cut(letters.slice(space + 1).join(''), max)];
}

type Words = (phrase: Phrase, values?: Record<string, string | number>) => string;
const english: Words = (phrase, values) => translate('en', phrase, values);
type Slice = { name: string; image: ImageRef | null; inStock?: boolean };
/**
 * Every gift gets the same angle, whatever its stock or chance. Gifts out of stock stay, in grey.
 * The disc is a layer of its own, so spinning it does not redraw the picture.
 */
export function WheelPreview({ gifts, theme, disc, t = english }: { gifts: Slice[]; theme: Theme; disc?: Ref<SVGSVGElement>; t?: Words }) {
  const id = useId();
  const step = (2 * Math.PI) / gifts.length;
  const many = gifts.length > 8;
  // The fewer the gifts, the larger their pictures.
  const size = gifts.length <= 4 ? 44 : gifts.length <= 6 ? 37 : many ? 24 : 31;
  const middle = many ? -65 : gifts.length <= 4 ? -51 : -57;
  const names = gifts.map(g => g.name + (g.inStock === false ? ` (${t('Out of stock')})` : '')).join(', ');
  const label = gifts.length === 1 ? t('Wheel with one part: {gifts}', { gifts: names }) : t('Wheel with {n} equal parts: {gifts}', { n: gifts.length, gifts: names });
  return (
    <div className="wheel" role="img" aria-label={label}>
      <svg ref={disc} viewBox="-108 -108 216 216" aria-hidden="true">
        {gifts.map((gift, i) => {
          const out = gift.inStock === false;
          // With an odd number, the last part would match the first.
          const fill = out ? '#cdd5dd' : gifts.length % 2 && i === gifts.length - 1 && i > 0 ? theme.result : i % 2 ? theme.wheelB : theme.wheelA;
          const lines = linesOf(gift.name, many ? 13 : 16);
          return (
            <g key={i} fill={out ? '#3f4b58' : readableOn(fill)}>
              {gifts.length === 1 ? <circle r="100" fill={fill} /> : <path d={`M0 0L${point(i * step, 100)}A100 100 0 ${step > Math.PI ? 1 : 0} 1 ${point((i + 1) * step, 100)}Z`} fill={fill} stroke="#fff" />}
              <g transform={`rotate(${((i + 0.5) * step * 180) / Math.PI})`} textAnchor="middle" fontWeight="700" fontSize={many ? 5.5 : 7.5}>
                {lines.map((line, l) => <text key={l} y={-86 + l * (many ? 6 : 8) * (LATIN.test(line) ? 1 : 1.12)}>{line}</text>)}
                <image href={gift.image ? imageUrl(gift.image) : '/brand/gift.webp'} x={-size / 2} y={middle - size / 2} width={size} height={size} opacity={out ? 0.35 : 1} style={out ? { filter: 'grayscale(1)' } : undefined} />
                {out && <text y={middle + size / 2 + 5} fontSize="5">{t('Out of stock')}</text>}
              </g>
            </g>
          );
        })}
      </svg>
      <svg className="rim" viewBox="-108 -108 216 216" aria-hidden="true">
        <defs>
          <radialGradient id={`${id}s`}><stop offset=".55" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#001a4d" stopOpacity=".2" /></radialGradient>
          <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#2f74d0" /><stop offset=".45" stopColor="#0a2f74" /><stop offset="1" stopColor="#041a47" /></linearGradient>
          <linearGradient id={`${id}p`} x1="0" y1="0" x2="1" y2="0"><stop stopColor="#fff" stopOpacity=".3" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".25" /></linearGradient>
        </defs>
        <circle r="100" fill={`url(#${id}s)`} />
        <circle r="102" fill="none" stroke={`url(#${id}r)`} strokeWidth="7" />
        <circle r="98.2" fill="none" stroke="#9fd2ff" strokeWidth=".7" />
        <circle className="edge" r="106" fill="none" stroke="#8fcbff" strokeWidth="1.3" />
        <g className="bulbs">{Array.from({ length: 24 }, (_, i) => <circle key={i} cx={(102 * Math.sin((i + 0.5) * Math.PI / 12)).toFixed(2)} cy={(-102 * Math.cos((i + 0.5) * Math.PI / 12)).toFixed(2)} r="1.7" />)}</g>
        <circle r="22" fill="#fff" />
        <circle r="19.5" fill="#06245f" />
        <circle r="19.5" fill={`url(#${id}s)`} />
        <image href="/brand/ars-green-steel-white.svg" x="-14.5" y="-7.6" width="29" height="15.2" />
        <path d="M-10.500 -107.500H10.500L0 -83Z" fill={theme.secondary} stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M-10.500 -107.500H10.500L0 -83Z" fill={`url(#${id}p)`} />
      </svg>
    </div>
  );
}
