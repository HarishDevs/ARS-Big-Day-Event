// The host puts a new version on top of the old one. unpack.cjs must end with exactly the new one.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const source = fileURLToPath(new URL('../infrastructure/deployment/server/unpack.cjs', import.meta.url));
const made = [];
after(() => made.forEach(folder => rmSync(folder, { recursive: true, force: true })));
const hashOf = data => createHash('sha256').update(data).digest('base64url').slice(0, 22);
const BASE = { 'main.js': 'main', 'node_modules/a/index.js': 'a1', 'node_modules/a/node_modules/b/index.js': 'b1', 'site/node_modules/n/index.js': 'n', 'site/apps/web/.next/page.js': 'page1' };
const NEW = { 'main.js': 'main2', 'node_modules/a/index.js': 'a2', 'site/node_modules/n/index.js': 'n', 'site/apps/web/.next/page.js': 'page2', 'site/apps/web/.next/new.js': 'new' };

const OWN = ['VERSION', 'files.json', 'unpack.cjs', 'app.bundle'];
function put(folder, version, files) {
  const bundle = gzipSync(Buffer.from(Object.values(files).join('')));
  writeFileSync(path.join(folder, 'app.bundle'), bundle);
  writeFileSync(path.join(folder, 'VERSION'), `${version} production`);
  writeFileSync(path.join(folder, 'files.json'), JSON.stringify({ bundle: hashOf(bundle), files: Object.fromEntries(Object.entries(files).map(([name, text]) => [name, [hashOf(text), Buffer.byteLength(text)]])) }));
  cpSync(source, path.join(folder, 'unpack.cjs'));
}
/** What the host does when it publishes: a copy without the folders that npm and Next.js make. */
function publish(folder) {
  const copy = empty();
  cpSync(folder, copy, { recursive: true, filter: from => !/[\\/](node_modules|\.next)$/.test(from) });
  return copy;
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

test('publishing: the copy without node_modules and .next becomes the whole app again', () => {
  const folder = empty();
  put(folder, '1', BASE); run(folder);
  put(folder, '2', NEW); run(folder);
  const copy = publish(folder);
  assert.ok(!existsSync(path.join(copy, 'app/node_modules')) && existsSync(path.join(copy, 'app/main.js')));
  assert.equal(run(copy).status, 0);
  check(copy, NEW);
});

test('leftovers of versions before 0.10.4 are removed, and the package itself stays', () => {
  const folder = empty();
  for (const name of ['app/node_modules.packed/a/index.js', 'app/site/apps/web/.next.packed/[x]/page.js', 'app/node_modules/old/index.js']) { mkdirSync(path.dirname(path.join(folder, name)), { recursive: true }); writeFileSync(path.join(folder, name), 'old'); }
  put(folder, '2', NEW);
  assert.equal(run(folder).status, 0);
  check(folder, NEW);
  for (const name of ['node_modules.packed/a/index.js', 'site/apps/web/.next.packed/[x]/page.js', 'node_modules/old/index.js']) assert.ok(!existsSync(path.join(folder, 'app', name)), name);
  for (const name of OWN) assert.ok(existsSync(path.join(folder, name)), name);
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

test('a missing or wrong bundle is refused with a clear message', () => {
  const folder = empty();
  put(folder, '1', BASE);
  writeFileSync(path.join(folder, 'app.bundle'), 'other');
  assert.match(run(folder).stderr, /not complete: app\.bundle is from another version or damaged/);
  rmSync(path.join(folder, 'app.bundle'));
  const result = run(folder);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /app\.bundle is missing/);
});
