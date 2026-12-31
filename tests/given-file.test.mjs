// Reading a file of gifts that were given.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseCsv, parts, readDay, readGivenFile } from '../apps/web/lib/given-file.ts';

const id = '11111111-1111-4111-8111-111111111111';
const place = { campaignId: id, dealerId: id, today: '2026-12-31', gifts: [{ id, code: 'MUG-1', name: 'Mug', available: 5 }] };
const HEAD = 'Gift code,Quantity,Given on,Name,Type,Their reference,Mobile,Remarks';
const read = (...lines) => readGivenFile([HEAD, ...lines].join('\r\n'), place);

test('cells: quotes, line breaks, commas, and the separators of Excel', () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, ""y""\nz",2\r\n'), [['a', 'b'], ['x, "y"\nz', '2']]);
  assert.deepEqual(parseCsv('a;b\n1,5;2'), [['a', 'b'], ['1,5', '2']]);
  assert.deepEqual(parseCsv('a\tb\n1\t'), [['a', 'b'], ['1', '']]);
});
test('days: day first as in India, and only days that exist', () => {
  assert.deepEqual(['2026-12-31', '31-12-2026', '1/2/2026', '31.12.2026', '31-02-2026', '12/31/2026', '31-12-26', ''].map(readDay), ['2026-12-31', '2026-12-31', '2026-02-01', '2026-12-31', null, null, null, null]);
});
test('lines: good ones, and what is wrong with the others', async () => {
  const lines = await read('mug-1,2,30-12-2026,"Kumar, R",employee,E-7,98765 43210,', '', 'CAP,0,01-01-2027,,King,,,', 'MUG-1,1,31-12-2026,Asha,,,9.87654E+09,', 'MUG-1,1,31-12-2026,தமிழ் பெயர்,Guest,,,');
  assert.deepEqual(lines.map(l => [l.line, l.errors.length]), [[2, 0], [4, 4], [5, 1], [6, 0]]);
  assert.deepEqual([lines[0].item.recipientName, lines[0].item.recipientType, lines[0].item.quantity], ['Kumar, R', 'EMPLOYEE', 2]);
  assert.match(lines[2].errors[0], /change the column to text/);
});
test('the same line has the same ID again, two equal lines in one file have two', async () => {
  const line = 'MUG-1,1,31-12-2026,Asha,,,,', ids = async (...l) => (await read(...l)).map(x => x.item.requestId);
  const [a, b] = await ids(line, line);
  assert.notEqual(a, b);
  assert.deepEqual(await ids('MUG-1,2,31-12-2026,Other,,,,', line), [(await ids('MUG-1,2,31-12-2026,Other,,,,'))[0], a]);
  assert.notEqual((await readGivenFile(`${HEAD}\n${line}`, { ...place, campaignId: id.replaceAll('1', '2') }))[0].item.requestId, a);
});
test('not such a file', async () => {
  await assert.rejects(readGivenFile('Name,Number\nA,1', place), /Not found: Gift code, Quantity, Given on/);
  await assert.rejects(readGivenFile(HEAD, place), /no lines/);
  await assert.rejects(readGivenFile('PK\0\0', place), /CSV UTF-8/);
  assert.deepEqual(parts([1, 2, 3], 2), [[1, 2], [3]]);
});
