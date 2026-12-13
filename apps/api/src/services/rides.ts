import { cancellationFee, formatINR, nextState, quoteCityFare, rideMachine, TransitionError, type CityVehicleType, type FareBreakdown, type RideEvent, type RideState } from '@chaloride/core';
import { presenceTypesForRide } from '@chaloride/shared';
import { db, tx, type Db, type Tx } from '../db';
import { AppError, conflict, notFound } from '../lib/errors';
import { cityById, rateCard, setting, stateLimits } from './config';
import { applyCoupon, postDriverOwes, postSubsidy, releaseCoupon } from './money';
import { notifyKey } from './common';

export interface RideRow {
  id: string; code: string; city_id: string; vehicle_type: CityVehicleType; passenger_id: string; driver_id: string | null;
  vehicle_id: string | null; state: RideState; total_paise: number; fare: FareBreakdown; quoted_distance_m: number; quoted_duration_s: number;
  search_round: number; search_started_at: Date | null; round_expires_at: Date | null; assigned_at: Date | null; arrived_at: Date | null;
  started_at: Date | null; completed_at: Date | null; version: number; excluded_driver_ids: string[]; coupon_discount_paise: number;
  outstanding_fee_paise: number; pickup_lat: number; pickup_lng: number; drop_lat: number; drop_lng: number; pickup_address: string; drop_address: string;
}

const RIDE_COLS = (t: Db) => t`r.*, st_y(r.pickup::geometry) pickup_lat, st_x(r.pickup::geometry) pickup_lng, st_y(r.drop_location::geometry) drop_lat, st_x(r.drop_location::geometry) drop_lng`;

export async function loadRide(t: Db, id: string, lock = false): Promise<RideRow> {
  const rows = lock
    ? await t`select ${RIDE_COLS(t)} from rides r where r.id = ${id} for update of r`
    : await t`select ${RIDE_COLS(t)} from rides r where r.id = ${id}`;
  if (!rows[0]) throw notFound('Ride');
  return rows[0] as unknown as RideRow;
}

/** The only way ride.state changes: core machine + optimistic version + event row (DB trigger double-checks). */
export async function transitionRide(t: Tx, ride: RideRow, event: RideEvent, actor: { type: 'passenger' | 'driver' | 'admin' | 'system'; id?: string | null }, patch: Record<string, unknown> = {}, payload: Record<string, unknown> = {}): Promise<RideState> {
  let to: RideState;
  try { to = nextState(rideMachine, ride.state, event); } catch (e) {
    if (e instanceof TransitionError) throw conflict('RIDE_STATE', `This ride is ${ride.state.toLowerCase().replace(/_/g, ' ')}`);
    throw e;
  }
  const updates = { ...patch, state: to, version: ride.version + 1 };
  const res = await t`update rides set ${t(updates as unknown as Record<string, never>)} where id = ${ride.id} and version = ${ride.version} returning id`;
  if (res.length === 0) throw conflict('RIDE_CHANGED', 'This ride was just updated. Please refresh.');
  await t`insert into ride_events (ride_id, from_state, to_state, event, actor_type, actor_id, payload)
          values (${ride.id}, ${ride.state}, ${to}, ${event}, ${actor.type}, ${actor.id ?? null}, ${t.json(payload as never)})`;
  ride.state = to; ride.version += 1;
  return to;
}

/* ---------------- Matching (Postgres + PostGIS; no Redis needed at beta scale) ---------------- */

interface MatchSettings { timeoutS: number; radiiKm: number[]; perRound: number; maxSearchS: number; staleS: number }
async function matchSettings(): Promise<MatchSettings> {
  return {
    timeoutS: Number(await setting('offer_timeout_s', 20)),
    radiiKm: (await setting<number[]>('search_radii_km', [3, 5, 8])).map(Number),
    perRound: Number(await setting('offers_per_round', 3)),
    maxSearchS: Number(await setting('max_search_s', 180)),
    staleS: Number(await setting('location_stale_s', 45)),
  };
}

