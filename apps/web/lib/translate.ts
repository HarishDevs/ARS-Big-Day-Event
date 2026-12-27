import { LANGUAGES, type Language, type OtherLanguage, type Translations } from '@bigday/shared-types';
import { kn } from './words/kn';
import { ml } from './words/ml';
import { ta, type Phrase } from './words/ta';
import { te } from './words/te';

export type { Phrase };
type Values = Record<string, string | number>;
const BOOKS: Record<OtherLanguage, Record<string, string>> = { ta, ml, kn, te };
const fill = (text: string, values: Values) => text.replace(/\{(\w+)\}/g, (all, key: string) => String(values[key] ?? all));

export const isLanguage = (value: unknown): value is Language => typeof value === 'string' && Object.hasOwn(LANGUAGES, value);

/** Texts are looked up by their English words, so that messages of the server work too. Numbers in those stand for {n}. Without a translation the English text is shown. */
export function translate(language: Language, text: string, values: Values = {}): string {
  if (language === 'en') return fill(text, values);
  const book = BOOKS[language];
  if (Object.hasOwn(book, text)) return fill(book[text]!, values);
  const key = text.replace(/\d+/g, '{n}');
  if (key === text || !Object.hasOwn(book, key)) return fill(text, values);
  const numbers = text.match(/\d+/g)!;
  return book[key]!.replace(/\{n\}/g, () => numbers.shift() ?? '');
}
/** A text typed by staff: its translation, or else the English one. */
export const chosen = (language: Language, translations: Translations, field: string, english: string) => (language === 'en' ? english : translations[language]?.[field] || english);
