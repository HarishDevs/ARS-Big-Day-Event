// Started by cPanel. Settings come from cPanel first, then from the .env file next to this file.
const { existsSync } = require('node:fs');
const path = require('node:path');

const [major, minor] = process.versions.node.split('.').map(Number);
if (!((major === 22 && minor >= 18) || (major === 24 && minor >= 11) || major > 24)) {
  console.error(`Node.js ${process.versions.node} is too old. Choose 22.18 or later in Setup Node.js App.`);
  process.exit(1);
}
const settings = path.join(__dirname, '.env');
if (existsSync(settings)) process.loadEnvFile(settings);
process.env.NODE_ENV ||= 'production';
import('./app/apps/api/dist/main.js').catch(error => { console.error(error); process.exit(1); });
