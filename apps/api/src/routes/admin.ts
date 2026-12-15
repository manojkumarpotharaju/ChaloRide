import { Hono } from 'hono';
import { validateRateCard, FareRuleError } from '@chaloride/core';
import {
  AdminInvite, AdminNote, CouponInput, CreateAdmin, ManualPayout, PricingUpdate, REQUIRED_DOCS, ReviewDocument, ROLE_PERMISSIONS,
  SettingsUpdate, SosAdminAction, TicketReply, TicketUpdate, type PartnerType,
} from '@chaloride/shared';
import { z } from 'zod';
import { db, tx } from '../db';
import { bad, conflict, notFound } from '../lib/errors';
import { hashPassword, newTotpSecret, openFile, sealString } from '../lib/crypto';
import { body, query, uuidParam } from '../lib/http';
import { normalizePhoneForMode } from '../lib/phone';
import { requireFixtureLocations } from '../lib/synthetic-location';
import { storage } from '../ports';
import { perm, requireAdmin, type AppVars } from '../services/auth';
import { audit, notifyKey } from '../services/common';
import { clearConfigCache, rateCards, setting, stateLimits } from '../services/config';
import { driverPayableCode, liabilityBalance, postJournal } from '../services/money';
import { cancelByPassenger, loadRide, transitionRide } from '../services/rides';

export const adminRoutes = new Hono<{ Variables: AppVars }>();
adminRoutes.use('*', requireAdmin);
const actor = (c: { get: (k: 'admin') => AppVars['admin'] }) => ({ actorType: 'admin' as const, actorId: c.get('admin').id });

adminRoutes.get('/me', (c) => {
  const a = c.get('admin');
  return c.json({ ...a, permissions: ROLE_PERMISSIONS[a.role] });
});

/* 11.2 overview (live numbers only) */
adminRoutes.get('/overview', perm('overview.view'), async (c) => {
  const [k] = await db()`
    select
      (select count(*) from rides where state in ('SEARCHING','DRIVER_ASSIGNED','DRIVER_ARRIVED','IN_PROGRESS'))::int active_rides,
      (select count(*) from driver_presence where online and updated_at > now() - interval '2 minutes')::int online_partners,
      (select count(*) from rides where state = 'COMPLETED' and completed_at > date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')::int rides_today,
      (select coalesce(sum(total_paise), 0) from rides where state = 'COMPLETED' and completed_at > date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')::bigint gmv_today_paise,
      (select count(*) from sos_events where status in ('open','acknowledged'))::int open_sos,
      (select count(*) from partners where status = 'submitted')::int pending_kyc,
      (select count(*) from kyc_documents where status = 'pending')::int pending_docs,
      (select count(*) from users where status = 'active')::int users,
      (select count(*) from partners where status = 'approved')::int approved_partners,
      (select count(*) from support_tickets where status <> 'resolved')::int open_tickets,
      (select count(*) from invite_requests where status = 'new')::int invite_requests,
      (select count(*) from rides where state = 'NO_DRIVERS' and created_at > now() - interval '24 hours')::int unfulfilled_24h,
      (select count(*) from bookings where state in ('REQUESTED','CONFIRMED'))::int open_bookings`;
  const byType = await db()`select vehicle_type, count(*)::int n from driver_presence where online and updated_at > now() - interval '2 minutes' group by 1`;
  const recent = await db()`select id, code, vehicle_type, pickup_address, drop_address, total_paise, state, payment_mode, created_at from rides order by created_at desc limit 10`;
  const drivers = await db()`select driver_id, st_y(location::geometry) lat, st_x(location::geometry) lng, vehicle_type, busy_ride_id is not null busy
                             from driver_presence where online and updated_at > now() - interval '2 minutes' and location is not null limit 500`;
  return c.json({ kpis: { ...k, gmv_today_paise: Number(k!.gmv_today_paise) }, onlineByType: byType, recentRides: recent, drivers });
});

/* 11.3 KYC review */
adminRoutes.get('/kyc/queue', perm('kyc.review'), async (c) => {
  const rows = await db()`
    select p.user_id, p.partner_type, p.status, p.updated_at, u.full_name, u.phone, v.registration_no,
      (select count(*) from kyc_documents d where d.partner_id = p.user_id and d.status = 'pending')::int pending_docs
    from partners p join users u on u.id = p.user_id left join vehicles v on v.partner_id = p.user_id and v.is_active
    where p.status = 'submitted' or exists (select 1 from kyc_documents d where d.partner_id = p.user_id and d.status = 'pending' and p.status <> 'draft')
    order by p.updated_at`;
  return c.json({ items: rows });
});

