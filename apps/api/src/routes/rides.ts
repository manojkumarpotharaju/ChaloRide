import { Hono } from 'hono';
import { CITY_VEHICLE_TYPES, haversineM, isRideActive, makePin, quoteCityFare, type CityVehicleType, type RideState } from '@chaloride/core';
import { CancelRide, CreateRide, QuoteRequest, RateRide } from '@chaloride/shared';
import { db, pointWkt, tx } from '../db';
import { AppError, bad, conflict, notFound } from '../lib/errors';
import { humanCode, randomDigits } from '../lib/crypto';
import { body, uuidParam } from '../lib/http';
import { requireFixtureLocations } from '../lib/synthetic-location';
import { maps } from '../ports/maps';
import { requireUser, type AppVars } from '../services/auth';
import { cityForPoint, cityById, flag, rateCards, stateLimits, surgeAt } from '../services/config';
import { checkCoupon, reserveCoupon } from '../services/money';
import { advanceDueSearches, advanceSearch, cancelByPassenger, loadRide, outstandingFees, transitionRide } from '../services/rides';

export const rideRoutes = new Hono<{ Variables: AppVars }>();
rideRoutes.use('*', requireUser);

/** Nearest online driver per presence type → rough ETA in minutes (city speed 20 km/h + 1 min). */
async function etas(cityId: string, p: { lat: number; lng: number }) {
  const rows = await db()`
    select vehicle_type, min(st_distance(location, ${pointWkt(p)}::geography))::int d from driver_presence
    where online and busy_ride_id is null and city_id = ${cityId} and updated_at > now() - interval '60 seconds'
      and st_dwithin(location, ${pointWkt(p)}::geography, 8000)
    group by vehicle_type`;
  const m = new Map(rows.map((r) => [r.vehicle_type as string, Math.max(1, Math.round((r.d as number) / (20_000 / 60)) + 1)]));
  const eta = (types: string[]) => { const v = types.map((t) => m.get(t)).filter((x): x is number => x !== undefined); return v.length ? Math.min(...v) : null; };
  return (vt: CityVehicleType) => eta(vt === 'auto' || vt === 'auto_pool' ? ['auto'] : vt === 'mini' || vt === 'cab_pool' ? ['mini', 'sedan'] : [vt]);
}

/* 2.3 vehicle selection: one route, a quote per enabled vehicle type */
rideRoutes.post('/quote', async (c) => {
  const b = await body(c, QuoteRequest);
  requireFixtureLocations(b.pickup, b.drop);
  const uid = c.get('user').id;
  const city = await cityForPoint(b.pickup);
  if (!city) throw new AppError(422, 'OUT_OF_AREA', 'ChaloRide is not available at this pickup yet');
  const dropCity = await cityForPoint(b.drop);
  if (!dropCity || dropCity.id !== city.id) throw new AppError(422, 'OUT_OF_AREA', 'Drop is outside the city. Try Outstation for intercity trips.');
  if (haversineM(b.pickup, b.drop) < 300) throw bad('TOO_SHORT', 'Pickup and drop are too close');
  const route = await maps().route([b.pickup, b.drop]);
  const limits = await stateLimits(city.stateCode);
  const surge = await surgeAt(city.id, b.pickup);
  const pooling = await flag('pooling');
  const eta = await etas(city.id, b.pickup);
  const cards = (await rateCards(city.id)).filter((r) => r.enabled && (pooling || !['auto_pool', 'cab_pool'].includes(r.vehicleType)));
  const options = [];
  for (const rc of cards.sort((a, z) => CITY_VEHICLE_TYPES.indexOf(a.vehicleType) - CITY_VEHICLE_TYPES.indexOf(z.vehicleType))) {
    const base = quoteCityFare({ rate: rc, limits, distanceM: route.distanceM, durationS: route.durationS, surgeX100: surge, vehicleType: rc.vehicleType });
    let coupon: { code: string; discountPaise: number } | { code: string; error: string } | null = null;
    let fare = base;
    if (b.couponCode) {
      const r = await checkCoupon(db(), uid, b.couponCode, { farePaise: base.farePaise, scope: 'city', vehicleType: rc.vehicleType });
      if (r.ok) {
        fare = quoteCityFare({ rate: rc, limits, distanceM: route.distanceM, durationS: route.durationS, surgeX100: surge, vehicleType: rc.vehicleType, couponDiscountPaise: r.discountPaise });
        coupon = { code: r.coupon.code, discountPaise: r.discountPaise };
      } else coupon = { code: b.couponCode.toUpperCase(), error: r.message };
    }
    options.push({ vehicleType: rc.vehicleType, seats: rc.seats, etaMin: eta(rc.vehicleType), fare, coupon });
  }
  const outstanding = await outstandingFees(db(), uid);
  const [q] = await db()`insert into ride_quotes (user_id, city_id, payload, expires_at)
    values (${uid}, ${city.id}, ${db().json({ pickup: b.pickup, drop: b.drop, route, options, surge, outstanding } as never)}, now() + interval '5 minutes') returning id`;
  return c.json({
    quoteId: q!.id, expiresInS: 300, cityId: city.id, distanceM: route.distanceM, durationS: route.durationS, polyline: route.polyline,
    surgeX100: surge, outstandingFeePaise: outstanding, options, prepaidEnabled: await flag('prepaid_payments'),
  });
});

