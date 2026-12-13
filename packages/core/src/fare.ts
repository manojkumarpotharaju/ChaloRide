import { applyBp, ceilToRupees, roundHalfUp, roundToRupee, roundToRupees, type Paise } from './money';

export const CITY_VEHICLE_TYPES = ['bike', 'auto', 'auto_pool', 'mini', 'sedan', 'cab_pool'] as const;
export type CityVehicleType = (typeof CITY_VEHICLE_TYPES)[number];
export const POOL_TYPES: readonly CityVehicleType[] = ['auto_pool', 'cab_pool'];

/** Per city + vehicle type. Rates are integer paise; multipliers are ×100 integers; percentages are basis points. */
export interface RateCard {
  baseFarePaise: Paise;
  baseKmIncluded: number; // km already covered by the base fare
  perKmPaise: Paise;
  perMinPaise: Paise;
  minFarePaise: Paise;
  surgeCapX100: number; // e.g. 150 = 1.5x
  commissionBp: number; // platform fee, 0 during beta
  poolDiscountBp: number;
  freeWaitMin: number;
  waitPerMinPaise: Paise;
}

/** Per state (admin settings). */
export interface StateLimits {
  surgeMinX100: number; // 50 = 0.5x
  surgeMaxX100: number; // 200 = 2x
  minDriverShareBp: number; // 8000 = 80 %
  cancellationFeeBp: number; // 1000 = 10 %
  cancellationFeeCapPaise: Paise; // 10000 = ₹100
  cancelGraceSec: number; // free cancellation window after a driver is assigned
  gstEnabled: boolean;
  gstRateBp: number; // 500 = 5 %
}

export interface FareInput {
  rate: RateCard;
  limits: StateLimits;
  distanceM: number;
  durationS: number;
  surgeX100?: number;
  vehicleType: CityVehicleType;
  couponDiscountPaise?: Paise;
  waitMin?: number;
  interState?: boolean;
}

export interface FareBreakdown {
  baseFarePaise: Paise;
  distanceChargePaise: Paise;
  timeChargePaise: Paise;
  waitChargePaise: Paise;
  minFareTopUpPaise: Paise;
  surgeX100: number;
  surgeAmountPaise: Paise;
  poolDiscountPaise: Paise;
  farePaise: Paise; // before coupon
  couponDiscountPaise: Paise;
  taxablePaise: Paise;
  gstPaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  roundingPaise: Paise;
  totalPaise: Paise; // what the passenger pays
  driverSharePaise: Paise; // computed on the pre-coupon fare
  platformFeePaise: Paise;
  commissionBp: number;
  billableDistanceM: number;
  durationS: number;
}

export class FareRuleError extends Error {}

export function clampSurge(requestedX100: number, limits: StateLimits, rate: RateCard): number {
  const max = Math.min(limits.surgeMaxX100, rate.surgeCapX100);
  return Math.min(Math.max(requestedX100, limits.surgeMinX100), Math.max(max, limits.surgeMinX100));
}

/** Throws if a rate card breaks the state's rules. Used by the settings API and again by the fare engine. */
export function validateRateCard(rate: RateCard, limits: StateLimits): void {
  const ints = [rate.baseFarePaise, rate.perKmPaise, rate.perMinPaise, rate.minFarePaise, rate.waitPerMinPaise];
  if (ints.some((v) => !Number.isSafeInteger(v) || v < 0)) throw new FareRuleError('Rates must be non-negative whole paise');
  if (rate.commissionBp < 0 || 10_000 - rate.commissionBp < limits.minDriverShareBp)
    throw new FareRuleError(`Commission leaves the driver less than ${limits.minDriverShareBp / 100}%`);
  if (rate.surgeCapX100 > limits.surgeMaxX100) throw new FareRuleError('Surge cap is above the state maximum');
  if (rate.surgeCapX100 < 100) throw new FareRuleError('Surge cap must be at least 1.0x');
  if (rate.poolDiscountBp < 0 || rate.poolDiscountBp > 9000) throw new FareRuleError('Pool discount out of range');
  if (rate.baseKmIncluded < 0) throw new FareRuleError('Base km cannot be negative');
}

