import { Hono } from 'hono';
import { safeEqual } from '@chaloride/core';
import { CancelRide, CompleteRide, DriverLocation, EXPIRING_DOCS, RateRide, REQUIRED_DOCS, StartWithPin, VALID_DRIVER_CANCEL_REASONS, presenceTypeFor, type PartnerType } from '@chaloride/shared';
import { z } from 'zod';
import { db, pointWkt, tx } from '../db';
import { AppError, bad, conflict, notFound, tooMany } from '../lib/errors';
import { body, query, uuidParam } from '../lib/http';
import { requireFixtureLocations } from '../lib/synthetic-location';
import { requirePartner, requireUser, type AppVars } from '../services/auth';
import { cityForPoint, setting } from '../services/config';
import { notifyKey } from '../services/common';
import { driverPayableCode, liabilityBalance } from '../services/money';
import { acceptOffer, advanceDueSearches, cancelByDriver, completeRide, declineOffer, loadRide, transitionRide } from '../services/rides';
import { rideView } from './rides';

export const driverRoutes = new Hono<{ Variables: AppVars }>();
driverRoutes.use('*', requireUser, requirePartner);

/** Why a partner cannot go online (empty = can). Used by the partner app and the go-online check. */
export async function onlineBlockers(driverId: string): Promise<string[]> {
  const [p] = await db()`select partner_type, status from partners where user_id = ${driverId}`;
  if (!p || !['approved', 'action_required'].includes(p.status as string) || !p.partner_type) return ['not_approved'];
  const pt = p.partner_type as PartnerType;
  const [v] = await db()`select vehicle_class from vehicles where partner_id = ${driverId} and is_active order by created_at desc limit 1`;
  if (!v) return ['no_vehicle'];
  if (!presenceTypeFor(pt, v.vehicle_class as string)) return ['outstation_only'];
  // A document type is OK if any verified copy is still valid (a newer upload under review does not block).
  const docs = await db()`select doc_type, status, valid_until from kyc_documents where partner_id = ${driverId} and status in ('verified', 'expired')`;
  const today = new Date(new Date().toISOString().slice(0, 10));
  const out: string[] = [];
  for (const dt of REQUIRED_DOCS[pt]) {
    const rows = docs.filter((d) => d.doc_type === dt);
    if (rows.length === 0) { out.push(`doc_missing:${dt}`); continue; }
    const expiring = EXPIRING_DOCS.includes(dt as never);
    const valid = rows.some((d) => d.status === 'verified' && (!expiring || !d.valid_until || new Date(d.valid_until as string) >= today));
    if (!valid) out.push(`doc_expired:${dt}`);
  }
  if (p.status !== 'approved' && out.length === 0) out.push('not_approved');
  return out;
}

driverRoutes.post('/online', async (c) => {
  const b = await body(c, DriverLocation);
  requireFixtureLocations(b);
  const uid = c.get('user').id;
  const blockers = await onlineBlockers(uid);
  if (blockers.length) throw new AppError(403, 'CANNOT_GO_ONLINE', 'Fix your documents to go online', blockers);
  const city = await cityForPoint(b);
  if (!city) throw new AppError(422, 'OUT_OF_AREA', 'You are outside our service area');
  const [p] = await db()`select p.partner_type, v.vehicle_class from partners p join vehicles v on v.partner_id = p.user_id and v.is_active where p.user_id = ${uid} order by v.created_at desc limit 1`;
  const vt = presenceTypeFor(p!.partner_type as PartnerType, p!.vehicle_class as string);
  await db()`insert into driver_presence (driver_id, online, vehicle_type, city_id, location, heading, speed_kmh, updated_at)
             values (${uid}, true, ${vt}, ${city.id}, ${pointWkt(b)}::geography, ${b.heading ?? null}, ${b.speedKmh ?? null}, now())
             on conflict (driver_id) do update set online = true, vehicle_type = excluded.vehicle_type, city_id = excluded.city_id,
               location = excluded.location, heading = excluded.heading, speed_kmh = excluded.speed_kmh, updated_at = now()`;
  return c.json({ online: true });
});

