import { Hono } from 'hono';
import { makeOtp, safeEqual } from '@chaloride/core';
import { AdminLogin, OtpStart, OtpVerify } from '@chaloride/shared';
import { db, tx } from '../db';
import { env } from '../env';
import { AppError, bad, forbidden, tooMany, unauthorized } from '../lib/errors';
import { humanCode, openString, randomDigits, sha256, verifyPassword, verifyTotp } from '../lib/crypto';
import { body, clientIp, limit } from '../lib/http';
import { normalizePhoneForMode } from '../lib/phone';
import { otpSender } from '../ports';
import { audit } from '../services/common';
import { signAdminToken, signUserToken, type AppVars } from '../services/auth';
import { flag, setting } from '../services/config';

export const authRoutes = new Hono<{ Variables: AppVars }>();

authRoutes.post('/otp/start', async (c) => {
  const { phone: raw, app } = await body(c, OtpStart);
  const phone = normalizePhoneForMode(raw);
  if (!phone) throw bad('PHONE_INVALID', 'Enter a valid 10-digit Indian mobile number');
  if (env().NODE_ENV !== 'test' && !limit(`otp-ip:${clientIp(c)}`, 20, 3_600_000)) throw tooMany();
  const [recent] = await db()`select count(*)::int n from otp_challenges where phone = ${phone} and created_at > now() - interval '1 hour'`;
  if ((recent!.n as number) >= 5) throw tooMany('Too many codes requested. Try again in an hour.');

  if (env().SYNTHETIC_DATA_ONLY || await flag('beta_invite_only')) {
    const [inv] = await db()`select 1 from beta_invites where phone = ${phone}`;
    const [existing] = await db()`select 1 from users where phone = ${phone} and status <> 'deleted'`;
    if (!inv && !existing) throw new AppError(403, 'NOT_INVITED', 'ChaloRide is in closed beta. Ask the team for an invite, or request one on our website.');
  }
  const [blocked] = await db()`select 1 from users where phone = ${phone} and status = 'blocked'`;
  if (blocked) throw forbidden('This account is blocked. Please contact support.');

  const code = makeOtp(randomDigits);
  const [ch] = await db()`insert into otp_challenges (phone, app, code_hash, expires_at) values (${phone}, ${app}, ${sha256(`${phone}:${code}`)}, now() + interval '10 minutes') returning id`;
  const delivered = await otpSender().deliver(phone, code, { showOnScreen: await flag('beta_show_otp') });
  return c.json({ challengeId: ch!.id, expiresInS: 600, digits: 6, betaCode: delivered.screenCode ?? null });
});

authRoutes.post('/otp/verify', async (c) => {
  const { challengeId, code, referralCode } = await body(c, OtpVerify);
  const result = await tx(async (t) => {
    const [ch] = await t`select * from otp_challenges where id = ${challengeId} for update`;
    if (!ch || ch.consumed_at || new Date(ch.expires_at as string) < new Date()) throw bad('OTP_EXPIRED', 'This code has expired. Request a new one.');
    if ((ch.attempts as number) >= 5) throw tooMany('Too many wrong codes. Request a new one.');
    if (!safeEqual(ch.code_hash as string, sha256(`${ch.phone}:${code}`))) {
      await t`update otp_challenges set attempts = attempts + 1 where id = ${challengeId}`;
      return { error: true as const };
    }
    await t`update otp_challenges set consumed_at = now() where id = ${challengeId}`;
    const phone = ch.phone as string;
    const app = ch.app as 'user' | 'partner' | 'web';
    let [user] = await t`select id, status from users where phone = ${phone}`;
    let isNew = false;
    if (user && user.status === 'deleted') throw forbidden('This number was deleted. Contact support to restore it.');
    if (user && user.status === 'deletion_pending') {
      // Signing in again within 30 days cancels the deletion request.
      await t`update users set status = 'active' where id = ${user.id as string}`;
      await t`update deletion_requests set status = 'cancelled' where user_id = ${user.id as string} and status = 'pending'`;
    }
    if (!user) {
      isNew = true;
      const riders = Number(await setting('founding_rider_slots', 500));
      [user] = await t`insert into users (phone, referral_code, founding_number)
        values (${phone}, ${humanCode('CR', 6).replace('-', '')},
          (select case when count(*) < ${riders} then count(*) + 1 else null end from users))
        returning id, status`;
      await t`update beta_invites set first_login_at = now() where phone = ${phone}`;
    }
    const userId = user!.id as string;
    await t`insert into user_roles (user_id, role) values (${userId}, 'passenger') on conflict do nothing`;
    if (app === 'partner') {
      await t`insert into user_roles (user_id, role) values (${userId}, 'partner') on conflict do nothing`;
      await t`insert into partners (user_id) values (${userId}) on conflict do nothing`;
    }
    if (isNew && referralCode) {
      const [ref] = await t`select id from users where referral_code = ${referralCode.toUpperCase()} and id <> ${userId}`;
      if (ref) await t`insert into referrals (referee_id, referrer_id) values (${userId}, ${ref.id as string}) on conflict do nothing`;
    }
    const [s] = await t`insert into sessions (user_id, app) values (${userId}, ${app}) returning id`;
    const roles = (await t`select role from user_roles where user_id = ${userId}`).map((r) => r.role as string);
    return { userId, sid: s!.id as string, app, roles, isNew };
  });
  if ('error' in result) throw bad('OTP_WRONG', 'That code is not right. Please check and try again.');
  const token = await signUserToken({ id: result.userId, sid: result.sid, app: result.app, roles: result.roles });
  return c.json({ token, isNewUser: result.isNew, roles: result.roles });
});

authRoutes.post('/logout', async (c) => {
  const h = c.req.header('authorization');
  if (h?.startsWith('Bearer ')) {
    const [, payloadB64] = h.slice(7).split('.');
    try {
      const p = JSON.parse(Buffer.from(payloadB64!, 'base64url').toString());
      if (p.sid) await db()`update sessions set revoked_at = now() where id = ${p.sid} and revoked_at is null`;
    } catch { /* ignore malformed */ }
  }
  return c.json({ ok: true });
});

/* ---------------- Admin login: email + password + authenticator code ---------------- */
authRoutes.post('/admin/login', async (c) => {
  const { email, password, totp } = await body(c, AdminLogin);
  if (!limit(`admin-login:${clientIp(c)}`, 10, 900_000)) throw tooMany();
  const [a] = await db()`select * from admin_users where lower(email) = lower(${email})`;
  const ok = a && a.status === 'active' && verifyPassword(password, a.password_hash as string) && verifyTotp(openString(a.totp_secret_enc as string), totp);
  if (!ok) {
    await audit(db(), { actorType: 'system', action: 'admin.login_failed', entity: 'admin_user', entityId: email.toLowerCase() });
    throw unauthorized('Email, password or authenticator code is wrong');
  }
  const [s] = await db()`insert into admin_sessions (admin_id, expires_at) values (${a.id as string}, now() + interval '12 hours') returning id`;
  await db()`update admin_users set last_login_at = now() where id = ${a.id as string}`;
  await audit(db(), { actorType: 'admin', actorId: a.id as string, action: 'admin.login', entity: 'admin_user', entityId: a.id as string });
  const token = await signAdminToken({ id: a.id as string, sid: s!.id as string, role: a.role as never });
  return c.json({ token, admin: { id: a.id, email: a.email, fullName: a.full_name, role: a.role } });
});
