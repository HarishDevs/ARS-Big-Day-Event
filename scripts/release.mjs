// Builds two packages to upload to the server. Nothing has to be installed or built there.
//   npm run release -- production     reads .env.production
//   npm run release -- staging        reads .env.staging
// These files hold only the public settings listed in infrastructure/deployment/release.env.example.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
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
const version = `${new Date().toISOString().slice(0, 16)}Z`;

// ---- API: only the files that are really used
const api = path.join(out, apiName);
const { nodeFileTrace } = createRequire(import.meta.url)('next/dist/compiled/@vercel/nft');
const dist = path.join(root, 'apps/api/dist');
const { fileList, warnings } = await nodeFileTrace(['main.js', ...readdirSync(path.join(dist, 'cli')).filter(f => f.endsWith('.js')).map(f => `cli/${f}`)].map(f => path.join(dist, f)), {
  base: root,
  // Local folders that the code only names. They never belong in a release.
  ignore: name => /^(\.dev|\.env|uploads|backups|release)/.test(name),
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
cpSync(path.join(server, 'run.cjs'), path.join(api, 'run.cjs'));
cpSync(path.join(root, 'infrastructure/deployment/server.env.example'), path.join(api, 'env.example'));
writeFileSync(path.join(api, 'package.json'), JSON.stringify({ name: apiName, private: true, scripts: Object.fromEntries(['setup', 'check', 'jobs', 'backup'].map(c => [c, `node run.cjs ${c}`])) }, null, 2));

// ---- Website
const web = path.join(out, webName);
const built = path.join(root, 'apps/web/.next');
// Pictures are not resized on the server, so the image library, which differs per system, is left out.
cpSync(path.join(built, 'standalone'), path.join(web, 'app'), { recursive: true, dereference: true, filter: f => !/[\\/]node_modules[\\/](@img|sharp)([\\/]|$)/.test(f) });
cpSync(path.join(built, 'static'), path.join(web, 'app/apps/web/.next/static'), { recursive: true });
cpSync(path.join(root, 'apps/web/public'), path.join(web, 'app/apps/web/public'), { recursive: true });
cpSync(path.join(server, 'web.cjs'), path.join(web, 'app.cjs'));
writeFileSync(path.join(web, 'package.json'), JSON.stringify({ name: webName, private: true }, null, 2));

for (const name of [apiName, webName]) {
  writeFileSync(path.join(out, name, 'app/VERSION'), `${target} ${version}\n`);
  const files = readdirSync(path.join(out, name), { recursive: true, withFileTypes: true }).filter(e => e.isFile());
  const secret = files.find(e => /^\.env|sms-outbox/.test(e.name));
  if (secret) stop(`${secret.name} must not be in a release.`);
  run(`tar -czf ${name}.tar.gz ${name}`, { cwd: out });
  console.log(`release/${target}/${name}.tar.gz  ${files.length} files, ${(statSync(path.join(out, `${name}.tar.gz`)).size / 1e6).toFixed(1)} MB`);
}
const important = [...warnings].filter(w => !/Failed to resolve dependency/.test(w.message));
if (important.length) console.log(important.map(w => w.message.split('\n')[0]).join('\n'));
console.log('The local build now has the live addresses. Run "npm run build" before testing on this computer again.');
