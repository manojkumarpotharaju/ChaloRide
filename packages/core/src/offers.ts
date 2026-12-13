import { applyBp, type Paise } from './money';

export type CouponKind = 'flat' | 'percent';
export type CouponScope = 'city' | 'outstation' | 'any';

export interface Coupon {
  code: string;
  kind: CouponKind;
  value: number; // paise for flat, basis points for percent
  maxDiscountPaise: Paise;
  minFarePaise: Paise;
  scope: CouponScope;
  vehicleTypes: string[] | null; // null = all
  firstNRidesOnly: number | null; // e.g. 2 = only on a user's first 2 completed rides
  validFrom: Date | null;
  validTo: Date | null;
  usageLimitTotal: number | null;
  usageLimitPerUser: number;
  budgetPaise: Paise; // total the platform is willing to spend; 0 = switched off
  spentPaise: Paise;
  active: boolean;
}

export interface CouponContext {
  now: Date;
  farePaise: Paise;
  scope: Exclude<CouponScope, 'any'>;
  vehicleType: string;
  userCompletedRides: number;
  userRedemptions: number;
  totalRedemptions: number;
}

export type CouponResult = { ok: true; discountPaise: Paise } | { ok: false; reason: CouponRejectReason };
export type CouponRejectReason =
  | 'inactive' | 'not_started' | 'expired' | 'scope' | 'vehicle' | 'min_fare' | 'first_rides_only'
  | 'per_user_limit' | 'total_limit' | 'budget_exhausted';

/** Pure evaluation. The API re-checks budget and limits inside the booking transaction. */
export function evaluateCoupon(c: Coupon, ctx: CouponContext): CouponResult {
  if (!c.active) return { ok: false, reason: 'inactive' };
  if (c.validFrom && ctx.now < c.validFrom) return { ok: false, reason: 'not_started' };
  if (c.validTo && ctx.now > c.validTo) return { ok: false, reason: 'expired' };
  if (c.scope !== 'any' && c.scope !== ctx.scope) return { ok: false, reason: 'scope' };
  if (c.vehicleTypes && c.vehicleTypes.length > 0 && !c.vehicleTypes.includes(ctx.vehicleType)) return { ok: false, reason: 'vehicle' };
  if (ctx.farePaise < c.minFarePaise) return { ok: false, reason: 'min_fare' };
  if (c.firstNRidesOnly !== null && ctx.userCompletedRides >= c.firstNRidesOnly) return { ok: false, reason: 'first_rides_only' };
  if (ctx.userRedemptions >= c.usageLimitPerUser) return { ok: false, reason: 'per_user_limit' };
  if (c.usageLimitTotal !== null && ctx.totalRedemptions >= c.usageLimitTotal) return { ok: false, reason: 'total_limit' };
  const raw = c.kind === 'flat' ? c.value : applyBp(ctx.farePaise, c.value);
  const capped = Math.min(raw, c.maxDiscountPaise > 0 ? c.maxDiscountPaise : raw, ctx.farePaise);
  const remaining = c.budgetPaise - c.spentPaise;
  if (remaining <= 0) return { ok: false, reason: 'budget_exhausted' };
  return { ok: true, discountPaise: Math.max(0, Math.min(capped, remaining)) };
}