/**
 * Moves a SEARCHING ride forward: expires old offers, sends the next round, or gives up.
 * Serialised per ride by the row lock. Safe to call any number of times (idempotent per round).
 */
export async function advanceSearch(rideId: string): Promise<void> {
  const notifyDrivers: Array<{ driverId: string; distanceM: number }> = [];
  let exhausted: RideRow | null = null;
  const s = await matchSettings();
  await tx(async (t) => {
    const ride = await loadRide(t, rideId, true);
    if (ride.state !== 'SEARCHING') return;
    await t`update ride_offers set response = 'expired', responded_at = now() where ride_id = ${ride.id} and response is null and expires_at <= now()`;
    const [open] = await t`select count(*)::int n from ride_offers where ride_id = ${ride.id} and response is null`;
    if ((open!.n as number) > 0) return;
    const started = ride.search_started_at ? new Date(ride.search_started_at).getTime() : Date.now();
    if (Date.now() - started > s.maxSearchS * 1000) {
      await transitionRide(t, ride, 'search_exhausted', { type: 'system' });
      await releaseCoupon(t, { rideId: ride.id });
      exhausted = ride;
      return;
    }
    const types = presenceTypesForRide(ride.vehicle_type);
    let round = ride.search_round;
    for (;;) {
      const nextRound = Math.min(round + 1, s.radiiKm.length);
      const radiusM = s.radiiKm[nextRound - 1]! * 1000;
      const candidates = await t`
        select dp.driver_id, round(st_distance(dp.location, r.pickup))::int distance_m
        from driver_presence dp
        join partners p on p.user_id = dp.driver_id and p.status = 'approved'
        join rides r on r.id = ${ride.id}
        where dp.online and dp.busy_ride_id is null and dp.location is not null
          and dp.vehicle_type = any(${types})
          and dp.updated_at > now() - make_interval(secs => ${s.staleS})
          and st_dwithin(dp.location, r.pickup, ${radiusM})
          and dp.driver_id <> r.passenger_id
          and not (dp.driver_id = any(r.excluded_driver_ids))
          and not exists (select 1 from ride_offers o where o.ride_id = r.id and o.driver_id = dp.driver_id)
          and not exists (select 1 from ride_offers o2 where o2.driver_id = dp.driver_id and o2.response is null and o2.expires_at > now())
        order by st_distance(dp.location, r.pickup) limit ${s.perRound}`;
      if (candidates.length > 0) {
        for (const c of candidates) {
          await t`insert into ride_offers (ride_id, driver_id, round, distance_m, expires_at)
                  values (${ride.id}, ${c.driver_id as string}, ${nextRound}, ${c.distance_m as number}, now() + make_interval(secs => ${s.timeoutS}))`;
          notifyDrivers.push({ driverId: c.driver_id as string, distanceM: c.distance_m as number });
        }
        await t`update rides set search_round = ${nextRound}, round_expires_at = now() + make_interval(secs => ${s.timeoutS}) where id = ${ride.id}`;
        return;
      }
      if (nextRound >= s.radiiKm.length) {
        // Nobody at the widest radius right now: try again shortly until max_search_s passes.
        await t`update rides set search_round = ${nextRound}, round_expires_at = now() + interval '5 seconds' where id = ${ride.id}`;
        return;
      }
      round = nextRound;
    }
  });
  if (exhausted) await notifyKey((exhausted as RideRow).passenger_id, 'ride_no_drivers', {}, { rideId });
  if (notifyDrivers.length) {
    const ride = await loadRide(db(), rideId);
    for (const n of notifyDrivers)
      await notifyKey(n.driverId, 'ride_offer', { vehicle: ride.vehicle_type, fare: formatINR(ride.total_paise), distance: `${(n.distanceM / 1000).toFixed(1)} km` }, { rideId }, { priority: 'high' });
  }
}

