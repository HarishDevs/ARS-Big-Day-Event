// Started by "npm start" on GoDaddy Node.js Hosting. The website needs no settings: its public ones were built in.
require('./unpack.cjs');
// Linux often sets HOSTNAME to the machine's name, which Next.js would take as the address to listen on.
process.env.HOSTNAME = '0.0.0.0';
import('./app/apps/web/server.js').catch(error => { console.error(error); process.exit(1); });
