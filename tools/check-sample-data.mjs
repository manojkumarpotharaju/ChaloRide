// Fails if sample data from the design exports leaked into code (brief: "never ship them").
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const BANNED = [
  'VahanGo', 'vahango', '36AAACV1234F1Z5', 'T-Hub Phase', 'Ramesh Kumar', 'Karthik Reddy', 'Vikram Rao', 'Anitha Sharma', 'Sneha Nair',
  'Suresh Reddy', 'Kavitha Nair', 'Arjun Verma', 'Divya Rao', 'Imran Khan', 'Mahesh Babu', 'Priya Reddy', 'Srinivas Rao',
  '98490', 'TS 09 UB 4821', 'TS09UB4821', 'TS 07 GA 9012', 'okicici', 'okhdfcbank', 'HYD50', 'OUT100', 'KARTHIK100', 'RGIA50',
  '45,000', '₹5L', '0% Fee Trial', 'DPDP', 'VG-HYD', 'VG-88', 'TKT-55',
];
const ROOTS = ['apps', 'packages', 'supabase'];
const SKIP = new Set(['node_modules', '.next', '.expo', 'dist', '.turbo', '.vercel', 'android', 'ios', 'storage']);
const EXT = /\.(ts|tsx|js|mjs|json|sql|css|svg|md)$/;
let bad = 0;
function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = path.join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else if (EXT.test(name) && !p.endsWith('check-sample-data.mjs') && !p.endsWith('AGENTS.md')) {
      const text = readFileSync(p, 'utf8');
      for (const b of BANNED) if (text.includes(b)) { console.error(`${p}: contains design sample data "${b}"`); bad++; }
    }
  }
}
ROOTS.forEach((r) => walk(r));
if (bad) { console.error(`\n${bad} sample-data hit(s). Remove them.`); process.exit(1); }
console.log('No design sample data found.');
