import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brandingSchema, campaignUpdateSchema, codeSchema, giftUpdateSchema, mobileSchema, normalizeMobile, pageSchema } from './index.js';

test('every way of writing one number gives the same result', () => {
  for (const v of ['9876543210', '09876543210', '919876543210', '+919876543210', '+91 98765-43210', '0091 98765 43210', ' (98765) 43210 '])
    assert.equal(normalizeMobile(v), '+919876543210', v);
});
test('a number that itself starts with 91 is kept whole', () => {
  assert.equal(normalizeMobile('9198765432'), '+919198765432');
});
test('invalid numbers are refused', () => {
  for (const v of ['', '12345', '5876543210', '98765432101', '+14155550123', '98765x3210', '+9876543210', '0919876543210'])
    assert.equal(normalizeMobile(v), null, v);
});
test('schemas', () => {
  assert.equal(mobileSchema.safeParse('123').success, false);
  assert.equal(codeSchema.parse(' bigday-2027 '), 'BIGDAY-2027');
  assert.equal(codeSchema.safeParse('a b').success, false);
  assert.deepEqual(pageSchema.parse({}), { page: 1, pageSize: 25 });
  assert.equal(pageSchema.safeParse({ pageSize: 5000 }).success, false);
});
test('translations: only of texts that exist, and lists with the same number of choices', () => {
  const campaign = (translations: unknown) => campaignUpdateSchema.safeParse({ name: 'Big Day', startsAt: '2027-01-01T00:00:00Z', endsAt: '2027-02-01T00:00:00Z', registrationFields: [{ key: 'kind', label: 'You are', type: 'choice', required: true, options: ['Builder', 'Owner'] }], translations });
  const problem = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues[0]?.message ?? '';
  assert.deepEqual(campaign({ ta: { name: ' விழா ', description: '  ', 'question.kind': 'நீங்கள்', 'choices.kind': 'ஒன்று\nஇரண்டு' }, ml: { name: ' ' } }).data?.translations, { ta: { name: 'விழா', 'question.kind': 'நீங்கள்', 'choices.kind': 'ஒன்று\nஇரண்டு' } });
  assert.match(problem(campaign({ ta: { 'choices.kind': 'ஒன்று' } })), /Tamil: give "You are" exactly 2 choices/);
  assert.match(problem(campaign({ te: { description: 'వివరణ' } })), /Telugu: fill in the English text for "Description"/);
  assert.match(problem(campaign({ kn: { 'question.gone': 'x' } })), /does not belong here/);
  assert.match(problem(campaign({ kn: { constructor: 'x' } })), /does not belong here/);
  assert.equal(campaign({ hi: { name: 'x' } }).success, false);
  assert.equal(campaign(undefined).data?.translations, undefined);
  assert.match(problem(giftUpdateSchema.safeParse({ name: 'Mug', translations: { ml: { name: 'മ'.repeat(121) } } })), /Malayalam: use at most 120 characters/);
  assert.match(problem(brandingSchema.safeParse({ translations: { ta: { welcomeMessage: 'வணக்கம்' } } })), /English text for "Welcome message"/);
});
