import type { CityVehicleType, OutstationLimits, RateCard, StateLimits } from '@chaloride/core';
import { db, pointWkt, type Db } from '../db';
import { AppError } from '../lib/errors';

interface Cache { at: number; flags: Record<string, boolean>; settings: Record<string, unknown> }
let cache: Cache | null = null;
const TTL = 10_000;

export function clearConfigCache() { cache = null; }

async function load(): Promise<Cache> {
  if (cache && Date.now() - cache.at < TTL) return cache;
  const [flags, settings] = await Promise.all([
    db()`select key, enabled from feature_flags`,
    db()`select key, value from app_settings`,
  ]);
  cache = {
    at: Date.now(),
    flags: Object.fromEntries(flags.map((r) => [r.key as string, r.enabled as boolean])),
    settings: Object.fromEntries(settings.map((r) => [r.key as string, r.value])),
  };
  return cache;
}

export async function flag(key: string): Promise<boolean> {
  return (await load()).flags[key] ?? false;
}
export async function allFlags() { return (await load()).flags; }
export async function allSettings() { return (await load()).settings; }

export async function setting<T>(key: string, fallback: T): Promise<T> {
  const v = (await load()).settings[key];
  return v === undefined || v === null ? fallback : (v as T);
}

export interface City { id: string; stateCode: string; name: string; slug: string; lat: number; lng: number; radiusKm: number }

export async function cityForPoint(p: { lat: number; lng: number }, d: Db = db()): Promise<City | null> {
  const [c] = await d`
    select id, state_code, name, slug, st_y(center::geometry) lat, st_x(center::geometry) lng, radius_km
    from cities where is_live and st_dwithin(center, ${pointWkt(p)}::geography, radius_km * 1000)
    order by st_distance(center, ${pointWkt(p)}::geography) limit 1`;
  return c ? { id: c.id as string, stateCode: c.state_code as string, name: c.name as string, slug: c.slug as string, lat: c.lat as number, lng: c.lng as number, radiusKm: c.radius_km as number } : null;
}

export async function cityById(id: string, d: Db = db()): Promise<City> {
  const [c] = await d`select id, state_code, name, slug, st_y(center::geometry) lat, st_x(center::geometry) lng, radius_km from cities where id = ${id}`;
  if (!c) throw new AppError(404, 'NOT_FOUND', 'City not found');
  return { id: c.id as string, stateCode: c.state_code as string, name: c.name as string, slug: c.slug as string, lat: c.lat as number, lng: c.lng as number, radiusKm: c.radius_km as number };
}

export async function stateLimits(stateCode: string, d: Db = db()): Promise<StateLimits & { welfareFeeBp: number }> {
  const [s] = await d`select * from state_settings where state_code = ${stateCode}`;
  if (!s) throw new AppError(500, 'CONFIG', `No settings for state ${stateCode}`);
  return {
    surgeMinX100: s.surge_min_x100 as number,
    surgeMaxX100: s.surge_max_x100 as number,
    minDriverShareBp: s.min_driver_share_bp as number,
    cancellationFeeBp: s.cancellation_fee_bp as number,
    cancellationFeeCapPaise: s.cancellation_fee_cap_paise as number,
    cancelGraceSec: s.cancel_grace_sec as number,
    gstEnabled: s.gst_enabled as boolean,
    gstRateBp: s.gst_rate_bp as number,
    welfareFeeBp: s.welfare_fee_bp as number,
  };
}

export type RateCardRow = RateCard & { seats: number; vehicleType: CityVehicleType; enabled: boolean };

/** Current rate card per vehicle type (latest effective_from ≤ now) with the city's on/off switch. */
export async function rateCards(cityId: string, d: Db = db()): Promise<RateCardRow[]> {
  const rows = await d`
    select distinct on (r.vehicle_type) r.*, coalesce(cvt.enabled, false) enabled
    from rate_cards r left join city_vehicle_types cvt on cvt.city_id = r.city_id and cvt.vehicle_type = r.vehicle_type
    where r.city_id = ${cityId} and r.effective_from <= now()
    order by r.vehicle_type, r.effective_from desc`;
  return rows.map((r) => ({
    vehicleType: r.vehicle_type as CityVehicleType,
    enabled: r.enabled as boolean,
    baseFarePaise: r.base_fare_paise as number,
    baseKmIncluded: Number(r.base_km_included),
    perKmPaise: r.per_km_paise as number,
    perMinPaise: r.per_min_paise as number,
    minFarePaise: r.min_fare_paise as number,
    surgeCapX100: r.surge_cap_x100 as number,
    commissionBp: r.commission_bp as number,
    poolDiscountBp: r.pool_discount_bp as number,
    freeWaitMin: r.free_wait_min as number,
    waitPerMinPaise: r.wait_per_min_paise as number,
    seats: r.seats as number,
  }));
}

export async function rateCard(cityId: string, vt: CityVehicleType, d: Db = db()): Promise<RateCardRow> {
  const rc = (await rateCards(cityId, d)).find((r) => r.vehicleType === vt);
  if (!rc) throw new AppError(400, 'VEHICLE_UNAVAILABLE', 'This vehicle type is not available here');
  return rc;
}

/** Highest active surge zone covering the point (manual zones; automatic surge is a later task). */
export async function surgeAt(cityId: string, p: { lat: number; lng: number }, d: Db = db()): Promise<number> {
  const [z] = await d`
    select max(multiplier_x100) m from surge_zones
    where city_id = ${cityId} and active and (valid_until is null or valid_until > now())
      and st_dwithin(center, ${pointWkt(p)}::geography, radius_m)`;
  return (z?.m as number | null) ?? 100;
}

export async function outstationLimits(stateCode: string, d: Db = db()): Promise<OutstationLimits & { routeBufferM: number; requestHoldMin: number }> {
  const [o] = await d`select * from outstation_settings where state_code = ${stateCode}`;
  if (!o) throw new AppError(500, 'CONFIG', `No outstation settings for ${stateCode}`);
  return {
    commercialMinPaisePerKm: o.commercial_min_paise_per_km as number,
    commercialMaxPaisePerKm: o.commercial_max_paise_per_km as number,
    fuelCostPaisePerKm: { hatchback: o.fuel_hatchback_paise_per_km as number, sedan: o.fuel_sedan_paise_per_km as number, suv: o.fuel_suv_paise_per_km as number },
    privateMaxTripsPerDay: o.private_max_trips_per_day as number,
    minSubRoutePricePaise: o.min_sub_route_price_paise as number,
    routeBufferM: o.route_buffer_m as number,
    requestHoldMin: o.request_hold_min as number,
  };
}
