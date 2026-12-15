import { Hono } from 'hono';
import { commercialSeatRange, costShareCapPerSeat, encodePolyline, decodePolyline, makePin, nextState, bookingMachine, safeEqual, subRoutePrice, tripMachine, type BookingEvent, type BookingState, type TripEvent, type TripState } from '@chaloride/core';
import { BookSeats, PublishTrip, SearchTrips, StartWithPin, CancelRide } from '@chaloride/shared';
import { db, pointWkt, tx, type Tx } from '../db';
import { AppError, bad, conflict, forbidden, notFound, tooMany } from '../lib/errors';
import { humanCode, randomDigits } from '../lib/crypto';
import { body, query, uuidParam } from '../lib/http';
import { requireFixtureLocations } from '../lib/synthetic-location';
import { maps } from '../ports/maps';
import { requirePartner, requireUser, type AppVars } from '../services/auth';
import { cityForPoint, flag, outstationLimits, setting } from '../services/config';
import { notifyKey } from '../services/common';
import { applyCoupon, checkCoupon, postSubsidy, releaseCoupon, reserveCoupon } from '../services/money';

export const outstationRoutes = new Hono<{ Variables: AppVars }>();
outstationRoutes.use('*', requireUser);
outstationRoutes.use('*', async (c, next) => {
  if (!(await flag('outstation'))) throw new AppError(403, 'OUTSTATION_OFF', 'Outstation rides are not available right now');
  await next();
});

async function stateFor(p: { lat: number; lng: number }): Promise<string> {
  const city = await cityForPoint(p);
  return city?.stateCode ?? 'TG';
}

async function bookingTransition(t: Tx, b: { id: string; state: BookingState; version: number }, event: BookingEvent, patch: Record<string, unknown> = {}) {
  let to: BookingState;
  try { to = nextState(bookingMachine, b.state, event); } catch { throw conflict('BOOKING_STATE', `This booking is ${b.state.toLowerCase().replace(/_/g, ' ')}`); }
  const r = await t`update bookings set ${t({ ...patch, state: to, version: b.version + 1 } as unknown as Record<string, never>)} where id = ${b.id} and version = ${b.version} returning id`;
  if (!r.length) throw conflict('BOOKING_CHANGED', 'This booking was just updated. Please refresh.');
  return to;
}

async function tripTransition(t: Tx, tr: { id: string; state: TripState; version: number }, event: TripEvent, patch: Record<string, unknown> = {}) {
  let to: TripState;
  try { to = nextState(tripMachine, tr.state, event); } catch { throw conflict('TRIP_STATE', `This trip is ${tr.state.toLowerCase().replace(/_/g, ' ')}`); }
  const r = await t`update trips set ${t({ ...patch, state: to, version: tr.version + 1 } as unknown as Record<string, never>)} where id = ${tr.id} and version = ${tr.version} returning id`;
  if (!r.length) throw conflict('TRIP_CHANGED', 'This trip was just updated. Please refresh.');
  return to;
}

/** Lazy timer: requests whose hold expired release their seats. */
async function expireRequests(tripId?: string) {
  const due = tripId
    ? await db()`select id from bookings where trip_id = ${tripId} and state = 'REQUESTED' and expires_at < now()`
    : await db()`select id from bookings where state = 'REQUESTED' and expires_at < now() limit 20`;
  for (const d of due) {
    await tx(async (t) => {
      const [b] = await t`select * from bookings where id = ${d.id as string} for update`;
      if (!b || b.state !== 'REQUESTED') return;
      await t`select release_seats(${b.trip_id as string}, ${b.from_seq as number}, ${b.to_seq as number}, ${b.seats as number})`;
      await bookingTransition(t, b as never, 'expire');
      await releaseCoupon(t, { bookingId: b.id as string });
    });
  }
}

