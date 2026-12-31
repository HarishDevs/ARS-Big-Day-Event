// Reads a file of gifts that were given. Imports nothing by '@/', so that a test can load it.
import { distributionSchema, MAX_DISTRIBUTIONS } from '@bigday/validation';
import { RECIPIENT_TYPES, type RecipientType } from '@bigday/shared-types';

export const FILE_COLUMNS = ['Gift code', 'Quantity', 'Given on', 'Name', 'Type', 'Their reference', 'Mobile', 'Remarks'] as const;
const NEEDED = 4;
export const MAX_LINES = 2000;
export interface FileGift { id: string; code: string; name: string; available: number }
export type FileItem = { requestId: string; giftId: string; quantity: number; givenOn: string; recipientName: string; recipientType: RecipientType; recipientReference: string | null; mobile: string | null; remarks: string | null };
export interface FileLine { line: number; cells: string[]; item: FileItem | null; errors: string[] }

/** The cells of a CSV file. Excel writes commas, semicolons or tabs, depending on the computer. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, ''), head = clean.slice(0, clean.search(/[\r\n]|$/));
  const between = [',', ';', '\t'].reduce((a, b) => (head.split(b).length > head.split(a).length ? b : a));
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const endRow = () => { row.push(cell.trim()); cell = ''; rows.push(row); row = []; };
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]!;
    if (quoted) { if (c !== '"') cell += c; else if (clean[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === between) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) endRow();
  return rows;
}
/** 2026-12-31, or day first as in India: 31-12-2026, 31/12/2026, 31.12.2026. */
export function readDay(text: string): string | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text), own = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text);
  const [y, m, d] = iso ? iso.slice(1) : own ? [own[3], own[2], own[1]] : [];
  if (!y || !m || !d) return null;
  const day = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`, at = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day ? day : null;
}
/** The same line of the same campaign always gets the same ID. So choosing a file again, also after correcting some lines, does not count anything twice. */
async function lineId(...parts: (string | number)[]): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(parts)))).slice(0, 16);
  b[6] = (b[6]! & 0x0f) | 0x80; b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
const key = (text: string) => text.toLowerCase().replace(/[^a-z]/g, '');

/** Checks every line. Throws a message for the person if this is not such a file at all. */
export async function readGivenFile(text: string, { campaignId, dealerId, gifts, today }: { campaignId: string; dealerId: string; gifts: FileGift[]; today: string }): Promise<FileLine[]> {
  if (text.includes('\uFFFD') || text.includes('\0')) throw new Error('This file could not be read. In Excel, choose "Save as" and then "CSV UTF-8".');
  const [head = [], ...rows] = parseCsv(text);
  const at = FILE_COLUMNS.map(c => head.findIndex(h => key(h) === key(c)));
  const missing = FILE_COLUMNS.slice(0, NEEDED).filter((_, i) => at[i]! < 0);
  if (missing.length) throw new Error(`The first line must have the names of the columns. Not found: ${missing.join(', ')}. Use the template.`);
  const full = rows.map((cells, i) => ({ line: i + 2, cells })).filter(r => r.cells.some(Boolean));
  if (!full.length) throw new Error('There are no lines below the names of the columns.');
  if (full.length > MAX_LINES) throw new Error(`This file has ${full.length} lines. Use at most ${MAX_LINES} at once.`);
  const seen = new Map<string, number>(), lines: FileLine[] = [];
  for (const { line, cells: raw } of full) {
    const cells = at.map(i => (i < 0 ? '' : raw[i] ?? '')), errors: string[] = [];
    const [code, quantity, on, name, type, reference, mobile, remarks] = cells as [string, string, string, string, string, string, string, string];
    const gift = gifts.find(g => g.code.toLowerCase() === code.toLowerCase());
    if (!gift) errors.push(code ? `No gift with the code ${code} in this campaign.` : 'The gift code is missing.');
    const number = /^\d{1,6}$/.test(quantity) ? Number(quantity) : NaN;
    if (!(number > 0)) errors.push('The quantity must be a whole number, at least 1.');
    const givenOn = readDay(on);
    if (!givenOn) errors.push('The date must look like 31-12-2026.');
    else if (givenOn > today) errors.push('The date is still to come.');
    const kind = type ? (Object.entries(RECIPIENT_TYPES).find(([k, label]) => [key(k), key(label)].includes(key(type)))?.[0] as RecipientType | undefined) : 'CUSTOMER';
    if (!kind) errors.push(`The type must be one of: ${Object.values(RECIPIENT_TYPES).join(', ')}.`);
    const same = JSON.stringify([code.toLowerCase(), number, givenOn, name, kind, reference, mobile, remarks]), nth = (seen.get(same) ?? 0) + 1;
    seen.set(same, nth);
    const item = { requestId: await lineId(campaignId, dealerId, same, nth), giftId: gift?.id ?? '', quantity: number, givenOn: givenOn ?? '', recipientName: name, recipientType: kind ?? 'OTHER', recipientReference: reference || null, mobile: mobile || null, remarks: remarks || null } satisfies FileItem;
    if (!errors.length) {
      const checked = distributionSchema.safeParse({ campaignId, dealerId, items: [item] });
      if (!checked.success) errors.push(...new Set(checked.error.issues.map(i => (i.path[2] === 'mobile' ? 'The mobile number must have 10 digits. If Excel shows it as 9.8E+09, change the column to text.' : i.path[2] === 'recipientName' ? 'The name is missing or too long.' : i.message))));
    }
    lines.push({ line, cells, item: errors.length ? null : item, errors });
  }
  return lines;
}
export const parts = <T,>(all: T[], size = MAX_DISTRIBUTIONS): T[][] => Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size));