/* 2.4 confirm: create the ride and start matching */
rideRoutes.post('/', async (c) => {
  const b = await body(c, CreateRide);
  const uid = c.get('user').id;
  if (b.paymentMode === 'prepaid' && !(await flag('prepaid_payments'))) throw bad('PREPAID_OFF', 'Online payment is not available in the beta. Pay your driver directly.');
  const [qrow] = await db()`select * from ride_quotes where id = ${b.quoteId} and user_id = ${uid}`;
  if (!qrow) throw notFound('Quote');
  if (new Date(qrow.expires_at as string) < new Date()) throw new AppError(410, 'QUOTE_EXPIRED', 'Prices changed. Please check the fare again.');
  const payload = qrow.payload as any;
  const opt = (payload.options as any[]).find((o) => o.vehicleType === b.vehicleType);
  if (!opt) throw bad('VEHICLE_UNAVAILABLE', 'This vehicle type is not available for this trip');
  const [profile] = await db()`select full_name from users where id = ${uid}`;
  if (!profile?.full_name) throw bad('PROFILE_INCOMPLETE', 'Add your name before booking');

  const rideId = await tx(async (t) => {
    const [active] = await t`select id from rides where passenger_id = ${uid} and state in ('REQUESTED','SEARCHING','PAYMENT_FAILED','DRIVER_ASSIGNED','DRIVER_ARRIVED','IN_PROGRESS') limit 1`;
    if (active) throw conflict('ACTIVE_RIDE', 'You already have a ride in progress');
    let discount = 0; let couponId: string | null = null; let fare = opt.fare;
    if (b.couponCode) {
      if (!opt.coupon || opt.coupon.error || opt.coupon.code !== b.couponCode.toUpperCase()) throw bad('COUPON_INVALID', opt.coupon?.error ?? 'Apply the code on the fare screen first');
      const chk = await checkCoupon(t, uid, b.couponCode, { farePaise: opt.fare.farePaise, scope: 'city', vehicleType: b.vehicleType });
      if (!chk.ok) throw bad('COUPON_INVALID', chk.message);
      discount = opt.coupon.discountPaise; couponId = chk.coupon.id;
    } else if (opt.coupon && !opt.coupon.error) {
      // Quote had a coupon but the passenger removed it: recompute without it.
      const city = await cityById(qrow.city_id as string, t);
      const limits = await stateLimits(city.stateCode, t);
      const rc = (await rateCards(city.id, t)).find((r) => r.vehicleType === b.vehicleType)!;
      fare = quoteCityFare({ rate: rc, limits, distanceM: payload.route.distanceM, durationS: payload.route.durationS, surgeX100: payload.surge, vehicleType: b.vehicleType });
    }
    const outstanding = await outstandingFees(t, uid);
    const [ride] = await t`
      insert into rides (code, city_id, vehicle_type, passenger_id, state, pickup, pickup_address, drop_location, drop_address, route_polyline,
        quoted_distance_m, quoted_duration_s, fare, total_paise, payment_mode, payment_status, coupon_code, coupon_discount_paise, outstanding_fee_paise)
      values (${humanCode('CR')}, ${qrow.city_id as string}, ${b.vehicleType}, ${uid}, 'REQUESTED',
        ${pointWkt(payload.pickup)}::geography, ${payload.pickup.address}, ${pointWkt(payload.drop)}::geography, ${payload.drop.address}, ${payload.route.polyline},
        ${payload.route.distanceM}, ${payload.route.durationS}, ${t.json(fare)}, ${fare.totalPaise + outstanding}, ${b.paymentMode},
        ${b.paymentMode === 'direct' ? 'not_required' : 'pending'}, ${couponId ? b.couponCode!.toUpperCase() : null}, ${discount}, ${outstanding})
      returning *`;
    await t`insert into ride_secrets (ride_id, pin) values (${ride!.id as string}, ${makePin(randomDigits)})`;
    await t`insert into ride_events (ride_id, from_state, to_state, event, actor_type, actor_id) values (${ride!.id as string}, null, 'REQUESTED', 'create', 'passenger', ${uid})`;
    if (couponId && discount > 0) await reserveCoupon(t, couponId, uid, discount, { rideId: ride!.id as string });
    await t`delete from ride_quotes where id = ${b.quoteId}`;
    if (b.paymentMode === 'direct') {
      const r = await loadRide(t, ride!.id as string, true);
      await transitionRide(t, r, 'cash_confirmed', { type: 'passenger', id: uid }, { search_started_at: new Date() });
    }
    return ride!.id as string;
  });
  await advanceSearch(rideId);
  return c.json(await rideView(rideId, uid), 201);
});

