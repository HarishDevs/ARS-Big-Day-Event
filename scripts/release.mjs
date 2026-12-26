// Builds the package for GoDaddy Node.js Hosting, following https://github.com/godaddy/nodejs-hosting-agent-skill (contract 3).
// One app: the API, with the website next to it. Everything is included, so the host has nothing to install.
//   npm run release        reads .env.production, which holds only the settings listed in infrastructure/deployment/release.env.example
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { gzipSync } from 'node:zlib';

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

const about = { name, version: number };
writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ ...about, private: true, main: 'app.cjs', scripts: { build: 'node unpack.cjs', start: 'node app.cjs' }, engines: { node: '>=22.18.0' }, dependencies: {} }, null, 2));
writeFileSync(path.join(folder, 'package-lock.json'), JSON.stringify({ ...about, lockfileVersion: 3, requires: true, packages: { '': about } }, null, 2));
writeFileSync(path.join(folder, '.npmrc'), 'registry=https://registry.npmjs.org/\n');
writeFileSync(path.join(folder, 'VERSION'), `${number} ${target} ${builtAt} ${commit}\n`);
// Everything goes into one file. unpack.cjs says why.
const app = path.join(folder, 'app');
const inside = readdirSync(app, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(app, path.join(e.parentPath, e.name)).split(path.sep).join('/')).sort();
const wrong = inside.find(name => /(^|\/)\.env|\.env$|sms-outbox/.test(name));
if (wrong) stop(`${wrong} must not be in a release.`);
const contents = inside.map(name => readFileSync(path.join(app, name)));
// The package becomes public. Nobody can look for keys in a compressed file afterwards, so this is done here.
const secrets = ['.env', `.env.${target}.server`].map(file => path.join(root, file)).filter(existsSync)
  .flatMap(file => Object.entries(parseEnv(readFileSync(file, 'utf8')))).filter(([key, value]) => /KEY|PASSWORD|SECRET|DATABASE_URL/.test(key) && !key.startsWith('NEXT_PUBLIC_') && value.length >= 8);
for (const [key, value] of secrets) { const at = contents.findIndex(data => data.includes(value)); if (at >= 0) stop(`The value of ${key} is in ${inside[at]}.`); }
if (!secrets.some(([key]) => key === 'MOBILE_HASH_KEY')) stop('The private settings could not be read, so the package was not checked for them.');
const hashOf = data => createHash('sha256').update(data).digest('base64url').slice(0, 22);
const bundle = gzipSync(Buffer.concat(contents), { level: 9 });
writeFileSync(path.join(folder, 'app.bundle'), bundle);
writeFileSync(path.join(folder, 'files.json'), JSON.stringify({ bundle: hashOf(bundle), files: Object.fromEntries(inside.map((name, i) => [name, [hashOf(contents[i]), contents[i].length]])) }));
rmSync(app, { recursive: true });
const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter(e => e.isFile());
const secret = files.find(e => /^\.env|sms-outbox/.test(e.name));
if (secret) stop(`${secret.name} must not be in a release.`);
// package.json has to be at the top of the zip, not in a folder. Windows' own tar makes zip files; Git's does not.
const zip = `${name}-${number}.zip`;
const names = readdirSync(folder).join(' ');
run(process.platform === 'win32' ? `"${process.env.SystemRoot}\\System32\\tar.exe" -a -cf ../${zip} ${names}` : `zip -qr ../${zip} ${names}`, { cwd: folder });
const size = statSync(path.join(out, zip)).size / 1e6;
if (size > 100) stop(`${zip} is over the host's limit of 100 MB.`);
console.log(`release/${target}/${zip}  ${inside.length} files, ${size.toFixed(1)} MB`);
// The settings to upload on the hosting page, next to the zips and never inside them.
const settings = path.join(root, `.env.${target}.server`);
if (existsSync(settings)) {
  const given = parseEnv(readFileSync(settings, 'utf8'));
  const relay = given.SMS_PROVIDER === 'relay';
  // With the relay, SmartPing's settings belong on cPanel only.
  const lines = readFileSync(settings, 'utf8').split(/\r?\n/).filter(line => /^[A-Z_]+=.+/.test(line) && !(relay && line.startsWith('SMARTPING_')));
  writeFileSync(path.join(out, `${name}.env`), `${['NODE_ENV=production', ...lines].join('\n')}\n`);
  console.log(`release/${target}/${name}.env  private settings for the hosting page. Never commit or send it.`);
  if (relay) {
    const cpanel = path.join(root, 'infrastructure/cpanel');
    const values = { relay_key: given.SMS_RELAY_KEY, username: given.SMARTPING_USERNAME, sender_id: given.SMARTPING_SENDER_ID, template_id: given.SMARTPING_TEMPLATE_ID };
    let text = readFileSync(path.join(cpanel, 'bigday-sms-settings.example.php'), 'utf8').replace(/^\/\/ Settings of.*$/m, "// Settings of the SMS relay. Type the SmartPing password below, then upload to the cPanel home folder, ABOVE public_html, with permissions 0600.");
    for (const [key, value] of Object.entries(values)) text = text.replace(`'${key}' => ''`, () => `'${key}' => '${(value ?? '').replace(/[\\']/g, '\\$&')}'`);
    mkdirSync(path.join(out, 'cpanel'));
    writeFileSync(path.join(out, 'cpanel/bigday-sms-settings.php'), text);
    cpSync(path.join(cpanel, 'bigday-sms.php'), path.join(out, 'cpanel/bigday-sms.php'));
    console.log(`release/${target}/cpanel/  the SMS relay and its private settings, for cPanel. Never commit or send them.`);
  }
}
const important = [...warnings].filter(w => !/Failed to resolve dependency/.test(w.message));
if (important.length) console.log(important.map(w => w.message.split('\n')[0]).join('\n'));
console.log('The local build now has the live addresses. Run "npm run build" before testing on this computer again.');
