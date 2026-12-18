import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../next.config.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const loadConfig = (env) => runInNewContext(compiled, { URL, process: { env }, exports: {} });

test('Vercel builds reject missing or malformed API URLs', () => {
  for (const value of [undefined, '', 'not-a-url']) {
    assert.throws(() => loadConfig({ VERCEL: '1', NEXT_PUBLIC_API_URL: value }), /Set NEXT_PUBLIC_API_URL/);
  }
});

test('Vercel builds reject local, insecure, or credential-bearing API URLs', () => {
  for (const value of ['http://localhost:8787', 'https://localhost', 'https://user:pass@example.invalid', 'https://example.invalid?x=1']) {
    assert.throws(() => loadConfig({ VERCEL: '1', NEXT_PUBLIC_API_URL: value }), /NEXT_PUBLIC_API_URL must be/);
  }
});

test('Vercel accepts an HTTPS API base URL and local builds keep their defaults', () => {
  assert.doesNotThrow(() => loadConfig({ VERCEL: '1', NEXT_PUBLIC_API_URL: 'https://api.example.invalid/stage' }));
  assert.doesNotThrow(() => loadConfig({}));
});
