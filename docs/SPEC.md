# ChaloRide — Product and Technical Specification

Status: **Approved direction; closed-beta deviations are listed in `docs/BETA.md`** · Version 0.2 · 13 Dec 2026
Owner: lead engineer (Claude) · Approver: Sanith

Order of authority when sources disagree:
1. The build brief (`FINAL_BUILD_PROMPT.md`)
2. The brief's "Design fixes" list
3. Decisions you make on `docs/OPEN_QUESTIONS.md`
4. The 60 design screens in `/design`
5. This document's defaults

Anything marked **[Q-n]** depends on open question *n* in `docs/OPEN_QUESTIONS.md`. The default stated here is what I will build if you approve without changing it.

---

## 1. Product

ChaloRide ("Let's go" in Telugu) is a ride-hailing and intercity ride-sharing platform launching in Hyderabad.

| Client | App | Users |
|---|---|---|
| Passenger app | `apps/mobile-user` (Expo, iOS + Android) | Passengers |
| Partner app | `apps/mobile-partner` (Expo, iOS + Android) | Drivers / vehicle owners |
| Website | `apps/web` (Next.js) | Public pages, web booking, live trip tracking links |
| Admin panel | `apps/admin` (Next.js) | Operations, KYC, safety, finance, support staff |
| API | `apps/api` (Vercel Functions) | All clients |

### 1.1 Services

**City rides:** Bike, Auto, Auto Pool, Mini, Sedan, Cab Pool. Each type is switched on or off per city by admin. Bike taxi is hidden everywhere (passenger, partner onboarding, website) unless admin has enabled it for that city (fix 10).

**Outstation ride-sharing:** partners publish an intercity trip with stopovers. Passengers book seats on the whole route or on a sub-route.
- Yellow-plate (commercial) partners set a per-seat fare inside admin limits.
- White-plate (private) owners can only share costs. The price is capped from distance and fuel cost, there is no profit, and they have a daily trip limit. The feature flag `private_car_sharing` turns this off completely and is **off by default**.

### 1.2 Roles

| Role | Where | Notes |
|---|---|---|
| Passenger | Passenger app, website | Phone OTP login (6 digits, fix 9) |
| Partner | Partner app | Same identity system. One person can be both a passenger and a partner. |
| Partner types | | `bike`, `auto`, `commercial_cab` (yellow plate), `private_car` (white plate, cost sharing only) |
| Admin | Admin panel | Email + password + authenticator-app 2FA, invite only |
| Admin roles | | `super_admin`, `ops_manager`, `kyc_reviewer`, `safety_officer`, `finance`, `support_agent` [Q-24]. Permissions are stored as data, so roles can be edited (missing screen: admin role editing). |

---

## 2. Brand and configuration

The designs use the old name "VahanGo". Every visible name, domain and contact comes from one file:

`packages/shared/src/config/brand.ts`
```ts
export const brand = {
  appName: 'ChaloRide',
  partnerAppName: 'ChaloRide Partner',
  adminAppName: 'ChaloRide Admin',
  domain: env('BRAND_DOMAIN'),            // e.g. chaloride.in [Q-1]
  supportEmail: env('BRAND_SUPPORT_EMAIL'),
  supportPhone: env('BRAND_SUPPORT_PHONE'),
  legalEntity: {                          // shown on invoices, footer
    name: env('LEGAL_ENTITY_NAME'),
    address: env('LEGAL_ENTITY_ADDRESS'),
    gstin: env('LEGAL_ENTITY_GSTIN'),
    cin: env('LEGAL_ENTITY_CIN'),
  },
  grievanceOfficer: { name: env('GRIEVANCE_NAME'), email: env('GRIEVANCE_EMAIL') },
} as const;
```
- Values that can change without a release (support phone, grievance contact) are also editable in admin settings and override the build-time values.
- **Sample data in the designs is never shipped:** the company name, T-Hub address, GSTIN `36AAACV1234F1Z5`, people (Ramesh Kumar, Karthik Reddy…), phone numbers, plates, UPI IDs, invoice numbers, KPI figures and coupon codes. A CI check (`pnpm check:sample-data`) fails the build if any of these strings appear in app or package code (it skips `/design` and `/docs`).
- If a legal-entity value is missing in production, invoices are not issued and the admin panel shows a blocking banner. Placeholder values are never printed.
- Local and preview databases get seed data from `supabase/seed/dev.sql`. Its names are obviously fake ("Test Passenger 01", plates `TS 00 TT 0001`). Production never runs it, and CI blocks it from production.

---

## 3. Architecture

### 3.1 Overview

```
 Passenger app ─┐                         ┌─ Supabase Postgres + PostGIS (system of record, RLS)
 Partner app ───┼── HTTPS (Clerk JWT) ──► │  apps/api on Vercel (Mumbai, bom1)
 Website ───────┤                         │   ├─ Upstash Redis: driver GEO index, locks, rate limits
 Admin panel ───┘                         │   ├─ Upstash QStash: delayed jobs and schedules
        │                                 │   ├─ Razorpay (or mock) · KYC provider (or mock)
        │                                 │   └─ Resend · Expo Push · SMS/telephony (mock)
        └── Supabase Realtime (private channels, RLS-authorised, Clerk JWT) ◄── broadcasts
            Supabase reads with RLS (own data only, read-only for business tables)
```

Principles:
1. **The API is the only writer for business state** (rides, trips, bookings, payments, ledger, KYC decisions). Clients can read their own rows through Supabase with RLS. They can write directly only to low-risk tables: saved places, language, push tokens, and chat messages (RLS-checked).
2. **Postgres is the source of truth.** Redis holds only short-lived data (locations, locks, offer state). If Redis is lost, drivers go online again and nothing financial is lost.
3. **No long-lived socket server.** Realtime goes through Supabase Realtime. Timers go through QStash. The API is stateless Vercel Functions.
4. **Everything external sits behind an interface** in `packages/shared/src/ports`, with a mock and a real adapter chosen by environment variable (§15).
5. **Money is integer paise (`bigint`)**, never floats. Times are `timestamptz` in UTC and shown in IST.
6. **Regions:** Supabase `ap-south-1` (Mumbai), Vercel functions `bom1`, Upstash Mumbai where offered. Data stays in India.

### 3.2 Monorepo

```
chaloride/
├─ apps/
│  ├─ mobile-user/        Expo dev build, Expo Router, NativeWind, EAS
│  ├─ mobile-partner/     Expo dev build, Expo Router, NativeWind, EAS, background location
│  ├─ web/                Next.js App Router, Tailwind (shared preset), next-intl
│  ├─ admin/              Next.js App Router, Tailwind, TanStack Table
│  └─ api/                Hono on Vercel Functions, zod validation
├─ packages/
│  ├─ shared/             types, zod schemas, API client, config, i18n catalogs, ports (interfaces)
│  ├─ core/               pure domain logic: fare engine, state machines, segment maths, ledger rules
│  ├─ db/                 generated Supabase types, query helpers, SQL function wrappers
│  ├─ ui-tokens/          design tokens → Tailwind/NativeWind preset
│  ├─ ui-native/          React Native components (Button, Card, Input, PinBoxes, MapView…)
│  └─ ui-web/             React web components for web + admin
├─ supabase/
│  ├─ migrations/         SQL migrations (Supabase CLI)
│  ├─ seed/dev.sql        local/preview only
│  └─ tests/              pgTAP tests (RLS, functions, seat locking)
├─ docs/                  SPEC.md, PLAN.md, OPEN_QUESTIONS.md, ACCOUNTS.md, MOCKS.md, ADRs
├─ CLAUDE.md
├─ turbo.json · pnpm-workspace.yaml · .env.example · .github/workflows/
```