/* ---------------- Partner: publish (9.1) ---------------- */
outstationRoutes.post('/trips', requirePartner, async (c) => {
  const b = await body(c, PublishTrip);
  requireFixtureLocations(...b.stops);
  const uid = c.get('user').id;
  const [p] = await db()`select p.partner_type, p.status, p.kyc_gender, v.id vehicle_id, v.vehicle_class, v.seats from partners p
                          join vehicles v on v.partner_id = p.user_id and v.is_active where p.user_id = ${uid} order by v.created_at desc limit 1`;
  if (!p || p.status !== 'approved') throw forbidden('Your partner account must be approved first');
  const pt = p.partner_type as string;
  if (pt !== 'commercial_cab' && pt !== 'private_car') throw forbidden('Only cab and private car partners can publish outstation trips');
  if (pt === 'private_car' && !(await flag('private_car_sharing'))) throw forbidden('Private car sharing is switched off');
  if (b.seats > (p.seats as number) - 1) throw bad('SEATS', `Your vehicle can offer at most ${(p.seats as number) - 1} seats`);
  if (b.womenOnly && p.kyc_gender !== 'female') throw forbidden('Women-only trips can be published by verified women partners only');
  const departure = new Date(b.departureAt);
  if (departure.getTime() < Date.now() + 30 * 60_000) throw bad('DEPARTURE', 'Departure must be at least 30 minutes from now');
  const lim = await outstationLimits(await stateFor(b.stops[0]!));
  if (pt === 'private_car') {
    const [n] = await db()`select count(*)::int n from trips where driver_id = ${uid} and state <> 'CANCELLED_BY_DRIVER'
                           and (departure_at at time zone 'Asia/Kolkata')::date = (${departure.toISOString()}::timestamptz at time zone 'Asia/Kolkata')::date`;
    if ((n!.n as number) >= lim.privateMaxTripsPerDay) throw bad('DAILY_LIMIT', `Private cars can share at most ${lim.privateMaxTripsPerDay} trip(s) per day`);
  }
  const route = await maps().route(b.stops);
  if (route.distanceM < 30_000) throw bad('TOO_SHORT', 'Outstation trips must be at least 30 km. Use city rides for shorter trips.');
  const vclass = (['hatchback', 'sedan', 'suv'].includes(p.vehicle_class as string) ? p.vehicle_class : 'sedan') as 'hatchback' | 'sedan' | 'suv';
  let cap: number;
  if (pt === 'private_car') {
    cap = costShareCapPerSeat(route.distanceM, vclass, b.seats, b.tollsPaise, lim);
  } else {
    const range = commercialSeatRange(route.distanceM, lim);
    if (b.pricePerSeatPaise < range.minPaise) throw bad('PRICE_LOW', `Price must be at least ₹${range.minPaise / 100}`, range);
    cap = range.maxPaise;
  }
  if (b.pricePerSeatPaise > cap) throw bad('PRICE_HIGH', `Allowed maximum is ₹${cap / 100} per seat`, { capPaise: cap });
  const points = decodePolyline(route.polyline);
  const tripId = await tx(async (t) => {
    const [trip] = await t`
      insert into trips (code, driver_id, vehicle_id, pricing_mode, route_polyline, route, route_distance_m, departure_at, seats_total, full_price_paise, price_cap_paise, instant_book, women_only, rules)
      values (${humanCode('TR')}, ${uid}, ${p.vehicle_id as string}, ${pt === 'private_car' ? 'cost_share' : 'commercial'}, ${route.polyline},
        st_geogfromtext(${'SRID=4326;LINESTRING(' + points.map((q) => `${q.lng} ${q.lat}`).join(',') + ')'}), ${route.distanceM}, ${departure},
        ${b.seats}, ${b.pricePerSeatPaise}, ${cap}, ${b.instantBook}, ${b.womenOnly}, ${t.json(b.rules as never)})
      returning id`;
    let cum = 0, secs = 0;
    for (let i = 0; i < b.stops.length; i++) {
      if (i > 0) { cum += route.legs[i - 1]?.distanceM ?? 0; secs += route.legs[i - 1]?.durationS ?? 0; }
      const s = b.stops[i]!;
      await t`insert into trip_stops (trip_id, seq, name, location, cum_distance_m, eta)
              values (${trip!.id as string}, ${i}, ${s.name}, ${pointWkt(s)}::geography, ${cum}, ${new Date(departure.getTime() + secs * 1000 + i * 10 * 60_000)})`;
      if (i < b.stops.length - 1) await t`insert into trip_segments (trip_id, seq, seats_total) values (${trip!.id as string}, ${i}, ${b.seats})`;
    }
    return trip!.id as string;
  });
  return c.json({ id: tripId, priceCapPaise: cap, distanceM: route.distanceM }, 201);
});

