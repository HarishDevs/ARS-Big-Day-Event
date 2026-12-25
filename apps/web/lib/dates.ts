// Everyone works in India time, whatever the device is set to. India has no daylight saving, so the offset is fixed.
const OFFSET = '+05:30';
const format = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
export const showDate = (iso: string) => format.format(new Date(iso));
/** For a datetime-local input. */
export const toInput = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 16);
/** Empty stays empty, so the form can say that a date is needed. */
export const fromInput = (value: string) => (value ? `${value.slice(0, 16)}:00${OFFSET}` : '');