driverRoutes.post('/offline', async (c) => {
  const uid = c.get('user').id;
  const [p] = await db()`select busy_ride_id from driver_presence where driver_id = ${uid}`;
  if (p?.busy_ride_id) throw conflict('BUSY', 'Finish your current ride before going offline');
  await db()`update driver_presence set online = false, updated_at = now() where driver_id = ${uid}`;
  await db()`update ride_offers set response = 'declined', responded_at = now() where driver_id = ${uid} and response is null`;
  return c.json({ online: false });
});

driverRoutes.post('/location', async (c) => {
  const b = await body(c, DriverLocation);
  requireFixtureLocations(b);
  const uid = c.get('user').id;
  const [p] = await db()`update driver_presence set location = ${pointWkt(b)}::geography, heading = ${b.heading ?? null}, speed_kmh = ${b.speedKmh ?? null}, updated_at = now()
                          where driver_id = ${uid} returning busy_ride_id, online`;
  if (p?.busy_ride_id) {
    const [last] = await db()`select recorded_at from ride_location_samples where ride_id = ${p.busy_ride_id as string} order by recorded_at desc limit 1`;
    if (!last || Date.now() - new Date(last.recorded_at as string).getTime() > 10_000)
      await db()`insert into ride_location_samples (ride_id, point, speed_kmh) values (${p.busy_ride_id as string}, ${pointWkt(b)}::geography, ${b.speedKmh ?? null})`;
  }
  return c.json({ ok: true, online: !!p?.online });
});

/** The partner app polls this every few seconds: current offer, active ride, today's summary. */
driverRoutes.get('/state', async (c) => {
  const uid = c.get('user').id;
  await advanceDueSearches(5);
  const [presence] = await db()`select online, busy_ride_id, vehicle_type from driver_presence where driver_id = ${uid}`;
  const [offer] = await db()`
    select o.ride_id, o.expires_at, o.distance_m, r.vehicle_type, r.total_paise, r.fare, r.payment_mode, r.pickup_address, r.drop_address,
           r.quoted_distance_m, r.quoted_duration_s, st_y(r.pickup::geometry) plat, st_x(r.pickup::geometry) plng, st_y(r.drop_location::geometry) dlat, st_x(r.drop_location::geometry) dlng
    from ride_offers o join rides r on r.id = o.ride_id
    where o.driver_id = ${uid} and o.response is null and o.expires_at > now() and r.state = 'SEARCHING'
    order by o.sent_at desc limit 1`;
  const [today] = await db()`
    select count(*)::int trips, coalesce(sum((fare->>'driverSharePaise')::int), 0)::int earned_paise
    from rides where driver_id = ${uid} and state = 'COMPLETED' and completed_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'`;
  return c.json({
    online: !!presence?.online,
    blockers: await onlineBlockers(uid),
    offer: offer ? {
      rideId: offer.ride_id, expiresAt: offer.expires_at, pickupDistanceM: offer.distance_m, vehicleType: offer.vehicle_type,
      totalPaise: offer.total_paise, driverSharePaise: (offer.fare as any).driverSharePaise, paymentMode: offer.payment_mode,
      pickup: { lat: offer.plat, lng: offer.plng, address: offer.pickup_address }, drop: { lat: offer.dlat, lng: offer.dlng, address: offer.drop_address },
      tripDistanceM: offer.quoted_distance_m, tripDurationS: offer.quoted_duration_s,
    } : null,
    activeRide: presence?.busy_ride_id ? await rideView(presence.busy_ride_id as string, uid) : null,
    today: { trips: today!.trips, earnedPaise: today!.earned_paise },
  });
});

driverRoutes.post('/offers/:id/accept', async (c) => {
  const id = uuidParam(c);
  await acceptOffer(id, c.get('user').id);
  return c.json(await rideView(id, c.get('user').id));
});