/** Price preview for the publish form: "Allowed max: ₹X". */
outstationRoutes.post('/trips/price-preview', requirePartner, async (c) => {
  const b = await body(c, PublishTrip.pick({ stops: true, seats: true, tollsPaise: true }));
  requireFixtureLocations(...b.stops);
  const uid = c.get('user').id;
  const [p] = await db()`select p.partner_type, v.vehicle_class from partners p join vehicles v on v.partner_id = p.user_id and v.is_active where p.user_id = ${uid} limit 1`;
  if (!p) throw forbidden('Add your vehicle first');
  const route = await maps().route(b.stops);
  const lim = await outstationLimits(await stateFor(b.stops[0]!));
  const vclass = (['hatchback', 'sedan', 'suv'].includes(p.vehicle_class as string) ? p.vehicle_class : 'sedan') as 'hatchback' | 'sedan' | 'suv';
  if (p.partner_type === 'private_car') return c.json({ mode: 'cost_share', minPaise: 0, maxPaise: costShareCapPerSeat(route.distanceM, vclass, b.seats, b.tollsPaise, lim), distanceM: route.distanceM, durationS: route.durationS });
  const r = commercialSeatRange(route.distanceM, lim);
  return c.json({ mode: 'commercial', ...r, distanceM: route.distanceM, durationS: route.durationS });
});

/* ---------------- Passenger: search (5.1 / 5.2) ---------------- */
outstationRoutes.get('/search', async (c) => {
  const q = query(c, SearchTrips);
  requireFixtureLocations({ lat: q.fromLat, lng: q.fromLng }, { lat: q.toLat, lng: q.toLng });
  const uid = c.get('user').id;
  await expireRequests();
  const [me] = await db()`select gender from users where id = ${uid}`;
  const canSeeWomenOnly = me?.gender === 'female';
  const lim = await outstationLimits(await stateFor({ lat: q.fromLat, lng: q.fromLng }));
  const from = pointWkt({ lat: q.fromLat, lng: q.fromLng }), to = pointWkt({ lat: q.toLat, lng: q.toLng });
  const rows = await db()`
    with cand as (
      select t.*, ps.seq from_seq, ps.name from_name, ps.eta from_eta, ps.cum_distance_m from_m,
             ds.seq to_seq, ds.name to_name, ds.eta to_eta, ds.cum_distance_m to_m
      from trips t
      join lateral (select seq, name, eta, cum_distance_m from trip_stops s where s.trip_id = t.id and st_dwithin(s.location, ${from}::geography, ${lim.routeBufferM})
                    order by st_distance(s.location, ${from}::geography) limit 1) ps on true
      join lateral (select seq, name, eta, cum_distance_m from trip_stops s where s.trip_id = t.id and st_dwithin(s.location, ${to}::geography, ${lim.routeBufferM})
                    order by st_distance(s.location, ${to}::geography) limit 1) ds on true
      where t.state = 'PUBLISHED' and t.driver_id <> ${uid}
        and (t.departure_at at time zone 'Asia/Kolkata')::date = ${q.date}::date
        and t.departure_at > now()
        and ps.seq < ds.seq
        and (not t.women_only or ${canSeeWomenOnly})
    )
    select cand.*, u.full_name driver_name, u.rating_avg driver_rating, v.make_model, v.registration_no,
      (select min(seats_total - seats_booked) from trip_segments g where g.trip_id = cand.id and g.seq >= cand.from_seq and g.seq < cand.to_seq) seats_left
    from cand join users u on u.id = cand.driver_id join vehicles v on v.id = cand.vehicle_id
    order by cand.departure_at`;
  const items = rows
    .filter((r) => (r.seats_left as number) >= q.seats)
    .filter((r) => q.womenOnly !== 'true' || r.women_only)
    .map((r) => ({
      tripId: r.id, code: r.code, departureAt: r.departure_at, fromSeq: r.from_seq, toSeq: r.to_seq,
      fromName: r.from_name, toName: r.to_name, fromEta: r.from_eta, toEta: r.to_eta,
      pricePerSeatPaise: subRoutePrice(r.full_price_paise as number, (r.to_m as number) - (r.from_m as number), r.route_distance_m as number, lim),
      seatsLeft: r.seats_left, instantBook: r.instant_book, womenOnly: r.women_only, pricingMode: r.pricing_mode,
      driver: { name: r.driver_name, rating: Number(r.driver_rating) }, vehicle: { makeModel: r.make_model, registrationNo: r.registration_no },
    }));
  return c.json({ items, womenOnlyAvailable: canSeeWomenOnly });
});

