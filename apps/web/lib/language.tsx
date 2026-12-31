'use client';
import { LANGUAGES, type Language, type Names, type Translations } from '@bigday/shared-types';
import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { useForm, type Form } from '@/components/form';
import { showDate } from './dates';
import { chosen, isLanguage, translate, type Phrase } from './translate';

const KEY = 'bigday-language';
function keep(language: Language) { try { localStorage.setItem(KEY, language); } catch { /* Applies to this visit only. */ } }
/** From the address of a poster, or what was chosen before on this device, or the language of the device. */
function first(): Language {
  const address = new URL(location.href);
  const asked = address.searchParams.get('lang');
  if (asked !== null) {
    // Taken out of the address, or a reload would undo a later choice.
    address.searchParams.delete('lang');
    history.replaceState(history.state, '', address);
    if (isLanguage(asked)) { keep(asked); return asked; }
  }
  try { const saved = localStorage.getItem(KEY); if (isLanguage(saved)) return saved; } catch { /* Not available. */ }
  return navigator.languages.map(l => l.slice(0, 2).toLowerCase()).find(isLanguage) ?? 'en';
}

function wordsIn(language: Language) {
  return {
    language,
    /** A fixed text of the page. */
    t: (phrase: Phrase, values?: Record<string, string | number>) => translate(language, phrase, values),
    /** A message that came from the server or a form check. */
    say: (message: string) => translate(language, message),
    /** A text that staff typed, by the name of its field. */
    typed: (translations: Translations, field: string, english: string) => chosen(language, translations, field, english),
    nameOf: ({ name, names }: { name: string; names: Names }) => (language === 'en' ? name : names[language] || name),
    date: (iso: string) => showDate(iso, language),
  };
}
type Words = ReturnType<typeof wordsIn>;
const Context = createContext<Words & { change: (language: Language) => void }>({ ...wordsIn('en'), change: () => {} });
export const useWords = () => useContext(Context);

export function LanguageProvider({ children }: { children: ReactNode }) {
  // The page is built in English; the choice is only known in the browser.
  const [language, setLanguage] = useState<Language>('en');
  useLayoutEffect(() => setLanguage(first()), []);
  // For screen readers, line breaks and fonts.
  useLayoutEffect(() => { document.documentElement.lang = language === 'en' ? 'en-IN' : language; }, [language]);
  const value = useMemo(() => ({ ...wordsIn(language), change: (l: Language) => { keep(l); setLanguage(l); } }), [language]);
  return <Context value={value}>{children}</Context>;
}

export function LanguagePicker() {
  const { language, change, t } = useWords();
  return (
    <div className="languages" role="group" aria-label={t('Language')}>
      {(Object.keys(LANGUAGES) as Language[]).map(l => <button key={l} type="button" lang={l} aria-pressed={l === language} onClick={() => change(l)}>{LANGUAGES[l].own}</button>)}
    </div>
  );
}

/** A form whose messages are in the customer's language, also when that changes while they are shown. */
export function useCustomerForm(): Form {
  const form = useForm();
  const { say, t } = useWords();
  return { ...form, left: n => t('{n} characters left.', { n }), failure: say(form.failure), errors: Object.fromEntries(Object.entries(form.errors).map(([field, message]) => [field, say(message)])) };
}