driverRoutes.post('/offers/:id/decline', async (c) => {
  await declineOffer(uuidParam(c), c.get('user').id);
  return c.json({ ok: true });
});

driverRoutes.post('/rides/:id/arrived', async (c) => {
  const id = uuidParam(c);
  const uid = c.get('user').id;
  const radius = Number(await setting('arrive_radius_m', 300));
  await tx(async (t) => {
    const ride = await loadRide(t, id, true);
    if (ride.driver_id !== uid) throw notFound('Ride');
    const [d] = await t`select st_distance(dp.location, r.pickup)::int m from driver_presence dp, rides r where dp.driver_id = ${uid} and r.id = ${id}`;
    if (d && (d.m as number) > radius) throw bad('NOT_AT_PICKUP', `You are ${Math.round((d.m as number) / 10) * 10} m from the pickup. Move closer to mark arrived.`);
    await transitionRide(t, ride, 'driver_arrived', { type: 'driver', id: uid }, { arrived_at: new Date() });
  });
  const ride = await loadRide(db(), id);
  await notifyKey(ride.passenger_id, 'ride_arrived', {}, { rideId: id }, { priority: 'high' });
  return c.json(await rideView(id, uid));
});

/* 8.4: the driver types the passenger's PIN; the driver never receives it (fix 1). */
driverRoutes.post('/rides/:id/start', async (c) => {
  const { pin } = await body(c, StartWithPin);
  const id = uuidParam(c);
  const uid = c.get('user').id;
  const maxAttempts = Number(await setting('pin_max_attempts', 5));
  const outcome = await tx(async (t) => {
    const ride = await loadRide(t, id, true);
    if (ride.driver_id !== uid) throw notFound('Ride');
    const [s] = await t`select pin, attempts from ride_secrets where ride_id = ${id} for update`;
    if ((s!.attempts as number) >= maxAttempts) throw tooMany('PIN locked after too many attempts. Our safety team has been alerted.');
    if (!safeEqual(s!.pin as string, pin)) {
      await t`update ride_secrets set attempts = attempts + 1 where ride_id = ${id}`;
      if ((s!.attempts as number) + 1 >= maxAttempts) await t`insert into safety_alerts (ride_id, kind, details) values (${id}, 'pin_locked', ${t.json({ driverId: uid })})`;
      return { wrong: true, left: maxAttempts - (s!.attempts as number) - 1 };
    }
    await transitionRide(t, ride, 'start_with_pin', { type: 'driver', id: uid }, { started_at: new Date() });
    return { wrong: false, left: 0 };
  });
  if (outcome.wrong) throw bad('PIN_WRONG', `Wrong PIN. ${outcome.left} attempt(s) left.`);
  return c.json(await rideView(id, uid));
});

driverRoutes.post('/rides/:id/complete', async (c) => {
  const b = await body(c, CompleteRide);
  const id = uuidParam(c);
  const uid = c.get('user').id;
  const radius = Number(await setting('complete_radius_m', 800));
  const [d] = await db()`select st_distance(dp.location, r.drop_location)::int m from driver_presence dp, rides r where dp.driver_id = ${uid} and r.id = ${id} and r.driver_id = ${uid}`;
  if (!d) throw notFound('Ride');
  if ((d.m as number) > radius && !b.earlyReason) throw new AppError(400, 'NOT_AT_DROP', 'You are not at the drop yet. Give a reason to end the trip early.');
  await completeRide(id, uid);
  if (b.earlyReason) await db()`insert into safety_alerts (ride_id, kind, details) values (${id}, 'route_deviation', ${db().json({ earlyEnd: b.earlyReason, metersFromDrop: d.m } as never)})`;
  return c.json(await rideView(id, uid));
});

driverRoutes.post('/rides/:id/cancel', async (c) => {
  const { reason } = await body(c, CancelRide);
  await cancelByDriver(uuidParam(c), c.get('user').id, reason, (VALID_DRIVER_CANCEL_REASONS as readonly string[]).includes(reason));
  return c.json({ ok: true });
});

