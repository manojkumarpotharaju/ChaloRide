# Copilot task list (staged)

How to use: open the repo in VS Code, open Copilot Chat in **Agent** mode, and paste one task at a time.
Start every prompt with: *"Read CLAUDE.md and docs/BETA.md first. Then do task T-xxx from docs/COPILOT_TASKS.md."*
After each task: `pnpm typecheck && pnpm test`, try it on your phone, commit.

Tick tasks off here as you finish them.

---

## Stage 0 — Run it (you, ~20 min, no code)

- [ ] **T-000** Follow README §1: install, database, `.env`, `pnpm db:migrate`, `pnpm admin:create`, run API + admin + web.
- [ ] **T-001** Open both apps in Expo Go. Note any screen that looks wrong (spacing, text cut off in Telugu/Hindi, map not loading) and fix with Copilot: *"On screen `<file>`, `<what is wrong>`. Keep using tokens from @chaloride/shared and components from @chaloride/app-kit."*
- [ ] **T-002** Admin → Pricing: set the real Hyderabad rates you want for auto/mini/sedan. Keep platform fee 0 % and surge cap 1.0 for the beta.
- [ ] **T-003** Admin → Settings: set `support_phone` / `support_email` (JSON strings, e.g. `"+91…"`). Leave `beta_show_otp` on until an SMS provider is connected.
- [ ] **T-004** Fill `packages/shared/src/brand.ts` → `domain` once you buy it. Leave `legalEntity` null until the company exists.

## Stage 1 — Before inviting friends (small, free)

- [ ] **T-101 Synthetic-only Cloudflare deployment** (README §2): separate Mumbai Supabase project provisioned, migrations applied, local admin and synthetic OTP smoke-tested. The API ride lifecycle passed in test mode against a disposable database, but synthetic-only passenger/driver identities and onboarding are not yet available for an interactive ride. Synthetic phone login is restricted to `0000000000` (stored as `synthetic:test-user`); mobile GPS/push and KYC uploads are disabled, and API coordinates are restricted to fixture locations. Requests and free text can still contain personal information; resolve this exposure and verify the Worker runtime before deployment. Then configure a private `kyc` bucket when storage is needed, create a Cloudflare Hyperdrive binding, and deploy API, admin and web Workers. This deployment is for fictional data only and is not the real-user beta host.
- [ ] **T-102 Tester APKs**: both mobile preview profiles target the pilot API and email login. Before building or distributing, verify the live API, private KYC storage, provider data processing, usage costs, and device acceptance. Email login does not verify phone ownership.
- [ ] **T-103 Real-user beta readiness**: choose an India-resident host and database setup before inviting any real riders or drivers. The on-screen OTP does not verify phone ownership; real-user production is blocked until secure OTP delivery is implemented and verified. Review location/map data processing, legal/privacy requirements, support and physical-device acceptance before testing. Do not use the Cloudflare synthetic deployment for real phone numbers, KYC, contacts, or GPS data.
- [ ] **T-216 Email login codes (zero-cost pilot)**: implemented on branch `t-216-email-otp`. Sign-in asks for email + mobile number; the 6-digit code is emailed via a dedicated Gmail account (`EMAIL_PROVIDER=gmail`). Phone stays required but is **not verified**. New sign-ups need an invited number with no account yet; responses do not reveal which emails/numbers exist. Real-user production now requires `EMAIL_PROVIDER=gmail` and refuses the phone on-screen code. All 35 API tests passed against an isolated local test database; a separate isolated API test sent an OTP through Gmail, verified login using the code captured in memory, and rejected reuse. The owner confirmed the OTP reached the inbox. Remaining before ticking: accept on a device with `EXPO_PUBLIC_LOGIN_METHOD=email`. Gmail SMTP needs a Node host (not Workers). Optional later: investigate phone verification by reverse SMS, including feasibility and any costs.
- [ ] **T-217 AWS pilot API preparation**: the API Gateway HTTP API v2 Lambda adapter and local bundle are implemented, but nothing has been provisioned or deployed. Build with `pnpm --filter @chaloride/api build:aws`; the output is `apps/api/dist/aws/index.mjs` with handler `index.handler` on Node.js 22. Non-synthetic rate limits, including admin login, use shared PostgreSQL counters; synthetic-only mode retains its per-instance limits. The daily job removes expired shared counters and must be scheduled for retention. Shared limits add database queries, so assess free-tier usage. Before deployment, configure a separate real-user database and storage, scheduled jobs and private secrets, verify SMTP connectivity and all provider data processing, and assess cost and safety. Restrict direct Lambda invocation to trusted principals and use a direct HTTP API gateway: the adapter trusts the gateway event's source IP, not forwarded headers. The email code does not verify phone ownership. Do not use the synthetic database or its credentials.
- [ ] **T-218 Vercel API runtime**: build output targets Node.js 22 rather than the discontinued Node.js 20. Verify a new Vercel deployment after the change reaches the deployed repository.
- [ ] **T-219 Website API configuration**: Vercel web builds require `NEXT_PUBLIC_API_URL` to be a deployed HTTPS API base URL, avoiding the localhost fallback. The owner confirmed an invite request reached the separate pilot Supabase database through the deployed website and API. Verify storage, scheduled job and remaining production settings.
- [ ] **T-220 Partner document layout**: show the synthetic upload restriction once above the document list so it does not squeeze document labels. The owner confirmed the English layout on a phone; Telugu and Hindi remain to be checked. Synthetic document uploads remain disabled.
- [ ] **T-221 Real-data mobile setup**: both mobile preview profiles target the pilot API with email login and synthetic mode off. Open registration was requested but the deployed API still reports invite-only; change that through the authenticated admin API, then verify registration, email delivery, private document storage, and phone-device flows. Email does not verify phone ownership.
- [ ] **T-104 Feedback loop**: the apps have Profile → *Send beta feedback*; check Admin → Support & feedback daily.

