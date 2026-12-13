import type { Context, MiddlewareHandler } from 'hono';
import { jwtVerify, SignJWT } from 'jose';
import { ROLE_PERMISSIONS, type AdminPermission, type AdminRole } from '@chaloride/shared';
import { db } from '../db';
import { env } from '../env';
import { forbidden, unauthorized } from '../lib/errors';

const key = () => new TextEncoder().encode(env().AUTH_JWT_SECRET);
const APP_AUD = 'chaloride-app';
const ADMIN_AUD = 'chaloride-admin';

export interface UserCtx { id: string; sid: string; app: 'user' | 'partner' | 'web'; roles: string[] }
export interface AdminCtx { id: string; sid: string; role: AdminRole; email: string; name: string }

export type AppVars = { user: UserCtx; admin: AdminCtx };

export async function signUserToken(u: UserCtx): Promise<string> {
  return new SignJWT({ sid: u.sid, app: u.app, roles: u.roles })
    .setProtectedHeader({ alg: 'HS256' }).setSubject(u.id).setAudience(APP_AUD).setIssuedAt().setExpirationTime('30d').sign(key());
}

export async function signAdminToken(a: { id: string; sid: string; role: AdminRole }): Promise<string> {
  return new SignJWT({ sid: a.sid, role: a.role })
    .setProtectedHeader({ alg: 'HS256' }).setSubject(a.id).setAudience(ADMIN_AUD).setIssuedAt().setExpirationTime('12h').sign(key());
}

function bearer(c: Context): string {
  const h = c.req.header('authorization') ?? '';
  if (!h.startsWith('Bearer ')) throw unauthorized();
  return h.slice(7);
}

/** Requires a signed-in passenger/partner. Revoked sessions and blocked users are rejected. */
export const requireUser: MiddlewareHandler<{ Variables: AppVars }> = async (c, next) => {
  let payload;
  try { ({ payload } = await jwtVerify(bearer(c), key(), { audience: APP_AUD })); } catch { throw unauthorized(); }
  const [row] = await db()`
    select s.revoked_at, u.status from sessions s join users u on u.id = s.user_id
    where s.id = ${payload.sid as string} and s.user_id = ${payload.sub!}`;
  if (!row || row.revoked_at) throw unauthorized();
  if (row.status === 'blocked') throw forbidden('Your account is blocked. Please contact support.');
  if (row.status === 'deleted') throw unauthorized();
  const roles = (await db()`select role from user_roles where user_id = ${payload.sub!}`).map((r) => r.role as string);
  c.set('user', { id: payload.sub!, sid: payload.sid as string, app: payload.app as UserCtx['app'], roles });
  await next();
};

export const requirePartner: MiddlewareHandler<{ Variables: AppVars }> = async (c, next) => {
  if (!c.get('user').roles.includes('partner')) throw forbidden('Partner account required');
  await next();
};

export const requireAdmin: MiddlewareHandler<{ Variables: AppVars }> = async (c, next) => {
  let payload;
  try { ({ payload } = await jwtVerify(bearer(c), key(), { audience: ADMIN_AUD })); } catch { throw unauthorized(); }
  const [row] = await db()`
    select a.id, a.email, a.full_name, a.role, a.status, s.revoked_at, s.expires_at
    from admin_sessions s join admin_users a on a.id = s.admin_id
    where s.id = ${payload.sid as string} and a.id = ${payload.sub!}`;
  if (!row || row.revoked_at || new Date(row.expires_at as string) < new Date() || row.status !== 'active') throw unauthorized();
  c.set('admin', { id: row.id as string, sid: payload.sid as string, role: row.role as AdminRole, email: row.email as string, name: row.full_name as string });
  await next();
};

export function can(role: AdminRole, perm: AdminPermission) {
  return ROLE_PERMISSIONS[role].includes(perm);
}

export const perm = (p: AdminPermission): MiddlewareHandler<{ Variables: AppVars }> => async (c, next) => {
  if (!can(c.get('admin').role, p)) throw forbidden(`Needs permission ${p}`);
  await next();
};