driverRoutes.post('/rides/:id/rate', async (c) => {
  const b = await body(c, RateRide);
  const id = uuidParam(c);
  const uid = c.get('user').id;
  const ride = await loadRide(db(), id);
  if (ride.driver_id !== uid || ride.state !== 'COMPLETED') throw bad('NOT_RATEABLE', 'You can rate only completed rides');
  await tx(async (t) => {
    const r = await t`insert into ratings (ride_id, rater_id, ratee_id, rater_role, stars, tags, comment)
                      values (${id}, ${uid}, ${ride.passenger_id}, 'driver', ${b.stars}, ${b.tags}, ${b.comment ?? null}) on conflict do nothing returning id`;
    if (!r.length) throw conflict('ALREADY_RATED', 'You already rated this passenger');
    await t`update users set rating_avg = (select round(avg(stars)::numeric, 2) from ratings where ratee_id = ${ride.passenger_id}),
                             rating_count = (select count(*) from ratings where ratee_id = ${ride.passenger_id}) where id = ${ride.passenger_id}`;
  });
  return c.json({ ok: true });
});

driverRoutes.get('/rides', async (c) => {
  const rows = await db()`select id, code, state, vehicle_type, pickup_address, drop_address, total_paise, (fare->>'driverSharePaise')::int driver_share_paise, payment_mode, completed_at, created_at
                          from rides where driver_id = ${c.get('user').id} order by created_at desc limit 50`;
  return c.json({ items: rows });
});

driverRoutes.get('/rides/:id', async (c) => c.json(await rideView(uuidParam(c), c.get('user').id)));

/* 9.4 earnings: 0 % platform fee in the beta, so earnings = fares (+ offer subsidies owed by ChaloRide). */
driverRoutes.get('/earnings', async (c) => {
  const { days } = query(c, z.object({ days: z.coerce.number().int().min(1).max(90).default(7) }));
  const uid = c.get('user').id;
  const daily = await db()`
    select to_char(completed_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, count(*)::int trips,
           coalesce(sum((fare->>'farePaise')::int), 0)::int gross_paise,
           coalesce(sum((fare->>'platformFeePaise')::int), 0)::int fee_paise,
           coalesce(sum((fare->>'couponDiscountPaise')::int), 0)::int subsidy_paise,
           coalesce(sum(total_paise), 0)::int collected_paise
    from rides where driver_id = ${uid} and state = 'COMPLETED' and completed_at > now() - make_interval(days => ${days})
    group by 1 order by 1`;
  const outstation = await db()`
    select coalesce(sum(b.price_paise), 0)::int collected_paise, count(*)::int seats_trips
    from bookings b join trips t on t.id = b.trip_id
    where t.driver_id = ${uid} and b.state = 'DROPPED' and b.dropped_at > now() - make_interval(days => ${days})`;
  const owedByPlatform = await liabilityBalance(db(), driverPayableCode(uid));
  const [paid] = await db()`select coalesce(sum(e.debit_paise), 0)::bigint p from ledger_entries e join ledger_accounts a on a.id = e.account_id join ledger_journals j on j.id = e.journal_id
                            where a.code = ${driverPayableCode(uid)} and j.kind = 'manual_payout'`;
  return c.json({ days, daily, outstation: outstation[0], platformOwesYouPaise: owedByPlatform, paidOutPaise: Number(paid!.p), platformFeeBp: 0 });
});

driverRoutes.get('/payouts', async (c) => {
  const uid = c.get('user').id;
  const rows = await db()`select j.posted_at, j.memo, e.debit_paise amount_paise from ledger_entries e join ledger_journals j on j.id = e.journal_id
                          join ledger_accounts a on a.id = e.account_id where a.code = ${driverPayableCode(uid)} and j.kind = 'manual_payout' order by j.posted_at desc limit 50`;
  return c.json({ items: rows, balancePaise: await liabilityBalance(db(), driverPayableCode(uid)) });
});
