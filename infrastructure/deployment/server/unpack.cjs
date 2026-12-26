// Makes the folder app/ from the single file app.bundle, following the list in files.json. The bundle itself is never moved or changed.
// Why one file: when the host publishes, it copies the preview's folder without node_modules and .next. And when it pulls a new version
// it puts it on top of the old one and brings only what changed. So nothing that is needed may exist only inside app/.
const { createHash } = require('node:crypto');
const { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');

const app = path.join(__dirname, 'app');
const done = path.join(app, 'UNPACKED');
const version = readFileSync(path.join(__dirname, 'VERSION'), 'utf8');
const read = file => { try { return readFileSync(file); } catch { return null; } };
const hashOf = data => createHash('sha256').update(data).digest('base64url').slice(0, 22);

function unpack() {
  const { bundle, files } = JSON.parse(readFileSync(path.join(__dirname, 'files.json'), 'utf8'));
  const packed = read(path.join(__dirname, 'app.bundle'));
  if (!packed || hashOf(packed) !== bundle) {
    console.error(`The package is not complete: app.bundle is ${packed ? 'from another version or damaged' : 'missing'}.\nPull from GitHub again. If that does not help, disconnect the repository and connect it again.`);
    process.exit(1);
  }
  const all = gunzipSync(packed);
  let at = 0;
  for (const [name, [hash, size]] of Object.entries(files)) {
    const data = all.subarray(at, at += size), to = path.join(app, name), now = read(to);
    if (now && hashOf(now) === hash) continue;
    if (existsSync(to) && lstatSync(to).isDirectory()) rmSync(to, { recursive: true });
    mkdirSync(path.dirname(to), { recursive: true });
    // In one step, so that a copy of the app that is starting never sees half a file.
    const half = `${to}.half-${process.pid}`;
    writeFileSync(half, data);
    renameSync(half, to);
  }
  // What is left of older versions goes.
  const clean = folder => {
    for (const entry of readdirSync(path.join(app, folder), { withFileTypes: true })) {
      const name = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isDirectory()) clean(name);
      else if (!files[name] && !/\.half-\d+$/.test(name)) rmSync(path.join(app, name), { force: true });
    }
  };
  clean('');
  writeFileSync(done, version);
  console.log(`Unpacked ${version.split(' ')[0]}.`);
}
const there = ['node_modules', 'site/node_modules', 'site/apps/web/.next'].every(name => existsSync(path.join(app, name)));
if (!there || String(read(done)) !== version) unpack();