/** Serverless-friendly "timer": any poll nudges up to `limit` searches whose round has expired. */
export async function advanceDueSearches(limit = 5): Promise<void> {
  const due = await db()`select id from rides where state = 'SEARCHING' and (round_expires_at is null or round_expires_at <= now()) order by round_expires_at nulls first limit ${limit}`;
  for (const r of due) await advanceSearch(r.id as string);
}

/** Exactly one driver wins: the ride row lock serialises accepts and the state check rejects the rest. */
export async function acceptOffer(rideId: string, driverId: string): Promise<void> {
  await tx(async (t) => {
    const ride = await loadRide(t, rideId, true);
    if (ride.state !== 'SEARCHING') throw conflict('RIDE_TAKEN', 'This ride is no longer available');
    const [offer] = await t`select id from ride_offers where ride_id = ${rideId} and driver_id = ${driverId} and response is null and expires_at > now()`;
    if (!offer) throw new AppError(410, 'OFFER_EXPIRED', 'This request has expired');
    const [presence] = await t`select busy_ride_id, online from driver_presence where driver_id = ${driverId} for update`;
    if (!presence?.online) throw conflict('OFFLINE', 'Go online to accept rides');
    if (presence.busy_ride_id) throw conflict('BUSY', 'Finish your current ride first');
    const [veh] = await t`select id from vehicles where partner_id = ${driverId} and is_active order by created_at desc limit 1`;
    await transitionRide(t, ride, 'driver_accept', { type: 'driver', id: driverId }, { driver_id: driverId, vehicle_id: veh?.id ?? null, assigned_at: new Date() });
    await t`update ride_offers set response = 'accepted', responded_at = now() where id = ${offer.id as string}`;
    await t`update ride_offers set response = 'withdrawn', responded_at = now() where ride_id = ${rideId} and response is null`;
    await t`update driver_presence set busy_ride_id = ${rideId} where driver_id = ${driverId}`;
  });
  const ride = await loadRide(db(), rideId);
  const [d] = await db()`select u.full_name, v.make_model from users u left join vehicles v on v.id = ${ride.vehicle_id} where u.id = ${driverId}`;
  await notifyKey(ride.passenger_id, 'ride_assigned', { driver: (d?.full_name as string) ?? '', vehicle: (d?.make_model as string) ?? '' }, { rideId }, { priority: 'high' });
}

export async function declineOffer(rideId: string, driverId: string) {
  await db()`update ride_offers set response = 'declined', responded_at = now() where ride_id = ${rideId} and driver_id = ${driverId} and response is null`;
  await advanceSearch(rideId);
}

/* ---------------- Completion & cancellation ---------------- */

export async function completeRide(rideId: string, driverId: string): Promise<RideRow> {
  await tx(async (t) => {
    const ride = await loadRide(t, rideId, true);
    if (ride.driver_id !== driverId) throw notFound('Ride');
    const city = await cityById(ride.city_id, t);
    const limits = await stateLimits(city.stateCode, t);
    const rate = await rateCard(ride.city_id, ride.vehicle_type, t);
    const waitMin = ride.arrived_at && ride.started_at ? Math.floor((new Date(ride.started_at).getTime() - new Date(ride.arrived_at).getTime()) / 60_000) : 0;
    // Upfront fare (Q-7 default): only waiting time beyond the free minutes can change it. Rates are the ones at quote time.
    const quoted = ride.fare;
    const final = quoteCityFare({
      rate: { ...rate, commissionBp: quoted.commissionBp },
      limits, distanceM: ride.quoted_distance_m, durationS: ride.quoted_duration_s, surgeX100: quoted.surgeX100,
      vehicleType: ride.vehicle_type, couponDiscountPaise: quoted.couponDiscountPaise, waitMin,
    });
    const fare = waitMin > rate.freeWaitMin ? final : quoted;
    const total = fare.totalPaise + ride.outstanding_fee_paise;
    await transitionRide(t, ride, 'complete', { type: 'driver', id: driverId }, { completed_at: new Date(), fare: t.json(fare as never), total_paise: total });
    await t`update rides set cancel_fee_status = 'settled' where passenger_id = ${ride.passenger_id} and cancel_fee_status = 'outstanding' and ${ride.outstanding_fee_paise} > 0`;
    await t`update driver_presence set busy_ride_id = null where driver_id = ${driverId}`;
    await applyCoupon(t, { rideId });
    await postSubsidy(t, driverId, fare.couponDiscountPaise, 'ride', rideId);
    await postDriverOwes(t, driverId, fare.platformFeePaise, fare.gstPaise, 'ride', rideId);
    await t`update referrals set first_ride_at = now() where referee_id = ${ride.passenger_id} and first_ride_at is null`;
  });
  const ride = await loadRide(db(), rideId);
  await notifyKey(ride.passenger_id, 'ride_completed', { amount: formatINR(ride.total_paise) }, { rideId });
  return ride;
}

