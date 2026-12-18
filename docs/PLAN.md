# ChaloRide — Delivery Plan

Status: **Closed-beta build delivered (13 Dec 2026)** — see `docs/BETA.md` for the free-stack changes and `docs/COPILOT_TASKS.md` for what is left.

## 1. Status

| Milestone | Branch | Status | PR | Notes |
|---|---|---|---|---|
| M0 Spec & plan | — | ✅ Done | — | SPEC, PLAN, CLAUDE.md, ACCOUNTS, OPEN_QUESTIONS |
| M1 Foundation | — | ✅ Beta version | — | Own OTP + JWT instead of Clerk (BETA.md); CI workflow; RLS everywhere |
| M2 Partner KYC | — | ✅ Beta version | — | Manual review + encrypted storage; vendor/DigiLocker later (T-307) |
| M3 City ride | — | ✅ Beta version | — | PostGIS matching + polling instead of Redis/Realtime |
| M4 Payments | — | ◐ Partial | — | Ledger for offer subsidies, manual payouts; Razorpay later (T-302) |
| M5 Outstation | — | ✅ Done | — | Segment locking tested with 30 parallel bookings |
| M6 Safety & comms | — | ◐ Mostly | — | SOS, share links, chat, support, push; T-201 background-location implementation awaits device validation; deviation alerts T-205; masked calls T-308 |
| M7 Web, admin, pooling | — | ◐ Mostly | — | Admin + website done; web booking T-206, pooling T-208, scheduled T-207 |
| M8 Hardening & release | — | ⏳ Later | — | Sentry/PostHog T-210/211, store release, paid tiers |

Test results at delivery: `packages/core` 32/32, `apps/api` 23/23 (real Postgres + PostGIS), typecheck 8/8 packages, both Expo apps bundle for Android, admin and web `next build` succeed.

Email login codes (T-216, branch `t-216-email-otp`, 16 Dec 2026): the intended pilot login sends the code by email; the mobile number stays required but unverified. Real-user production requires `EMAIL_PROVIDER=gmail` and refuses the on-screen phone code. The full suite passed against a separate local PostgreSQL/PostGIS instance: 35 API tests and 32 core tests. An isolated API test sent an OTP through Gmail, verified login using the code captured in memory, and rejected reuse; the owner confirmed the OTP arrived. Device acceptance remains unverified.

AWS pilot preparation (T-217): an API Gateway HTTP API v2 Lambda handler can be built locally with `pnpm --filter @chaloride/api build:aws`. It requires production configuration and uses the gateway's source IP rather than client-supplied forwarding headers. Non-synthetic API rate limits now use shared PostgreSQL counters; synthetic-only mode retains its per-instance limits so its separate database need not be migrated. The API suite passed 42 tests on a disposable PostgreSQL/PostGIS instance, including concurrent counters and multi-instance enforcement. This is not a deployment: infrastructure, an isolated real-user database and storage, scheduled jobs, SMTP connectivity, provider data-processing review and device acceptance remain outstanding.

Vercel API build (T-218): the generated function runtime targets Node.js 22 instead of the discontinued Node.js 20. A Vercel deployment remains unverified.

Website API configuration (T-219): Vercel builds require an HTTPS `NEXT_PUBLIC_API_URL` rather than silently publishing a localhost API address. The owner confirmed an invite request reached the separate pilot Supabase database through the deployed website and API.

Partner document layout (T-220): the synthetic upload restriction is shown once above the document list rather than squeezing each label. The owner confirmed the English layout on a phone; Telugu and Hindi layout verification remain pending.

Real-data mobile setup (T-221): mobile preview profiles target the deployed pilot API and email login. The owner requested open registration, but the live API still reports invite-only; authenticated configuration and end-to-end verification remain outstanding. Email login does not verify phone ownership.

