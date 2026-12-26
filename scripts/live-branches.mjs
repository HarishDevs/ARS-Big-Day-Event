// Puts the packages of `npm run release -- production` on the branches live-api and live-web, which GoDaddy pulls.
//   npm run release:github      then: git push origin live-api live-web
// Each release is one commit, so an earlier one can be found again. The working folder and main are not touched.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const index = path.join(root, '.git', 'live-index');
function stop(message) { console.error(message); process.exit(1); }
function git(args, env = {}) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1e8, env: { ...process.env, ...env } });
  if (r.status) stop(`git ${args[0]} failed: ${r.stderr}`);
  return r.stdout.trim();
}
const tip = ref => spawnSync('git', ['rev-parse', '--verify', '--quiet', ref], { cwd: root, encoding: 'utf8' }).stdout.trim();

const number = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;
for (const [name, branch] of [['bigday-api', 'live-api'], ['bigday-web', 'live-web']]) {
  const folder = path.join(root, 'release/production', name);
  if (!existsSync(path.join(folder, 'VERSION'))) stop('Run "npm run release -- production" first.');
  const version = readFileSync(path.join(folder, 'VERSION'), 'utf8').trim();
  if (!version.startsWith(`${number} production `) || version.includes('not in Git')) stop(`${name} was made from other code: ${version}. Commit first, then make the release again.`);
  if (readdirSync(folder, { recursive: true }).some(f => /(^|[\\/])\.env|\.env$|sms-outbox/.test(f))) stop(`${name} holds a settings file.`);
  // Git must not change line endings: the database checks that its migrations are the same to the letter.
  writeFileSync(path.join(folder, '.gitattributes'), '* -text\n');
  rmSync(index, { force: true });
  const env = { GIT_INDEX_FILE: index, GIT_WORK_TREE: folder, GIT_DIR: path.join(root, '.git') };
  git(['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', '-c', 'core.longpaths=true', 'add', '-A', '-f', folder], env);
  const tree = git(['write-tree'], env);
  rmSync(index, { force: true });
  const parent = tip(`refs/remotes/origin/${branch}`) || tip(`refs/heads/${branch}`);
  if (parent && git(['rev-parse', `${parent}^{tree}`]) === tree) { console.log(`${branch}: nothing new`); continue; }
  const commit = git(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', `Version ${version}`]);
  git(['update-ref', `refs/heads/${branch}`, commit]);
  console.log(`${branch}: ${version}`);
}
console.log('Now: git push origin live-api live-web');
