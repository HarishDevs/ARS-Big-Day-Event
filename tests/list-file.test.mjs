// Reading a file of dealers or users.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readListFile } from '../apps/web/lib/list-file.ts';

test('dealers: columns in any order, other columns ignored, and mistakes by line', () => {
  const lines = readListFile(['Name;Code;Notes;Mobile;Status', "Sri Murugan;d-1;x;'+91 98765 43210;active", '', 'Again;D-1;;;', 'Third;D-3;;9.87E+09;Closed', 'Fourth;;;;'].join('\r\n'), 'dealers');
  assert.deepEqual(lines.map(l => [l.line, l.errors.length]), [[2, 0], [4, 1], [5, 2], [6, 1]]);
  assert.deepEqual([lines[0].item.code, lines[0].item.mobile, lines[0].item.status, lines[0].item.city], ['d-1', '+91 98765 43210', 'ACTIVE', '']);
  assert.match(lines[1].errors[0], /same code is in line 2/);
});
test('users: roles by name, several dealer codes, repeated numbers and addresses', () => {
  const lines = readListFile('Name,Mobile,Email,Role,Dealer codes,Status\nA,9876543210,a@x.in,central coordinator,D-1 D-2,\nB,+91 98765 43210,A@X.in,Dealer Coordinator,"D-1, D-3",\nC,9876543211,,Manager,,\n,9876543212,,Branding Admin,,Inactive', 'users');
  assert.deepEqual([lines[0].item.roles, lines[0].item.dealerCodes], [['CENTRAL_COORDINATOR'], ['D-1', 'D-2']]);
  assert.deepEqual(lines.map(l => l.errors.length), [0, 2, 1, 0]);
  assert.deepEqual([lines[3].name, lines[3].item.roles, lines[3].item.status], ['9876543212', ['BRANDING_ADMIN'], 'INACTIVE']);
});
test('not such a file', () => {
  assert.throws(() => readListFile('Name\nA', 'dealers'), /Not found: Code/);
  assert.throws(() => readListFile('Code,Name', 'dealers'), /no lines/);
  assert.throws(() => readListFile('PK\0', 'users'), /CSV UTF-8/);
  assert.throws(() => readListFile('Code,Name\n' + 'A,B\n'.repeat(2001), 'dealers'), /at most 2000/);
});
