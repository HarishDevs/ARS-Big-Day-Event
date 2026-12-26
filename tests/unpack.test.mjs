// The host puts a new version on top of the old one. unpack.cjs must end with exactly the new one.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../infrastructure/deployment/server/unpack.cjs', import.meta.url));
const made = [];
after(() => made.forEach(folder => rmSync(folder, { recursive: true, force: true })));
const packed = name => name.replace(/(^|\/)(node_modules|\.next)(?=\/)/g, '$1$2.packed');
const BASE = { 'main.js': 'main', 'node_modules/a/index.js': 'a1', 'node_modules/a/node_modules/b/index.js': 'b1', 'site/node_modules/n/index.js': 'n', 'site/apps/web/.next/page.js': 'page1' };
const NEW = { 'main.js': 'main2', 'node_modules/a/index.js': 'a2', 'site/node_modules/n/index.js': 'n', 'site/apps/web/.next/page.js': 'page2', 'site/apps/web/.next/new.js': 'new' };

function put(folder, version, files, only = Object.keys(files)) {
  const write = (name, text) => { mkdirSync(path.dirname(path.join(folder, name)), { recursive: true }); writeFileSync(path.join(folder, name), text); };
  for (const name of only) write(`app/${packed(name)}`, files[name]);
  write('VERSION', `${version} production`);
  write('files.json', JSON.stringify(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, createHash('sha256').update(text).digest('base64url').slice(0, 22)]))));
  cpSync(source, path.join(folder, 'unpack.cjs'));
}
const empty = () => { const folder = mkdtempSync(path.join(tmpdir(), 'bigday-unpack-')); made.push(folder); return folder; };
const run = folder => spawnSync(process.execPath, ['unpack.cjs'], { cwd: folder, encoding: 'utf8' });
function check(folder, files) { for (const [name, text] of Object.entries(files)) assert.equal(readFileSync(path.join(folder, 'app', name), 'utf8'), text, name); }

test('first time, and again without doing anything', () => {
  const folder = empty();
  put(folder, '1', BASE);
  assert.match(run(folder).stdout, /Unpacked 1/);
  check(folder, BASE);
  const again = run(folder);
  assert.equal(again.status, 0);
  assert.equal(again.stdout, '');
});

test('a new version on top of the old one leaves nothing of the old', () => {
  const folder = empty();
  put(folder, '1', BASE); run(folder);
  put(folder, '2', NEW);
  assert.equal(run(folder).status, 0);
  check(folder, NEW);
  assert.ok(!existsSync(path.join(folder, 'app/node_modules/a/node_modules/b/index.js')));
});

test('on top of a version that moved its folders, with only the changed files', () => {
  const folder = empty();
  put(folder, '1', BASE);
  // As version 0.10.0 left it: renamed, so the packed folders are gone.
  for (const name of ['node_modules.packed/a/node_modules', 'node_modules', 'site/node_modules', 'site/apps/web/.next']) renameSync(path.join(folder, 'app', `${name}.packed`), path.join(folder, 'app', name));
  put(folder, '2', NEW, Object.keys(NEW).filter(name => NEW[name] !== BASE[name]));
  assert.equal(run(folder).status, 0);
  check(folder, NEW);
});

test('after being cut off half-way, or when the host drops a folder', () => {
  const folder = empty();
  put(folder, '1', BASE); run(folder);
  put(folder, '2', NEW);
  writeFileSync(path.join(folder, 'app/node_modules/a/index.js'), 'a');
  assert.equal(run(folder).status, 0);
  check(folder, NEW);
  rmSync(path.join(folder, 'app/node_modules'), { recursive: true });
  assert.equal(run(folder).status, 0);
  check(folder, NEW);
});

test('an incomplete package is refused with a clear message', () => {
  const folder = empty();
  put(folder, '1', BASE, Object.keys(BASE).filter(name => name !== 'site/node_modules/n/index.js'));
  const result = run(folder);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /not complete: 1 files.*site\/node_modules\/n\/index\.js/);
});
