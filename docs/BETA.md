# Closed beta: what changed from the original plan, and why

Decision (13 Dec 2026): prepare a **free, synthetic-data-only test deployment** first. Cloudflare is not approved for real beta data because it does not guarantee India-only processing. Real closed-beta hosting remains blocked until an India-resident host is chosen.
Every substitution below sits behind the same interface the spec defines, so switching to the paid service is a contained task (see `COPILOT_TASKS.md`, Stage 3).

## Stack substitutions

| Brief / SPEC | Beta build | Why | Switch back later |
|---|---|---|---|
| Clerk phone OTP | Own OTP + JWT in the API. Synthetic/dev: **code shown on screen** for invited numbers. Friends-and-family pilot: **code sent by email** (free Gmail sender), mobile number required but not verified (T-216) | Clerk production SMS needs a paid plan + per-SMS fees; Indian SMS needs DLT registration | `OtpSender` port → MSG91 / Clerk adapter (T-301) |
| Admin login via Clerk + MFA | Email + password (scrypt) + authenticator app (TOTP), invite only | Clerk MFA is paid in production | Keep, or move to Clerk Pro |
| Supabase Realtime | **Polling** every 3 s on live screens | Free, simple, fine for tens of users | `usePoll` → Realtime channels (T-305) |
| Upstash Redis + QStash | **PostGIS matching** in Postgres; offer rounds advanced on each poll ("lazy timers"); Cloudflare daily Cron Trigger | No extra service, no command limits | `driver_presence` → Redis GEO; rounds → QStash (T-306) |
| Google Maps | **OpenStreetMap**: Photon search, OSRM routing, MapLibre + OpenFreeMap tiles in a WebView | No billing account or key; public servers have fair-use limits (fine for a beta) | `MapsProvider` → Google adapter (T-304) |
| Vercel | Cloudflare Workers Free + Hyperdrive for the **synthetic-only test deployment**; web/admin use OpenNext | Free usage caps fail closed; no India-only execution guarantee | Use an India-resident host before handling real tester data |
| Razorpay prepaid + Route payouts | **Pay the driver directly** (cash/UPI). `prepaid_payments` flag off | No gateway KYC or fees in beta | T-302 |
| NativeWind | React Native `StyleSheet` + the same design tokens | Reliability in Expo Go; could not be verified on a device here | Optional T-212 |
| Masked calling | **Chat only** (numbers and links masked) | No free telephony | T-308 |
| DigiLocker / KYC vendor | Manual photo review in Admin + number-format checks (mock) | Vendor costs money | T-307 |
| GST tax invoices | "Trip receipt (not a tax invoice)" — `gst_enabled = false` | Wait for CA answers (Q-5) | Admin → Pricing → GST on |
| Sentry / PostHog | Not wired yet (both have free tiers) | Time | T-210, T-211 |

## Beta offers (attractive, and free for you unless you fund them)

| Offer | Cost to you | Where |
|---|---|---|
| **0 % platform fee** — drivers keep 100 % of every fare | None (no revenue) | Rate cards `commission = 0`, shown in both apps and on the website |
| **No surge pricing** during the beta | None | Rate cards `surge cap = 1.0×` |
| **Free cancellation** for 3 minutes after a driver is assigned, and always free before assignment or for valid reasons | None | State settings `cancel_grace_sec = 180` (fee after that: 10 % of fare, max ₹100 — brief fix 2) |
| **Founding rider / founding partner badges** for the first 500 riders / 100 partners | None | `founding_*_slots` settings |
| **Referral codes** with a friends-joined counter | None until you fund BUDDY25 | Offers screen |
| **WELCOME50** (50 % off first 2 rides, up to ₹50 each), **BUDDY25** (₹25 for referral pairs), **CHALOOUT** (₹75 off first outstation seat) | **Real money**: ChaloRide pays the driver the discount | Created with **budget ₹0 = off**. Admin → Offers → set a budget; it stops automatically when spent. Pay drivers from Admin → Finance (records the UPI reference in the ledger). |

## What is real vs. not in this build

Real and tested: phone OTP login (beta delivery), profiles, invites, partner onboarding with encrypted document storage, admin KYC review with audit log, matching with concurrent-accept safety (30-driver race test), 4-digit start PIN that only the passenger sees, ride state machine enforced in TypeScript **and** by a database trigger, upfront fares, cancellation fees, ratings, receipts, outstation publishing with commercial/cost-share price limits, sub-route search, per-segment seat locking (30-parallel-booking test), boarding PINs, women-only rules, SOS with "Call 112" logging, expiring trip-share links, chat, support tickets and beta feedback, notifications (in-app + Expo push when available), offers with budgets, double-entry ledger for offer subsidies, account deletion, daily expiry job.

Not verified on a physical phone here: the mobile apps type-check and bundle for Android, but I could not run them on a device in this environment. Expect small layout fixes on first run (T-001).

## Limits to know

- Cloudflare Workers Free runs on a global network and has a 10 ms CPU limit per invocation; Hyperdrive Free allows 100,000 database queries/day. Requests/queries beyond free quotas fail rather than becoming paid. Cloudflare is approved here only for synthetic test data; never enter real phone numbers, KYC documents, contacts, or personal location data.
- The synthetic-only API mode uses a deliberately low-CPU password hash so admin login can fit the Workers Free CPU cap. Test hashes are not accepted outside that mode; never use this mode or its database for real accounts.
- The on-screen OTP is not proof of phone ownership: anyone who knows an invited number can obtain its code. It is for fictional testing only. Real-user production is blocked until a secure OTP delivery provider is implemented and verified; do not use development mode to bypass this restriction.
- Synthetic-only login accepts just `0000000000`, stored as `synthetic:test-user`; invite-only behavior is forced on. Public invite/deletion intake is disabled.
- In synthetic-only builds, the website displays a warning and disables public invite/deletion intake forms. Use fixture places and simulated locations; do not test with device GPS or real documents.
- Synthetic mobile builds return the Ameerpet fixture instead of requesting GPS, skip push registration, and never start background GPS tracking. KYC uploads are disabled in both the partner UI and API. Coordinate-bearing API routes accept only exact public fixture coordinates in synthetic mode; requests and free-text fields may still contain personal information before validation, so these safeguards do not approve a public Cloudflare deployment.
- Public OSM servers (Photon, OSRM, OpenFreeMap) are for light use. For more than a few hundred rides a day, move to Google Maps or self-hosted OSRM.
- Polling makes every open ride screen call the API every 3 s — suitable only for small synthetic tests on Workers Free.
- The partner app sends location only while it is open (foreground). Drivers must keep it open while online (T-201 adds background location).
- Remote push on Android needs a development or preview build (not Expo Go) and FCM credentials (T-202). In-app updates still work through polling.