export function quoteCityFare(input: FareInput): FareBreakdown {
  const { rate, limits } = input;
  validateRateCard(rate, limits);
  const billableDistanceM = Math.max(0, input.distanceM - rate.baseKmIncluded * 1000);
  const distanceChargePaise = roundHalfUp((rate.perKmPaise * billableDistanceM) / 1000);
  const timeChargePaise = roundHalfUp((rate.perMinPaise * input.durationS) / 60);
  const extraWait = Math.max(0, (input.waitMin ?? 0) - rate.freeWaitMin);
  const waitChargePaise = rate.waitPerMinPaise * extraWait;
  const raw = rate.baseFarePaise + distanceChargePaise + timeChargePaise + waitChargePaise;
  const minFareTopUpPaise = Math.max(0, rate.minFarePaise - raw);
  const preSurge = raw + minFareTopUpPaise;
  const surgeX100 = clampSurge(input.surgeX100 ?? 100, limits, rate);
  const surged = roundHalfUp((preSurge * surgeX100) / 100);
  const surgeAmountPaise = surged - preSurge;
  const isPool = (['auto_pool', 'cab_pool'] as string[]).includes(input.vehicleType);
  const poolDiscountPaise = isPool ? applyBp(surged, rate.poolDiscountBp) : 0;
  const farePaise = surged - poolDiscountPaise;
  const couponDiscountPaise = Math.min(Math.max(0, input.couponDiscountPaise ?? 0), farePaise);
  const taxablePaise = farePaise - couponDiscountPaise;
  const gstPaise = limits.gstEnabled ? applyBp(taxablePaise, limits.gstRateBp) : 0;
  let cgstPaise = 0, sgstPaise = 0, igstPaise = 0;
  if (input.interState) igstPaise = gstPaise;
  else { cgstPaise = Math.floor(gstPaise / 2); sgstPaise = gstPaise - cgstPaise; }
  const beforeRound = taxablePaise + gstPaise;
  const totalPaise = roundToRupee(beforeRound);
  const platformFeePaise = applyBp(farePaise, rate.commissionBp);
  const driverSharePaise = farePaise - platformFeePaise;
  if (driverSharePaise < applyBp(farePaise, limits.minDriverShareBp) - 1)
    throw new FareRuleError('Driver share below the state minimum');
  return {
    baseFarePaise: rate.baseFarePaise,
    distanceChargePaise,
    timeChargePaise,
    waitChargePaise,
    minFareTopUpPaise,
    surgeX100,
    surgeAmountPaise,
    poolDiscountPaise,
    farePaise,
    couponDiscountPaise,
    taxablePaise,
    gstPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    roundingPaise: totalPaise - beforeRound,
    totalPaise,
    driverSharePaise,
    platformFeePaise,
    commissionBp: rate.commissionBp,
    billableDistanceM,
    durationS: input.durationS,
  };
}

/**
 * Settlement when the passenger pays the driver directly (cash / UPI to driver).
 * The driver keeps `totalPaise` in hand. Positive result = platform owes the driver
 * (coupon subsidy); negative = driver owes the platform (fee + GST).
 */
export function directPaymentSettlement(f: FareBreakdown): { platformOwesDriverPaise: Paise } {
  // The driver must end with exactly driverShare. They hold `total`, of which GST belongs to the platform
  // (to remit). The platform absorbs coupon subsidies and rupee rounding in both directions.
  return { platformOwesDriverPaise: f.driverSharePaise - f.totalPaise + f.gstPaise };
}

export interface CancelFeeInput {
  limits: StateLimits;
  farePaise: Paise;
  assignedAt: Date | null; // null = no driver assigned yet
  cancelledAt: Date;
  reasonIsValid: boolean;
}

/** MVAG 2025 / brief fix 2: % of fare with a cap, only after assignment, never inside the grace window or with a valid reason. */
export function cancellationFee(i: CancelFeeInput): Paise {
  if (!i.assignedAt || i.reasonIsValid) return 0;
  const elapsed = (i.cancelledAt.getTime() - i.assignedAt.getTime()) / 1000;
  if (elapsed <= i.limits.cancelGraceSec) return 0;
  return Math.min(applyBp(i.farePaise, i.limits.cancellationFeeBp), i.limits.cancellationFeeCapPaise);
}

/* ---------------- Outstation ---------------- */

export interface OutstationLimits {
  commercialMinPaisePerKm: Paise; // per seat
  commercialMaxPaisePerKm: Paise; // per seat
  fuelCostPaisePerKm: Record<'hatchback' | 'sedan' | 'suv', Paise>;
  privateMaxTripsPerDay: number;
  minSubRoutePricePaise: Paise;
}

/** White-plate cost-sharing cap per seat: fuel + tolls shared by seats offered + the driver, rounded up to ₹5. */
export function costShareCapPerSeat(routeM: number, vehicleClass: 'hatchback' | 'sedan' | 'suv', seatsOffered: number, tollsPaise: Paise, l: OutstationLimits): Paise {
  if (seatsOffered < 1) throw new FareRuleError('At least one seat');
  const fuel = roundHalfUp((l.fuelCostPaisePerKm[vehicleClass] * routeM) / 1000);
  return ceilToRupees(Math.ceil((fuel + tollsPaise) / (seatsOffered + 1)), 5);
}

export function commercialSeatRange(routeM: number, l: OutstationLimits): { minPaise: Paise; maxPaise: Paise } {
  return {
    minPaise: roundToRupees(roundHalfUp((l.commercialMinPaisePerKm * routeM) / 1000), 5),
    maxPaise: roundToRupees(roundHalfUp((l.commercialMaxPaisePerKm * routeM) / 1000), 5),
  };
}

/** Price for a sub-route: share of the full price by distance, nearest ₹5, at least the minimum, never above the full price. */
export function subRoutePrice(fullPricePaise: Paise, segmentM: number, routeM: number, l: Pick<OutstationLimits, 'minSubRoutePricePaise'>): Paise {
  if (routeM <= 0 || segmentM <= 0) throw new FareRuleError('Distances must be positive');
  if (segmentM >= routeM) return fullPricePaise;
  const share = roundToRupees(roundHalfUp((fullPricePaise * segmentM) / routeM), 5);
  return Math.min(fullPricePaise, Math.max(l.minSubRoutePricePaise, share));
}
