import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';

await mkdir('dist/aws', { recursive: true });
await build({
  entryPoints: ['src/aws-lambda.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outfile: 'dist/aws/index.mjs',
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
});
console.log('Built AWS Lambda handler: dist/aws/index.mjs');
