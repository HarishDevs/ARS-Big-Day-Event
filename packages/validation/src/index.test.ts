import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeSchema, mobileSchema, normalizeMobile, pageSchema } from './index.js';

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
