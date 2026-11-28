// Vercel install check: the API's runtime packages must be real folders inside apps/api,
// because Vercel only ships files from the service folder. Fails the build with a clear
// message if a package resolves to somewhere outside (e.g. a pnpm link into the repo root).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
let failed = false;
for (const name of ['express', 'cors', 'zod', 'dotenv', 'libsql']) {
  try {
    const real = fs.realpathSync(require.resolve(name, { paths: [root] }));
    const inside = real.startsWith(root + path.sep);
    console.log(`[check-deps] ${name}: ${inside ? 'ok' : 'OUTSIDE the service folder'} (${path.relative(root, real)})`);
    if (!inside) failed = true;
  } catch (err) {
    console.log(`[check-deps] ${name}: NOT INSTALLED (${err.message.split('\n')[0]})`);
    failed = true;
  }
}
if (failed) {
  console.error('[check-deps] The API would crash at startup on Vercel. Install its packages inside apps/api.');
  process.exit(1);
}