Current deployment task T-101 targets Cloudflare Workers Free + Hyperdrive for synthetic-data testing only. Cloudflare execution is global and has a 10 ms free CPU limit, so this is not the real-user beta host; see [README §2](../README.md) and [BETA.md](./BETA.md).
The synthetic mobile login is restricted to `0000000000`, stored in the database as `synthetic:test-user` (migration `0003_synthetic_test_identity.sql`). T-101 remains open until the separate database and Workers are provisioned and deployment is verified.
The separate Mumbai Supabase synthetic database is provisioned and migrations 0001-0003 have been applied. Local admin authentication, overview, application-table RLS, and synthetic OTP authentication have been smoke-tested. Synthetic mobile builds disable device GPS/push registration and KYC uploads; coordinate-bearing API routes accept only fixture locations. Public deployment remains pending: free-text inputs can still contain personal data, and Worker runtime and device acceptance need verification.
The full test suite passed against a separately created disposable database: 29 API tests, including the ride lifecycle and 30-driver matching race, and 32 core tests. These exercise the API in test mode with fictional fixtures and mocked providers, not the mobile apps or synthetic-only onboarding; separate synthetic passenger/driver identities and device acceptance remain outstanding. API tests now create a uniquely named database and remove only that database afterward.
Real-user testing remains blocked pending verification of email delivery and the pilot's hosting, privacy, safety and device acceptance. Public Photon and OSRM requests include search text or coordinates, so map-provider data residency and privacy must also be resolved before real-user testing.
For the requested zero-budget real-ride pilot, no suitable automatic phone-verification and India-resident hosting combination has been verified. [Firebase phone SMS requires pay-as-you-go billing](https://firebase.google.com/docs/auth/limits), although [Identity Platform pricing lists the first ten messages per day as unbilled](https://cloud.google.com/identity-platform/pricing). Provider eligibility, hard cost limits, data processing and ride-safety requirements remain open.

## 2. How every milestone is run

1. Branch `m{n}-{slug}` from `main`.
2. Build the milestone so it runs **end to end** on the approved preview host plus Expo dev builds, against a separate staging project. Cloudflare preview deployments are synthetic-data-only; real-user tests require an India-resident host.
3. Write and run the tests. Required for every milestone: unit (Vitest), database (pgTAP: RLS, functions, constraints), API integration (Vitest against local Supabase), and for M3+ one E2E script per main flow (Maestro on mobile, Playwright on web/admin).
4. Update `docs/MOCKS.md` (which external services are mocked), `.env.example`, this file's status table, and the screen map if anything moved.
5. Open a PR containing: summary, **how to test** (numbered steps on a phone and in the browser), test output, screenshots of new screens next to the design, mocks in use, and any cost or limit warnings.
6. **Stop** and wait for your review. Nothing is merged without you.

Definition of done for any feature: matches the design plus fixes; English, Telugu and Hindi strings present; empty, loading, offline and error states handled; RLS policies and tests written; no TODOs; no sample data from the designs; Sentry and PostHog receive no personal data or coordinates.

Where tests run: CI (GitHub Actions) runs the full Supabase stack with `supabase start`, so all database and RLS tests run there on every push. My cloud workspace has no Docker daemon, so there I run unit tests and Postgres-level tests against a plain Postgres 16; CI is the authority.

## 3. Milestones

### M1 — Repo, CI, database, login, admin login, first deploy

**Build**
- Turborepo + pnpm workspace with all apps and packages in SPEC §3.2. TypeScript strict, ESLint, Prettier, Vitest; shared `tsconfig`.
- `packages/ui-tokens` (from the design system), base components: Button, Card, Input, OTP boxes (6), PIN boxes (4, square, full width), AppBar, BottomNav, ListItem, Badge, Sheet, Skeleton, EmptyState, ErrorState, OfflineBanner.
- `packages/shared`: brand config, env loader (zod), i18n setup with en/te/hi catalogs, API client, ports (interfaces) with mocks.
- Supabase: project setup, PostGIS, base migrations (`users`, `user_roles`, `consents`, `audit_log` append-only, `states`, `cities`, `state_settings`, `city_vehicle_types`, `feature_flags`, `app_settings`, `admin_*`, `push_tokens`, `deletion_requests`), RLS on all of them, generated types.
- Clerk as Supabase third-party auth provider; Clerk webhook → `users` (signed, idempotent).
- Passenger app: 1.1 language, 1.2 phone, 1.3 OTP (6 digits), 1.4 profile, 1.5 permissions, basic 6.1 profile with logout and delete account. Partner app: 7.1 login. Force-update screen.
- Admin: 11.1 login with 2FA, invite flow, `pnpm admin:bootstrap` CLI to create the first super admin, empty shell with navigation and audit log writing.
- API: Hono app, auth middleware (Clerk JWT → `app_uid`, roles, admin perms), rate limiting, error format, `/health`, account deletion request endpoint.
- CI: lint, typecheck, unit, pgTAP, build, `gitleaks`, sample-data check, i18n key check, "every table has RLS" check. Cloudflare Worker configs provide a synthetic-only preview for `web`, `admin`, and `api`; choose an India-resident host before real-user beta. EAS project with development build profiles.
- Sentry and PostHog wired with scrubbing and allow-lists, plus tests that prove scrubbing.

**How you'll test:** install the dev builds → sign in with a Clerk test phone number → set up a profile in Telugu → sign out and in again → request account deletion. Sign in to the admin panel with 2FA → see your own login in the audit log.

**Mocks:** SMS (Clerk dev instance sends test codes), push, email outbox.

### M2 — Partner KYC and admin approval

**Build:** 7.2 partner type (Bike only where enabled; Private car only if the flag is on) · 7.3 KYC with DigiLocker-style flow on the mock `KycProvider` · 7.4 vehicle details and photos · 7.5 verification status · partner profile & settings (new) · encrypted document storage · 11.3 KYC review · 11.4 users & partners (block/unblock, payable balance placeholder hidden until M4) · daily document-expiry job (QStash) · reminders · go-online eligibility endpoint (the button itself arrives in M3) · migrations for `partners`, `vehicles`, `kyc_documents`.

**Tests:** RLS (a partner sees only their own documents; reviewers see the queue; other admins can't), encryption round-trip, Aadhaar-upload guard, masked numbers and duplicate detection by hash, expiry → `action_required`, audit entries for every decision.

**How you'll test:** register as an auto partner with the mock (enter `FAIL-RC` to see a rejection) → approve and reject in the admin panel → watch status change on the phone → set insurance expiry to yesterday and run the expiry job → partner is blocked from going online.

**Mocks:** KYC provider, SMS, push.

### M3 — One city ride end to end

**Before starting:** redo the capacity check (§4) with your expected numbers and report.

**Build:** rate cards and state settings (12.1 + admin settings screen) · fare engine · Maps provider (Google: autocomplete, geocode, routes) · 2.1–2.4 (cash) · 3.1–3.5 · driver-cancelled screen · 4.2 rating · 4.3 / 4.4 history · 8.1 online/offline + heat map from manual surge cells · 8.2 offer · 8.3 navigate · 8.4 PIN keypad · 8.5 trip · partner trip summary & rate passenger · Redis GEO index, rounds via QStash, accept race guard · ride state machine + DB transition guard · Realtime ride and location channels · route samples · 11.5 rides list.

**Tests:** fare engine (table-driven: surge clamps, minimum fare, rounding, commission vs 80 % floor, cancellation 10 % / ₹100 cap), state machine (every allowed transition succeeds; every other one fails in TypeScript **and** in the DB trigger), 50-driver concurrent accept → exactly one assignment, PIN lockout after 5 attempts, RLS (driver cannot read `ride_secrets`), QStash duplicate delivery is harmless.

**How you'll test:** two phones (or one phone + the partner simulator script `pnpm sim:drivers --count 5`) → book an auto with cash → accept on the partner phone → follow live location → enter the 4-digit PIN → complete → rate each other → see the ride in admin. Then cancel after assignment and check the fee (10 %, max ₹100).

**Mocks:** payments not needed yet (cash only), push, SMS.

### M4 — Payments (test mode), ledger, payouts, cancellations, refunds

**Build:** `PaymentProvider` (mock + Razorpay test) · prepaid rides on 2.4 · payment failed screen · webhook endpoint + reconciliation job · ledger (accounts, journals, balance trigger, immutability) · GST invoices + PDF · 4.1 receipt · tips (4.2) · cancellation fees for prepaid and cash · refunds · Route linked accounts and held transfers · cash commission debt and go-online block · 9.4 earnings · 9.5 payouts · 12.3 finance + GSTR-1 CSV · coupons: apply at 2.3, admin coupon editor, 12.5 coupon panel · welfare fee lines and monthly report.

**Tests:** webhook signature (valid, invalid, replay), idempotency (the same event 10 times → one journal), every journal balances (property test over random flows), refund cannot exceed the captured amount, coupon limits, invoice numbers have no gaps under concurrency, driver share never below the state minimum.

**How you'll test:** pay with Razorpay test UPI / test card → see the invoice → cancel a prepaid ride after assignment → partial refund → driver earnings and held transfer in the Razorpay test dashboard → do a cash ride → driver debt appears and is netted on the next prepaid ride.

**Mocks:** Razorpay in test mode (real API, no money); the mock provider for CI.

### M5 — Outstation

**Build:** `trips`, `trip_stops`, `trip_segments`, `bookings` · 9.1 publish (commercial limits; cost-share cap; private car flag and daily limit) · 5.1–5.5 · 9.2 requests · 9.3 stop checklist with **Enter PIN** · booking payments (prepaid or cash) · request hold and expiry · trip and booking state machines · 11.5 outstation tab · 4.3 outstation history.

**Tests:** `book_seats` concurrency (100 parallel overlapping bookings, no oversell, no deadlock), segment maths (A→C blocks A→B and B→C; A→B does not block B→C), sub-route search (pickup before drop, buffer edges, wrong direction rejected), price cap, women-only filter ("All" default; "Women-Only" shows only women-only), flag off → private publishing impossible through the API, not just hidden.

**How you'll test:** publish Hyderabad → Vijayawada with 2 stopovers and 3 seats → book the full route from one phone and a sub-route from another → watch per-segment seats → accept a request, decline another (refund) → board both with PINs at the right stops.

### M6 — Safety, notifications, chat, emails, support

**Build:** SOS (both apps) + 12.2 console · Call 112 with logging · trip-share links + 10.3 public page · trusted contacts (6.2, edit screens) · route deviation and long-stop alerts · notification centres (6.3 + partner) · push wiring for every event · chat in both apps · masked call sessions (mock) · Resend emails (invoices, KYC outcome, deletion) · 4.5 lost item · 6.4 help · partner support · 12.4 tickets · edit profile.

**Tests:** share-link expiry and revocation, link page leaks no phone numbers (snapshot test), chat RLS (non-participants blocked; writes closed after 24 h), SOS flow writes every `sos_actions` row, deviation detector on recorded tracks.

**Mocks:** SMS, telephony, push (in CI).

### M7 — Website, remaining admin, pooling

**Build:** 10.1 landing + booking widget · 10.2 web checkout · 10.4 drive with us (fixed claims) · 10.5 policies with placeholders + deletion form · SEO basics · 11.2 overview KPIs · 12.5 roles editor + audit viewer · 6.5 offers & referrals (coupon-based) · 2.5 scheduled rides [Q-17] · Auto Pool / Cab Pool (matching, views in both apps) · automatic surge [Q-9].

**Tests:** pool detour limits, per-rider fares, pool PINs; scheduled dispatch timing; web checkout E2E; role editor permission changes take effect on the next request.

### M8 — Security review, load test, production, store checklist

**Build and run:** OWASP ASVS L2 checklist and fixes · RLS fuzz tests · dependency and secret audit · k6 load test (Redis matching, booking, location ingest) at the figures in [Q-27] · backups and restore drill · Sentry alerts and on-call runbook · production deploy (paid tiers as approved) · store release checklist: Play background-location declaration and video, Data Safety form, iOS privacy labels and location purpose strings, in-app account deletion, reviewer demo accounts, DLT SMS templates, Razorpay live activation, legal pages from your lawyer.

## 4. Preliminary capacity check (to be redone before M3)

Assumptions, to be replaced by yours in [Q-27]: pilot with **300 drivers online at peak**, **72,000 online driver-hours per month** (300 × 8 h × 30), **40 % of online time on a ride**. Idle drivers send location to the API every 10 s; drivers on a ride broadcast every 4 s straight to Supabase Realtime and post to the API every 15 s.

| Resource | Estimate | Limit (checked 13 Dec 2026) | Verdict |
|---|---|---|---|
| API invocations (location) | ≈ 15.6 M idle + 6.9 M on-ride ≈ **22 M / month** | Cloudflare Workers Free: 100,000 requests/day and 10 ms CPU/request | Synthetic testing only; choose an India-resident host for the pilot |
| Upstash Redis commands | ≈ 3 per ping → **≈ 70 M / month**, ~90 cmd/s peak | Free: 500 K/month. PAYG: $0.20 per 100 K (≈ $140/month). Fixed 250 MB: $10/month, unlimited commands, 10 K cmd/s | Free tier is enough only for development. **Fixed plan recommended** |
| Realtime messages | ≈ 26 M broadcasts/month, plus deliveries | Free: 2 M/month, 100 msg/s. Pro: 5 M included, then per-million overage | **Supabase Pro needed**; peak rate (~30/s) is fine |
| Realtime connections | ~300 drivers + ~120 riders + admins ≈ 450 at peak | Free: 200. Pro: 500. Pro without spend cap: 10,000 | Pro is too tight → **Pro with spend cap off**, or drivers rely on push and connect only on demand |

**Conclusion so far:** these legacy estimates show the original design needs paid capacity at pilot scale. Cloudflare Workers Free is not a pilot host; it is limited to small synthetic tests and does not guarantee India-only execution. Choose an India-resident host and redo the capacity/cost check before any real-user pilot. The biggest variable cost is the idle location ping. If needed I can make it adaptive (10 s near demand, 30 s elsewhere), which cuts API calls and Redis commands by roughly half.

## 5. Spend checkpoints (I'll tell you before any of these)

| When | What | Why |
|---|---|---|
| M1 | Google Maps billing account (card required; India free caps per SKU apply) | Maps APIs need billing enabled even within free usage |
| M1 | Apple Developer ($99/yr) and Google Play ($25 one-time) — only when you want store builds | Not needed for dev builds on your own phone (Android) or a registered iPhone |
| M3 | Possibly Upstash beyond free 500 K commands during multi-driver testing | Simulator traffic |
| M8 / launch | India-resident app hosting, Supabase Pro, Upstash Fixed, Clerk Pro + SMS (or Indian SMS provider), KYC vendor, telephony vendor, DLT registration, Razorpay live (per-transaction fees) | Production |

## 6. Risks

| Risk | Mitigation |
|---|---|
| Regulatory uncertainty (aggregator licence in Telangana, white-plate carpooling, bike taxis) | Flags off by default; [Q-4], [Q-11] go to your lawyer before launch |
| Clerk phone OTP cost and DLT rules for India | Adapter for an Indian SMS provider ready by M8 [Q-2] |
| Background location limits on Android/iOS | Foreground service with notification, M3 battery test, store declarations in M8 |
| GST and TDS treatment | Journal templates configurable; CA confirmation [Q-5] before M4 merges |
| Translations quality | Native reviewer before launch [Q-21] |
