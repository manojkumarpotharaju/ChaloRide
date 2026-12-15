import { Hono } from 'hono';
import { normalizeIndianPhone } from '@chaloride/core';
import { brand, DeletionRequest, InviteRequest } from '@chaloride/shared';
import { db, tx } from '../db';
import { env } from '../env';
import { bad, forbidden, notFound, tooMany, unauthorized } from '../lib/errors';
import { sha256 } from '../lib/crypto';
import { body, clientIp } from '../lib/http';
import { rateLimit } from '../lib/rate-limit';
import { audit } from '../services/common';
import { allFlags, allSettings } from '../services/config';

export const publicRoutes = new Hono();

publicRoutes.get('/config', async (c) => {
  const flags = await allFlags();
  const s = await allSettings();
  const cities = await db()`select c.id, c.name, c.slug, st_y(c.center::geometry) lat, st_x(c.center::geometry) lng, c.radius_km,
                                   coalesce(array_agg(v.vehicle_type) filter (where v.enabled), '{}') vehicle_types
                            from cities c left join city_vehicle_types v on v.city_id = c.id where c.is_live group by c.id`;
  return c.json({
    brand: { appName: brand.appName, partnerAppName: brand.partnerAppName, beta: brand.beta, emergencyNumber: brand.emergencyNumber },
    support: { phone: s.support_phone ?? brand.supportPhone, email: s.support_email ?? brand.supportEmail },
    flags: {
      outstation: !!flags.outstation, privateCarSharing: !!flags.private_car_sharing, prepaidPayments: !!flags.prepaid_payments,
      pooling: !!flags.pooling, scheduledRides: !!flags.scheduled_rides, inviteOnly: !!flags.beta_invite_only,
    },
    minAppVersion: s.min_app_version ?? '0.1.0',
    cancelReasonsValid: s.valid_cancel_reasons ?? [],
    cities,
  });
});

/* 10.3 public live tracking. No login, no phone numbers, expiring token. */
publicRoutes.get('/track/:token', async (c) => {
  if (!(await rateLimit(`track:${clientIp(c)}`, 60, 60_000))) throw tooMany();
  const token = c.req.param('token');
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw notFound('Link');
  const [l] = await db()`select * from share_links where token_hash = ${sha256(token)}`;
  if (!l || l.revoked_at || new Date(l.expires_at as string) < new Date()) return c.json({ expired: true }, 410);
  c.header('X-Robots-Tag', 'noindex');
  if (l.ride_id) {
    const [r] = await db()`
      select r.state, r.code, r.pickup_address, r.drop_address, r.vehicle_type, r.route_polyline, r.started_at, r.quoted_duration_s, r.completed_at,
             split_part(coalesce(d.full_name, ''), ' ', 1) driver_first_name, d.rating_avg, v.registration_no, v.make_model, v.color,
             split_part(coalesce(p.full_name, ''), ' ', 1) passenger_first_name,
             st_y(dp.location::geometry) lat, st_x(dp.location::geometry) lng, dp.updated_at loc_at
      from rides r join users p on p.id = r.passenger_id left join users d on d.id = r.driver_id
      left join vehicles v on v.id = r.vehicle_id left join driver_presence dp on dp.driver_id = r.driver_id
      where r.id = ${l.ride_id as string}`;
    if (!r) throw notFound('Trip');
    if (r.completed_at && Date.now() - new Date(r.completed_at as string).getTime() > 30 * 60_000) return c.json({ expired: true }, 410);
    const live = ['DRIVER_ASSIGNED', 'DRIVER_ARRIVED', 'IN_PROGRESS'].includes(r.state as string);
    return c.json({
      kind: 'ride', state: r.state, code: r.code, pickup: r.pickup_address, drop: r.drop_address, vehicleType: r.vehicle_type, polyline: r.route_polyline,
      passengerFirstName: r.passenger_first_name, driver: { firstName: r.driver_first_name, rating: Number(r.rating_avg ?? 5) },
      vehicle: { registrationNo: r.registration_no, makeModel: r.make_model, color: r.color },
      location: live && r.lat ? { lat: r.lat, lng: r.lng, at: r.loc_at } : null,
      etaAt: r.started_at ? new Date(new Date(r.started_at as string).getTime() + (r.quoted_duration_s as number) * 1000) : null,
      emergencyNumber: '112',
    });
  }
  const [b] = await db()`
    select b.state, b.code, s0.name from_name, s1.name to_name, t.departure_at, split_part(coalesce(d.full_name, ''), ' ', 1) driver_first_name,
           v.registration_no, v.make_model, split_part(coalesce(p.full_name, ''), ' ', 1) passenger_first_name,
           st_y(dp.location::geometry) lat, st_x(dp.location::geometry) lng, dp.updated_at loc_at, t.route_polyline
    from bookings b join trips t on t.id = b.trip_id join users d on d.id = t.driver_id join users p on p.id = b.passenger_id join vehicles v on v.id = t.vehicle_id
    join trip_stops s0 on s0.trip_id = t.id and s0.seq = b.from_seq join trip_stops s1 on s1.trip_id = t.id and s1.seq = b.to_seq
    left join driver_presence dp on dp.driver_id = t.driver_id where b.id = ${l.booking_id as string}`;
  if (!b) throw notFound('Trip');
  return c.json({
    kind: 'booking', state: b.state, code: b.code, pickup: b.from_name, drop: b.to_name, departureAt: b.departure_at, polyline: b.route_polyline,
    passengerFirstName: b.passenger_first_name, driver: { firstName: b.driver_first_name }, vehicle: { registrationNo: b.registration_no, makeModel: b.make_model },
    location: b.state === 'BOARDED' && b.lat ? { lat: b.lat, lng: b.lng, at: b.loc_at } : null, emergencyNumber: '112',
  });
});