/** Popular corridors from live data (5.1), never fixed text. */
outstationRoutes.get('/corridors', async (c) => {
  const rows = await db()`
    select s0.name from_name, sn.name to_name, count(*)::int trips, min(t.full_price_paise)::int from_paise
    from trips t join trip_stops s0 on s0.trip_id = t.id and s0.seq = 0
    join trip_stops sn on sn.trip_id = t.id and sn.seq = (select max(seq) from trip_stops x where x.trip_id = t.id)
    where t.state = 'PUBLISHED' and t.departure_at > now() and t.departure_at < now() + interval '7 days'
    group by 1, 2 order by trips desc limit 5`;
  return c.json({ items: rows });
});

async function tripDetail(tripId: string, viewer: string) {
  const [t] = await db()`select t.*, u.full_name driver_name, u.rating_avg driver_rating, u.rating_count driver_rating_count, v.make_model, v.registration_no, v.color
                         from trips t join users u on u.id = t.driver_id join vehicles v on v.id = t.vehicle_id where t.id = ${tripId}`;
  if (!t) throw notFound('Trip');
  if (t.women_only && t.driver_id !== viewer) {
    const [me] = await db()`select gender from users where id = ${viewer}`;
    if (me?.gender !== 'female') throw notFound('Trip');
  }
  const stops = await db()`select seq, name, st_y(location::geometry) lat, st_x(location::geometry) lng, eta, cum_distance_m from trip_stops where trip_id = ${tripId} order by seq`;
  const segments = await db()`select seq, seats_total, seats_booked from trip_segments where trip_id = ${tripId} order by seq`;
  return {
    id: t.id, code: t.code, state: t.state, departureAt: t.departure_at, seatsTotal: t.seats_total, fullPricePaise: t.full_price_paise,
    distanceM: t.route_distance_m, polyline: t.route_polyline, instantBook: t.instant_book, womenOnly: t.women_only, rules: t.rules, pricingMode: t.pricing_mode,
    driver: { id: t.driver_id, name: t.driver_name, rating: Number(t.driver_rating), ratingCount: t.driver_rating_count, idVerified: true },
    vehicle: { makeModel: t.make_model, registrationNo: t.registration_no, color: t.color }, stops, segments,
  };
}

outstationRoutes.get('/trips/:id', async (c) => {
  const id = uuidParam(c);
  await expireRequests(id);
  return c.json(await tripDetail(id, c.get('user').id));
});

