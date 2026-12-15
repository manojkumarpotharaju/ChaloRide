import { db } from '../db';
import { env } from '../env';
import { limit } from './http';

/**
 * Fixed-window counter stored in Postgres, so the limit holds across server instances.
 */
export async function sharedLimit(key: string, max: number, windowMs: number): Promise<boolean> {
  const [row] = await db()`
    insert into rate_limits (key, n, reset_at) values (${key}, 1, now() + ${windowMs} * interval '1 millisecond')
    on conflict (key) do update set
      n = case when rate_limits.reset_at < now() then 1 else rate_limits.n + 1 end,
      reset_at = case when rate_limits.reset_at < now() then excluded.reset_at else rate_limits.reset_at end
    returning n`;
  return (row!.n as number) <= max;
}

export async function rateLimit(key: string, max: number, windowMs: number): Promise<boolean> {
  if (env().SYNTHETIC_DATA_ONLY) return limit(key, max, windowMs);
  return sharedLimit(key, max, windowMs);
}