/* Website: request a beta invite */
publicRoutes.post('/invite-request', async (c) => {
  if (env().SYNTHETIC_DATA_ONLY) throw forbidden('Invite requests are disabled in synthetic-only testing.');
  if (!(await rateLimit(`invite:${clientIp(c)}`, 5, 3_600_000))) throw tooMany();
  const b = await body(c, InviteRequest);
  const phone = normalizeIndianPhone(b.phone);
  if (!phone) throw bad('PHONE_INVALID', 'Enter a valid 10-digit Indian mobile number');
  await db()`insert into invite_requests (name, phone, role_wanted, note) values (${b.name}, ${phone}, ${b.roleWanted}, ${b.note ?? null})`;
  return c.json({ ok: true });
});

/* Website: account deletion request (10.5). Verified by support before processing. */
publicRoutes.post('/deletion-request', async (c) => {
  if (env().SYNTHETIC_DATA_ONLY) throw forbidden('Deletion requests are disabled in synthetic-only testing.');
  if (!(await rateLimit(`del:${clientIp(c)}`, 5, 3_600_000))) throw tooMany();
  const b = await body(c, DeletionRequest);
  const phone = normalizeIndianPhone(b.phone);
  if (!phone) throw bad('PHONE_INVALID', 'Enter a valid 10-digit Indian mobile number');
  await db()`insert into deletion_requests (phone, source) values (${phone}, 'web')`;
  return c.json({ ok: true, message: 'We received your request. To confirm it is you, sign in to the app and choose Delete account, or our team will contact you on this number.' });
});

/* Vercel Cron (daily on the free plan): document expiry, deletions, stale requests. */
publicRoutes.get('/jobs/daily', async (c) => {
  const secret = env().CRON_SECRET;
  if (!secret || c.req.header('authorization') !== `Bearer ${secret}`) throw unauthorized();
  const result = await runDailyJobs();
  return c.json(result);
});

export async function runDailyJobs() {
  return tx(async (t) => {
    const expired = await t`update kyc_documents set status = 'expired' where status = 'verified' and valid_until is not null and valid_until < (now() at time zone 'Asia/Kolkata')::date returning partner_id, doc_type`;
    const partners = [...new Set(expired.map((e) => e.partner_id as string))];
    for (const p of partners) {
      await t`update partners set status = 'action_required', status_note = 'A document has expired. Upload the renewed document to go online.' where user_id = ${p} and status = 'approved'`;
      await t`update driver_presence set online = false where driver_id = ${p} and busy_ride_id is null`;
    }
    const due = await t`select id, user_id from deletion_requests where status = 'pending' and user_id is not null and scheduled_for < now()`;
    for (const d of due) {
      const uid = d.user_id as string;
      // Anonymise: keep ride/ledger records for tax law, drop personal fields.
      await t`update users set phone = ${'deleted:' + uid}, full_name = null, email = null, gender = null,
                               status = 'deleted', deleted_at = now(), referral_code = null where id = ${uid}`;
      await t`delete from trusted_contacts where user_id = ${uid}`;
      await t`delete from saved_places where user_id = ${uid}`;
      await t`delete from push_tokens where user_id = ${uid}`;
      await t`delete from notifications where user_id = ${uid}`;
      await t`update deletion_requests set status = 'completed', processed_at = now() where id = ${d.id as string}`;
      await audit(t, { actorType: 'system', action: 'account.deleted', entity: 'user', entityId: uid });
    }
    await t`delete from otp_challenges where created_at < now() - interval '2 days'`;
    if (!env().SYNTHETIC_DATA_ONLY) await t`delete from rate_limits where reset_at < now()`;
    await t`delete from ride_quotes where expires_at < now() - interval '1 hour'`;
    await t`delete from ride_location_samples where recorded_at < now() - interval '90 days'
            and ride_id not in (select ride_id from sos_events where ride_id is not null) and ride_id not in (select ride_id from support_tickets where ride_id is not null)`;
    return { expiredDocuments: expired.length, partnersFlagged: partners.length, accountsDeleted: due.length };
  });
}
