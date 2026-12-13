import { describe, expect, it } from 'vitest';
import {
  allowedPairs, applyBooking, bookingMachine, cancellationFee, commercialSeatRange, costShareCapPerSeat,
  decodePolyline, directPaymentSettlement, distanceToPolylineM, encodePolyline, evaluateCoupon, formatINR,
  makeOtp, makePin, nextState, normalizeIndianPhone, normalizePlate, quoteCityFare, releaseBooking,
  rideMachine, RIDE_STATES, seatsAvailable, subRoutePrice, TransitionError, tripMachine, validateRateCard,
  type Coupon, type RateCard, type StateLimits,
} from '../src';

const limits: StateLimits = {
  surgeMinX100: 50, surgeMaxX100: 200, minDriverShareBp: 8000, cancellationFeeBp: 1000,
  cancellationFeeCapPaise: 10_000, cancelGraceSec: 180, gstEnabled: false, gstRateBp: 500,
};
const auto: RateCard = {
  baseFarePaise: 3500, baseKmIncluded: 0, perKmPaise: 1050, perMinPaise: 100, minFarePaise: 4000,
  surgeCapX100: 150, commissionBp: 0, poolDiscountBp: 3000, freeWaitMin: 3, waitPerMinPaise: 100,
};

describe('fare engine', () => {
  it('computes base + km + min with zero platform fee (beta)', () => {
    const f = quoteCityFare({ rate: auto, limits, distanceM: 12_200, durationS: 36 * 60, vehicleType: 'auto' });
    // 35 + 128.10 + 36 = 199.10 → total rounded to ₹199
    expect(f.farePaise).toBe(3500 + 12_810 + 3600);
    expect(f.platformFeePaise).toBe(0);
    expect(f.driverSharePaise).toBe(f.farePaise);
    expect(f.totalPaise).toBe(19_900);
    expect(f.roundingPaise).toBe(-10);
  });
  it('applies the minimum fare', () => {
    const f = quoteCityFare({ rate: auto, limits, distanceM: 100, durationS: 30, vehicleType: 'auto' });
    expect(f.farePaise).toBe(4000);
    expect(f.minFareTopUpPaise).toBeGreaterThan(0);
  });
  it('clamps surge to the rate-card cap and the state floor', () => {
    const hi = quoteCityFare({ rate: auto, limits, distanceM: 10_000, durationS: 600, surgeX100: 300, vehicleType: 'auto' });
    expect(hi.surgeX100).toBe(150);
    const lo = quoteCityFare({ rate: auto, limits, distanceM: 10_000, durationS: 600, surgeX100: 10, vehicleType: 'auto' });
    expect(lo.surgeX100).toBe(50);
  });
  it('base km included reduces billable distance', () => {
    const f = quoteCityFare({ rate: { ...auto, baseKmIncluded: 2 }, limits, distanceM: 12_200, durationS: 0, vehicleType: 'auto' });
    expect(f.billableDistanceM).toBe(10_200);
    expect(f.distanceChargePaise).toBe(10_710);
  });
  it('pool discount applies only to pool types', () => {
    const a = quoteCityFare({ rate: auto, limits, distanceM: 10_000, durationS: 600, vehicleType: 'auto_pool' });
    const b = quoteCityFare({ rate: auto, limits, distanceM: 10_000, durationS: 600, vehicleType: 'auto' });
    expect(a.farePaise).toBeLessThan(b.farePaise);
    expect(a.poolDiscountPaise).toBe(Math.round(b.farePaise * 0.3));
  });
  it('GST with CGST/SGST split and IGST for inter-state', () => {
    const l = { ...limits, gstEnabled: true };
    const f = quoteCityFare({ rate: { ...auto, commissionBp: 2000 }, limits: l, distanceM: 12_200, durationS: 0, vehicleType: 'auto', couponDiscountPaise: 2500 });
    expect(f.taxablePaise).toBe(f.farePaise - 2500);
    expect(f.gstPaise).toBe(Math.round(f.taxablePaise * 0.05));
    expect(f.cgstPaise + f.sgstPaise).toBe(f.gstPaise);
    const g = quoteCityFare({ rate: auto, limits: l, distanceM: 12_200, durationS: 0, vehicleType: 'auto', interState: true });
    expect(g.igstPaise).toBe(g.gstPaise);
    expect(g.cgstPaise).toBe(0);
  });
  it('driver share is computed before the coupon; coupon never cuts driver pay', () => {
    const f = quoteCityFare({ rate: auto, limits, distanceM: 12_200, durationS: 0, vehicleType: 'auto', couponDiscountPaise: 5000 });
    expect(f.driverSharePaise).toBe(f.farePaise);
    expect(directPaymentSettlement(f).platformOwesDriverPaise).toBe(f.farePaise - f.totalPaise);
  });
  it('coupon cannot exceed the fare', () => {
    const f = quoteCityFare({ rate: auto, limits, distanceM: 1000, durationS: 60, vehicleType: 'auto', couponDiscountPaise: 1_000_000 });
    expect(f.totalPaise).toBe(0);
  });
  it('rejects commission that leaves the driver under 80 %', () => {
    expect(() => validateRateCard({ ...auto, commissionBp: 2001 }, limits)).toThrow(/80/);
    expect(() => validateRateCard({ ...auto, commissionBp: 2000 }, limits)).not.toThrow();
    expect(() => validateRateCard({ ...auto, surgeCapX100: 250 }, limits)).toThrow();
  });
  it('settlement with commission + GST: driver owes fee minus coupon', () => {
    const l = { ...limits, gstEnabled: true };
    // fare ₹163, coupon ₹25, GST 5 % on ₹138 = ₹6.90 → total ₹145; fee 20 % = ₹32.60 → driver owes ₹32.60 − ₹25 + ₹0.10 rounding = ₹7.70
    const g = quoteCityFare({ rate: { ...auto, baseFarePaise: 16_300, perKmPaise: 0, perMinPaise: 0, minFarePaise: 0, commissionBp: 2000 }, limits: l, distanceM: 0, durationS: 0, vehicleType: 'auto', couponDiscountPaise: 2500 });
    expect(g.totalPaise).toBe(14_500);
    expect(directPaymentSettlement(g).platformOwesDriverPaise).toBe(-770);
  });
});