API framework: **Hono** deployed as Vercel Functions in `apps/api`. It runs on Vercel with no extra configuration, is small, and shares zod schemas with the typed client in `packages/shared`. (The alternative is Next.js route handlers; I chose Hono because the API has no pages.)

### 3.3 Authentication (Clerk → Supabase)

- Clerk is registered as a **Supabase third-party auth provider**. Supabase verifies the Clerk session JWT, and RLS reads claims through `auth.jwt()`. The session token carries `role: "authenticated"` plus custom claims: `app_uid` (our UUID), `roles` (array), `admin_perms` (admins only).
- A Clerk webhook (`user.created`, `user.updated`, `user.deleted`, Svix-signed) creates and updates `users`. Our `users.id` is a UUID, and `users.clerk_id` is unique.
- Clerk is used only through the `AuthProvider` port (`verifyToken`, `startPhoneOtp`, `verifyPhoneOtp`, `getUser`, `revokeSessions`). Phone OTP can move to an Indian SMS provider (MSG91 or similar) by adding an adapter that issues our own short-lived JWT signed with a key Supabase trusts. This is noted in an ADR in M1.
- Passenger and partner: phone number + 6-digit OTP (fix 9). "Continue with Google" (screen 1.2) is not built unless you approve it [Q-19].
- Admin: email + password + TOTP authenticator, invite only, no self sign-up. The API rejects admin endpoints unless the session's second-factor age is fresh (12 h by default).
- **Cost note:** Clerk's free plan does not include SMS codes or MFA in production. Both are free in a Clerk *development* instance, which is enough for M1–M7. Production needs Clerk Pro plus per-SMS fees, or the Indian SMS adapter [Q-2]. See `docs/ACCOUNTS.md`.

### 3.4 Realtime

| Channel (private) | Publisher | Subscribers | Payload |
|---|---|---|---|
| `ride:{id}` | API, via a DB trigger (`realtime.broadcast_changes`) | Ride passenger and driver | State changes, driver ETA |
| `ride:{id}:loc` | Assigned driver app (direct Broadcast) | Ride passenger, share-link viewer (through the API), admins | `{lat,lng,heading,speed,ts}` every 4 s while the ride is active |
| `driver:{id}` | API | That driver | New offers, offer withdrawn, admin messages |
| `trip:{id}` | API | Booked passengers and the driver | Outstation trip status and stop progress |
| `chat:{threadId}` | DB trigger on `chat_messages` | Thread participants | Chat messages |
| `admin:sos` | DB trigger on `sos_events` | Admins with `safety.view` | SOS alerts |

Authorisation uses RLS policies on `realtime.messages` that check the topic against ride, trip or thread membership. Offers are also sent as a high-priority push notification, so a driver whose socket dropped still gets them.

Location flow:
- **Idle online driver:** sends location to the API every 10 s (adjustable). The API writes it to the Redis GEO index and refreshes the driver's TTL. A driver with no update for 45 s is dropped from matching.
- **Driver on a ride:** broadcasts directly to `ride:{id}:loc` every 4 s (no Vercel invocation) and also posts to the API every 15 s. Those posts go to the Redis index, to `ride_location_samples` (for route-deviation checks and disputes), and to the trip distance used for the fare.

**Capacity check before M3:** the brief asks me to confirm before M3 that Vercel, Supabase Realtime and Upstash limits can carry the GPS volume. A first estimate is in `PLAN.md §4`. In short, it works at pilot scale on paid tiers, and free tiers cover development only. I will redo the numbers with your expected driver counts before starting M3.

---

## 4. Data model

All tables are in `public` unless noted. **RLS is enabled on every table.** A pgTAP test fails if any table lacks RLS or policies. Primary keys are UUID v7. Money columns end in `_paise`. Every table has `created_at` and `updated_at`. Business tables have `version int` for optimistic concurrency.

### 4.1 Geography and configuration

| Table | Key columns |
|---|---|
| `states` | `code` (TG, AP), `name`, `gst_state_code` |
| `state_settings` | `state_code`, `surge_min` (0.50), `surge_max` (2.00), `commission_pct_max`, `min_driver_share_pct` (80), `cancellation_fee_pct` (10), `cancellation_fee_cap_paise` (10000), `gst_rate_bp` (500), `welfare_fee_bp` [Q-6], `valid_cancel_reasons` jsonb, `effective_from` |
| `cities` | `id`, `state_code`, `name`, `centroid geography`, `service_area geography(MultiPolygon)`, `is_live` |
| `city_vehicle_types` | `city_id`, `vehicle_type` enum(`bike`,`auto`,`auto_pool`,`mini`,`sedan`,`cab_pool`), `enabled` |
| `rate_cards` | `city_id`, `vehicle_type`, `base_fare_paise`, `base_km_included` [Q-8], `per_km_paise`, `per_min_paise`, `min_fare_paise`, `surge_cap` (must be ≤ state `surge_max`), `commission_pct` (must leave ≥ `min_driver_share_pct`), `pool_discount_pct`, `free_wait_min`, `wait_per_min_paise`, `effective_from`, `created_by` |
| `outstation_settings` | `state_code`, `commercial_min_paise_per_km`, `commercial_max_paise_per_km`, `fuel_cost_paise_per_km` by vehicle class, `private_max_trips_per_day` [Q-11], `route_buffer_m` (3000), `booking_cutoff_min` |
| `feature_flags` | `key`, `enabled`, `scope` (global/state/city). `private_car_sharing=false`, `web_booking`, `pooling`, `scheduled_rides` |
| `app_settings` | Key/value for admin-editable values: offer timeout, search radii, SOS thresholds, payout hold, cash-debt limit, support contacts |
| `surge_cells` | `city_id`, `h3_cell` (res 8), `multiplier`, `source` (auto/manual), `valid_until` [Q-9] |

Every settings write goes through the API, is checked against state limits in `packages/core`, and writes an audit log entry.

### 4.2 People and vehicles

| Table | Key columns |
|---|---|
| `users` | `id`, `clerk_id`, `phone_e164` (unique), `email`, `full_name`, `gender` (`female`/`male`/`other`/null), `language` (`en`/`te`/`hi`), `status` (`active`/`blocked`/`deletion_pending`/`deleted`), `deleted_at` |
| `user_roles` | `user_id`, `role` (`passenger`/`partner`/`admin`) |
| `passenger_profiles` | `user_id`, `rating_avg`, `rating_count`, `women_only_eligible` [Q-13] |
| `partners` | `user_id`, `partner_type`, `status` (`draft`/`submitted`/`approved`/`action_required`/`suspended`/`blocked`), `kyc_gender` (from the verified ID, never self-declared), `city_id`, `cash_debt_paise` (cached; the ledger is the truth), `welfare_registration_id`, `rating_avg` |
| `vehicles` | `partner_id`, `registration_no` (normalised, unique among active rows), `plate_type` (`yellow`/`white`), `vehicle_class` (`two_wheeler`/`three_wheeler`/`hatchback`/`sedan`/`suv`), `make_model`, `fuel`, `year`, `seats`, `is_active` |
| `kyc_documents` | `partner_id`, `vehicle_id?`, `doc_type` (§11), `status` (`pending`/`verified`/`rejected`/`expired`), `source` (`digilocker`/`vendor`/`upload`), `number_masked` (e.g. `XXXX-XXXX-1234`), `number_hash` (HMAC, for duplicate detection), `storage_path` (encrypted object), `valid_until`, `provider_ref`, `rejection_reason`, `reviewed_by`, `reviewed_at` |
| `trusted_contacts` | `user_id`, `name`, `phone_e164`, `relation`, `mode` (`auto_share`/`sos_only`); at most 5 |
| `saved_places` | `user_id`, `label`, `location geography`, `address` |
| `admin_profiles` | `user_id`, `role_id`, `status` |
| `admin_roles` / `admin_permissions` | Editable roles; permissions are strings such as `kyc.review`, `pricing.edit`, `safety.respond`, `finance.refund`, `users.block`, `roles.edit` |
| `push_tokens` | `user_id`, `app`, `expo_token`, `platform` |
| `consents` | `user_id`, `purpose`, `notice_version`, `granted_at`, `withdrawn_at` |

