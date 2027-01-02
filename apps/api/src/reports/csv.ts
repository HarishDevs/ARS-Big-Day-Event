import type { ReportCell, ReportColumn } from '@bigday/shared-types';

/** Excel runs a cell that starts with one of these as a formula, and customers type their own names. */
const safe = (text: string) => (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);
const quote = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

/** Starts with a byte order mark, so that Excel reads Tamil names correctly. */
export function toCsv(columns: ReportColumn[], rows: ReportCell[][], timeZone: string): string {
  const format = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'medium' });
  const cell = (value: ReportCell, i: number) => {
    if (value === null) return '';
    if (typeof value === 'number') return String(value);
    return quote(columns[i]!.type === 'date' ? format.format(new Date(value)) : safe(value));
  };
  return '\uFEFF' + [columns.map(c => quote(safe(c.label))), ...rows.map(r => r.map(cell))].map(r => r.join(',')).join('\r\n') + '\r\n';
}
