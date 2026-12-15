import { Hono } from 'hono';
import { ApplyReferral, Consent, PushToken, TrustedContact, UpdateMe } from '@chaloride/shared';
import { z } from 'zod';
import { db, tx } from '../db';
import { bad, conflict, notFound } from '../lib/errors';
import { body, query, uuidParam } from '../lib/http';
import { normalizePhoneForMode } from '../lib/phone';
import { requireFixtureLocations } from '../lib/synthetic-location';
import { maps } from '../ports/maps';
import { requireUser, type AppVars } from '../services/auth';
import { audit } from '../services/common';
import { checkCoupon } from '../services/money';
import { outstandingFees } from '../services/rides';

export const meRoutes = new Hono<{ Variables: AppVars }>();
meRoutes.use('*', requireUser);

meRoutes.get('/', async (c) => {
  const u = c.get('user');
  const [me] = await db()`select id, phone, full_name, email, gender, language, referral_code, founding_number, rating_avg, rating_count, created_at from users where id = ${u.id}`;
  const [partner] = await db()`select partner_type, status, founding_number from partners where user_id = ${u.id}`;
  const [stats] = await db()`select count(*) filter (where state = 'COMPLETED')::int rides from rides where passenger_id = ${u.id}`;
  return c.json({
    id: me!.id, phone: me!.phone, fullName: me!.full_name, email: me!.email, gender: me!.gender, language: me!.language,
    referralCode: me!.referral_code, foundingRiderNumber: me!.founding_number, rating: Number(me!.rating_avg), ratingCount: me!.rating_count,
    roles: u.roles, profileComplete: !!me!.full_name, completedRides: stats!.rides,
    partner: partner ? { partnerType: partner.partner_type, status: partner.status, foundingPartnerNumber: partner.founding_number } : null,
    outstandingFeePaise: await outstandingFees(db(), u.id),
  });
});

meRoutes.patch('/', async (c) => {
  const b = await body(c, UpdateMe);
  const patch: Record<string, unknown> = {};
  if (b.fullName !== undefined) patch.full_name = b.fullName;
  if (b.gender !== undefined) patch.gender = b.gender;
  if (b.language !== undefined) patch.language = b.language;
  if (b.email !== undefined) patch.email = b.email;
  if (Object.keys(patch).length) await db()`update users set ${db()(patch as unknown as Record<string, never>)} where id = ${c.get('user').id}`;
  return c.json({ ok: true });
});

meRoutes.post('/push-token', async (c) => {
  const b = await body(c, PushToken);
  await db()`insert into push_tokens (token, user_id, app, platform) values (${b.token}, ${c.get('user').id}, ${c.get('user').app}, ${b.platform ?? null})
             on conflict (token) do update set user_id = excluded.user_id, app = excluded.app, updated_at = now()`;
  return c.json({ ok: true });
});

meRoutes.post('/consents', async (c) => {
  const b = await body(c, Consent);
  const uid = c.get('user').id;
  if (b.granted) await db()`insert into consents (user_id, purpose, notice_version) values (${uid}, ${b.purpose}, 'beta-1')`;
  else await db()`update consents set withdrawn_at = now() where user_id = ${uid} and purpose = ${b.purpose} and withdrawn_at is null`;
  return c.json({ ok: true });
});

/* trusted contacts */
meRoutes.get('/contacts', async (c) => {
  const rows = await db()`select id, name, phone, relation, mode from trusted_contacts where user_id = ${c.get('user').id} order by created_at`;
  return c.json({ items: rows });
});
meRoutes.post('/contacts', async (c) => {
  const b = await body(c, TrustedContact);
  const phone = normalizePhoneForMode(b.phone);
  if (!phone) throw bad('PHONE_INVALID', 'Enter a valid Indian mobile number');
  const uid = c.get('user').id;
  const [n] = await db()`select count(*)::int n from trusted_contacts where user_id = ${uid}`;
  if ((n!.n as number) >= 5) throw conflict('LIMIT', 'You can add up to 5 trusted contacts');
  const [row] = await db()`insert into trusted_contacts (user_id, name, phone, relation, mode) values (${uid}, ${b.name}, ${phone}, ${b.relation ?? null}, ${b.mode}) returning id`;
  return c.json({ id: row!.id });
});
meRoutes.put('/contacts/:id', async (c) => {
  const b = await body(c, TrustedContact);
  const phone = normalizePhoneForMode(b.phone);
  if (!phone) throw bad('PHONE_INVALID', 'Enter a valid Indian mobile number');
  const r = await db()`update trusted_contacts set name = ${b.name}, phone = ${phone}, relation = ${b.relation ?? null}, mode = ${b.mode} where id = ${uuidParam(c)} and user_id = ${c.get('user').id} returning id`;
  if (!r.length) throw notFound('Contact');
  return c.json({ ok: true });
});
meRoutes.delete('/contacts/:id', async (c) => {
  await db()`delete from trusted_contacts where id = ${uuidParam(c)} and user_id = ${c.get('user').id}`;
  return c.json({ ok: true });
});