### 4.3 City rides

| Table | Key columns |
|---|---|
| `rides` | `id`, `code` (human-readable, e.g. `CR-H-2K7Q9`), `city_id`, `vehicle_type`, `passenger_id`, `driver_id?`, `vehicle_id?`, `pool_group_id?`, `state` (§5), `pickup geography`, `pickup_address`, `drop geography`, `drop_address`, `route_polyline`, `quoted_distance_m`, `quoted_duration_s`, `actual_distance_m`, `actual_duration_s`, `fare_breakdown jsonb` (snapshot from §6), `total_paise`, `payment_mode` (`prepaid`/`cash`, never both, fix 7), `payment_status`, `coupon_id?`, `women_only` false, `scheduled_for?`, `cancel_reason`, `cancelled_by`, `cancel_fee_paise`, `version` |
| `ride_secrets` | `ride_id`, `start_pin` (4 digits, fix 9), `pin_attempts`. **RLS: only the passenger can read it.** The driver never can (fix 1). The API compares the PIN with a constant-time check. |
| `ride_events` | Append-only: `ride_id`, `from_state`, `to_state`, `event`, `actor_type`, `actor_id`, `payload`, `at` |
| `ride_offers` | `ride_id`, `driver_id`, `round`, `distance_m`, `sent_at`, `expires_at`, `response` (`accepted`/`declined`/`expired`/`withdrawn`) |
| `ride_location_samples` | `ride_id`, `point geography`, `speed`, `recorded_at`; kept 90 days [Q-29] |
| `ratings` | `ride_id`/`booking_id`, `rater_id`, `ratee_id`, `stars` 1–5, `tags[]`, `comment`; one per rater per ride |
| `pool_groups` | `id`, `vehicle_type` (`auto_pool`/`cab_pool`), `driver_id`, `seats_capacity`, `state`, `stop_sequence jsonb` |

### 4.4 Outstation

| Table | Key columns |
|---|---|
| `trips` | `id`, `code`, `driver_id`, `vehicle_id`, `plate_type`, `pricing_mode` (`commercial`/`cost_share`), `route geography(LineString)`, `departure_at`, `seats_total`, `full_route_price_paise`, `price_cap_paise` (stored at publish time), `instant_book`, `women_only`, `rules jsonb` (smoking, luggage), `state` (§5.3), `version` |
| `trip_stops` | `trip_id`, `seq` (0..n), `name`, `location geography`, `eta`, `route_fraction` (0..1, `ST_LineLocatePoint`), `cum_distance_m` |
| `trip_segments` | `trip_id`, `seq` (stop *seq* → *seq+1*), `seats_total`, `seats_booked`; `CHECK (seats_booked BETWEEN 0 AND seats_total)` |
| `bookings` | `id`, `code`, `trip_id`, `passenger_id`, `from_seq`, `to_seq` (`CHECK from_seq < to_seq`), `seats`, `price_paise`, `payment_mode`, `state` (§5.4), `boarding_pin` (in `booking_secrets`, passenger-readable only), `expires_at` (for requests) |
| `booking_secrets` | Like `ride_secrets` |

### 4.5 Money

| Table | Key columns |
|---|---|
| `payments` | `id`, `payable_type` (`ride`/`booking`/`tip`/`cash_debt`), `payable_id`, `provider`, `provider_order_id` (unique), `provider_payment_id` (unique), `amount_paise`, `method`, `status` (`created`/`authorized`/`captured`/`failed`/`refunded`/`partially_refunded`), `failure_reason` |
| `webhook_events` | `provider`, `event_id` (unique, used for idempotency), `type`, `payload` (PII-trimmed), `signature_ok`, `processed_at`, `error` |
| `refunds` | `payment_id`, `amount_paise`, `reason`, `provider_refund_id` (unique), `status`, `idempotency_key` (unique) |
| `ledger_accounts` | `id`, `code`, `type` (asset/liability/revenue/expense), `owner_id?` (driver accounts are per driver) |
| `ledger_journals` | `id`, `kind`, `ref_type`, `ref_id`, `idempotency_key` (unique), `posted_at`, `memo` |
| `ledger_entries` | `journal_id`, `account_id`, `debit_paise`, `credit_paise` (one is zero). A deferred constraint trigger makes every journal balance. `UPDATE`/`DELETE` are revoked from every role, and corrections are reversing journals. |
| `payouts` | `partner_id`, `amount_paise`, `provider_transfer_id`, `status`, `settled_at`, `utr` |
| `payout_accounts` | `partner_id`, `type` (`bank`/`vpa`), `masked`, `provider_linked_account_id`, `verified` |
| `invoices` | `id`, `series` (per GSTIN per financial year), `number`, `type` (`passenger_ride`/`passenger_booking`/`commission_to_partner`), `supplier_gstin`, `place_of_supply`, `taxable_paise`, `cgst_paise`, `sgst_paise`, `igst_paise`, `total_paise`, `pdf_path`, `issued_at`. Gap-free numbers come from a locked counter row. |
| `coupons` | `code`, `kind` (`flat`/`percent`), `value`, `max_discount_paise`, `min_fare_paise`, `vehicle_types[]`, `cities[]`, `valid_from`, `valid_to`, `usage_limit_total`, `usage_limit_per_user`, `funded_by` (`platform`), `active` |
| `coupon_redemptions` | `coupon_id`, `user_id`, `payable_id`, `discount_paise`; unique per user/payable |
| `welfare_fee_lines` | `payout_ref`, `partner_id`, `transaction_value_paise`, `fee_bp`, `fee_paise`, `period` [Q-6] |

### 4.6 Safety, support and messaging

| Table | Key columns |
|---|---|
| `sos_events` | `id`, `ride_id`/`booking_id`, `raised_by`, `raised_role`, `location geography`, `status` (`open`/`acknowledged`/`resolved`/`false_alarm`), `acknowledged_by`, `resolved_by`, `resolution_note` |
| `sos_actions` | Append-only: `sos_id`, `action` (`call_112_tapped`, `admin_called_112`, `admin_called_passenger`, `contacts_notified`, `note`), `actor_id`, `at` (fix 5) |
| `share_links` | `id`, `token_hash` (SHA-256 of a 32-byte random token), `ride_id`/`booking_id`, `created_by`, `expires_at`, `revoked_at` |
| `safety_alerts` | `ride_id`, `kind` (`route_deviation`/`long_stop`/`night_ride_check`), `details`, `status` |
| `chat_threads` / `chat_messages` | One thread per ride or booking. Participants only. Writes close 24 h after the ride ends. |
| `support_tickets` / `ticket_messages` | `category` (`lost_item`/`fare_dispute`/`safety`/`payment`/`other`), `priority`, `status`, `ride_id?`, `assignee_id`, `goodwill_coupon_id?` |
| `notifications` | `user_id`, `kind`, `title_key`, `body_params`, `read_at` |
| `masked_call_sessions` | `ride_id`, `virtual_number`, `valid_until` (24 h after the ride, screen 4.5), `provider_ref` |
| `deletion_requests` | `user_id`, `requested_at`, `scheduled_for` (+30 days), `status` |
| `audit_log` | Append-only (UPDATE/DELETE revoked): `actor_id`, `actor_role`, `action`, `entity`, `entity_id`, `before`, `after`, `ip_hash`, `at` |

