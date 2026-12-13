import postgres from 'postgres';
import { env } from './env';

export type Sql = postgres.Sql<Record<string, unknown>>;
export type Tx = postgres.TransactionSql<Record<string, unknown>>;
/** Either the pool or a transaction. */
export type Db = Sql | Tx;

let pool: Sql | null = null;

export function db(): Sql {
  if (!pool) {
    const url = env().DATABASE_URL;
    pool = postgres(url, {
      max: env().NODE_ENV === 'production' ? 3 : 10,
      idle_timeout: 20,
      // Supabase transaction pooler (port 6543) does not support prepared statements.
      prepare: !url.includes(':6543'),
      transform: { undefined: null },
      onnotice: () => {},
    });
  }
  return pool;
}

export async function closeDb() {
  if (pool) { await pool.end({ timeout: 5 }); pool = null; }
}

/** Run fn in a transaction. */
export function tx<T>(fn: (t: Tx) => Promise<T>): Promise<T> {
  return db().begin(fn) as Promise<T>;
}

/** geography point literal for parameterised queries. */
export const pointWkt = (p: { lat: number; lng: number }) => `SRID=4326;POINT(${p.lng} ${p.lat})`;
