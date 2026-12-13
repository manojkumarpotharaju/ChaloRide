/** Applies supabase/migrations/*.sql in order. Usage: pnpm db:migrate (reads DATABASE_URL). */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';

export async function migrate(url: string, dir = path.resolve(import.meta.dirname, '../../../supabase/migrations'), log = console.info) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
    await sql`alter table schema_migrations enable row level security`;
    const done = new Set((await sql`select name from schema_migrations`).map((r) => r.name as string));
    const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
    for (const f of files) {
      if (done.has(f)) continue;
      const text = await readFile(path.join(dir, f), 'utf8');
      await sql.begin(async (t) => {
        await t.unsafe(text);
        await t`insert into schema_migrations (name) values (${f})`;
      });
      log(`applied ${f}`);
    }
    log('database is up to date');
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.endsWith('migrate.ts')) {
  const url = process.env.DATABASE_URL;
  if (!url) { console.error('Set DATABASE_URL'); process.exit(1); }
  migrate(url).catch((e) => { console.error(e.message); process.exit(1); });
}
