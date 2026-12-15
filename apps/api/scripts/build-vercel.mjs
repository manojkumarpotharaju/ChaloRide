// Bundles the API into Vercel's Build Output API v3 layout (.vercel/output) — no framework detection needed.
import { build } from 'esbuild';
import { mkdir, rm, writeFile } from 'node:fs/promises';

const out = '.vercel/output';
await rm(out, { recursive: true, force: true });
const fn = `${out}/functions/index.func`;
await mkdir(fn, { recursive: true });
await build({
  entryPoints: ['src/vercel.ts'], bundle: true, platform: 'node', target: 'node22', format: 'esm',
  outfile: `${fn}/index.mjs`, sourcemap: false, minify: false,
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
});
await writeFile(`${fn}/.vc-config.json`, JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 30 }, null, 2));
await writeFile(`${out}/config.json`, JSON.stringify({
  version: 3,
  routes: [{ src: '/(.*)', dest: '/index' }],
  crons: [{ path: '/v1/public/jobs/daily', schedule: '30 21 * * *' }],
}, null, 2));
console.log('Built .vercel/output (Vercel Build Output API v3)');
