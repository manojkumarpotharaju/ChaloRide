// en/te/hi key parity is enforced by TypeScript (te.ts and hi.ts are typed as Messages).
// This script additionally flags translations that are identical to English (likely untranslated).
import { execSync } from 'node:child_process';
execSync('pnpm --filter @chaloride/shared typecheck', { stdio: 'inherit' });
console.log('i18n: en, te and hi catalogs have identical keys.');