/* notifications */
meRoutes.get('/notifications', async (c) => {
  const rows = await db()`select id, kind, title, body, data, read_at, created_at from notifications where user_id = ${c.get('user').id} order by created_at desc limit 100`;
  return c.json({ items: rows });
});
meRoutes.post('/notifications/read', async (c) => {
  await db()`update notifications set read_at = now() where user_id = ${c.get('user').id} and read_at is null`;
  return c.json({ ok: true });
});

/* offers & referrals (6.5) */
meRoutes.get('/offers', async (c) => {
  const uid = c.get('user').id;
  const coupons = await db()`select code, title, description, scope, audience, kind, value, max_discount_paise, min_fare_paise, valid_to
                             from coupons where active and budget_paise > spent_paise and (valid_to is null or valid_to > now()) order by created_at`;
  const usable = [];
  for (const cp of coupons) {
    const r = await checkCoupon(db(), uid, cp.code as string, { farePaise: 1_000_000, scope: cp.scope === 'outstation' ? 'outstation' : 'city', vehicleType: 'auto' });
    if (r.ok) usable.push(cp);
  }
  const [me] = await db()`select referral_code from users where id = ${uid}`;
  const [refs] = await db()`select count(*)::int invited, count(first_ride_at)::int rode from referrals where referrer_id = ${uid}`;
  const [referred] = await db()`select 1 from referrals where referee_id = ${uid}`;
  return c.json({ coupons: usable, referralCode: me!.referral_code, friendsInvited: refs!.invited, friendsRode: refs!.rode, wasReferred: !!referred });
});

meRoutes.post('/referral', async (c) => {
  const { code } = await body(c, ApplyReferral);
  const uid = c.get('user').id;
  await tx(async (t) => {
    const [me] = await t`select created_at from users where id = ${uid}`;
    if (Date.now() - new Date(me!.created_at as string).getTime() > 7 * 86_400_000) throw bad('REFERRAL_LATE', 'Referral codes can be added within 7 days of joining');
    const [rides] = await t`select count(*)::int n from rides where passenger_id = ${uid} and state = 'COMPLETED'`;
    if ((rides!.n as number) > 0) throw bad('REFERRAL_LATE', 'Referral codes can be added before your first ride');
    const [ref] = await t`select id from users where referral_code = ${code.toUpperCase()} and id <> ${uid}`;
    if (!ref) throw bad('REFERRAL_UNKNOWN', 'This referral code does not exist');
    const r = await t`insert into referrals (referee_id, referrer_id) values (${uid}, ${ref.id as string}) on conflict do nothing returning referee_id`;
    if (!r.length) throw conflict('REFERRAL_EXISTS', 'You already added a referral code');
  });
  return c.json({ ok: true });
});

/* places (autocomplete / reverse geocode) via the maps port */
meRoutes.get('/places/search', async (c) => {
  const q = query(c, z.object({ q: z.string().min(2).max(100), lat: z.coerce.number().optional(), lng: z.coerce.number().optional() }));
  if (q.lat !== undefined && q.lng !== undefined) requireFixtureLocations({ lat: q.lat, lng: q.lng });
  const items = await maps().search(q.q, q.lat !== undefined && q.lng !== undefined ? { lat: q.lat, lng: q.lng } : undefined);
  return c.json({ items });
});
meRoutes.get('/places/reverse', async (c) => {
  const q = query(c, z.object({ lat: z.coerce.number(), lng: z.coerce.number() }));
  requireFixtureLocations(q);
  return c.json({ place: await maps().reverse(q) });
});

/* account deletion (in-app, required by both stores) */
meRoutes.post('/delete', async (c) => {
  const u = c.get('user');
  await tx(async (t) => {
    const [active] = await t`select 1 from rides where (passenger_id = ${u.id} or driver_id = ${u.id}) and state in ('REQUESTED','SEARCHING','DRIVER_ASSIGNED','DRIVER_ARRIVED','IN_PROGRESS')`;
    if (active) throw conflict('ACTIVE_RIDE', 'Finish or cancel your current ride first');
    await t`insert into deletion_requests (user_id, source) values (${u.id}, 'app')`;
    await t`update users set status = 'deletion_pending' where id = ${u.id}`;
    await t`update sessions set revoked_at = now() where user_id = ${u.id} and revoked_at is null`;
    await t`update driver_presence set online = false where driver_id = ${u.id}`;
    await audit(t, { actorType: 'user', actorId: u.id, action: 'account.deletion_requested', entity: 'user', entityId: u.id });
  });
  return c.json({ ok: true, message: 'Your account is scheduled for deletion in 30 days. Sign in again before then to cancel.' });
});
