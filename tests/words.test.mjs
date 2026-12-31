// The customer pages in Tamil, Malayalam, Kannada and Telugu: is every text there, and complete?
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { kn } from '../apps/web/lib/words/kn.ts';
import { ml } from '../apps/web/lib/words/ml.ts';
import { ta } from '../apps/web/lib/words/ta.ts';
import { te } from '../apps/web/lib/words/te.ts';

const root = path.join(import.meta.dirname, '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const SCRIPT = { ta: /[\u0b80-\u0bff]/, ml: /[\u0d00-\u0d7f]/, kn: /[\u0c80-\u0cff]/, te: /[\u0c00-\u0c7f]/ };
const places = text => (text.match(/\{\w+\}/g) ?? []).sort();

for (const [language, book] of Object.entries({ ta, ml, kn, te })) {
  test(`${language}: the same texts as in Tamil, with the same places to fill in, in the right script`, () => {
    assert.deepEqual(Object.keys(book).sort(), Object.keys(ta).sort());
    for (const [english, text] of Object.entries(book)) {
      assert.deepEqual(places(text), places(english), english);
      if (english === 'At {dealer}') continue;
      assert.match(text, SCRIPT[language], english);
      for (const [other, script] of Object.entries(SCRIPT)) if (other !== language) assert.doesNotMatch(text, script, `${english}: has ${other} letters`);
    }
  });
}

test('every message that the server can send to a customer is translated', () => {
  const files = ['apps/api/src/play/play.service.ts', 'apps/api/src/customer-auth/customer-auth.service.ts', 'apps/api/src/campaigns/campaign-clock.service.ts', 'apps/api/src/common/rate-limit.service.ts', 'apps/api/src/common/zod.pipe.ts'];
  const known = new Set(Object.keys(ta));
  const sentences = text => [...text.matchAll(/'([A-Z][^'\n]*[a-z][.!])'|`([A-Z][^`\n]*[a-z][.!])`/g)].map(m => (m[1] ?? m[2]).replace(/\$\{\w+\}/g, '{n}'));
  const found = files.flatMap(f => sentences(read(f)));
  // The registration form and the two code forms.
  const rules = read('packages/validation/src/index.ts');
  const from = rules.indexOf('export function registrationSchema');
  found.push(...sentences(rules.slice(from, rules.indexOf('const fieldName', from))), 'Enter a valid 10-digit mobile number.', 'Enter the 6-digit code.');
  assert.ok(rules.includes('Enter a valid 10-digit mobile number.') && rules.includes('Enter the 6-digit code.'));
  assert.ok(found.length > 20, `only ${found.length} messages found`);
  assert.deepEqual([...new Set(found)].filter(m => !known.has(m)), []);
});

for (const folder of ['apps/web/app/c/[campaign]/[dealer]', 'apps/web/app/(links)', 'apps/web/app/(links)/join', 'apps/web/app/(links)/website']) test(`no English text is left in the customer screens: ${folder}`, () => {
  // Texts between tags. Names of the company stay as they are.
  const left = readdirSync(path.join(root, folder)).filter(f => f.endsWith('.tsx')).flatMap(f => [...read(`${folder}/${f}`).matchAll(/>([A-Z][A-Za-z ,.!&']{2,})</g)].map(m => `${f}: ${m[1]}`));
  assert.deepEqual(left.filter(t => !t.endsWith('ARS Green Steel')), []);
});