---

## 5. State machines

All state machines live in `packages/core/state-machines` as pure transition tables. The API calls `transition(entity, event, actor, ctx)`, which checks the guard, writes the new state with `WHERE version = $v`, inserts the event row and runs the side effects in **one database transaction**. A trigger also rejects any `state` update not listed in `*_allowed_transitions` (a table generated from the same TypeScript definition; a test checks they match). So even a bug in the API cannot skip states.

### 5.1 City ride

```
REQUESTED ──pay_ok / cash──► SEARCHING ──accept──► DRIVER_ASSIGNED ──► DRIVER_ARRIVED ──pin_ok──► IN_PROGRESS ──► COMPLETED
    │                         │   ▲                   │                    │                        │
    │ pay_failed / timeout    │   │ driver_cancel     │                    │                        └─ admin_end ─► COMPLETED (flagged)
    ▼                         │   └───────────────────┴────────────────────┘
 PAYMENT_FAILED               │ search_exhausted ─► NO_DRIVERS
                              │
 passenger_cancel (any state before IN_PROGRESS) ─► CANCELLED_BY_PASSENGER
 admin_cancel (any non-terminal) ─► CANCELLED_BY_ADMIN
```

| Event | From | To | Actor | Guard | Side effects |
|---|---|---|---|---|---|
| `create` | — | `REQUESTED` | passenger | Quote valid (5 min), vehicle type enabled, inside service area, no other active ride | Create `ride_secrets` PIN; prepaid → create payment order |
| `payment_captured` | `REQUESTED` | `SEARCHING` | system (webhook) | Amount = quote total | Start matching (§7) |
| `cash_confirmed` | `REQUESTED` | `SEARCHING` | passenger | `payment_mode=cash` and the passenger has no unpaid cancellation fee | Start matching |
| `payment_failed` | `REQUESTED` | `PAYMENT_FAILED` | system | — | Show the payment failed screen and offer retry or cash |
| `driver_accept` | `SEARCHING` | `DRIVER_ASSIGNED` | driver | Offer still live, Redis lock acquired, conditional DB update succeeds | Withdraw other offers, notify passenger, open chat, create masked call session |
| `search_exhausted` | `SEARCHING` | `NO_DRIVERS` | system | Max radius and time reached | Full refund if prepaid (screen 3.2) |
| `driver_arrived` | `DRIVER_ASSIGNED` | `DRIVER_ARRIVED` | driver | Driver within 150 m of pickup | Start the free waiting timer |
| `start_with_pin` | `DRIVER_ARRIVED` | `IN_PROGRESS` | driver | PIN matches. 5 wrong attempts lock the PIN and alert ops | Start trip-share links and deviation monitoring |
| `complete` | `IN_PROGRESS` | `COMPLETED` | driver | Driver within 500 m of drop, or confirms an early drop with a reason | Compute the final fare (§6.4), post the ledger, issue the invoice, request ratings |
| `driver_cancel` | `DRIVER_ASSIGNED`, `DRIVER_ARRIVED` | `SEARCHING` | driver | Reason required | Penalty if the reason is not valid (§6.5); re-match automatically; passenger is told (missing screen: driver cancel) |
| `passenger_cancel` | `REQUESTED`, `SEARCHING`, `DRIVER_ASSIGNED`, `DRIVER_ARRIVED` | `CANCELLED_BY_PASSENGER` | passenger | Reason required | Fee per §6.5; refund the rest if prepaid |
| `admin_cancel` / `admin_end` | any non-terminal | as shown | admin (`rides.manage`) | Note required | Audit log |

Payment status is a separate machine on `payments` (§10). Ride state never depends on the order in which webhooks arrive. Webhooks move only the payment, and the payment machine raises `payment_captured` once.

### 5.2 Pool ride (Auto Pool, Cab Pool) — M7

A `pool_group` contains up to *N* rides (Auto Pool 2 parties, Cab Pool 3 parties [Q-15]). Each ride follows §5.1 with its own PIN and its own fare. The group has an ordered `stop_sequence`. A new request joins an existing group only if the extra detour is ≤ 8 min **and** ≤ 30 % for every passenger already in the group (admin settings).

### 5.3 Outstation trip

`DRAFT → PUBLISHED → BOARDING → IN_PROGRESS → COMPLETED`, plus `CANCELLED_BY_DRIVER` and `CANCELLED_BY_ADMIN`.
- `publish` checks the price against commercial limits or the cost-share cap (§8.2), the private trips-per-day limit, the feature flag, verified KYC and documents valid on the departure date.
- `driver_cancel` after any booking refunds every booking in full and records a driver penalty [Q-12].

### 5.4 Outstation booking

`REQUESTED → (ACCEPTED | DECLINED | EXPIRED) → CONFIRMED → BOARDED → DROPPED`, plus `CANCELLED_BY_PASSENGER`, `CANCELLED_BY_DRIVER` and `NO_SHOW`.
- Instant book goes straight from `REQUESTED` to `CONFIRMED` once seats are locked and payment is captured.
- Seats are locked (§8.3) at **request time** for a fixed hold (default 30 min, before the departure cut-off). If the driver declines or the hold expires, the seats are released and any payment is refunded in full (screen 5.4).
- `BOARDED` needs the passenger's boarding PIN, which the driver types into the PIN keypad from the stop checklist. The checklist never shows the PIN (fix 1).

---

## 6. Fares

Implemented in `packages/core/fare` as pure functions on integers, with snapshot tests. The API is the only place a fare is calculated. Clients display the `fare_breakdown` the API returns.

### 6.1 City fare

```
distance_km_billable = max(0, distance_km − base_km_included)          [Q-8: default 0]
raw      = base + per_km × distance_km_billable + per_min × duration_min
raw      = max(raw, min_fare)
surge    = clamp(surge_cell_multiplier, state.surge_min, min(state.surge_max, rate_card.surge_cap))
fare     = round_paise(raw × surge)
pool     → fare = round_paise(fare × (1 − pool_discount_pct))
discount = coupon(fare)                                  (platform-funded, never below 0)
taxable  = fare − discount
gst      = round_paise(taxable × gst_rate)               (5 % default; CGST/SGST split or IGST, §10.6)
total    = round_to_rupee(taxable + gst)                 (the rounding difference is its own line)
```
- **Driver share and platform share** are shown in every breakdown, receipt and invoice, as MVAG 2025 expects:
  - `driver_share = fare × (1 − commission_pct)`, computed on the **pre-coupon** fare, so coupons never cut driver earnings [Q-10].
  - `commission_pct` can never push `driver_share` below `min_driver_share_pct` (80 % by default). The settings API rejects such values, and the fare engine checks again.
- `surge_min` of 0.5 allows off-peak prices down to 50 % of base. The surge source is set in [Q-9].

### 6.2 Upfront vs metered

Default **[Q-7]: upfront fixed fare.** The quote (distance and duration from the Maps provider at request time) is the fare. It changes only if:
- (a) the passenger changes the destination: re-quote, then charge the difference or refund it;
- (b) the driver waits past `free_wait_min` after `DRIVER_ARRIVED`: `wait_per_min` is added, shown live to both sides;
- (c) the actual distance is more than 20 % above the quote because of a passenger-requested route: flagged for ops review, never charged automatically.

Screen 2.4's "Fixed Fare" label stays only under this default.

### 6.3 Outstation price

- Commercial: `per_seat_full_route` must fall within `[commercial_min, commercial_max] × route_km ÷ seats` [Q-11].
- Cost-share cap: `cap_per_seat = ceil_to_₹5((route_km × fuel_cost_per_km[vehicle_class] + tolls_estimate) ÷ (seats_offered + 1))`. The `+1` is the driver's own share. The publish form shows "Allowed max: ₹X" (screen 9.1) and rejects anything higher.
- Sub-route price: `full_route_price × segment_distance ÷ route_distance`, rounded to the nearest ₹5, with a minimum of ₹50 [Q-14].

