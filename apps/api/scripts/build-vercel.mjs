// Bundles the API into Vercel's Build Output API v3 layout (.vercel/output) — no framework detection needed.
import { build } from 'esbuild';
import { mkdir, rm, writeFile } from 'node:fs/promises';

const out = '.vercel/output';
// Match the function runtime to the Node version Vercel builds with (Project Settings → Node.js Version), never below 22.
const runtime = `nodejs${Math.max(22, Number(process.versions.node.split('.')[0]))}.x`;
await rm(out, { recursive: true, force: true });
const fn = `${out}/functions/index.func`;
await mkdir(fn, { recursive: true });
await build({
  entryPoints: ['src/vercel.ts'], bundle: true, platform: 'node', target: 'node22', format: 'esm',
  outfile: `${fn}/index.mjs`, sourcemap: false, minify: false,
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
});
await writeFile(`${fn}/.vc-config.json`, JSON.stringify({ runtime, handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 30 }, null, 2));
await writeFile(`${out}/config.json`, JSON.stringify({
  version: 3,
  routes: [{ src: '/(.*)', dest: '/index' }],
  crons: [{ path: '/v1/public/jobs/daily', schedule: '30 21 * * *' }],
}, null, 2));
console.log(`Built .vercel/output (Vercel Build Output API v3, runtime ${runtime})`);
