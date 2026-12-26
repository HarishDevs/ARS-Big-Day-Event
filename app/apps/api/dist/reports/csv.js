/** Excel runs a cell that starts with one of these as a formula, and customers type their own names. */
const safe = (text) => (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);
const quote = (text) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
/** Starts with a byte order mark, so that Excel reads Tamil names correctly. */
export function toCsv(columns, rows, timeZone) {
    const format = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'medium' });
    const cell = (value, i) => {
        if (value === null)
            return '';
        if (typeof value === 'number')
            return String(value);
        return quote(columns[i].type === 'date' ? format.format(new Date(value)) : safe(value));
    };
    return '\uFEFF' + [columns.map(c => quote(c.label)), ...rows.map(r => r.map(cell))].map(r => r.join(',')).join('\r\n') + '\r\n';
}
//# sourceMappingURL=csv.js.map