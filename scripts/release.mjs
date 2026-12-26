// Builds the package for GoDaddy Node.js Hosting, following https://github.com/godaddy/nodejs-hosting-agent-skill (contract 3).
// One app: the API, with the website next to it. Everything is included, so the host has nothing to install.
//   npm run release        reads .env.production, which holds only the settings listed in infrastructure/deployment/release.env.example
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseEnv } from 'node:util';

const root = path.join(import.meta.dirname, '..');
const target = 'production';
const file = path.join(root, `.env.${target}`);
if (!existsSync(file)) stop(`Copy infrastructure/deployment/release.env.example to .env.${target} and fill it in.`);
const given = parseEnv(readFileSync(file, 'utf8'));
const NAMES = ['WEB_ORIGIN', 'FIREBASE_PROJECT_ID', 'NEXT_PUBLIC_FIREBASE_API_KEY', 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN'];
const missing = NAMES.filter(n => !given[n]);
if (missing.length) stop(`Missing in .env.${target}: ${missing.join(', ')}`);
if (!/^https:\/\/[^/]+$/.test(given.WEB_ORIGIN)) stop('WEB_ORIGIN must be https://<address>, without a path');
if (given.FIREBASE_PROJECT_ID.startsWith('demo-')) stop('FIREBASE_PROJECT_ID is a test project.');

function stop(message) { console.error(message); process.exit(1); }
function run(command, options = {}) {
  const { status } = spawnSync(command, { cwd: root, shell: true, stdio: ['ignore', 'ignore', 'inherit'], ...options });
  if (status) stop(`Failed: ${command}`);
}

console.log('Building...');
// The API is at the same address as the pages.
const env = { ...process.env, FIREBASE_AUTH_EMULATOR: 'false', NEXT_PUBLIC_API_URL: '/api/v1', ...Object.fromEntries(NAMES.map(n => [n, given[n]])) };
run('npm run build', { env });

const name = 'bigday';
const out = path.join(root, 'release', target);
rmSync(out, { recursive: true, force: true });
const server = path.join(root, 'infrastructure/deployment/server');
const builtAt = `${new Date().toISOString().slice(0, 16)}Z`;
const number = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const git = args => spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout.trim();
const commit = git(['rev-parse', '--short', 'HEAD']) + (git(['status', '--porcelain']) ? ' with changes that are not in Git' : '');

// ---- API: only the files that are really used
const folder = path.join(out, name);
const { nodeFileTrace } = createRequire(import.meta.url)('next/dist/compiled/@vercel/nft');
const dist = path.join(root, 'apps/api/dist');
const { fileList, warnings } = await nodeFileTrace([path.join(dist, 'main.js')], {
  base: root,
  // Local folders that the code only names. They never belong in a release.
  ignore: name => /^(\.dev|\.env|release)/.test(name),
});
const links = readdirSync(path.join(root, 'node_modules/@bigday')).map(name => ({ name, real: path.relative(root, realpathSync(path.join(root, 'node_modules/@bigday', name))) }));
for (const name of fileList) {
  const from = path.join(root, name);
  if (!statSync(from).isFile()) continue;
  // The project's own packages are links here. On the server they are ordinary folders.
  const own = links.find(l => name.startsWith(l.real + path.sep) && l.real.startsWith('packages'));
  cpSync(from, path.join(folder, 'app', own ? path.join('node_modules/@bigday', own.name, name.slice(own.real.length)) : name));
}
cpSync(path.join(root, 'packages/database/prisma/migrations'), path.join(folder, 'app/migrations'), { recursive: true });
for (const file of ['app.cjs', 'unpack.cjs']) cpSync(path.join(server, file), path.join(folder, file));

// ---- Website, with its own packages
const web = path.join(folder, 'app/site');
const built = path.join(root, 'apps/web/.next');
// Pictures are not resized on the server, so the image library, which differs per system, is left out.
cpSync(path.join(built, 'standalone'), web, { recursive: true, dereference: true, filter: f => !/[\\/]node_modules[\\/](@img|sharp)([\\/]|$)/.test(f) });
cpSync(path.join(built, 'static'), path.join(web, 'apps/web/.next/static'), { recursive: true });
cpSync(path.join(root, 'apps/web/public'), path.join(web, 'apps/web/public'), { recursive: true });

const HIDDEN = ['node_modules', '.next'];
/** See unpack.cjs. */
function pack(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const from = path.join(folder, entry.name);
    pack(from);
    if (HIDDEN.includes(entry.name)) renameSync(from, `${from}.packed`);
  }
}
const about = { name, version: number };
writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ ...about, private: true, main: 'app.cjs', scripts: { build: 'node unpack.cjs', start: 'node app.cjs' }, engines: { node: '>=22.18.0' }, dependencies: {} }, null, 2));
writeFileSync(path.join(folder, 'package-lock.json'), JSON.stringify({ ...about, lockfileVersion: 3, requires: true, packages: { '': about } }, null, 2));
writeFileSync(path.join(folder, '.npmrc'), 'registry=https://registry.npmjs.org/\n');
writeFileSync(path.join(folder, 'VERSION'), `${number} ${target} ${builtAt} ${commit}\n`);
pack(path.join(folder, 'app'));
// What unpack.cjs has to end up with.
const inside = readdirSync(path.join(folder, 'app'), { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name));
writeFileSync(path.join(folder, 'files.json'), JSON.stringify(Object.fromEntries(inside.map(file => [
  path.relative(path.join(folder, 'app'), file).split(path.sep).join('/').replace(/(node_modules|\.next)\.packed(?=\/)/g, '$1'),
  createHash('sha256').update(readFileSync(file)).digest('base64url').slice(0, 22),
])), null, 0));
const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter(e => e.isFile());
const secret = files.find(e => /^\.env|sms-outbox/.test(e.name));
if (secret) stop(`${secret.name} must not be in a release.`);
// package.json has to be at the top of the zip, not in a folder. Windows' own tar makes zip files; Git's does not.
const zip = `${name}-${number}.zip`;
const names = readdirSync(folder).join(' ');
run(process.platform === 'win32' ? `"${process.env.SystemRoot}\\System32\\tar.exe" -a -cf ../${zip} ${names}` : `zip -qr ../${zip} ${names}`, { cwd: folder });
const size = statSync(path.join(out, zip)).size / 1e6;
if (size > 100) stop(`${zip} is over the host's limit of 100 MB.`);
console.log(`release/${target}/${zip}  ${files.length} files, ${size.toFixed(1)} MB`);
// The settings to upload on the hosting page, next to the zips and never inside them.
const settings = path.join(root, `.env.${target}.server`);
if (existsSync(settings)) {
  const lines = readFileSync(settings, 'utf8').split(/\r?\n/).filter(line => /^[A-Z_]+=.+/.test(line));
  writeFileSync(path.join(out, `${name}.env`), `${['NODE_ENV=production', ...lines].join('\n')}\n`);
  console.log(`release/${target}/${name}.env  private settings for the hosting page. Never commit or send it.`);
}
const important = [...warnings].filter(w => !/Failed to resolve dependency/.test(w.message));
if (important.length) console.log(important.map(w => w.message.split('\n')[0]).join('\n'));
console.log('The local build now has the live addresses. Run "npm run build" before testing on this computer again.');
