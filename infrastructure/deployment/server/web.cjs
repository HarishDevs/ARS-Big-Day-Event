// Started by cPanel. The website needs no settings: its public ones were built in.
// Linux often sets HOSTNAME to the machine's name, which Next.js would take as the address to listen on.
process.env.HOSTNAME = '127.0.0.1';
import('./app/apps/web/server.js').catch(error => { console.error(error); process.exit(1); });