export async function cancelByPassenger(rideId: string, userId: string, reason: string): Promise<{ feePaise: number }> {
  const validReasons = await setting<string[]>('valid_cancel_reasons', []);
  let fee = 0; let driverId: string | null = null;
  await tx(async (t) => {
    const ride = await loadRide(t, rideId, true);
    if (ride.passenger_id !== userId) throw notFound('Ride');
    const city = await cityById(ride.city_id, t);
    const limits = await stateLimits(city.stateCode, t);
    fee = cancellationFee({ limits, farePaise: ride.fare.farePaise, assignedAt: ride.assigned_at ? new Date(ride.assigned_at) : null, cancelledAt: new Date(), reasonIsValid: validReasons.includes(reason) });
    driverId = ride.driver_id;
    await transitionRide(t, ride, 'passenger_cancel', { type: 'passenger', id: userId },
      { cancelled_at: new Date(), cancelled_by: 'passenger', cancel_reason: reason, cancel_fee_paise: fee, cancel_fee_status: fee > 0 ? 'outstanding' : 'none' }, { reason, fee });
    await t`update ride_offers set response = 'withdrawn', responded_at = now() where ride_id = ${rideId} and response is null`;
    if (driverId) await t`update driver_presence set busy_ride_id = null where driver_id = ${driverId} and busy_ride_id = ${rideId}`;
    await releaseCoupon(t, { rideId });
  });
  if (driverId) await notifyKey(driverId, 'ride_cancelled_by_passenger', {}, { rideId });
  return { feePaise: fee };
}

export async function cancelByDriver(rideId: string, driverId: string, reason: string, validReason: boolean) {
  let passengerId = '';
  await tx(async (t) => {
    const ride = await loadRide(t, rideId, true);
    if (ride.driver_id !== driverId) throw notFound('Ride');
    passengerId = ride.passenger_id;
    await transitionRide(t, ride, 'driver_cancel', { type: 'driver', id: driverId },
      { driver_id: null, vehicle_id: null, assigned_at: null, arrived_at: null, search_started_at: new Date(), search_round: 0, round_expires_at: null,
        excluded_driver_ids: [...ride.excluded_driver_ids, driverId] }, { reason, validReason });
    await t`update driver_presence set busy_ride_id = null where driver_id = ${driverId}`;
  });
  await notifyKey(passengerId, 'ride_driver_cancelled', {}, { rideId });
  await advanceSearch(rideId);
}

/** Unpaid cancellation fees, added to the passenger's next ride (no wallet; Q-16). */
export async function outstandingFees(d: Db, userId: string): Promise<number> {
  const [r] = await d`select coalesce(sum(cancel_fee_paise), 0)::int s from rides where passenger_id = ${userId} and cancel_fee_status = 'outstanding'`;
  return (r?.s as number) ?? 0;
}