/** Passenger's view of a ride. The PIN is included only for the passenger (fix 1). */
export async function rideView(rideId: string, viewerId: string) {
  const r = await loadRide(db(), rideId);
  const isPassenger = r.passenger_id === viewerId;
  const isDriver = r.driver_id === viewerId;
  if (!isPassenger && !isDriver) throw notFound('Ride');
  const [secret] = isPassenger ? await db()`select pin from ride_secrets where ride_id = ${rideId}` : [undefined];
  let driver = null, vehicle = null, driverLocation = null;
  if (r.driver_id) {
    const [d] = await db()`select u.id, u.full_name, u.rating_avg, u.rating_count, p.founding_number from users u join partners p on p.user_id = u.id where u.id = ${r.driver_id}`;
    const [v] = r.vehicle_id ? await db()`select registration_no, make_model, color, vehicle_class from vehicles where id = ${r.vehicle_id}` : [undefined];
    const [loc] = await db()`select st_y(location::geometry) lat, st_x(location::geometry) lng, heading, updated_at from driver_presence where driver_id = ${r.driver_id}`;
    const [trips] = await db()`select count(*)::int n from rides where driver_id = ${r.driver_id} and state = 'COMPLETED'`;
    driver = d ? { id: d.id, name: d.full_name, rating: Number(d.rating_avg), ratingCount: d.rating_count, completedTrips: trips!.n, foundingPartner: d.founding_number } : null;
    vehicle = v ? { registrationNo: v.registration_no, makeModel: v.make_model, color: v.color, vehicleClass: v.vehicle_class } : null;
    if (loc && ['DRIVER_ASSIGNED', 'DRIVER_ARRIVED', 'IN_PROGRESS'].includes(r.state)) driverLocation = { lat: loc.lat, lng: loc.lng, heading: loc.heading, at: loc.updated_at };
  }
  let passenger = null;
  if (isDriver) {
    const [p] = await db()`select full_name, rating_avg from users where id = ${r.passenger_id}`;
    passenger = { name: p?.full_name, rating: Number(p?.rating_avg ?? 5) };
  }
  const [rated] = await db()`select 1 from ratings where ride_id = ${rideId} and rater_id = ${viewerId}`;
  return {
    id: r.id, code: r.code, state: r.state as RideState, vehicleType: r.vehicle_type, paymentMode: (r as any).payment_mode,
    pickup: { lat: r.pickup_lat, lng: r.pickup_lng, address: r.pickup_address },
    drop: { lat: r.drop_lat, lng: r.drop_lng, address: r.drop_address },
    polyline: (r as any).route_polyline, distanceM: r.quoted_distance_m, durationS: r.quoted_duration_s,
    fare: r.fare, totalPaise: r.total_paise, outstandingFeePaise: r.outstanding_fee_paise,
    pin: isPassenger && secret ? (secret.pin as string) : undefined,
    driver, vehicle, driverLocation, passenger,
    assignedAt: r.assigned_at, arrivedAt: r.arrived_at, startedAt: r.started_at, completedAt: r.completed_at,
    cancelledBy: (r as any).cancelled_by, cancelReason: (r as any).cancel_reason, cancelFeePaise: (r as any).cancel_fee_paise,
    createdAt: (r as any).created_at, rated: !!rated, searchRound: r.search_round,
  };
}