describe('cancellation fee (fix 2)', () => {
  const assignedAt = new Date('2026-12-13T10:00:00Z');
  it('free before assignment, inside grace, or with a valid reason', () => {
    expect(cancellationFee({ limits, farePaise: 50_000, assignedAt: null, cancelledAt: new Date(), reasonIsValid: false })).toBe(0);
    expect(cancellationFee({ limits, farePaise: 50_000, assignedAt, cancelledAt: new Date('2026-12-13T10:02:00Z'), reasonIsValid: false })).toBe(0);
    expect(cancellationFee({ limits, farePaise: 50_000, assignedAt, cancelledAt: new Date('2026-12-13T10:10:00Z'), reasonIsValid: true })).toBe(0);
  });
  it('10 % of fare, capped at ₹100', () => {
    const at = new Date('2026-12-13T10:05:00Z');
    expect(cancellationFee({ limits, farePaise: 14_500, assignedAt, cancelledAt: at, reasonIsValid: false })).toBe(1450);
    expect(cancellationFee({ limits, farePaise: 540_000, assignedAt, cancelledAt: at, reasonIsValid: false })).toBe(10_000);
  });
});

describe('outstation pricing', () => {
  const ol = { commercialMinPaisePerKm: 150, commercialMaxPaisePerKm: 350, fuelCostPaisePerKm: { hatchback: 700, sedan: 800, suv: 1000 }, privateMaxTripsPerDay: 1, minSubRoutePricePaise: 5000 };
  it('cost-share cap splits fuel + tolls among seats + driver, rounded up to ₹5', () => {
    // 275 km × ₹8 = ₹2200 + ₹300 tolls = ₹2500 / 4 = ₹625
    expect(costShareCapPerSeat(275_000, 'sedan', 3, 30_000, ol)).toBe(62_500);
    expect(costShareCapPerSeat(275_000, 'sedan', 3, 30_100, ol)).toBe(63_000);
  });
  it('commercial band', () => {
    // 275 km × ₹1.50 = ₹412.50 → ₹415; 275 km × ₹3.50 = ₹962.50 → ₹965
    expect(commercialSeatRange(275_000, ol)).toEqual({ minPaise: 41_500, maxPaise: 96_500 });
  });
  it('sub-route price is a distance share, nearest ₹5, min ₹50, max full price', () => {
    expect(subRoutePrice(52_000, 140_000, 275_000, ol)).toBe(26_500);
    expect(subRoutePrice(52_000, 5_000, 275_000, ol)).toBe(5_000);
    expect(subRoutePrice(52_000, 275_000, 275_000, ol)).toBe(52_000);
  });
});

