// Started by "npm start" on GoDaddy Node.js Hosting. The settings come from the hosting page.
require('./unpack.cjs');
const [major, minor] = process.versions.node.split('.').map(Number);
if (!((major === 22 && minor >= 18) || (major === 24 && minor >= 11) || major > 24)) {
  console.error(`Node.js ${process.versions.node} is too old. 22.18 or later is needed.`);
  process.exit(1);
}
process.env.NODE_ENV ||= 'production';
process.env.SELF_SERVICE ||= 'true';
process.env.WEBSITE_SERVER = require('node:path').join(__dirname, 'app/site/apps/web/server.js');
import('./app/apps/api/dist/main.js').catch(error => { console.error(error); process.exit(1); });
