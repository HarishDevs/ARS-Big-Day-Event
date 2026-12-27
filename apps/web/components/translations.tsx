'use client';
import { LANGUAGES, OTHER_LANGUAGES, type OtherLanguage, type Translations } from '@bigday/shared-types';
import { useState } from 'react';
import type { Form } from './form';

export interface Translatable { key: string; label: string; max: number; long?: boolean; hint?: string }

/** Optional boxes for the other languages of the customer pages. The boxes of a language are made when it is opened. */
export function TranslationFields({ fields, value, onChange, form }: { fields: Translatable[]; value: Translations; onChange: (value: Translations) => void; form: Form }) {
  return (
    <fieldset className="translations">
      <legend>Other languages (optional)</legend>
      <p>Where a box is empty, customers see the English text. If you change the English text, change the translations too.</p>
      {OTHER_LANGUAGES.map(l => <OneLanguage key={l} language={l} fields={fields} texts={value[l] ?? {}} onChange={texts => onChange({ ...value, [l]: texts })} />)}
      <p className="error">{form.errors.translations}</p>
    </fieldset>
  );
}

function OneLanguage({ language, fields, texts, onChange }: { language: OtherLanguage; fields: Translatable[]; texts: Record<string, string>; onChange: (texts: Record<string, string>) => void }) {
  const [open, setOpen] = useState(false);
  const { name, own } = LANGUAGES[language];
  return (
    <details onToggle={e => { if (e.currentTarget.open) setOpen(true); }}>
      <summary>{name} (<span lang={language}>{own}</span>)<small>{fields.filter(f => texts[f.key]?.trim()).length} of {fields.length} filled in</small></summary>
      {open && <div className="stack">
        {fields.map(({ key, label, max, long, hint }) => {
          const shared = { lang: language, value: texts[key] ?? '', maxLength: max, onChange: (e: { target: { value: string } }) => onChange({ ...texts, [key]: e.target.value }) };
          return <label key={key} className="field">{`${label}, in ${name}`}{hint && <small>{hint}</small>}{long ? <textarea rows={3} {...shared} /> : <input autoComplete="off" {...shared} />}</label>;
        })}
      </div>}
    </details>
  );
}
