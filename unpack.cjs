// The host tells people to leave out folders named node_modules and .next, and may drop them. They travel as "<name>.packed".
// The host also puts a new version on top of the old one, and may bring only the files that changed. So this works from the list
// in files.json: every file must end up with the right content, wherever it is now, and what is left of older versions goes.
const { createHash } = require('node:crypto');
const { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const app = path.join(__dirname, 'app');
const done = path.join(app, 'UNPACKED');
const version = readFileSync(path.join(__dirname, 'VERSION'), 'utf8');
const files = JSON.parse(readFileSync(path.join(__dirname, 'files.json'), 'utf8'));
const TRAVELS = /(^|\/)(node_modules|\.next)(?=\/)/;
const read = file => { try { return readFileSync(file); } catch { return null; } };
const right = (file, hash) => { const data = read(file); return data !== null && createHash('sha256').update(data).digest('base64url').slice(0, 22) === hash; };

function unpack() {
  const missing = [], folders = new Set();
  for (const [name, hash] of Object.entries(files)) {
    const to = path.join(app, name), found = TRAVELS.exec(name);
    if (found) folders.add(name.slice(0, found.index + found[0].length));
    if (right(to, hash)) continue;
    const from = path.join(app, name.replace(new RegExp(TRAVELS, 'g'), '$1$2.packed'));
    if (!found || !right(from, hash)) { missing.push(name); continue; }
    if (existsSync(to) && lstatSync(to).isDirectory()) rmSync(to, { recursive: true });
    mkdirSync(path.dirname(to), { recursive: true });
    // In one step, so that a copy of the app that is starting never sees half a file.
    const half = `${to}.half-${process.pid}`;
    copyFileSync(from, half);
    renameSync(half, to);
  }
  if (missing.length) {
    console.error(`The package is not complete: ${missing.length} files are missing or damaged, such as ${missing[0]}.\nDisconnect the repository and connect it again, or make a new app, so that the host fetches everything.`);
    process.exit(1);
  }
  const clean = folder => {
    for (const entry of readdirSync(path.join(app, folder), { withFileTypes: true })) {
      const name = `${folder}/${entry.name}`;
      if (entry.isDirectory()) clean(name);
      else if (!files[name] && !/\.half-\d+$/.test(name)) rmSync(path.join(app, name), { force: true });
    }
  };
  for (const folder of folders) clean(folder);
  writeFileSync(done, version);
  console.log(`Unpacked ${version.split(' ')[0]}.`);
}
const there = ['node_modules', 'site/node_modules', 'site/apps/web/.next'].every(name => existsSync(path.join(app, name)));
if (!there || String(read(done)) !== version) unpack();
