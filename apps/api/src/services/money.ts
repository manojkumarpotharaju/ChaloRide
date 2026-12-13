import { evaluateCoupon, type Coupon, type CouponRejectReason } from '@chaloride/core';
import type { Db, Tx } from '../db';
import { AppError } from '../lib/errors';

/* ---------------- Ledger ---------------- */

async function accountId(t: Db, code: string, kind: 'asset' | 'liability' | 'revenue' | 'expense', ownerId?: string): Promise<string> {
  const [a] = await t`insert into ledger_accounts (code, kind, owner_id) values (${code}, ${kind}, ${ownerId ?? null})
                      on conflict (code) do update set code = excluded.code returning id`;
  return a!.id as string;
}

export const driverPayableCode = (driverId: string) => `driver_payable:${driverId}`;
export const driverReceivableCode = (driverId: string) => `driver_receivable:${driverId}`;

export interface Line { account: string; kind: 'asset' | 'liability' | 'revenue' | 'expense'; owner?: string; debit?: number; credit?: number }

/**
 * Posts a balanced journal. Idempotent on `idemKey`: posting twice is a no-op.
 * The DB constraint trigger rejects unbalanced journals at commit.
 */
export async function postJournal(t: Tx, j: { kind: string; refType: string; refId: string; idemKey: string; memo?: string; lines: Line[] }): Promise<boolean> {
  const lines = j.lines.filter((l) => (l.debit ?? 0) > 0 || (l.credit ?? 0) > 0);
  if (lines.length === 0) return false;
  const d = lines.reduce((a, l) => a + (l.debit ?? 0), 0), c = lines.reduce((a, l) => a + (l.credit ?? 0), 0);
  if (d !== c) throw new Error(`Unbalanced journal ${j.kind}: ${d} != ${c}`);
  const [jr] = await t`insert into ledger_journals (kind, ref_type, ref_id, idem_key, memo)
                       values (${j.kind}, ${j.refType}, ${j.refId}, ${j.idemKey}, ${j.memo ?? null})
                       on conflict (idem_key) do nothing returning id`;
  if (!jr) return false;
  for (const l of lines) {
    const acc = await accountId(t, l.account, l.kind, l.owner);
    await t`insert into ledger_entries (journal_id, account_id, debit_paise, credit_paise) values (${jr.id as string}, ${acc}, ${l.debit ?? 0}, ${l.credit ?? 0})`;
  }
  return true;
}

/** Balance of a liability account from the platform's point of view (credits − debits). */
export async function liabilityBalance(t: Db, code: string): Promise<number> {
  const [r] = await t`select coalesce(sum(e.credit_paise - e.debit_paise), 0)::bigint b from ledger_entries e join ledger_accounts a on a.id = e.account_id where a.code = ${code}`;
  return Number(r?.b ?? 0);
}

/* ---------------- Coupons ---------------- */

function rowToCoupon(r: Record<string, unknown>): Coupon & { id: string; audience: string; title: string } {
  return {
    id: r.id as string,
    code: r.code as string,
    title: r.title as string,
    kind: r.kind as Coupon['kind'],
    value: r.value as number,
    maxDiscountPaise: r.max_discount_paise as number,
    minFarePaise: r.min_fare_paise as number,
    scope: r.scope as Coupon['scope'],
    vehicleTypes: (r.vehicle_types as string[] | null) ?? null,
    firstNRidesOnly: (r.first_n_rides_only as number | null) ?? null,
    validFrom: r.valid_from ? new Date(r.valid_from as string) : null,
    validTo: r.valid_to ? new Date(r.valid_to as string) : null,
    usageLimitTotal: (r.usage_limit_total as number | null) ?? null,
    usageLimitPerUser: r.usage_limit_per_user as number,
    budgetPaise: r.budget_paise as number,
    spentPaise: r.spent_paise as number,
    active: r.active as boolean,
    audience: r.audience as string,
  };
}

const REASON_TEXT: Record<CouponRejectReason | 'unknown' | 'audience', string> = {
  unknown: 'This code does not exist',
  inactive: 'This offer is not active',
  not_started: 'This offer has not started yet',
  expired: 'This offer has expired',
  scope: 'This code is not valid for this kind of ride',
  vehicle: 'This code is not valid for this vehicle type',
  min_fare: 'The fare is below the minimum for this code',
  first_rides_only: 'This code is only for your first rides',
  per_user_limit: 'You have already used this code',
  total_limit: 'This offer has been fully used',
  budget_exhausted: 'This offer is not available right now',
  audience: 'This code is only for referred friends',
};

