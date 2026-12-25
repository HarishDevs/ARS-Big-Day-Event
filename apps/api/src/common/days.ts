/** The moment a calendar day (2026-12-25) starts in a time zone, plus this many days. */
export function startOfDay(day: string, timeZone: string, plus = 0): Date {
  const utc = Date.parse(`${day}T00:00:00Z`) + plus * 86_400_000;
  // The offset is read twice, in case the clocks change between the two moments.
  const first = utc - offset(utc, timeZone);
  return new Date(utc - offset(first, timeZone));
}
export const dayOf = (at: Date, timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
function offset(at: number, timeZone: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at).map(x => [x.type, Number(x.value)]));
  return Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at / 1000) * 1000;
}
