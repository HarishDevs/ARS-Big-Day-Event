// Saves rows as a CSV file that opens in Excel. Cells that Excel would run as a formula get a ' in front.
const cell = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);
const safe = (text: string) => cell(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);
export function saveCsv(name: string, rows: string[][]) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(r => r.map(safe).join(',')).join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
