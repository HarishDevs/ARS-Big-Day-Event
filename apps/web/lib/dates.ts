import type { Language } from '@bigday/shared-types';

// Everyone works in India time, whatever the device is set to. India has no daylight saving, so the offset is fixed.
const OFFSET = '+05:30';
const formats = new Map<string, Intl.DateTimeFormat>();
export function showDate(iso: string, language: Language = 'en'): string {
  let format = formats.get(language);
  if (!format) formats.set(language, format = new Intl.DateTimeFormat(`${language}-IN-u-nu-latn`, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }));
  return format.format(new Date(iso));
}
/** For a datetime-local input. */
export const toInput = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 16);
/** Empty stays empty, so the form can say that a date is needed. */
export const fromInput = (value: string) => (value ? `${value.slice(0, 16)}:00${OFFSET}` : '');
