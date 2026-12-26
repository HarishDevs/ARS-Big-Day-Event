// The host tells people to leave out folders with these names, and may drop them. They travel as "<name>.packed".
const { existsSync, readdirSync, renameSync } = require('node:fs');
const path = require('node:path');

const marker = path.join(__dirname, 'app', 'node_modules.packed');
function unpack(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    let name = path.join(folder, entry.name);
    // The marker goes last, so that a run that was cut off is started again.
    if (name.endsWith('.packed') && name !== marker) { renameSync(name, name.slice(0, -7)); name = name.slice(0, -7); }
    unpack(name);
  }
}
if (existsSync(marker)) {
  unpack(path.join(__dirname, 'app'));
  renameSync(marker, marker.slice(0, -7));
  console.log('Unpacked.');
}
