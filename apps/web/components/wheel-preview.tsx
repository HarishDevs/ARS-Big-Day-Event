import type { ImageRef, Theme } from '@bigday/shared-types';
import type { Ref } from 'react';
import { imageUrl } from '@/lib/api';

/** Corners of buttons, as chosen under Branding. */
export const BUTTON_RADIUS: Record<Theme['buttons'], string> = { pill: '99px', rounded: '12px', square: '0' };
/** Black or white, whichever is easier to read on this colour. */
export function readableOn(colour: string): string {
  const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(colour.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (light + 0.05) >= (light + 0.05) / 0.05 ? '#ffffff' : '#000000';
}
const point = (angle: number, radius: number) => `${(radius * Math.sin(angle)).toFixed(2)} ${(-radius * Math.cos(angle)).toFixed(2)}`;
const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
/** One line if it fits, otherwise two. */
function linesOf(name: string, max: number): string[] {
  if (name.length <= max) return [name];
  const space = name.lastIndexOf(' ', max);
  return space < 1 ? [cut(name, max)] : [name.slice(0, space), cut(name.slice(space + 1), max)];
}

type Slice = { name: string; image: ImageRef | null; inStock?: boolean };
/**
 * Every gift gets the same angle, whatever its stock or chance. Gifts out of stock stay, in grey.
 * The disc is a layer of its own, so spinning it does not redraw the picture.
 */
export function WheelPreview({ gifts, theme, disc }: { gifts: Slice[]; theme: Theme; disc?: Ref<SVGSVGElement> }) {
  const step = (2 * Math.PI) / gifts.length;
  const many = gifts.length > 8;
  const label = `Wheel with ${gifts.length} equal ${gifts.length === 1 ? 'part' : 'parts'}: ${gifts.map(g => g.name + (g.inStock === false ? ' (out of stock)' : '')).join(', ')}`;
  return (
    <div className="wheel" role="img" aria-label={label}>
      <svg ref={disc} viewBox="-108 -108 216 216" aria-hidden="true">
        {gifts.map((gift, i) => {
          const out = gift.inStock === false;
          // With an odd number, the last part would match the first.
          const fill = out ? '#cdd5dd' : gifts.length % 2 && i === gifts.length - 1 && i > 0 ? theme.result : i % 2 ? theme.wheelB : theme.wheelA;
          const lines = linesOf(gift.name, many ? 13 : 16);
          return (
            <g key={i} fill={out ? '#46525e' : readableOn(fill)}>
              {gifts.length === 1 ? <circle r="100" fill={fill} /> : <path d={`M0 0L${point(i * step, 100)}A100 100 0 ${step > Math.PI ? 1 : 0} 1 ${point((i + 1) * step, 100)}Z`} fill={fill} stroke="#fff" />}
              <g transform={`rotate(${((i + 0.5) * step * 180) / Math.PI})`} textAnchor="middle" fontWeight="700" fontSize={many ? 5 : 7}>
                {lines.map((line, l) => <text key={l} y={-86 + l * (many ? 5.5 : 7.5)}>{line}</text>)}
                <image href={gift.image ? imageUrl(gift.image) : '/brand/gift.webp'} x="-13" y={many ? -78 : -75} width="26" height="26" opacity={out ? 0.35 : 1} />
                {out && <text y={many ? -46 : -42} fontSize="5">Out of stock</text>}
              </g>
            </g>
          );
        })}
      </svg>
      <svg viewBox="-108 -108 216 216" aria-hidden="true">
        {/* White outside, for coloured pages. The main colour inside, for white ones. */}
        <circle r="103.5" fill="none" stroke="#fff" strokeWidth="7" />
        <circle r="99" fill="none" stroke={theme.primary} strokeWidth="3" />
        <circle r="18" fill="#fff" />
        <circle r="14.5" fill={theme.primary} />
        <circle r="4" fill="#fff" />
        <path d="M-9 -107.5H9L0 -84Z" fill={theme.secondary} stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