## Stage 2 — Product gaps (free; good Copilot-sized tasks)

- [ ] **T-201 Background location for partners.** Implementation is in place; keep this unchecked until device acceptance passes. Use `expo-task-manager` + `Location.startLocationUpdatesAsync` with a foreground-service notification ("ChaloRide is using your location while you are online"). Start on go-online, stop on go-offline. Needs a development/preview build (not Expo Go). Files: `apps/mobile-partner/src/lib/driver.tsx`, `app.json` (Android `FOREGROUND_SERVICE_LOCATION`, iOS `UIBackgroundModes: location`). Acceptance: location keeps updating with the screen locked.
- [ ] **T-202 Push in tester builds.** The partner app registers its Expo push token when an approved driver reaches Home. Create a free Firebase project, add the Android app `in.chaloride.partner`, place its `google-services.json` in `apps/mobile-partner` and set `android.googleServicesFile`, upload the FCM v1 key to EAS (`eas credentials`), and link the partner app to EAS (or set `EXPO_PUBLIC_EAS_PROJECT_ID`). Acceptance: driver gets a push for a new ride offer with the app in the background.
- [ ] **T-203 Saved places (Home / Work).** Table `saved_places` exists. Add `GET/POST/DELETE /v1/me/places` in `apps/api/src/routes/me.ts` (zod schema in `packages/shared/src/schemas.ts`), show chips on the passenger home and route screen. Add one API test.
- [ ] **T-204 Draggable pickup pin.** In `packages/app-kit/src/map.tsx` add an optional draggable marker that posts `{type:'drag', lat, lng}`; use it on `ride/route.tsx`.
- [ ] **T-205 Route-deviation & long-stop alerts (no cron needed).** In `POST /v1/driver/location` (`apps/api/src/routes/driver.ts`), when the driver is on an IN_PROGRESS ride, compute distance to the route polyline with `distanceToPolylineM` from `@chaloride/core`; if > 500 m for 2 minutes, or speed ≈ 0 for 8 minutes away from pickup/drop, insert into `safety_alerts` once and notify the passenger "Are you OK?". Thresholds go in `app_settings`. Add tests with a recorded track.
- [ ] **T-206 Web booking (screen 10.2).** Add `/book` on the website: phone + code login (reuse `/v1/auth/otp/*` with `app:'web'`), pickup/drop search (`/v1/me/places/search`), quote (`/v1/rides/quote`), confirm, then link to the live tracking page. Store the token in `sessionStorage`.
- [ ] **T-207 Scheduled rides (screen 2.5).** Add a migration `0004_scheduled_rides.sql` with `rides.scheduled_for timestamptz`. Add date/time picker on confirm, create ride in `REQUESTED` with `scheduled_for`; on any poll, start matching rides whose `scheduled_for − 20 min ≤ now`. Behind flag `scheduled_rides`. Tests for the dispatch window.
- [ ] **T-208 Auto Pool / Cab Pool.** Turn on flag `pooling` + enable the types in Pricing. Implement `pool_groups` matching per SPEC §5.2 (detour ≤ 8 min and ≤ 30 % for each rider). New views: pool selection badge, co-rider stops on the driver screen. Tests: detour limits, separate PINs and fares.
- [ ] **T-209 Automatic surge (optional, keep cap 1.0 in beta).** Every poll of `/v1/driver/state`, recompute `surge_zones` per area from open requests ÷ online drivers, clamped to state limits.
- [ ] **T-210 Sentry (free).** `@sentry/react-native` in both apps (Expo config plugin), `@sentry/node` in the API, `@sentry/nextjs` in admin/web. **Scrub**: `beforeSend` must drop request bodies, phone numbers (`/\+91\d{10}/`), emails, `lat`/`lng`, tokens. Add a unit test for the scrubber.
- [ ] **T-211 PostHog (free).** Events only from an allow-list (`ride_requested`, `ride_completed`, `offer_accepted`, `booking_created`, `sos_raised`, `feedback_sent`), `distinct_id` = random per-user id from the API (not the DB id), no properties with personal data or coordinates.
- [ ] **T-212 (Optional) NativeWind.** Migrate `packages/app-kit/src/ui.tsx` to NativeWind with a Tailwind preset generated from `packages/shared/src/tokens.ts`. Only if it runs cleanly in Expo Go.
- [ ] **T-213 CSV exports in admin.** Rides, bookings, feedback, invites → CSV download buttons.
- [ ] **T-214 Translation review.** Ask a native Telugu and Hindi speaker to review `packages/shared/src/i18n/te.ts` and `hi.ts`.
- [ ] **T-215 Accessibility pass.** Screen-reader labels on all icon buttons, 200 % text size check, contrast check of amber text.

