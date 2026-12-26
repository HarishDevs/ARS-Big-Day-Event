import assert from 'node:assert/strict';
import { createServer, type AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createDatabase, reachDatabase } from './index.js';

const good = process.env.DATABASE_URL!;
const change = (edit: (url: URL) => void) => { const url = new URL(good); edit(url); return url.href; };
const encrypted = (address: string) => { const url = new URL(address); url.searchParams.set('ssl', 'true'); return url.href; };
const quick = { seconds: 0, pause: 10 };

test('a database that answers is used with encryption if it can', async () => {
  const said: string[] = [];
  assert.equal(await reachDatabase(good, line => said.push(line)), encrypted(good));
  assert.deepEqual(said.filter(line => !/reached/.test(line)), []);
});

test('the real reason is shown, and never the password', async () => {
  const cases: [string, RegExp][] = [
    [change(u => { u.password = 'wrong-secret'; }), /refuses the user name or password.*ER_ACCESS_DENIED_ERROR/],
    [change(u => { u.hostname = 'no-such-host.invalid'; }), /address does not exist.*ENOTFOUND/],
    [change(u => { u.hostname = '127.0.0.1'; u.port = '9'; }), /Nothing answers.*ECONNREFUSED/],
  ];
  await Promise.all(cases.map(async ([url, expected]) => {
    const said: string[] = [];
    await assert.rejects(reachDatabase(url, line => said.push(line), quick), error => { said.push((error as Error).message); return true; });
    for (const line of said) { assert.match(line, expected); assert.doesNotMatch(line, /wrong-secret/); assert.ok(!line.includes(decodeURIComponent(new URL(good).password))); }
  }));
});

test('a missing database is made once, and an existing one is left alone', async () => {
  const admin = createDatabase(good, 1);
  const url = change(u => { u.pathname = '/bigday_reach_test'; });
  try {
    await admin.$executeRawUnsafe('DROP DATABASE IF EXISTS bigday_reach_test');
    const said: string[] = [];
    assert.equal(await reachDatabase(url, line => said.push(line), quick), encrypted(url));
    assert.match(said.join(), /no database "bigday_reach_test".*Created/);
    await admin.$executeRawUnsafe('CREATE TABLE bigday_reach_test.kept (id INT)');
    await reachDatabase(url, () => {}, quick);
    const rows = await admin.$queryRaw<unknown[]>`SELECT 1 FROM information_schema.tables WHERE table_schema = 'bigday_reach_test' AND table_name = 'kept'`;
    assert.equal(rows.length, 1);
  } finally { await admin.$executeRawUnsafe('DROP DATABASE IF EXISTS bigday_reach_test'); await admin.$disconnect(); }
});

test('it waits for a database that starts late', async () => {
  const probe = createServer().listen(0, '127.0.0.1');
  await new Promise(r => probe.once('listening', r));
  const { port } = probe.address() as AddressInfo;
  await new Promise(r => probe.close(r));
  const { connect } = await import('node:net');
  const target = new URL(good);
  const relay = createServer(socket => { const to = connect(Number(target.port || 3306), target.hostname); socket.pipe(to).pipe(socket); for (const s of [socket, to]) s.on('error', () => { socket.destroy(); to.destroy(); }); });
  setTimeout(() => relay.listen(port, '127.0.0.1'), 300);
  const said: string[] = [];
  const url = change(u => { u.hostname = '127.0.0.1'; u.port = String(port); });
  try { assert.equal(await reachDatabase(url, line => said.push(line), { seconds: 20, pause: 200 }), encrypted(url)); } finally { relay.close(); }
  assert.match(said[0]!, /ECONNREFUSED/);
  assert.match(said.at(-1)!, /reached/);
});

test('ssl=true makes an encrypted connection', async () => {
  const db = createDatabase(change(u => u.searchParams.set('ssl', 'true')), 1);
  try {
    const [row] = await db.$queryRaw<{ Value: string }[]>`SHOW STATUS LIKE 'Ssl_cipher'`;
    assert.ok(row!.Value);
  } finally { await db.$disconnect(); }
});