### 6.4 Final fare at completion

Fare is recomputed only under §6.2's rules. The final breakdown is stored on the ride and never recomputed later. Rate-card changes apply only to rides requested after `effective_from`.

### 6.5 Cancellations (fix 2, MVAG 2025)

- **Passenger fee:** `min(cancellation_fee_pct × fare, cancellation_fee_cap)`, from state settings (default 10 %, capped at ₹100). It is charged only if the passenger cancels **after a driver is assigned** and the reason is not valid. Valid reasons are listed in the app and editable by admin; examples are "driver not moving towards pickup for 5 min" and "driver arrived more than 10 min after the promised ETA", and the system checks them where it can. No fixed ₹25 anywhere.
  - Prepaid: the fee is kept from the refund.
  - Cash: the fee is added to the passenger's next ride and shown before they confirm. It is never stored as a wallet balance [Q-16].
- **Driver penalty:** the same formula, applied when a driver cancels without a valid reason after accepting. It is posted to the driver's ledger as owed to the platform. How the passenger is compensated is [Q-12].
- **Split of passenger fees:** the driver gets `min_driver_share_pct`, and the platform keeps the rest [Q-12].

---

## 7. Matching (city rides)

1. **Index.** Redis `GEOADD drv:{city}:{vehicle_type}` with member `driverId`. `drv:state:{driverId}` (hash, TTL 45 s) holds `online`, `busy`, `last_seen`, `kyc_ok_until` and `debt_blocked`.
2. **Eligible driver:** online, not busy, location fresh, `partners.status=approved`, no expired required document, cash debt below the limit (default ₹500, admin setting), vehicle type matches, women-only rules (if any) met.
3. **Rounds.** Default radii are 3 km → 5 km → 8 km [admin]. Each round offers to the nearest *k* eligible drivers (default *k* = 3) at the same time. Each offer expires after `offer_timeout_s` (default 15 s; screen 8.2's countdown uses this value). Each round is scheduled by a QStash delayed message to `POST /jobs/matching/round`. If all radii are used or `max_search_s` (180 s) passes → `NO_DRIVERS`.
4. **Exactly one driver wins:**
   - `SET ride:{id}:winner {driverId} NX PX 30000` in Redis rejects the losers quickly;
   - then `UPDATE rides SET driver_id=$d, state='DRIVER_ASSIGNED', version=version+1 WHERE id=$r AND state='SEARCHING' AND version=$v`. **The database decides.** If zero rows change, the accept fails and the Redis key is cleared.
   - `drv:lock:{driverId}` (NX) stops one driver holding two rides.
   - Tests run 50 drivers accepting at the same time and assert exactly one assignment.
5. **Driver cancels:** the ride goes back to `SEARCHING` and that driver is excluded from re-matching for this ride.
6. **Duplicate jobs:** QStash may deliver a message more than once. Every job handler is idempotent, keyed by `(ride_id, round)`, and verifies the QStash signature.

---

## 8. Outstation

### 8.1 Publish

- Route comes from the Maps provider (origin, stopovers, destination) and is stored as a LineString. Each stop gets `route_fraction` and `cum_distance_m`. A trip has n stops and n−1 segments, each starting with `seats_booked=0`.
- Only `commercial_cab` (yellow) and `private_car` (white, when `private_car_sharing` is on) partners can publish. Bike and auto partners never see the Outstation tab.
- Private-car limits: at most `private_max_trips_per_day` departures per calendar day (IST), price ≤ cost-share cap, and the publish screen and website show no earnings or commission claims (fix 3).

### 8.2 Search (sub-route matching)

The passenger gives origin, destination, date and seat count.

```sql
-- candidate trips: both points within route_buffer_m of the route, pickup before drop
SELECT t.id, ps.seq AS from_seq, ds.seq AS to_seq
FROM trips t
JOIN LATERAL (nearest stop to :origin within buffer) ps ON true
JOIN LATERAL (nearest stop to :dest   within buffer) ds ON true
WHERE t.state = 'PUBLISHED'
  AND t.departure_at::date = :date
  AND ST_DWithin(t.route, :origin, :buffer) AND ST_DWithin(t.route, :dest, :buffer)
  AND ST_LineLocatePoint(t.route::geometry, :origin) < ST_LineLocatePoint(t.route::geometry, :dest)
  AND ps.seq < ds.seq
  AND (SELECT min(seats_total - seats_booked) FROM trip_segments
       WHERE trip_id = t.id AND seq >= ps.seq AND seq < ds.seq) >= :seats
```

Passengers board and get off at the driver's declared stops (origin, stopovers, destination), choosing the nearest stop inside the buffer. This keeps segments well-defined and the driver's plan predictable [Q-14]. A GiST index on `trips.route` and on `trip_stops.location` keeps the query fast.

Results filter (fix 4): the default chip is **"All"**, meaning every trip this passenger can book. **"Women-Only"** shows only `women_only=true` trips. Women-only trips are shown to and bookable by eligible passengers only [Q-13].

### 8.3 Seat booking with segment locking

`book_seats(trip_id, from_seq, to_seq, seats, passenger_id, idem_key)` is a `SECURITY DEFINER` plpgsql function the API calls inside one transaction:
1. `SELECT … FROM trip_segments WHERE trip_id=$1 AND seq >= from AND seq < to ORDER BY seq FOR UPDATE`. Locks are taken in ascending `seq` order, so two bookings cannot deadlock.
2. If any segment has `seats_total − seats_booked < seats`, raise `SEATS_UNAVAILABLE`, which rolls everything back.
3. `UPDATE trip_segments SET seats_booked = seats_booked + seats WHERE …`. The `CHECK` constraint is a second guard.
4. Insert the booking (unique `idem_key`, so retries return the same booking).
5. Releases (decline, expiry, cancellation) run the reverse in the same lock order.

Tests: pgTAP plus a Node test that fires 100 parallel bookings at overlapping sub-routes and checks no segment is ever oversold, that totals equal accepted bookings, and that a booking on A→B never blocks C→D when the ranges do not overlap.

---

## 9. Safety

| Feature | Behaviour |
|---|---|
| **SOS** (passenger 3.4, partner 8.5) | Press and hold for 2 s, or tap and confirm. This creates `sos_events`, switches location sampling to 2 s, alerts `admin:sos` and sends a push to admins on duty, and texts or pushes trusted contacts a share link. The screen then shows a large **"Call 112"** button (`tel:112`); tapping it logs `call_112_tapped` (fix 5). There is no police integration, and no screen claims one. |
| **Admin SOS console** (12.2) | Live map, timeline from `sos_actions`, buttons "Call passenger" (masked call), "**Call 112**" (logs `admin_called_112` with operator and time), "Mark resolved / false alarm" (note required). "Telangana 112 Bridge Ready" and "Dispatch Police 112" are removed. |
| **Trip-share links** (10.3) | A 32-byte random token, stored only as a hash. It expires at ride end + 30 min, and after 12 h at most. The owner can revoke it. The public page shows the driver's first name, vehicle, plate, live location and ETA, with **no phone numbers**. Rate-limited, `noindex`. |
| **Trusted contacts** (6.2) | Up to 5. `auto_share` sends the link at every ride start (or only for night rides, 21:00–06:00, per user setting). `sos_only` is used only on SOS. |
| **Women-only** | Passenger toggle for outstation (fix 4). Eligibility is in [Q-13]. |
| **Masked numbers** | All calls go through the `TelephonyProvider` (mock until a provider is chosen [Q-20]). Numbers are valid from assignment until 24 h after the ride. Real numbers never appear in any client payload. |
| **Route deviation / long stop** (6.2, 12.2) | A job every 30 s per active ride raises an alert if the vehicle is more than 500 m off the planned route for 2+ min, or stopped 8+ min away from pickup or drop (admin-tunable). The passenger gets an "Are you OK?" prompt; no answer in 60 s escalates to ops. |
| **PIN** | 4 digits (fix 9), random per ride, passenger-only. The keypad (8.4) has four **square** boxes in a full-width row (fix 8). After 5 failed attempts the PIN locks and ops is alerted. |

---

## 10. Payments

### 10.1 Methods and rules

- UPI and cards through the `PaymentProvider` (mock and Razorpay test mode). Cash is paid to the driver.
- **No stored-value wallet.** Refunds go back to the original method. Referral and goodwill rewards are coupons.
- A ride or booking is either `prepaid` or `cash`, chosen before confirmation, and never both (fix 7). Screen 8.2 shows "UPI Paid" or "Cash"; screen 8.5 shows "Cash to collect" only for cash rides.
- Saved cards are not shown as stored by ChaloRide (2.4's "HDFC Credit Card •••• 4829"). If Razorpay's tokenised saved cards are used, Razorpay Checkout handles them.

### 10.2 Flow (prepaid city ride)

1. `POST /rides` → ride `REQUESTED`, payment order created (`amount = total`, `notes.ride_id`, receipt = ride code).
2. The client opens Checkout (react-native-razorpay in dev builds; Standard Checkout on web).
3. The client posts the handler result to `/payments/verify`, which checks `razorpay_signature = HMAC_SHA256(order_id|payment_id, key_secret)`. This only gives fast UI feedback.
4. **The webhook is the source of truth.** `payment.captured` → the raw-body `X-Razorpay-Signature` HMAC is verified → the event is inserted into `webhook_events` (unique `event_id`; duplicates return 200 and do nothing) → the payment machine moves → `payment_captured` fires on the ride.
5. A reconciliation job every 10 min fetches orders stuck in `created`/`authorized` for more than 15 min from the provider.

### 10.3 Ledger (double entry)

Accounts: `cash_in_transit:razorpay`, `driver_payable:{id}`, `driver_receivable:{id}` (cash-ride commission owed), `platform_commission_revenue`, `gst_output_payable`, `coupon_expense`, `tips_payable:{id}`, `refunds_clearing`, `cancellation_fee_revenue`, `welfare_fee_payable`, `tds_payable` [Q-5].

Example: prepaid ride, fare ₹163.00, coupon ₹25, GST 5 %, commission 20 %.

| Account | Debit | Credit |
|---|---|---|
| cash_in_transit:razorpay | 14 500 | |
| coupon_expense | 2 500 | |
| driver_payable:{d} (80 % of 16 300) | | 13 040 |
| platform_commission_revenue (20 % of 16 300) | | 3 260 |
| gst_output_payable (5 % of 13 800, rounded) | | 690 |
| rounding | | 10 |

Who owes GST on what (passenger transport under section 9(5), commission GST, TDS under section 194-O) must be confirmed by your CA [Q-5]. The engine supports any of the standard treatments through journal templates, but I will not pick one on my own.

**Cash ride:** the driver collects the total. `driver_receivable:{d}` is debited with the platform commission plus GST, and the matching revenue and GST accounts are credited. The debt is netted from the next prepaid transfers. Above the debt limit the driver cannot go online until they pay through a payment link (`payable_type=cash_debt`).

### 10.4 Payouts (Razorpay Route)

- Each approved partner gets a Route linked account (bank account or, if Razorpay enables it, a UPI ID).
- On `COMPLETED` for a prepaid ride, a transfer of `driver_payable − outstanding receivable` is created with `on_hold=true` until the dispute window ends (default 24 h). A job then releases it.
- Screen 9.5 "Withdraw instantly via UPI" appears **only** if Razorpay has enabled VPA settlement on the account. Otherwise the screen shows the settlement schedule. "Withdrawable balance" becomes **"Payable balance"** in admin 11.4 ("Wallet Balance" is removed).
- Tips go to the driver in full, with no commission, as a separate payment and transfer.

### 10.5 Refunds

`refunds` with a unique `idempotency_key`. Prepaid cancellations, no-driver results, declined or expired outstation requests and goodwill (support) all go through one `refund()` service that posts reversing ledger journals. Refund timing text comes from settings, so no "2–4 hours" or "within 4 hours" promises are hard-coded (screens 6.4, 10.5).

### 10.6 GST invoices

- One tax invoice per completed ride or booking, issued in the legal entity's name from config. Invoice numbers follow `CR/{FY}/{seq}` per GSTIN, with no gaps.
- Intra-state: CGST + SGST. Inter-state outstation (e.g. Hyderabad → Vijayawada): IGST, place of supply per the CA [Q-5].
- PDF is generated server-side and emailed (Resend) when the user has an email address.
- Admin 12.3 exports GSTR-1-ready CSV.

---

## 11. Partner KYC

**Provider interface `KycProvider`:**
- `startDigiLocker(partnerId) → redirectUrl`
- `fetchDigiLockerDocs(sessionId)`
- `verifyDL(number, dob)`
- `verifyRC(regNo)`
- `verifyPAN(pan, name)`
- `fetchAadhaarIdentity(sessionId) → {name, dob, gender, last4, refId}`

Adapters: `mock` (deterministic, supports pass, fail and expired cases) and the real vendor [Q-3].

**Required documents by partner type** (default; to be confirmed for Telangana [Q-4]):

| Doc | bike | auto | commercial_cab | private_car |
|---|---|---|---|---|
| Identity (Aadhaar via DigiLocker, last 4 digits only) | ✓ | ✓ | ✓ | ✓ |
| Driving licence (class matches the vehicle) | ✓ | ✓ | ✓ (with badge if required) | ✓ |
| PAN | ✓ | ✓ | ✓ | ✓ |
| Vehicle RC | ✓ | ✓ | ✓ | ✓ |
| Motor insurance | ✓ | ✓ | ✓ | ✓ |
| Contract carriage / taxi permit | per state rule | ✓ | ✓ | — |
| Fitness certificate | — | ✓ | ✓ | — |
| PUC | ✓ | ✓ | ✓ | ✓ |
| Police verification certificate | ✓ | ✓ | ✓ | ✓ [Q-4] |
| Vehicle photos (front + plate, back, interior, side) | ✓ | ✓ | ✓ | ✓ |

Rules:
- **Full Aadhaar numbers are never stored.** Aadhaar images or PDFs are not accepted as uploads. Identity comes only through DigiLocker or vendor e-KYC, which returns name, date of birth, gender, last 4 digits and a reference ID. The upload screen blocks any document type called Aadhaar.
- PAN, DL and RC numbers are stored masked plus an HMAC hash (to catch the same document used on two accounts).
- **Encryption:** files are encrypted in the API with AES-256-GCM using a per-file data key, wrapped by `KYC_MASTER_KEY` (envelope encryption), then stored in a **private** Supabase Storage bucket. Clients get no storage policies on the bucket. Admins view through `GET /admin/kyc/:doc/view`, which checks `kyc.review`, decrypts, streams the file with `Cache-Control: no-store` and writes an audit entry.
- **Expiry:** a daily job (QStash schedule) marks documents past `valid_until` as `expired`, sets the partner to `action_required` and removes them from Redis if they are online. Going online re-checks expiry. Reminders are sent 30, 7 and 1 day before expiry (screen 7.5).
- **Review** (11.3): approve or reject per document with a reason from a list. Partner approval needs every required document `verified`. Every decision is audit-logged.

---

## 12. Notifications, chat, email, support

- **Push:** Expo Push for both apps; the server sends through the `PushProvider`. Notification center screens: 6.3 for passengers, plus the new partner notifications screen.
- **SMS:** `SmsProvider` (mock) for trusted-contact share links and SOS. OTP SMS is handled by Clerk.
- **Email:** Resend for invoices, receipts, admin invites, deletion confirmations and KYC outcomes. Templates are in `packages/shared/emails` (React Email), in three languages.
- **Chat** (new screen): per ride or booking, Realtime plus the `chat_messages` table, quick replies, read receipts, closes 24 h after the trip. Phone numbers and links are masked in message text.
- **Support:** tickets from 4.5, 6.4 and the partner support screen (new); admin 12.4 queue with assignment, internal notes and goodwill coupon (a coupon, not money, [Q-16]).

---

## 13. Languages

- English, Telugu and Hindi, chosen at splash (1.1) and changeable in profile.
- All UI strings are keys in `packages/shared/i18n/{en,te,hi}.json`; a CI check fails on missing keys or hard-coded user-facing strings in JSX. Formatting uses `Intl` with `en-IN` / `te-IN` / `hi-IN` (₹, lakh grouping).
- Inter has no Telugu or Devanagari glyphs, so **Noto Sans Telugu** and **Noto Sans Devanagari** are bundled as fallbacks in the apps and the website.
- I will produce first-draft Telugu and Hindi strings. A native speaker must review them before launch [Q-21].

---

## 14. Privacy, compliance and data rights

- **Consent:** notices for location, notifications, KYC processing and marketing, each versioned and stored in `consents`, and each can be withdrawn in settings. No screen says "DPDP compliant" (fix 6). The policy pages say what we do.
- **Account deletion** (10.5, in-app and on the web): immediate block and sign-out on all devices (Clerk revoke). Personal data is anonymised after 30 days unless there is an open ride, dispute or debt. Invoices, ledger and tax records are kept for the legal period with personal fields minimised [Q-22]. Both app stores require in-app deletion.
- **Policy pages** (10.5): Privacy, Terms, Cancellation & Refunds, Account Deletion and Grievance hold clearly marked placeholder text (a "Draft — pending legal review" banner) until your lawyer supplies the text (fix 13). The deletion request form works.
- **Telangana platform worker law:** the Telangana Platform Based Gig Workers Act 2026 and its Rules are in force. They require a welfare fund fee of up to 2 % on worker payouts and worker registration. The system records each partner's registration ID and computes `welfare_fee_lines` on every payout. The fee is **paid by the platform, never deducted from the driver**. Admin gets a monthly CSV report [Q-6]. The exact rate and filing format will be confirmed with your CA or lawyer.
- **Analytics and errors:** PostHog and Sentry receive **no personal data or coordinates**. The analytics `distinct_id` is a random per-user ID that is not the database ID. Event properties are allow-listed in code, and anything not on the list is dropped. Sentry's `beforeSend` scrubs phone numbers, emails, names, lat/lng, tokens and request bodies. Session replay is off.

---

## 15. Interfaces and mocks

| Port | Real adapter | Mock (dev/CI) | Chosen by |
|---|---|---|---|
| `AuthProvider` | Clerk | Clerk dev instance (test phone numbers) | `AUTH_PROVIDER` |
| `MapsProvider` (geocode, autocomplete, routes, ETA matrix) | Google Maps Platform | Fixture router (straight-line × 1.3, fixed speeds) for tests only | `MAPS_PROVIDER` |
| `PaymentProvider` (orders, verify, webhooks, refunds, Route) | Razorpay (test mode) | In-memory provider with a webhook simulator | `PAYMENT_PROVIDER` |
| `KycProvider` | Vendor or DigiLocker [Q-3] | Deterministic mock | `KYC_PROVIDER` |
| `TelephonyProvider` (masked calls) | Vendor [Q-20] | Mock that logs a call session | `TELEPHONY_PROVIDER` |
| `SmsProvider` | Vendor (DLT-registered) [Q-2] | Mock outbox visible in admin (dev only) | `SMS_PROVIDER` |
| `PushProvider` | Expo Push | Mock outbox | `PUSH_PROVIDER` |
| `EmailProvider` | Resend | Mock outbox | `EMAIL_PROVIDER` |
| `AnalyticsProvider` | PostHog (allow-listed) | No-op | `ANALYTICS_PROVIDER` |
| `ErrorReporter` | Sentry (scrubbed) | Console | `ERROR_PROVIDER` |
| `Clock`, `Random` | System | Fixed (tests) | — |

`docs/MOCKS.md` lists every mock that is active in each environment and is updated every milestone. Production refuses to boot if any `*_PROVIDER` is `mock`, except providers you have explicitly allowed.

---

## 16. Security

- RLS on every table; policies are tested per role (passenger, other passenger, driver, other driver, each admin permission, anonymous).
- Rate limits (Upstash Ratelimit): OTP start 5 per hour per phone and 20 per hour per IP; PIN attempts 5 per ride; share-link views 60 per minute per IP; booking 10 per minute per user; admin login handled by Clerk.
- All inputs validated with zod at the API boundary. All SQL is parameterised or in plpgsql functions.
- Webhooks are signature-checked (Razorpay HMAC, Clerk/Svix, QStash). Raw bodies are kept for verification.
- Secrets live only in Vercel, EAS and GitHub environment secrets. `.env.example` lists names only. CI runs `gitleaks`.
- Admin: 2FA required, invite only, role-based permissions, every write audit-logged, session idle timeout 30 min.
- Mobile: certificate validation default, no secrets in the app bundle (only publishable keys), `expo-secure-store` for tokens.
- M8 covers a security review (OWASP ASVS L2 checklist), dependency audit and RLS fuzz tests.

---

## 17. Design implementation

- Tokens from `vahango_design_system.md` → `packages/ui-tokens`: colours, Inter type scale, 8 px spacing grid, 12 px radius, motion durations. These feed a Tailwind preset shared by NativeWind (apps) and Tailwind (web, admin).
- Components are rebuilt as React Native and React components. Exported HTML is never pasted into the apps.
- Material Symbols icons: `@expo/vector-icons` `MaterialIcons` on mobile, and a self-hosted Material Symbols subset on web.
- The design system refers to `components/*.html` sticker sheets that **are not in the zip**. I will build components from the screens unless you send them [Q-23].
- Image links that point to temporary Stitch-hosted URLs (27 of them) are replaced:
  - Maps → real map components: `react-native-maps` with the Google provider on mobile, Google Maps JS on web/admin.
  - People → user-uploaded profile photos with initials as a fallback.
  - Vehicles → partner-uploaded photos.
  - The website hero → a local asset I will make or you supply (fix 12).
- Accessibility: touch targets ≥ 48 px, contrast checked on token pairs, screen-reader labels, text scales to 200 % without clipping.

### 17.1 Screen map (60 design screens)

M = milestone in which the screen ships. "Changes" lists fixes and corrections, in addition to the rename and sample-data removal that apply to every screen.

| # | Screen | App | M | Changes from design |
|---|---|---|---|---|
| 1.1 | Splash & language | user | M1 | Remove "TS Mobility" tagline; language list from config |
| 1.2 | Phone login | user | M1 | "6-digit OTP" (fix 9); Google button hidden pending [Q-19] |
| 1.3 | OTP entry | user | M1 | 6 boxes (fix 9) |
| 1.4 | Profile setup | user | M1 | Emergency contact saved as the first trusted contact |
| 1.5 | Location & notification permissions | user | M1 | — |
| 2.1 | Passenger home | user | M3 | Real map; Outstation tab only where outstation is live |
| 2.2 | Pickup & drop search | user | M3 | Real map pin; "For Me" switch hidden pending [Q-18] |
| 2.3 | Vehicle selection | user | M3 | Only types enabled for the city; Bike only if enabled (fix 10); pool types from M7 |
| 2.4 | Fare & payment | user | M3 (cash) / M4 (prepaid) | One method only (fix 7); no stored-card claim; driver/platform split line |
| 2.5 | Schedule ride | user | M7 | Policy text from settings [Q-17] |
| 3.1 | Searching driver | user | M3 | — |
| 3.2 | No drivers found | user | M3 | Suggestions only for enabled types with drivers nearby |
| 3.3 | Driver assigned | user | M3 | Masked call (M6), chat (M6); PIN shown to passenger only |
| 3.4 | Live trip + SOS | user | M3 (trip) / M6 (SOS, share) | SOS and Share buttons hidden until M6, not dead |
| 3.5 | Cancel ride | user | M3 | Fee = 10 % up to ₹100 from settings (fix 2); valid reasons listed |
| 4.1 | Payment & GST receipt | user | M4 | Legal entity from config; driver/platform split; CGST/SGST or IGST |
| 4.2 | Rate driver | user | M3 (rating) / M4 (tip) | — |
| 4.3 | Ride history | user | M3 (city) / M5 (outstation tab) | — |
| 4.4 | Past trip detail | user | M3 | Invoice link from M4 |
| 4.5 | Lost item & support | user | M6 | Masked call window from settings |
| 5.1 | Outstation search | user | M5 | Corridors computed from live trips, not fixed text |
| 5.2 | Outstation results | user | M5 | Default chip "All"; "Women-Only" shows only women-only trips (fix 4) |
| 5.3 | Outstation trip detail | user | M5 | "ID & DL verified" badge; real stops |
| 5.4 | Booking request status | user | M5 | "Payment refunded in full if declined" (no "hold" wording, no timing promise) |
| 5.5 | Upcoming outstation trip | user | M5 | Boarding PIN shown to passenger only |
| 6.1 | Profile & settings | user | M1 (basic) / M6 | Edit → new edit profile screen |
| 6.2 | Safety centre & trusted contacts | user | M6 | "Call 112" + logged; no "direct line to police" or "24/7 desk" claims (fix 5) |
| 6.3 | Notifications | user | M6 | — |
| 6.4 | Help & FAQs | user | M6 | FAQ content from CMS/settings; no refund-time promises |
| 6.5 | Offers & referrals | user | M7 | Referral reward is a coupon (no wallet); amounts from admin |
| 7.1 | Partner login & OTP | partner | M1 | 6-digit OTP (fix 9); "0% Fee Trial" removed (fix 6) |
| 7.2 | Partner type | partner | M2 | Bike only where enabled (fix 10); Private car only if the flag is on |
| 7.3 | KYC & DigiLocker | partner | M2 | No "10 seconds" claim; PAN shown masked |
| 7.4 | Vehicle details & photos | partner | M2 | Camera capture with quality check |
| 7.5 | Verification status | partner | M2 | — |
| 8.1 | Partner home & heat map | partner | M3 | Real heat map from surge cells; bottom nav gains **Profile** tab (fix 11); Outstation tab only for car partners |
| 8.2 | Incoming request | partner | M3 | Countdown from settings; "UPI Paid" or "Cash", never both (fix 7) |
| 8.3 | Navigate to pickup | partner | M3 | Turn-by-turn opens Google Maps or the in-app route [Q-26] |
| 8.4 | Start PIN keypad | partner | M3 | Four **square** boxes, full-width row (fix 8) |
| 8.5 | Trip in progress | partner | M3 (M6 SOS) | "Cash to collect" only for cash rides (fix 7) |
| 9.1 | Publish outstation trip | partner | M5 | "Allowed max" from cost-share or commercial limits |
| 9.2 | My trips & seat requests | partner | M5 | — |
| 9.3 | Passenger stop checklist | partner | M5 | **"Enter PIN"** action; never show passenger PIN (fix 1) |
| 9.4 | Earnings & commission | partner | M4 | Rates from settings; TDS line only if the CA confirms [Q-5]; private car shows "Cost recovered", not earnings (fix 3) |
| 9.5 | Bank & UPI payouts | partner | M4 | "Instant" only if Razorpay VPA settlement is enabled |
| 10.1 | Web landing + booking widget | web | M7 | Real map/estimate; footer from config; local hero image |
| 10.2 | Web ride results & checkout | web | M7 | Login with OTP before payment |
| 10.3 | Public live trip tracking | web | M6 | "Call 112" and support contact from config; no "24/7 Safety Desk" claim |
| 10.4 | Drive with us | web | M7 | Remove ₹45,000/month, ₹5L insurance, "under 15 mins" claims (fix 6); private car owners: cost sharing only, no earnings or commission claims (fix 3) |
| 10.5 | Privacy, terms, refunds, deletion | web | M7 (deletion form M1 API) | Placeholder policy text (fix 13); no "DPDP compliant" (fix 6); no ₹25 fee text |
| 11.1 | Admin login & 2FA | admin | M1 | — |
| 11.2 | Admin overview KPIs | admin | M7 | Live data only; empty states |
| 11.3 | KYC review split view | admin | M2 | Decrypted view, audit-logged |
| 11.4 | Users & partners | admin | M2 | "Payable balance" instead of "Wallet balance" |
| 11.5 | Rides & outstation trips | admin | M3 / M5 | — |
| 12.1 | Pricing by city & vehicle | admin | M3 | Adds Auto Pool row and `base km included`; validated against state limits |
| 12.2 | SOS alert console | admin | M6 | "Call 112" + log; remove "112 Bridge" and "Dispatch Police" (fix 5) |
| 12.3 | Payments, refunds & GST | admin | M4 | — |
| 12.4 | Support tickets & disputes | admin | M6 | Goodwill = coupon |
| 12.5 | Coupons, roles & audit log | admin | M4 (coupons) / M7 (roles, audit viewer); audit log written from M1 | Plus coupon and role editors |

### 17.2 New screens (same style)

| Screen | App | M |
|---|---|---|
| Edit profile; trusted contact add/edit | user | M6 |
| Chat (passenger ↔ driver), both apps | user, partner | M6 |
| Payment failed (retry / switch to cash) | user | M4 |
| Driver cancelled (re-searching / choose again) | user | M3 |
| Auto Pool and Cab Pool views (selection, shared-trip status, co-rider stops) | user, partner | M7 |
| Partner profile & settings (documents, vehicle, language, logout, delete account) | partner | M2 |
| Partner trip summary & rate passenger | partner | M3 |
| Partner notifications; partner support & tickets | partner | M6 |
| Admin coupon editor | admin | M4 |
| Admin role and permission editor | admin | M7 |
| Admin settings (state limits, flags, timers) | admin | M3 (extended each milestone) |
| Empty, loading (skeleton), offline banner and error states | all | M1 components, used everywhere |
| Force update / maintenance screen | user, partner | M1 |

---

## 18. Non-functional targets

| Item | Target |
|---|---|
| API p95 latency (Mumbai) | < 300 ms for reads, < 600 ms for booking/accept |
| Offer delivery | p95 < 2 s from round start to driver device |
| Location freshness | Passenger sees driver ≤ 6 s behind |
| Availability goal | 99.5 % monthly (pilot) |
| Load test (M8) | Figures from [Q-27]; default 500 online drivers, 150 concurrent rides, 20 bookings/s burst |
| Battery (partner app) | Background location with distance filter 10 m and 4–10 s interval, measured in M3 |
| Offline | Apps show an offline banner, queue chat messages, and refuse state-changing actions offline, with a clear message |
