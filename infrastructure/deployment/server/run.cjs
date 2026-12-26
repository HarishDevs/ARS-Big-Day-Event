// Commands for the server: node run.cjs <command>
const { existsSync } = require('node:fs');
const path = require('node:path');

const COMMANDS = { setup: 'setup', check: 'check', 'admin:create': 'create-super-admin', jobs: 'run-jobs', backup: 'backup', restore: 'backup' };
const command = process.argv.splice(2, 1)[0];
if (!Object.hasOwn(COMMANDS, command ?? '')) {
  console.error(`Use one of: ${Object.keys(COMMANDS).join(', ')}`);
  process.exit(1);
}
const settings = path.join(__dirname, '.env');
if (existsSync(settings)) process.loadEnvFile(settings);
process.env.NODE_ENV ||= 'production';
process.env.BIGDAY_COMMAND = command;
import(`./app/apps/api/dist/cli/${COMMANDS[command]}.js`).catch(error => { console.error(error); process.exit(1); });
