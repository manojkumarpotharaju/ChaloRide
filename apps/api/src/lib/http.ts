import type { Context } from 'hono';
import type { z } from 'zod';
import { bad } from './errors';

export async function body<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try { raw = await c.req.json(); } catch { throw bad('INVALID_JSON', 'Request body must be JSON'); }
  const r = schema.safeParse(raw);
  if (!r.success) throw bad('VALIDATION', r.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '), r.error.issues);
  return r.data;
}

export function query<S extends z.ZodType>(c: Context, schema: S): z.infer<S> {
  const r = schema.safeParse(c.req.query());
  if (!r.success) throw bad('VALIDATION', r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  return r.data;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function uuidParam(c: Context, name = 'id'): string {
  const v = c.req.param(name);
  if (!v || !UUID.test(v)) throw bad('INVALID_ID', `Invalid ${name}`);
  return v;
}

/** Simple per-instance limiter (enough for the beta; Upstash Ratelimit can replace it). */
const buckets = new Map<string, { n: number; reset: number }>();
export function limit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) { buckets.set(key, { n: 1, reset: now + windowMs }); return true; }
  b.n += 1;
  return b.n <= max;
}

export function clientIp(c: Context): string {
  return c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? c.req.header('x-real-ip') ?? 'local';
}