async function userRideCount(t: Db, userId: string) {
  const [r] = await t`select (select count(*) from rides where passenger_id = ${userId} and state = 'COMPLETED')
                           + (select count(*) from bookings where passenger_id = ${userId} and state = 'DROPPED') n`;
  return Number(r?.n ?? 0);
}

export async function checkCoupon(t: Db, userId: string, code: string, ctx: { farePaise: number; scope: 'city' | 'outstation'; vehicleType: string }) {
  const [row] = await t`select * from coupons where code = ${code.toUpperCase()}`;
  if (!row) return { ok: false as const, message: REASON_TEXT.unknown };
  const c = rowToCoupon(row);
  if (c.audience === 'referral') {
    const [ref] = await t`select 1 from referrals where referee_id = ${userId} or (referrer_id = ${userId} and first_ride_at is not null) limit 1`;
    if (!ref) return { ok: false as const, message: REASON_TEXT.audience };
  }
  const [u] = await t`select (select count(*) from coupon_redemptions where coupon_id = ${c.id} and user_id = ${userId} and status <> 'released') mine,
                             (select count(*) from coupon_redemptions where coupon_id = ${c.id} and status <> 'released') total`;
  const res = evaluateCoupon(c, {
    now: new Date(), farePaise: ctx.farePaise, scope: ctx.scope, vehicleType: ctx.vehicleType,
    userCompletedRides: await userRideCount(t, userId), userRedemptions: Number(u!.mine), totalRedemptions: Number(u!.total),
  });
  if (!res.ok) return { ok: false as const, message: REASON_TEXT[res.reason] };
  return { ok: true as const, coupon: c, discountPaise: res.discountPaise };
}

/** Reserve budget atomically inside the booking transaction. Throws if the budget ran out in the meantime. */
export async function reserveCoupon(t: Tx, couponId: string, userId: string, discountPaise: number, ref: { rideId?: string; bookingId?: string }) {
  const [ok] = await t`update coupons set spent_paise = spent_paise + ${discountPaise}
                       where id = ${couponId} and spent_paise + ${discountPaise} <= budget_paise returning id`;
  if (!ok) throw new AppError(409, 'COUPON_UNAVAILABLE', REASON_TEXT.budget_exhausted);
  await t`insert into coupon_redemptions (coupon_id, user_id, ride_id, booking_id, discount_paise)
          values (${couponId}, ${userId}, ${ref.rideId ?? null}, ${ref.bookingId ?? null}, ${discountPaise})`;
}

export async function releaseCoupon(t: Tx, ref: { rideId?: string; bookingId?: string }) {
  const rows = ref.rideId
    ? await t`update coupon_redemptions set status = 'released' where ride_id = ${ref.rideId} and status = 'reserved' returning coupon_id, discount_paise`
    : await t`update coupon_redemptions set status = 'released' where booking_id = ${ref.bookingId!} and status = 'reserved' returning coupon_id, discount_paise`;
  for (const r of rows) await t`update coupons set spent_paise = spent_paise - ${r.discount_paise as number} where id = ${r.coupon_id as string}`;
}

export async function applyCoupon(t: Tx, ref: { rideId?: string; bookingId?: string }) {
  if (ref.rideId) await t`update coupon_redemptions set status = 'applied' where ride_id = ${ref.rideId} and status = 'reserved'`;
  else await t`update coupon_redemptions set status = 'applied' where booking_id = ${ref.bookingId!} and status = 'reserved'`;
}

/** Coupon subsidy: platform owes the driver the discount the passenger did not pay. */
export async function postSubsidy(t: Tx, driverId: string, amount: number, refType: 'ride' | 'booking', refId: string) {
  if (amount <= 0) return;
  await postJournal(t, {
    kind: 'coupon_subsidy', refType, refId, idemKey: `subsidy:${refType}:${refId}`,
    memo: 'Offer discount paid by ChaloRide to the driver',
    lines: [
      { account: 'platform_subsidy_expense', kind: 'expense', debit: amount },
      { account: driverPayableCode(driverId), kind: 'liability', owner: driverId, credit: amount },
    ],
  });
}

/** Platform fee + GST the driver collected in cash on behalf of the platform (0 during the beta). */
export async function postDriverOwes(t: Tx, driverId: string, feePaise: number, gstPaise: number, refType: 'ride' | 'booking', refId: string) {
  if (feePaise + gstPaise <= 0) return;
  await postJournal(t, {
    kind: 'driver_cash_collection', refType, refId, idemKey: `owes:${refType}:${refId}`,
    lines: [
      { account: driverReceivableCode(driverId), kind: 'asset', owner: driverId, debit: feePaise + gstPaise },
      { account: 'platform_fee_revenue', kind: 'revenue', credit: feePaise },
      { account: 'gst_output_payable', kind: 'liability', credit: gstPaise },
    ],
  });
}