adminRoutes.get('/partners/:id', perm('users.view'), async (c) => {
  const id = uuidParam(c);
  const [p] = await db()`select p.*, u.full_name, u.phone, u.gender, u.rating_avg, u.rating_count, u.status user_status, u.created_at joined_at from partners p join users u on u.id = p.user_id where p.user_id = ${id}`;
  if (!p) throw notFound('Partner');
  const vehicles = await db()`select * from vehicles where partner_id = ${id} order by created_at desc`;
  const docs = await db()`select id, doc_type, status, number_masked, valid_until, rejection_reason, reviewed_at, created_at, mime from kyc_documents where partner_id = ${id} order by doc_type, created_at desc`;
  const [stats] = await db()`select count(*) filter (where state = 'COMPLETED')::int completed, count(*) filter (where state = 'CANCELLED_BY_PASSENGER')::int passenger_cancelled from rides where driver_id = ${id}`;
  return c.json({ partner: p, vehicles, documents: docs, requiredDocs: p.partner_type ? REQUIRED_DOCS[p.partner_type as PartnerType] : [], stats, payablePaise: await liabilityBalance(db(), driverPayableCode(id)) });
});

/** Decrypts and streams a KYC file. Every view is audit-logged. */
adminRoutes.get('/documents/:id/file', perm('kyc.review'), async (c) => {
  const id = uuidParam(c);
  const [d] = await db()`select storage_key, mime, partner_id, doc_type from kyc_documents where id = ${id}`;
  if (!d?.storage_key) throw notFound('Document');
  const file = openFile(await storage().get(d.storage_key as string));
  await audit(db(), { ...actor(c), action: 'kyc.document_viewed', entity: 'kyc_document', entityId: id, after: { partnerId: d.partner_id, docType: d.doc_type } });
  return new Response(new Uint8Array(file), { headers: { 'Content-Type': d.mime as string, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
});

adminRoutes.post('/documents/:id/review', perm('kyc.review'), async (c) => {
  const b = await body(c, ReviewDocument);
  const id = uuidParam(c);
  if (b.status === 'rejected' && !b.reason) throw bad('REASON_REQUIRED', 'Give a reason when rejecting');
  const [d] = await db()`update kyc_documents set status = ${b.status}, rejection_reason = ${b.status === 'rejected' ? b.reason! : null},
                           valid_until = coalesce(${b.validUntil ?? null}::date, valid_until), reviewed_by = ${c.get('admin').id}, reviewed_at = now()
                         where id = ${id} returning partner_id, doc_type`;
  if (!d) throw notFound('Document');
  // A partner held for an expired document goes back to approved once every required document is valid again.
  if (b.status === 'verified') {
    const [p] = await db()`select status, partner_type, approved_at from partners where user_id = ${d.partner_id as string}`;
    if (p?.status === 'action_required' && p.approved_at && p.partner_type) {
      const ok = await db()`select distinct doc_type from kyc_documents where partner_id = ${d.partner_id as string} and status = 'verified'
                            and (valid_until is null or valid_until >= (now() at time zone 'Asia/Kolkata')::date)`;
      const have = new Set(ok.map((x) => x.doc_type as string));
      if (REQUIRED_DOCS[p.partner_type as PartnerType].every((x) => have.has(x)))
        await db()`update partners set status = 'approved', status_note = null where user_id = ${d.partner_id as string}`;
    }
  }
  await audit(db(), { ...actor(c), action: `kyc.document_${b.status}`, entity: 'kyc_document', entityId: id, after: b });
  return c.json({ ok: true });
});

adminRoutes.post('/partners/:id/:action{approve|reject|block|unblock}', perm('kyc.review'), async (c) => {
  const id = uuidParam(c);
  const action = c.req.param('action');
  const note = action === 'approve' || action === 'unblock' ? null : (await body(c, AdminNote)).note;
  await tx(async (t) => {
    const [p] = await t`select partner_type, status from partners where user_id = ${id} for update`;
    if (!p) throw notFound('Partner');
    if (action === 'approve') {
      const docs = await t`select distinct on (doc_type) doc_type, status from kyc_documents where partner_id = ${id} order by doc_type, created_at desc`;
      const ok = new Set(docs.filter((d) => d.status === 'verified').map((d) => d.doc_type as string));
      const missing = REQUIRED_DOCS[p.partner_type as PartnerType].filter((d) => !ok.has(d));
      if (missing.length) throw bad('DOCS_NOT_VERIFIED', `Verify these documents first: ${missing.join(', ')}`, missing);
      const slots = Number(await setting('founding_partner_slots', 100));
      await t`update partners set status = 'approved', approved_at = coalesce(approved_at, now()), status_note = null,
              founding_number = coalesce(founding_number, (select case when count(*) < ${slots} then count(*) + 1 else null end from partners where founding_number is not null))
              where user_id = ${id}`;
    } else if (action === 'reject') {
      await t`update partners set status = 'action_required', status_note = ${note} where user_id = ${id}`;
    } else if (action === 'block') {
      await t`update partners set status = 'blocked', status_note = ${note} where user_id = ${id}`;
      await t`update driver_presence set online = false where driver_id = ${id}`;
    } else {
      await t`update partners set status = 'approved', status_note = null where user_id = ${id} and status = 'blocked'`;
    }
    await audit(t, { ...actor(c), action: `partner.${action}`, entity: 'partner', entityId: id, before: { status: p.status }, after: { note } });
  });
  if (action === 'approve') await notifyKey(id, 'kyc_approved');
  if (action === 'reject') await notifyKey(id, 'kyc_action_required', { reason: note ?? '' });
  return c.json({ ok: true });
});

/** Gender as printed on the verified ID (used only for women-only trips). */
adminRoutes.patch('/partners/:id', perm('kyc.review'), async (c) => {
  const b = await body(c, z.object({ kycGender: z.enum(['female', 'male', 'other']).nullable() }));
  const id = uuidParam(c);
  const r = await db()`update partners set kyc_gender = ${b.kycGender} where user_id = ${id} returning user_id`;
  if (!r.length) throw notFound('Partner');
  await audit(db(), { ...actor(c), action: 'partner.kyc_gender_set', entity: 'partner', entityId: id, after: b });
  return c.json({ ok: true });
});

/* 11.4 users & partners directory */
adminRoutes.get('/users', perm('users.view'), async (c) => {
  const q = query(c, z.object({ q: z.string().max(60).optional(), role: z.enum(['passenger', 'partner']).optional() }));
  const like = q.q ? `%${q.q.replace(/[%_]/g, '')}%` : null;
  const rows = await db()`
    select u.id, u.full_name, u.phone, u.status, u.rating_avg, u.created_at, u.founding_number,
           p.partner_type, p.status partner_status, v.registration_no,
           exists (select 1 from user_roles r where r.user_id = u.id and r.role = 'partner') is_partner
    from users u left join partners p on p.user_id = u.id left join vehicles v on v.partner_id = u.id and v.is_active
    where u.status <> 'deleted'
      and (${like}::text is null or u.full_name ilike ${like} or u.phone ilike ${like} or v.registration_no ilike ${like})
      and (${q.role ?? null}::text is null or exists (select 1 from user_roles r where r.user_id = u.id and r.role = ${q.role ?? 'passenger'}))
    order by u.created_at desc limit 200`;
  return c.json({ items: rows });
});

adminRoutes.post('/users/:id/:action{block|unblock}', perm('users.block'), async (c) => {
  const id = uuidParam(c);
  const action = c.req.param('action');
  const note = action === 'block' ? (await body(c, AdminNote)).note : null;
  await tx(async (t) => {
    await t`update users set status = ${action === 'block' ? 'blocked' : 'active'} where id = ${id} and status in ('active','blocked')`;
    if (action === 'block') { await t`update sessions set revoked_at = now() where user_id = ${id} and revoked_at is null`; await t`update driver_presence set online = false where driver_id = ${id}`; }
    await audit(t, { ...actor(c), action: `user.${action}`, entity: 'user', entityId: id, after: { note } });
  });
  return c.json({ ok: true });
});

/* 11.5 rides & trips */
adminRoutes.get('/rides', perm('rides.view'), async (c) => {
  const q = query(c, z.object({ state: z.string().max(30).optional() }));
  const rows = await db()`
    select r.id, r.code, r.state, r.vehicle_type, r.pickup_address, r.drop_address, r.total_paise, r.payment_mode, r.created_at,
           p.full_name passenger, d.full_name driver, v.registration_no,
           exists (select 1 from sos_events s where s.ride_id = r.id and s.status in ('open','acknowledged')) sos
    from rides r join users p on p.id = r.passenger_id left join users d on d.id = r.driver_id left join vehicles v on v.id = r.vehicle_id
    where (${q.state ?? null}::text is null or r.state = ${q.state ?? ''}
           or (${q.state ?? ''} = 'LIVE' and r.state in ('SEARCHING','DRIVER_ASSIGNED','DRIVER_ARRIVED','IN_PROGRESS')))
    order by r.created_at desc limit 200`;
  return c.json({ items: rows });
});

adminRoutes.get('/rides/:id', perm('rides.view'), async (c) => {
  const id = uuidParam(c);
  const r = await loadRide(db(), id);
  const events = await db()`select from_state, to_state, event, actor_type, payload, at from ride_events where ride_id = ${id} order by at`;
  const offers = await db()`select o.driver_id, u.full_name, o.round, o.distance_m, o.response, o.sent_at from ride_offers o join users u on u.id = o.driver_id where ride_id = ${id} order by sent_at`;
  const alerts = await db()`select kind, details, status, created_at from safety_alerts where ride_id = ${id}`;
  return c.json({ ride: r, events, offers, alerts });
});

adminRoutes.post('/rides/:id/cancel', perm('rides.manage'), async (c) => {
  const { note } = await body(c, AdminNote);
  const id = uuidParam(c);
  await tx(async (t) => {
    const ride = await loadRide(t, id, true);
    await transitionRide(t, ride, ride.state === 'IN_PROGRESS' ? 'admin_end' : 'admin_cancel', { type: 'admin', id: c.get('admin').id }, ride.state === 'IN_PROGRESS' ? { completed_at: new Date() } : { cancelled_at: new Date(), cancelled_by: 'admin', cancel_reason: note }, { note });
    if (ride.driver_id) await t`update driver_presence set busy_ride_id = null where driver_id = ${ride.driver_id}`;
    await t`update ride_offers set response = 'withdrawn' where ride_id = ${id} and response is null`;
    await audit(t, { ...actor(c), action: 'ride.admin_stop', entity: 'ride', entityId: id, after: { note } });
  });
  return c.json({ ok: true });
});

adminRoutes.get('/trips', perm('rides.view'), async (c) => {
  const rows = await db()`
    select t.id, t.code, t.state, t.departure_at, t.seats_total, t.full_price_paise, t.pricing_mode, t.women_only, u.full_name driver, v.registration_no,
      (select name from trip_stops s where s.trip_id = t.id and s.seq = 0) from_name,
      (select name from trip_stops s where s.trip_id = t.id order by seq desc limit 1) to_name,
      (select count(*)::int from bookings b where b.trip_id = t.id and b.state in ('CONFIRMED','BOARDED','DROPPED')) bookings
    from trips t join users u on u.id = t.driver_id join vehicles v on v.id = t.vehicle_id order by t.departure_at desc limit 200`;
  return c.json({ items: rows });
});

/* 12.1 pricing (validated against state limits by the same fare rules the engine uses) */
adminRoutes.get('/pricing', perm('pricing.edit'), async (c) => {
  const cities = await db()`select id, name, state_code from cities order by name`;
  const cityId = c.req.query('cityId') ?? (cities[0]?.id as string);
  const city = cities.find((x) => x.id === cityId);
  if (!city) throw notFound('City');
  const [os] = await db()`select * from outstation_settings where state_code = ${city.state_code as string}`;
  return c.json({ cities, cityId, stateSettings: await stateLimits(city.state_code as string), outstation: os, rateCards: await rateCards(cityId) });
});

adminRoutes.put('/pricing', perm('pricing.edit'), async (c) => {
  const b = await body(c, PricingUpdate);
  const [city] = await db()`select id, state_code from cities where id = ${b.cityId}`;
  if (!city) throw notFound('City');
  const s = b.stateSettings;
  if (s.surgeMinX100 > 100 || s.surgeMaxX100 < 100) throw bad('SURGE', 'Surge minimum must be ≤ 1.0x and maximum ≥ 1.0x');
  for (const rc of b.rateCards) {
    try { validateRateCard(rc, { ...s }); } catch (e) {
      if (e instanceof FareRuleError) throw bad('RATE_CARD', `${rc.vehicleType}: ${e.message}`);
      throw e;
    }
  }
  if (b.outstation.commercialMinPaisePerKm > b.outstation.commercialMaxPaisePerKm) throw bad('OUTSTATION', 'Commercial minimum is above the maximum');
  await tx(async (t) => {
    const before = await t`select * from state_settings where state_code = ${city.state_code as string}`;
    await t`update state_settings set surge_min_x100 = ${s.surgeMinX100}, surge_max_x100 = ${s.surgeMaxX100}, min_driver_share_bp = ${s.minDriverShareBp},
            cancellation_fee_bp = ${s.cancellationFeeBp}, cancellation_fee_cap_paise = ${s.cancellationFeeCapPaise}, cancel_grace_sec = ${s.cancelGraceSec},
            gst_enabled = ${s.gstEnabled}, gst_rate_bp = ${s.gstRateBp}, welfare_fee_bp = ${s.welfareFeeBp}, updated_at = now()
            where state_code = ${city.state_code as string}`;
    const o = b.outstation;
    await t`update outstation_settings set commercial_min_paise_per_km = ${o.commercialMinPaisePerKm}, commercial_max_paise_per_km = ${o.commercialMaxPaisePerKm},
            fuel_hatchback_paise_per_km = ${o.fuelHatchbackPaisePerKm}, fuel_sedan_paise_per_km = ${o.fuelSedanPaisePerKm}, fuel_suv_paise_per_km = ${o.fuelSuvPaisePerKm},
            private_max_trips_per_day = ${o.privateMaxTripsPerDay}, min_sub_route_price_paise = ${o.minSubRoutePricePaise}, route_buffer_m = ${o.routeBufferM},
            request_hold_min = ${o.requestHoldMin} where state_code = ${city.state_code as string}`;
    for (const rc of b.rateCards) {
      // New rows (history kept) so rides keep the rates they were quoted at.
      await t`insert into rate_cards (city_id, vehicle_type, base_fare_paise, base_km_included, per_km_paise, per_min_paise, min_fare_paise, surge_cap_x100,
              commission_bp, pool_discount_bp, free_wait_min, wait_per_min_paise, seats)
              values (${b.cityId}, ${rc.vehicleType}, ${rc.baseFarePaise}, ${rc.baseKmIncluded}, ${rc.perKmPaise}, ${rc.perMinPaise}, ${rc.minFarePaise}, ${rc.surgeCapX100},
              ${rc.commissionBp}, ${rc.poolDiscountBp}, ${rc.freeWaitMin}, ${rc.waitPerMinPaise},
              coalesce((select seats from rate_cards where city_id = ${b.cityId} and vehicle_type = ${rc.vehicleType} order by effective_from desc limit 1), 1))`;
      await t`insert into city_vehicle_types (city_id, vehicle_type, enabled) values (${b.cityId}, ${rc.vehicleType}, ${rc.enabled})
              on conflict (city_id, vehicle_type) do update set enabled = excluded.enabled`;
    }
    await audit(t, { ...actor(c), action: 'pricing.updated', entity: 'city', entityId: b.cityId, before: before[0], after: b });
  });
  clearConfigCache();
  return c.json({ ok: true });
});

/* settings & feature flags */
adminRoutes.get('/settings', perm('settings.edit'), async (c) => {
  const flags = await db()`select key, enabled, description from feature_flags order by key`;
  const settings = await db()`select key, value, description from app_settings order by key`;
  const zones = await db()`select id, name, st_y(center::geometry) lat, st_x(center::geometry) lng, radius_m, multiplier_x100, active, valid_until from surge_zones order by created_at desc`;
  return c.json({ flags, settings, surgeZones: zones });
});

adminRoutes.put('/settings', perm('settings.edit'), async (c) => {
  const b = await body(c, SettingsUpdate);
  await tx(async (t) => {
    for (const [k, v] of Object.entries(b.flags ?? {})) {
      const r = await t`update feature_flags set enabled = ${v} where key = ${k} returning key`;
      if (!r.length) throw bad('UNKNOWN_FLAG', k);
    }
    for (const [k, v] of Object.entries(b.settings ?? {})) {
      const r = await t`update app_settings set value = ${t.json(v as never)} where key = ${k} returning key`;
      if (!r.length) throw bad('UNKNOWN_SETTING', k);
    }
    await audit(t, { ...actor(c), action: 'settings.updated', entity: 'settings', after: b });
  });
  clearConfigCache();
  return c.json({ ok: true });
});

adminRoutes.post('/surge-zones', perm('pricing.edit'), async (c) => {
  const b = await body(c, z.object({ cityId: z.string().uuid(), name: z.string().min(2).max(60), lat: z.number(), lng: z.number(), radiusM: z.number().int().min(200).max(20000), multiplierX100: z.number().int().min(10).max(500), hours: z.number().int().min(1).max(72) }));
  requireFixtureLocations(b);
  const [city] = await db()`select state_code from cities where id = ${b.cityId}`;
  if (!city) throw notFound('City');
  const lim = await stateLimits(city.state_code as string);
  if (b.multiplierX100 < lim.surgeMinX100 || b.multiplierX100 > lim.surgeMaxX100) throw bad('SURGE', `Multiplier must be between ${lim.surgeMinX100 / 100}x and ${lim.surgeMaxX100 / 100}x`);
  await db()`insert into surge_zones (city_id, name, center, radius_m, multiplier_x100, valid_until)
             values (${b.cityId}, ${b.name}, ${`SRID=4326;POINT(${b.lng} ${b.lat})`}::geography, ${b.radiusM}, ${b.multiplierX100}, now() + make_interval(hours => ${b.hours}))`;
  await audit(db(), { ...actor(c), action: 'surge.created', entity: 'surge_zone', after: b });
  return c.json({ ok: true });
});

adminRoutes.delete('/surge-zones/:id', perm('pricing.edit'), async (c) => {
  const id = uuidParam(c);
  await db()`update surge_zones set active = false where id = ${id}`;
  await audit(db(), { ...actor(c), action: 'surge.disabled', entity: 'surge_zone', entityId: id });
  return c.json({ ok: true });
});

/* beta invites */
adminRoutes.get('/invites', perm('invites.manage'), async (c) => {
  const invites = await db()`select i.phone, i.name, i.note, i.created_at, i.first_login_at from beta_invites i order by created_at desc`;
  const requests = await db()`select * from invite_requests where status = 'new' order by created_at`;
  return c.json({ invites, requests });
});
adminRoutes.post('/invites', perm('invites.manage'), async (c) => {
  const b = await body(c, AdminInvite);
  const phone = normalizePhoneForMode(b.phone);
  if (!phone) throw bad('PHONE_INVALID', 'Enter a valid Indian mobile number');
  await db()`insert into beta_invites (phone, name, note, invited_by) values (${phone}, ${b.name ?? null}, ${b.note ?? null}, ${c.get('admin').id})
             on conflict (phone) do update set name = excluded.name, note = excluded.note`;
  await db()`update invite_requests set status = 'invited' where phone = ${phone} and status = 'new'`;
  await audit(db(), { ...actor(c), action: 'invite.created', entity: 'beta_invite', entityId: phone });
  return c.json({ ok: true, phone });
});
adminRoutes.delete('/invites/:phone', perm('invites.manage'), async (c) => {
  const phone = normalizePhoneForMode(c.req.param('phone'));
  if (!phone) throw bad('PHONE_INVALID');
  await db()`delete from beta_invites where phone = ${phone}`;
  await audit(db(), { ...actor(c), action: 'invite.removed', entity: 'beta_invite', entityId: phone });
  return c.json({ ok: true });
});
adminRoutes.post('/invite-requests/:id/dismiss', perm('invites.manage'), async (c) => {
  await db()`update invite_requests set status = 'dismissed' where id = ${uuidParam(c)}`;
  return c.json({ ok: true });
});

/* offers / coupons (12.5) */
adminRoutes.get('/coupons', perm('offers.manage'), async (c) => {
  const rows = await db()`select c.*, (select count(*)::int from coupon_redemptions r where r.coupon_id = c.id and r.status = 'applied') used from coupons c order by created_at desc`;
  return c.json({ items: rows });
});
adminRoutes.post('/coupons', perm('offers.manage'), async (c) => {
  const b = await body(c, CouponInput);
  try {
    await db()`insert into coupons (code, title, description, kind, value, max_discount_paise, min_fare_paise, scope, vehicle_types, first_n_rides_only, valid_from, valid_to,
               usage_limit_total, usage_limit_per_user, audience, budget_paise, active)
               values (${b.code}, ${b.title}, ${b.description}, ${b.kind}, ${b.value}, ${b.maxDiscountPaise}, ${b.minFarePaise}, ${b.scope}, ${b.vehicleTypes}, ${b.firstNRidesOnly},
               ${b.validFrom}, ${b.validTo}, ${b.usageLimitTotal}, ${b.usageLimitPerUser}, ${b.audience}, ${b.budgetPaise}, ${b.active})`;
  } catch (e: any) { if (e.code === '23505') throw conflict('CODE_TAKEN', 'This code already exists'); throw e; }
  await audit(db(), { ...actor(c), action: 'coupon.created', entity: 'coupon', entityId: b.code, after: b });
  return c.json({ ok: true });
});
adminRoutes.put('/coupons/:code', perm('offers.manage'), async (c) => {
  const b = await body(c, CouponInput);
  const code = c.req.param('code');
  const [before] = await db()`select * from coupons where code = ${code}`;
  if (!before) throw notFound('Coupon');
  if (b.budgetPaise < (before.spent_paise as number)) throw bad('BUDGET', 'Budget cannot be below what is already spent');
  await db()`update coupons set title = ${b.title}, description = ${b.description}, kind = ${b.kind}, value = ${b.value}, max_discount_paise = ${b.maxDiscountPaise},
             min_fare_paise = ${b.minFarePaise}, scope = ${b.scope}, vehicle_types = ${b.vehicleTypes}, first_n_rides_only = ${b.firstNRidesOnly}, valid_from = ${b.validFrom},
             valid_to = ${b.validTo}, usage_limit_total = ${b.usageLimitTotal}, usage_limit_per_user = ${b.usageLimitPerUser}, audience = ${b.audience},
             budget_paise = ${b.budgetPaise}, active = ${b.active} where code = ${code}`;
  await audit(db(), { ...actor(c), action: 'coupon.updated', entity: 'coupon', entityId: code, before, after: b });
  return c.json({ ok: true });
});

/* 12.2 SOS console. "Call 112" is a real phone call the operator makes; the console logs it (fix 5). */
adminRoutes.get('/sos', perm('safety.respond'), async (c) => {
  const rows = await db()`
    select s.id, s.status, s.raised_role, s.created_at, s.ride_id, s.booking_id, st_y(s.location::geometry) lat, st_x(s.location::geometry) lng,
           u.full_name raised_by_name, u.phone raised_by_phone, r.code ride_code, d.full_name driver_name, dv.registration_no,
           st_y(dp.location::geometry) driver_lat, st_x(dp.location::geometry) driver_lng
    from sos_events s join users u on u.id = s.raised_by
    left join rides r on r.id = s.ride_id left join users d on d.id = r.driver_id left join vehicles dv on dv.id = r.vehicle_id
    left join driver_presence dp on dp.driver_id = r.driver_id
    order by (s.status in ('open','acknowledged')) desc, s.created_at desc limit 100`;
  const alerts = await db()`select a.id, a.kind, a.details, a.created_at, r.code from safety_alerts a join rides r on r.id = a.ride_id where a.status = 'open' order by a.created_at desc limit 50`;
  return c.json({ items: rows, alerts });
});
adminRoutes.get('/sos/:id', perm('safety.respond'), async (c) => {
  const id = uuidParam(c);
  const actions = await db()`select action, actor_type, note, at from sos_actions where sos_id = ${id} order by at`;
  return c.json({ actions });
});
adminRoutes.post('/sos/:id/action', perm('safety.respond'), async (c) => {
  const b = await body(c, SosAdminAction);
  const id = uuidParam(c);
  const aid = c.get('admin').id;
  await tx(async (t) => {
    const [s] = await t`select status from sos_events where id = ${id} for update`;
    if (!s) throw notFound('SOS');
    if (b.action === 'acknowledged') await t`update sos_events set status = 'acknowledged', acknowledged_by = ${aid}, acknowledged_at = now() where id = ${id} and status = 'open'`;
    if (b.action === 'resolved' || b.action === 'false_alarm') {
      if (!b.note) throw bad('NOTE_REQUIRED', 'Add a note before closing');
      await t`update sos_events set status = ${b.action}, resolved_by = ${aid}, resolved_at = now(), resolution_note = ${b.note} where id = ${id}`;
    }
    await t`insert into sos_actions (sos_id, action, actor_type, actor_id, note) values (${id}, ${b.action}, 'admin', ${aid}, ${b.note ?? null})`;
    await audit(t, { ...actor(c), action: `sos.${b.action}`, entity: 'sos', entityId: id, after: b });
  });
  return c.json({ ok: true });
});
adminRoutes.post('/alerts/:id/close', perm('safety.respond'), async (c) => {
  await db()`update safety_alerts set status = 'closed' where id = ${uuidParam(c)}`;
  return c.json({ ok: true });
});

/* 12.4 support tickets & beta feedback */
adminRoutes.get('/tickets', perm('support.respond'), async (c) => {
  const q = query(c, z.object({ status: z.enum(['open', 'in_progress', 'resolved']).optional(), category: z.string().max(20).optional() }));
  const rows = await db()`
    select t.id, t.code, t.category, t.priority, t.status, t.subject, t.rating, t.app, t.created_at, t.updated_at, u.full_name, u.phone, r.code ride_code, a.full_name assignee
    from support_tickets t join users u on u.id = t.user_id left join rides r on r.id = t.ride_id left join admin_users a on a.id = t.assignee_id
    where (${q.status ?? null}::text is null or t.status = ${q.status ?? ''}) and (${q.category ?? null}::text is null or t.category = ${q.category ?? ''})
    order by (t.status = 'resolved'), case t.priority when 'high' then 0 when 'medium' then 1 else 2 end, t.created_at desc limit 200`;
  return c.json({ items: rows });
});
adminRoutes.get('/tickets/:id', perm('support.respond'), async (c) => {
  const id = uuidParam(c);
  const [t] = await db()`select t.*, u.full_name, u.phone from support_tickets t join users u on u.id = t.user_id where t.id = ${id}`;
  if (!t) throw notFound('Ticket');
  const msgs = await db()`select m.id, m.author_type, m.body, m.internal, m.created_at, a.full_name admin_name from ticket_messages m left join admin_users a on a.id = m.author_id where ticket_id = ${id} order by created_at`;
  return c.json({ ticket: t, messages: msgs });
});
adminRoutes.post('/tickets/:id/messages', perm('support.respond'), async (c) => {
  const b = await body(c, TicketReply.extend({ internal: z.boolean().default(false) }));
  const id = uuidParam(c);
  const [t] = await db()`select user_id, code from support_tickets where id = ${id}`;
  if (!t) throw notFound('Ticket');
  await db()`insert into ticket_messages (ticket_id, author_type, author_id, body, internal) values (${id}, 'admin', ${c.get('admin').id}, ${b.body}, ${b.internal})`;
  if (!b.internal) {
    await db()`update support_tickets set status = 'in_progress' where id = ${id} and status = 'open'`;
    await notifyKey(t.user_id as string, 'ticket_reply', { code: t.code as string }, { ticketId: id });
  }
  return c.json({ ok: true });
});
adminRoutes.patch('/tickets/:id', perm('support.respond'), async (c) => {
  const b = await body(c, TicketUpdate);
  const id = uuidParam(c);
  if (b.status) await db()`update support_tickets set status = ${b.status} where id = ${id}`;
  if (b.priority) await db()`update support_tickets set priority = ${b.priority} where id = ${id}`;
  if (b.assignToMe) await db()`update support_tickets set assignee_id = ${c.get('admin').id} where id = ${id}`;
  await audit(db(), { ...actor(c), action: 'ticket.updated', entity: 'ticket', entityId: id, after: b });
  return c.json({ ok: true });
});

/* finance (beta: offer subsidies owed to drivers, paid manually by UPI and recorded here) */
adminRoutes.get('/finance', perm('finance.view'), async (c) => {
  const rows = await db()`
    select a.owner_id driver_id, u.full_name, u.phone, sum(e.credit_paise - e.debit_paise)::bigint balance_paise
    from ledger_accounts a join ledger_entries e on e.account_id = a.id join users u on u.id = a.owner_id
    where a.code like 'driver_payable:%' group by a.owner_id, u.full_name, u.phone having sum(e.credit_paise - e.debit_paise) <> 0 order by 4 desc`;
  const [tot] = await db()`select
      (select coalesce(sum(total_paise), 0) from rides where state = 'COMPLETED')::bigint ride_gmv_paise,
      (select coalesce(sum(price_paise), 0) from bookings where state = 'DROPPED')::bigint outstation_gmv_paise,
      (select coalesce(sum(spent_paise), 0) from coupons)::bigint offer_spend_paise,
      (select coalesce(sum((fare->>'platformFeePaise')::int), 0) from rides where state = 'COMPLETED')::bigint platform_fee_paise`;
  return c.json({ payables: rows.map((r) => ({ ...r, balance_paise: Number(r.balance_paise) })), totals: Object.fromEntries(Object.entries(tot!).map(([k, v]) => [k, Number(v)])) });
});
adminRoutes.post('/finance/payouts/:driverId', perm('finance.payout'), async (c) => {
  const b = await body(c, ManualPayout);
  const driverId = uuidParam(c, 'driverId');
  await tx(async (t) => {
    const bal = await liabilityBalance(t, driverPayableCode(driverId));
    if (b.amountPaise > bal) throw bad('TOO_MUCH', `Only ₹${bal / 100} is owed to this driver`);
    await postJournal(t, {
      kind: 'manual_payout', refType: 'driver', refId: driverId, idemKey: `payout:${driverId}:${b.reference}`, memo: `UPI/bank transfer ref ${b.reference}`,
      lines: [
        { account: driverPayableCode(driverId), kind: 'liability', owner: driverId, debit: b.amountPaise },
        { account: 'bank', kind: 'asset', credit: b.amountPaise },
      ],
    });
    await audit(t, { ...actor(c), action: 'finance.manual_payout', entity: 'driver', entityId: driverId, after: b });
  });
  return c.json({ ok: true });
});

/* 12.5 audit log */
adminRoutes.get('/audit', perm('audit.view'), async (c) => {
  const rows = await db()`select l.id, l.actor_type, l.action, l.entity, l.entity_id, l.at, a.full_name actor_name from audit_log l left join admin_users a on a.id = l.actor_id order by l.id desc limit 300`;
  return c.json({ items: rows });
});

/* admin users & roles (super admin) */
adminRoutes.get('/admins', perm('admins.manage'), async (c) => {
  const rows = await db()`select id, email, full_name, role, status, created_at, last_login_at from admin_users order by created_at`;
  return c.json({ items: rows, roles: ROLE_PERMISSIONS });
});
adminRoutes.post('/admins', perm('admins.manage'), async (c) => {
  const b = await body(c, CreateAdmin);
  const secret = newTotpSecret();
  try {
    await db()`insert into admin_users (email, full_name, password_hash, totp_secret_enc, role) values (${b.email.toLowerCase()}, ${b.fullName}, ${hashPassword(b.password)}, ${sealString(secret)}, ${b.role})`;
  } catch (e: any) { if (e.code === '23505') throw conflict('EMAIL_TAKEN', 'An admin with this email exists'); throw e; }
  await audit(db(), { ...actor(c), action: 'admin.created', entity: 'admin_user', entityId: b.email, after: { role: b.role } });
  return c.json({ ok: true, totpSecret: secret, otpauthUrl: `otpauth://totp/ChaloRide%20Admin:${encodeURIComponent(b.email)}?secret=${secret}&issuer=ChaloRide` });
});
adminRoutes.patch('/admins/:id', perm('admins.manage'), async (c) => {
  const b = await body(c, z.object({ role: z.enum(['super_admin', 'ops_manager', 'kyc_reviewer', 'safety_officer', 'finance', 'support_agent']).optional(), status: z.enum(['active', 'disabled']).optional() }));
  const id = uuidParam(c);
  if (id === c.get('admin').id && (b.status === 'disabled' || (b.role && b.role !== 'super_admin'))) throw bad('SELF', 'You cannot demote or disable yourself');
  if (b.role) await db()`update admin_users set role = ${b.role} where id = ${id}`;
  if (b.status) { await db()`update admin_users set status = ${b.status} where id = ${id}`; if (b.status === 'disabled') await db()`update admin_sessions set revoked_at = now() where admin_id = ${id}`; }
  await audit(db(), { ...actor(c), action: 'admin.updated', entity: 'admin_user', entityId: id, after: b });
  return c.json({ ok: true });
});

export { cancelByPassenger };