describe('state machines', () => {
  it('ride happy path', () => {
    let s = nextState(rideMachine, 'REQUESTED', 'cash_confirmed');
    for (const e of ['driver_accept', 'driver_arrived', 'start_with_pin', 'complete'] as const) s = nextState(rideMachine, s, e);
    expect(s).toBe('COMPLETED');
  });
  it('every event outside the table is rejected', () => {
    const events = Object.keys(rideMachine.transitions) as Array<keyof typeof rideMachine.transitions>;
    let rejected = 0;
    for (const st of RIDE_STATES) for (const e of events) {
      const allowed = rideMachine.transitions[e].from.includes(st);
      if (!allowed) { expect(() => nextState(rideMachine, st, e)).toThrow(TransitionError); rejected++; }
      else expect(nextState(rideMachine, st, e)).toBe(rideMachine.transitions[e].to);
    }
    expect(rejected).toBeGreaterThan(80);
  });
  it('terminal states have no exits', () => {
    for (const m of [rideMachine, tripMachine, bookingMachine] as const)
      for (const [from] of allowedPairs(m as never)) expect((m.terminal as readonly string[]).includes(from)).toBe(false);
  });
  it('PIN cannot be skipped', () => {
    expect(() => nextState(rideMachine, 'DRIVER_ASSIGNED', 'start_with_pin')).toThrow();
    expect(() => nextState(rideMachine, 'DRIVER_ARRIVED', 'complete')).toThrow();
  });
  it('driver cancel sends the ride back to searching', () => {
    expect(nextState(rideMachine, 'DRIVER_ARRIVED', 'driver_cancel')).toBe('SEARCHING');
  });
});

describe('segments', () => {
  const segs = [0, 1, 2].map((seq) => ({ seq, seatsTotal: 3, seatsBooked: 0 }));
  it('A→C blocks A→B and B→C, but A→B does not block B→C', () => {
    let s = applyBooking(segs, 0, 2, 3);
    expect(seatsAvailable(s, 0, 1)).toBe(0);
    expect(seatsAvailable(s, 1, 2)).toBe(0);
    expect(seatsAvailable(s, 2, 3)).toBe(3);
    s = releaseBooking(s, 0, 2, 3);
    s = applyBooking(s, 0, 1, 3);
    expect(seatsAvailable(s, 1, 3)).toBe(3);
    expect(() => applyBooking(s, 0, 2, 1)).toThrow('SEATS_UNAVAILABLE');
  });
  it('pickup must come before drop', () => {
    expect(() => seatsAvailable(segs, 2, 1)).toThrow();
    expect(() => seatsAvailable(segs, 1, 1)).toThrow();
  });
});

describe('coupons', () => {
  const c: Coupon = {
    code: 'WELCOME50', kind: 'percent', value: 5000, maxDiscountPaise: 5000, minFarePaise: 0, scope: 'city',
    vehicleTypes: null, firstNRidesOnly: 2, validFrom: null, validTo: null, usageLimitTotal: null,
    usageLimitPerUser: 2, budgetPaise: 100_000, spentPaise: 0, active: true,
  };
  const ctx = { now: new Date(), farePaise: 20_000, scope: 'city' as const, vehicleType: 'auto', userCompletedRides: 0, userRedemptions: 0, totalRedemptions: 0 };
  it('50 % up to ₹50', () => expect(evaluateCoupon(c, ctx)).toEqual({ ok: true, discountPaise: 5000 }));
  it('first rides only', () => expect(evaluateCoupon(c, { ...ctx, userCompletedRides: 2 })).toEqual({ ok: false, reason: 'first_rides_only' }));
  it('budget switch: 0 budget = off', () => expect(evaluateCoupon({ ...c, budgetPaise: 0 }, ctx)).toEqual({ ok: false, reason: 'budget_exhausted' }));
  it('partial budget caps the discount', () => expect(evaluateCoupon({ ...c, spentPaise: 98_000 }, ctx)).toEqual({ ok: true, discountPaise: 2000 }));
  it('scope', () => expect(evaluateCoupon(c, { ...ctx, scope: 'outstation' })).toEqual({ ok: false, reason: 'scope' }));
});

describe('helpers', () => {
  it('PIN is 4 digits, OTP is 6 digits', () => {
    expect(makePin(() => 7)).toBe('0007');
    expect(makeOtp(() => 42)).toBe('000042');
  });
  it('phone normalisation', () => {
    expect(normalizeIndianPhone('98765 43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('+91-9876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('12345')).toBeNull();
    expect(normalizeIndianPhone('5876543210')).toBeNull();
  });
  it('plates', () => {
    expect(normalizePlate('ts 07 ab 1234')).toBe('TS07AB1234');
    expect(normalizePlate('hello')).toBeNull();
  });
  it('INR formatting', () => {
    expect(formatINR(14_500)).toBe('₹145');
    expect(formatINR(125_000)).toBe('₹1,250');
    expect(formatINR(14_550)).toBe('₹145.50');
  });
  it('polyline round trip and distance to line', () => {
    const pts = [{ lat: 17.44, lng: 78.38 }, { lat: 17.45, lng: 78.40 }, { lat: 17.43, lng: 78.50 }];
    const back = decodePolyline(encodePolyline(pts));
    expect(back[2]!.lng).toBeCloseTo(78.5, 5);
    expect(distanceToPolylineM({ lat: 17.44, lng: 78.38 }, pts)).toBeLessThan(1);
    expect(distanceToPolylineM({ lat: 17.50, lng: 78.38 }, pts)).toBeGreaterThan(5000);
  });
});