## Stage 3 — When you decide to spend money (each is self-contained)

- [ ] **T-301 Real SMS OTP.** Add an `msg91` (or Clerk) adapter to `OtpSender` in `apps/api/src/ports/index.ts`; DLT-register the template; turn off `beta_show_otp` and `beta_invite_only`.
- [ ] **T-302 Online payments (Razorpay).** `PaymentProvider` with mock + Razorpay test mode; prepaid rides go `REQUESTED → (payment_captured webhook) → SEARCHING`; signature-checked idempotent webhooks into `payments` + ledger; refunds; Route linked accounts for driver payouts. Turn on flag `prepaid_payments`. Must add tests: webhook signature, replay, ledger balance.
- [ ] **T-303 GST invoices** once the CA answers Q-5: switch `gst_enabled`, add invoice numbering and PDF, GSTR-1 CSV.
- [ ] **T-304 Google Maps.** Add `googleMaps` to `apps/api/src/ports/maps.ts` (Places autocomplete, Routes API); `MAPS_PROVIDER=google`.
- [ ] **T-305 Supabase Realtime** instead of polling for ride status/location (keep polling as fallback).
- [ ] **T-306 Upstash Redis + QStash** when drivers > ~300: Redis GEO for presence, QStash for offer timeouts.
- [ ] **T-307 KYC vendor / DigiLocker** behind a `KycProvider` adapter; keep never storing Aadhaar numbers.
- [ ] **T-308 Masked calling** (Exotel/Knowlarity) behind `TelephonyProvider`.
- [ ] **T-309 iOS distribution** via TestFlight (Apple Developer account).
- [ ] **T-310 Launch readiness**: choose India-resident hosting and database tiers, legal pages from your lawyer, Telangana aggregator licence and welfare-fee registration (see `docs/OPEN_QUESTIONS.md`).