/* ---------------- Passenger: book seats (5.3) with per-segment locking ---------------- */
outstationRoutes.post('/trips/:id/book', async (c) => {
  const b = await body(c, BookSeats);
  const tripId = uuidParam(c);
  const uid = c.get('user').id;
  const [me] = await db()`select full_name, gender from users where id = ${uid}`;
  if (!me?.full_name) throw bad('PROFILE_INCOMPLETE', 'Add your name before booking');
  const existing = await db()`select id from bookings where idem_key = ${b.idemKey} and passenger_id = ${uid}`;
  if (existing[0]) return c.json({ id: existing[0].id, duplicate: true });
  const detail = await tripDetail(tripId, uid);
  if (detail.state !== 'PUBLISHED' || new Date(detail.departureAt as string) < new Date()) throw conflict('TRIP_CLOSED', 'This trip is no longer taking bookings');
  if (detail.driver.id === uid) throw bad('OWN_TRIP', 'You cannot book your own trip');
  if (b.toSeq >= detail.stops.length) throw bad('INVALID_RANGE', 'Unknown stop');
  const lim = await outstationLimits(await stateFor(detail.stops[0] as never));
  const fromM = detail.stops[b.fromSeq]!.cum_distance_m as number, toM = detail.stops[b.toSeq]!.cum_distance_m as number;
  const perSeat = subRoutePrice(detail.fullPricePaise as number, toM - fromM, detail.distanceM as number, lim);
  const gross = perSeat * b.seats;
  let discount = 0, couponId: string | null = null;
  if (b.couponCode) {
    const chk = await checkCoupon(db(), uid, b.couponCode, { farePaise: gross, scope: 'outstation', vehicleType: 'outstation' });
    if (!chk.ok) throw bad('COUPON_INVALID', chk.message);
    discount = chk.discountPaise; couponId = chk.coupon.id;
  }
  const holdMin = lim.requestHoldMin;
  const bookingId = await tx(async (t) => {
    try {
      await t`select book_seats(${tripId}, ${b.fromSeq}, ${b.toSeq}, ${b.seats})`;
    } catch (e: any) {
      if (String(e.message).includes('SEATS_UNAVAILABLE')) throw conflict('SEATS_UNAVAILABLE', 'Those seats were just taken. Please choose again.');
      if (String(e.message).includes('INVALID_RANGE')) throw bad('INVALID_RANGE', 'Pickup must come before drop');
      throw e;
    }
    const [bk] = await t`insert into bookings (code, trip_id, passenger_id, from_seq, to_seq, seats, price_paise, coupon_code, coupon_discount_paise, payment_mode, idem_key, expires_at)
      values (${humanCode('BK')}, ${tripId}, ${uid}, ${b.fromSeq}, ${b.toSeq}, ${b.seats}, ${gross - discount}, ${couponId ? b.couponCode!.toUpperCase() : null}, ${discount}, 'direct', ${b.idemKey},
              now() + make_interval(mins => ${holdMin})) returning id, state, version`;
    await t`insert into booking_secrets (booking_id, pin) values (${bk!.id as string}, ${makePin(randomDigits)})`;
    if (couponId && discount > 0) await reserveCoupon(t, couponId, uid, discount, { bookingId: bk!.id as string });
    if (detail.instantBook) await bookingTransition(t, bk as never, 'accept', { expires_at: null });
    return bk!.id as string;
  });
  const from = detail.stops[b.fromSeq]!.name as string, to = detail.stops[b.toSeq]!.name as string;
  if (detail.instantBook) await notifyKey(uid, 'booking_confirmed', { from, to }, { bookingId });
  await notifyKey(detail.driver.id as string, 'booking_request', { name: me.full_name as string, seats: b.seats, from, to }, { tripId, bookingId }, { priority: 'high' });
  return c.json({ id: bookingId }, 201);
});

async function bookingView(id: string, viewer: string) {
  const [b] = await db()`select b.*, t.driver_id, t.departure_at, t.state trip_state, s0.name from_name, s0.eta from_eta, s1.name to_name, s1.eta to_eta,
                                st_y(s0.location::geometry) from_lat, st_x(s0.location::geometry) from_lng
                         from bookings b join trips t on t.id = b.trip_id
                         join trip_stops s0 on s0.trip_id = b.trip_id and s0.seq = b.from_seq
                         join trip_stops s1 on s1.trip_id = b.trip_id and s1.seq = b.to_seq where b.id = ${id}`;
  if (!b || (b.passenger_id !== viewer && b.driver_id !== viewer)) throw notFound('Booking');
  const isPassenger = b.passenger_id === viewer;
  const [sec] = isPassenger ? await db()`select pin from booking_secrets where booking_id = ${id}` : [undefined];
  const [d] = await db()`select u.full_name, u.rating_avg, v.make_model, v.registration_no from users u join trips t on t.driver_id = u.id join vehicles v on v.id = t.vehicle_id where t.id = ${b.trip_id as string}`;
  const [p] = await db()`select full_name, rating_avg from users where id = ${b.passenger_id as string}`;
  return {
    id: b.id, code: b.code, tripId: b.trip_id, state: b.state, seats: b.seats, pricePaise: b.price_paise, couponDiscountPaise: b.coupon_discount_paise,
    fromSeq: b.from_seq, toSeq: b.to_seq, fromName: b.from_name, toName: b.to_name, fromEta: b.from_eta, toEta: b.to_eta,
    fromLocation: { lat: b.from_lat, lng: b.from_lng }, departureAt: b.departure_at, tripState: b.trip_state, expiresAt: b.expires_at, paymentMode: b.payment_mode,
    pin: isPassenger && b.state === 'CONFIRMED' ? (sec?.pin as string) : undefined,
    driver: { name: d?.full_name, rating: Number(d?.rating_avg ?? 5), vehicle: d?.make_model, registrationNo: d?.registration_no },
    passenger: { name: p?.full_name, rating: Number(p?.rating_avg ?? 5) },
  };
}