rideRoutes.get('/active', async (c) => {
  const uid = c.get('user').id;
  const [r] = await db()`select id from rides where passenger_id = ${uid} and state in ('REQUESTED','SEARCHING','PAYMENT_FAILED','DRIVER_ASSIGNED','DRIVER_ARRIVED','IN_PROGRESS') order by created_at desc limit 1`;
  if (!r) {
    // Show the rating prompt for the last completed ride if not yet rated.
    const [last] = await db()`select r.id from rides r where r.passenger_id = ${uid} and r.state = 'COMPLETED' and r.completed_at > now() - interval '2 hours'
                               and not exists (select 1 from ratings x where x.ride_id = r.id and x.rater_id = ${uid}) order by r.completed_at desc limit 1`;
    return c.json({ ride: null, unratedRideId: last?.id ?? null });
  }
  if ((await loadRide(db(), r.id as string)).state === 'SEARCHING') await advanceSearch(r.id as string);
  return c.json({ ride: await rideView(r.id as string, uid), unratedRideId: null });
});

rideRoutes.get('/', async (c) => {
  const rows = await db()`select id, code, state, vehicle_type, pickup_address, drop_address, total_paise, created_at, completed_at
                          from rides where passenger_id = ${c.get('user').id} order by created_at desc limit 50`;
  return c.json({ items: rows });
});

rideRoutes.get('/:id', async (c) => {
  const id = uuidParam(c);
  const uid = c.get('user').id;
  const ride = await loadRide(db(), id);
  if (ride.passenger_id === uid && ride.state === 'SEARCHING') await advanceSearch(id);
  else await advanceDueSearches(3);
  return c.json(await rideView(id, uid));
});

rideRoutes.post('/:id/cancel', async (c) => {
  const { reason } = await body(c, CancelRide);
  const res = await cancelByPassenger(uuidParam(c), c.get('user').id, reason);
  return c.json({ ok: true, feePaise: res.feePaise });
});

/** Fee preview before the passenger confirms cancelling (3.5). */
rideRoutes.get('/:id/cancel-preview', async (c) => {
  const ride = await loadRide(db(), uuidParam(c));
  if (ride.passenger_id !== c.get('user').id) throw notFound('Ride');
  const city = await cityById(ride.city_id);
  const limits = await stateLimits(city.stateCode);
  const graceLeft = ride.assigned_at ? Math.max(0, limits.cancelGraceSec - Math.floor((Date.now() - new Date(ride.assigned_at).getTime()) / 1000)) : null;
  const fee = !ride.assigned_at || (graceLeft ?? 0) > 0 ? 0 : Math.min(Math.round((ride.fare.farePaise * limits.cancellationFeeBp) / 10_000), limits.cancellationFeeCapPaise);
  let driverDistanceM: number | null = null;
  if (ride.driver_id) {
    const [d] = await db()`select coalesce(sum(st_distance(a.point, b.point)), 0)::int m from ride_location_samples a join ride_location_samples b on b.id = a.id + 1 and b.ride_id = a.ride_id where a.ride_id = ${ride.id}`;
    driverDistanceM = (d?.m as number) ?? 0;
  }
  return c.json({ feeIfNoValidReasonPaise: fee, graceSecondsLeft: graceLeft, feePercentBp: limits.cancellationFeeBp, feeCapPaise: limits.cancellationFeeCapPaise, driverAssigned: !!ride.driver_id, driverDistanceM });
});

rideRoutes.post('/:id/rate', async (c) => {
  const b = await body(c, RateRide);
  const id = uuidParam(c);
  const uid = c.get('user').id;
  const ride = await loadRide(db(), id);
  if (ride.passenger_id !== uid || ride.state !== 'COMPLETED' || !ride.driver_id) throw bad('NOT_RATEABLE', 'You can rate only completed rides');
  await tx(async (t) => {
    const r = await t`insert into ratings (ride_id, rater_id, ratee_id, rater_role, stars, tags, comment)
                      values (${id}, ${uid}, ${ride.driver_id!}, 'passenger', ${b.stars}, ${b.tags}, ${b.comment ?? null}) on conflict do nothing returning id`;
    if (!r.length) throw conflict('ALREADY_RATED', 'You already rated this ride');
    await t`update users set rating_avg = (select round(avg(stars)::numeric, 2) from ratings where ratee_id = ${ride.driver_id!}),
                             rating_count = (select count(*) from ratings where ratee_id = ${ride.driver_id!}) where id = ${ride.driver_id!}`;
  });
  return c.json({ ok: true });
});

rideRoutes.get('/:id/receipt', async (c) => {
  const v = await rideView(uuidParam(c), c.get('user').id);
  if (v.state !== 'COMPLETED') throw bad('NO_RECEIPT', 'Receipts are available after the trip');
  const limits = await stateLimits((await cityById((await loadRide(db(), v.id)).city_id)).stateCode);
  return c.json({ ...v, receiptType: limits.gstEnabled ? 'tax_invoice' : 'trip_receipt' });
});

export { isRideActive };
