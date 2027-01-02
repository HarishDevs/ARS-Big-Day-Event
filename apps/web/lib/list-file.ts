// Reads a file of dealers or users. Imports nothing by '@/', so that a test can load it. The API checks every line again.
import { normalizeMobile } from '@bigday/validation';
import { ROLES } from '@bigday/shared-types';
import { parseCsv } from './given-file.ts';

type Column = { key: string; label: string; needed?: boolean };
export const LIST_FILES = {
  dealers: { id: 'code', columns: [{ key: 'code', label: 'Code', needed: true }, { key: 'name', label: 'Name', needed: true }, { key: 'address', label: 'Address' }, { key: 'city', label: 'City' }, { key: 'state', label: 'State' }, { key: 'contactPerson', label: 'Contact person' }, { key: 'mobile', label: 'Mobile' }, { key: 'email', label: 'Email' }, { key: 'status', label: 'Status' }] },
  users: { id: 'mobile', columns: [{ key: 'name', label: 'Name', needed: true }, { key: 'mobile', label: 'Mobile', needed: true }, { key: 'email', label: 'Email' }, { key: 'role', label: 'Role', needed: true }, { key: 'dealerCodes', label: 'Dealer codes' }, { key: 'status', label: 'Status' }] },
} as const satisfies Record<string, { id: string; columns: readonly Column[] }>;
export type ListKind = keyof typeof LIST_FILES;
export const MAX_LINES = 2000;
export interface ListLine { line: number; cells: string[]; name: string; item: Record<string, unknown> | null; errors: string[] }

const plain = (text: string) => text.toLowerCase().replace(/[^a-z]/g, '');

/** Checks what can be checked without the saved data. Throws a message for the person if this is not such a file at all. */
export function readListFile(text: string, kind: ListKind): ListLine[] {
  if (text.includes('\uFFFD') || text.includes('\0')) throw new Error('This file could not be read. In Excel, choose "Save as" and then "CSV UTF-8".');
  const { id, columns } = LIST_FILES[kind] as { id: string; columns: readonly Column[] };
  const [head = [], ...rows] = parseCsv(text);
  const at = columns.map(c => head.findIndex(h => plain(h) === plain(c.label)));
  const missing = columns.filter((c, i) => c.needed && at[i]! < 0).map(c => c.label);
  if (missing.length) throw new Error(`The first line must have the names of the columns. Not found: ${missing.join(', ')}. Use the template.`);
  const full = rows.map((cells, i) => ({ line: i + 2, cells })).filter(r => r.cells.some(Boolean));
  if (!full.length) throw new Error('There are no lines below the names of the columns.');
  if (full.length > MAX_LINES) throw new Error(`This file has ${full.length} lines. Use at most ${MAX_LINES} at once.`);
  const seen: Record<string, Map<string, number>> = { [id]: new Map(), ...(kind === 'users' && { email: new Map() }) };
  return full.map(({ line, cells: raw }) => {
    // A downloaded list has a ' before cells that Excel would take for a formula, such as +91.
    const cells = at.map(i => (i < 0 ? '' : raw[i] ?? '').replace(/^'(?=[=+\-@])/, '')), errors: string[] = [];
    const item: Record<string, unknown> = Object.fromEntries(columns.map((c, i) => [c.key, cells[i]!]));
    const value = (key: string) => String(item[key] ?? '');
    if (value('status')) {
      item.status = value('status').toUpperCase();
      if (!['ACTIVE', 'INACTIVE'].includes(value('status'))) errors.push('The status must be Active or Inactive.');
    }
    if (value('mobile') && !normalizeMobile(value('mobile'))) errors.push('The mobile number must have 10 digits. If Excel shows it as 9.8E+09, change the column to text.');
    if (!value(id)) errors.push(kind === 'dealers' ? 'The code is missing.' : 'The mobile number is missing.');
    for (const [key, lines] of Object.entries(seen)) {
      const same = key === 'mobile' ? normalizeMobile(value(key)) : value(key).toLowerCase();
      if (!same) continue;
      const first = lines.get(same);
      if (first) errors.push(`The same ${key} is in line ${first}.`); else lines.set(same, line);
    }
    if (kind === 'users') {
      const roles = value('role').split(/[,;/]/).map(r => r.trim()).filter(Boolean);
      const codes = roles.map(r => Object.entries(ROLES).find(([code, label]) => [plain(code), plain(label)].includes(plain(r)))?.[0]);
      if (codes.includes(undefined)) errors.push(`The role must be one of: ${Object.values(ROLES).filter(r => r !== ROLES.SUPER_ADMIN).join(', ')}.`);
      delete item.role;
      item.roles = codes.filter(Boolean);
      item.dealerCodes = value('dealerCodes').split(/[\s,;]+/).filter(Boolean);
    }
    return { line, cells, name: value('name') || value(id), item: errors.length ? null : item, errors };
  });
}