outstationRoutes.get('/bookings', async (c) => {
  await expireRequests();
  const rows = await db()`select id from bookings where passenger_id = ${c.get('user').id} order by created_at desc limit 30`;
  const items = [];
  for (const r of rows) items.push(await bookingView(r.id as string, c.get('user').id));
  return c.json({ items });
});

outstationRoutes.get('/bookings/:id', async (c) => c.json(await bookingView(uuidParam(c), c.get('user').id)));

outstationRoutes.post('/bookings/:id/cancel', async (c) => {
  await body(c, CancelRide);
  const id = uuidParam(c);
  const uid = c.get('user').id;
  await tx(async (t) => {
    const [b] = await t`select * from bookings where id = ${id} and passenger_id = ${uid} for update`;
    if (!b) throw notFound('Booking');
    await bookingTransition(t, b as never, 'passenger_cancel', { cancel_reason: 'passenger' });
    await t`select release_seats(${b.trip_id as string}, ${b.from_seq as number}, ${b.to_seq as number}, ${b.seats as number})`;
    await releaseCoupon(t, { bookingId: id });
  });
  return c.json({ ok: true });
});

/* ---------------- Partner: my trips, requests (9.2), checklist (9.3) ---------------- */
outstationRoutes.get('/my-trips', requirePartner, async (c) => {
  const uid = c.get('user').id;
  await expireRequests();
  const rows = await db()`
    select t.id, t.code, t.state, t.departure_at, t.seats_total, t.full_price_paise, t.instant_book,
      (select name from trip_stops s where s.trip_id = t.id and s.seq = 0) from_name,
      (select name from trip_stops s where s.trip_id = t.id order by seq desc limit 1) to_name,
      (select coalesce(max(seats_booked), 0) from trip_segments g where g.trip_id = t.id) max_booked,
      (select count(*)::int from bookings b where b.trip_id = t.id and b.state = 'REQUESTED') pending
    from trips t where t.driver_id = ${uid} order by t.departure_at desc limit 30`;
  return c.json({ items: rows });
});

outstationRoutes.get('/my-trips/:id', requirePartner, async (c) => {
  const id = uuidParam(c);
  const uid = c.get('user').id;
  await expireRequests(id);
  const detail = await tripDetail(id, uid);
  if (detail.driver.id !== uid) throw notFound('Trip');
  const rows = await db()`select id from bookings where trip_id = ${id} and state in ('REQUESTED','CONFIRMED','BOARDED','DROPPED','NO_SHOW') order by from_seq, created_at`;
  const bookings = [];
  for (const r of rows) bookings.push(await bookingView(r.id as string, uid));
  return c.json({ ...detail, bookings });
});

outstationRoutes.post('/bookings/:id/:action{accept|decline|drop|no-show}', requirePartner, async (c) => {
  const id = uuidParam(c);
  const action = c.req.param('action') as 'accept' | 'decline' | 'drop' | 'no-show';
  const uid = c.get('user').id;
  let notifyPassenger: { userId: string; key: 'booking_confirmed' | 'booking_declined'; from: string; to: string } | null = null;
  await tx(async (t) => {
    const [b] = await t`select b.*, t.driver_id from bookings b join trips t on t.id = b.trip_id where b.id = ${id} for update of b`;
    if (!b || b.driver_id !== uid) throw notFound('Booking');
    const [names] = await t`select (select name from trip_stops where trip_id = ${b.trip_id as string} and seq = ${b.from_seq as number}) f, (select name from trip_stops where trip_id = ${b.trip_id as string} and seq = ${b.to_seq as number}) t`;
    if (action === 'accept') {
      if (b.expires_at && new Date(b.expires_at as string) < new Date()) throw new AppError(410, 'REQUEST_EXPIRED', 'This request has expired');
      await bookingTransition(t, b as never, 'accept', { expires_at: null });
      notifyPassenger = { userId: b.passenger_id as string, key: 'booking_confirmed', from: names!.f as string, to: names!.t as string };
    } else if (action === 'decline') {
      await bookingTransition(t, b as never, 'decline');
      await t`select release_seats(${b.trip_id as string}, ${b.from_seq as number}, ${b.to_seq as number}, ${b.seats as number})`;
      await releaseCoupon(t, { bookingId: id });
      notifyPassenger = { userId: b.passenger_id as string, key: 'booking_declined', from: names!.f as string, to: names!.t as string };
    } else if (action === 'drop') {
      await bookingTransition(t, b as never, 'drop', { dropped_at: new Date() });
      await applyCoupon(t, { bookingId: id });
      await postSubsidy(t, uid, b.coupon_discount_paise as number, 'booking', id);
    } else {
      await bookingTransition(t, b as never, 'no_show');
      await t`select release_seats(${b.trip_id as string}, ${b.from_seq as number}, ${b.to_seq as number}, ${b.seats as number})`;
      await releaseCoupon(t, { bookingId: id });
    }
  });
  if (notifyPassenger) {
    const n = notifyPassenger as { userId: string; key: 'booking_confirmed' | 'booking_declined'; from: string; to: string };
    await notifyKey(n.userId, n.key, { from: n.from, to: n.to }, { bookingId: id });
  }
  return c.json({ ok: true });
});

