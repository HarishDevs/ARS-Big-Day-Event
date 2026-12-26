// Builds two packages for GoDaddy Node.js Hosting, following https://github.com/godaddy/nodejs-hosting-agent-skill (contract 3).
// Everything is included, so the host has nothing to install.
//   npm run release -- production     reads .env.production
//   npm run release -- staging        reads .env.staging
// These files hold only the public settings listed in infrastructure/deployment/release.env.example.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseEnv } from 'node:util';

const root = path.join(import.meta.dirname, '..');
const target = process.argv[2];
if (!['production', 'staging'].includes(target)) stop('Say which one: npm run release -- production, or staging.');
const file = path.join(root, `.env.${target}`);
if (!existsSync(file)) stop(`Copy infrastructure/deployment/release.env.example to .env.${target} and fill it in.`);
const given = parseEnv(readFileSync(file, 'utf8'));
const NAMES = ['WEB_ORIGIN', 'NEXT_PUBLIC_API_URL', 'FIREBASE_PROJECT_ID', 'NEXT_PUBLIC_FIREBASE_API_KEY', 'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN'];
const missing = NAMES.filter(n => !given[n]);
if (missing.length) stop(`Missing in .env.${target}: ${missing.join(', ')}`);
if (!/^https:\/\/[^/]+$/.test(given.WEB_ORIGIN) || !/^https:\/\/[^/]+\/api\/v1$/.test(given.NEXT_PUBLIC_API_URL)) stop('WEB_ORIGIN must be https://<website>, and NEXT_PUBLIC_API_URL https://<api>/api/v1');
if (given.FIREBASE_PROJECT_ID.startsWith('demo-')) stop('FIREBASE_PROJECT_ID is a test project.');

function stop(message) { console.error(message); process.exit(1); }
function run(command, options = {}) {
  const { status } = spawnSync(command, { cwd: root, shell: true, stdio: ['ignore', 'ignore', 'inherit'], ...options });
  if (status) stop(`Failed: ${command}`);
}

console.log('Building...');
const env = { ...process.env, FIREBASE_AUTH_EMULATOR: 'false', ...Object.fromEntries(NAMES.map(n => [n, given[n]])) };
run('npm run build', { env });

// Staging and production may share one hosting account, so their folders must not have the same name.
const [apiName, webName] = ['bigday-api', 'bigday-web'].map(name => (target === 'staging' ? `${name}-staging` : name));
const out = path.join(root, 'release', target);
rmSync(out, { recursive: true, force: true });
const server = path.join(root, 'infrastructure/deployment/server');
const builtAt = `${new Date().toISOString().slice(0, 16)}Z`;
const number = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const git = args => spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout.trim();
const commit = git(['rev-parse', '--short', 'HEAD']) + (git(['status', '--porcelain']) ? ' with changes that are not in Git' : '');

// ---- API: only the files that are really used
const api = path.join(out, apiName);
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
  cpSync(from, path.join(api, 'app', own ? path.join('node_modules/@bigday', own.name, name.slice(own.real.length)) : name));
}
cpSync(path.join(root, 'packages/database/prisma/migrations'), path.join(api, 'app/migrations'), { recursive: true });
cpSync(path.join(server, 'api.cjs'), path.join(api, 'app.cjs'));

// ---- Website
const web = path.join(out, webName);
const built = path.join(root, 'apps/web/.next');
// Pictures are not resized on the server, so the image library, which differs per system, is left out.
cpSync(path.join(built, 'standalone'), path.join(web, 'app'), { recursive: true, dereference: true, filter: f => !/[\\/]node_modules[\\/](@img|sharp)([\\/]|$)/.test(f) });
cpSync(path.join(built, 'static'), path.join(web, 'app/apps/web/.next/static'), { recursive: true });
cpSync(path.join(root, 'apps/web/public'), path.join(web, 'app/apps/web/public'), { recursive: true });
cpSync(path.join(server, 'web.cjs'), path.join(web, 'app.cjs'));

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
for (const name of [apiName, webName]) {
  const folder = path.join(out, name);
  const about = { name, version: number };
  cpSync(path.join(server, 'unpack.cjs'), path.join(folder, 'unpack.cjs'));
  writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ ...about, private: true, main: 'app.cjs', scripts: { build: 'node unpack.cjs', start: 'node app.cjs' }, engines: { node: '>=22.18.0' }, dependencies: {} }, null, 2));
  writeFileSync(path.join(folder, 'package-lock.json'), JSON.stringify({ ...about, lockfileVersion: 3, requires: true, packages: { '': about } }, null, 2));
  writeFileSync(path.join(folder, '.npmrc'), 'registry=https://registry.npmjs.org/\n');
  writeFileSync(path.join(folder, 'VERSION'), `${number} ${target} ${builtAt} ${commit}\n`);
  pack(path.join(folder, 'app'));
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
}
// The settings to upload on the hosting page, next to the zips and never inside them.
const settings = path.join(root, `.env.${target}.server`);
if (existsSync(settings)) {
  const lines = readFileSync(settings, 'utf8').split(/\r?\n/).filter(line => /^[A-Z_]+=.+/.test(line));
  writeFileSync(path.join(out, `${apiName}.env`), `${['NODE_ENV=production', ...lines].join('\n')}\n`);
  console.log(`release/${target}/${apiName}.env  private settings for the hosting page. Never commit or send it.`);
}
const important = [...warnings].filter(w => !/Failed to resolve dependency/.test(w.message));
if (important.length) console.log(important.map(w => w.message.split('\n')[0]).join('\n'));
console.log('The local build now has the live addresses. Run "npm run build" before testing on this computer again.');