/* Boarding: the driver enters the passenger's PIN (fix 1: never shown to the driver). */
outstationRoutes.post('/bookings/:id/board', requirePartner, async (c) => {
  const { pin } = await body(c, StartWithPin);
  const id = uuidParam(c);
  const uid = c.get('user').id;
  const maxAttempts = Number(await setting('pin_max_attempts', 5));
  const res = await tx(async (t) => {
    const [b] = await t`select b.*, t.driver_id from bookings b join trips t on t.id = b.trip_id where b.id = ${id} for update of b`;
    if (!b || b.driver_id !== uid) throw notFound('Booking');
    const [s] = await t`select pin, attempts from booking_secrets where booking_id = ${id} for update`;
    if ((s!.attempts as number) >= maxAttempts) throw tooMany('PIN locked after too many attempts');
    if (!safeEqual(s!.pin as string, pin)) {
      await t`update booking_secrets set attempts = attempts + 1 where booking_id = ${id}`;
      return { left: maxAttempts - (s!.attempts as number) - 1 };
    }
    await bookingTransition(t, b as never, 'board', { boarded_at: new Date() });
    return null;
  });
  if (res) throw bad('PIN_WRONG', `Wrong PIN. ${res.left} attempt(s) left.`);
  return c.json({ ok: true });
});

outstationRoutes.post('/my-trips/:id/:action{start|complete|cancel}', requirePartner, async (c) => {
  const id = uuidParam(c);
  const action = c.req.param('action') as 'start' | 'complete' | 'cancel';
  const uid = c.get('user').id;
  const affected: string[] = [];
  let departure: Date | null = null;
  await tx(async (t) => {
    const [tr] = await t`select * from trips where id = ${id} and driver_id = ${uid} for update`;
    if (!tr) throw notFound('Trip');
    departure = new Date(tr.departure_at as string);
    if (action === 'start') {
      if (departure.getTime() - Date.now() > 2 * 3600_000) throw bad('TOO_EARLY', 'You can start the trip up to 2 hours before departure');
      await tripTransition(t, tr as never, 'start');
    } else if (action === 'complete') {
      const [open] = await t`select count(*)::int n from bookings where trip_id = ${id} and state in ('CONFIRMED','BOARDED')`;
      if ((open!.n as number) > 0) throw bad('OPEN_BOOKINGS', 'Mark every passenger as dropped or no-show first');
      await tripTransition(t, tr as never, 'complete');
    } else {
      await tripTransition(t, tr as never, 'driver_cancel');
      const bs = await t`select * from bookings where trip_id = ${id} and state in ('REQUESTED','CONFIRMED') for update`;
      for (const b of bs) {
        await bookingTransition(t, b as never, b.state === 'REQUESTED' ? 'decline' : 'driver_cancel', { cancel_reason: 'trip_cancelled' });
        await t`select release_seats(${id}, ${b.from_seq as number}, ${b.to_seq as number}, ${b.seats as number})`;
        await releaseCoupon(t, { bookingId: b.id as string });
        affected.push(b.passenger_id as string);
      }
    }
  });
  for (const p of affected) await notifyKey(p, 'trip_cancelled', { date: (departure as Date | null)?.toLocaleDateString('en-IN') ?? '' }, { tripId: id });
  return c.json({ ok: true });
});

export { encodePolyline };
