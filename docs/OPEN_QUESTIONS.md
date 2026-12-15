# Open questions

Each question has my **proposed default**. If you approve the plan without answering a question, I build the default. Questions marked ⚠️ need your lawyer or CA before launch, but they don't block development.

Reply format that works: `Q-7: default` · `Q-9: manual only` · `Q-13: verified women only`.

## A. Needed before M1

| # | Question | Proposed default |
|---|---|---|
| Q-1 | Final domain(s)? e.g. `chaloride.in` for the site, `admin.` and `api.` subdomains on Cloudflare. | Use workers.dev URLs for synthetic tests; decide a domain and India-resident host before real-user beta |
| Q-2 | Production phone OTP: stay on Clerk (needs Clerk Pro + per-SMS fees; Indian DLT rules apply), or move OTP to an Indian provider such as MSG91 behind our `AuthProvider` before launch? | Develop on a Clerk dev instance (free, all features). Decide at M8 with real cost numbers |
| Q-19 | Screen 1.2 has "Continue with Google". Keep it? A phone number is still required for rides. | Remove for v1 (phone OTP only) |
| Q-23 | The design system references `components/*.html` sticker sheets that are not in the zip. Can you send them? | Rebuild components from the 60 screens |
| Q-24 | Admin roles: is this list right? Super admin, Ops manager, KYC reviewer, Safety officer, Finance, Support agent. | Yes, with editable permissions |

## B. Business rules that change code

| # | Question | Proposed default |
|---|---|---|
| Q-7 | City fares: **upfront fixed** (quote = fare; changes only for a destination change or waiting time) or **metered** (recomputed from actual km/min)? Screen 2.4 says "Fixed Fare". | Upfront fixed |
| Q-8 | Does the base fare include some km (screen 2.4 shows "Base fare (first 2 km)")? MVAG 2025 says the state base fare covers a minimum 3 km. | Per-vehicle setting `base_km_included`, default 0 until you give the Telangana numbers |
| Q-9 | Surge source: admin-set zones only, or automatic (demand/supply per area, clamped 0.5×–2×) with admin override? | M3: manual zones. M7: automatic with override |
| Q-10 | Coupons: platform-funded, with the driver's share computed on the **pre-coupon** fare? | Yes |
| Q-12 | Cancellations: (a) passenger fee split — driver gets ≥ 80 %, platform keeps the rest? (b) when a driver cancels without a valid reason, the penalty is owed by the driver — does the passenger get anything (e.g. a coupon of the same value)? (c) outstation driver cancels after bookings — penalty amount? | (a) yes · (b) passenger gets a coupon of the penalty amount · (c) same formula per booking |
| Q-13 | Women-only trips: who may publish (partners whose **verified ID** says female?) and who may book (self-declared female passengers, or verified)? | Publish: KYC-verified female partners. Book: passengers whose profile says female, with misuse reporting |
| Q-14 | Outstation boarding: only at the driver's declared stops (nearest stop within the buffer), with sub-route price = full price × distance share, rounded to ₹5, minimum ₹50? | Yes |
| Q-15 | Pool sizes: Auto Pool max 2 bookings, Cab Pool max 3? Pool discount % per city? | Yes; discount set by admin per rate card |
| Q-16 | Cash-ride cancellation fee: added to the passenger's next ride total (shown before confirming), never as a balance? Support goodwill always as a coupon? | Yes to both |
| Q-17 | Scheduled rides (screen 2.5) in scope for v1? Dispatch time and free-cancellation window? | Yes in M7; dispatch 20 min before, free cancellation until dispatch; both admin settings |
| Q-18 | "For Me" on screen 2.2 suggests booking for someone else. In scope? | Not in v1 (hidden) |
| Q-26 | Driver navigation: hand off to the Google Maps app, or show turn-by-turn inside our app (Google Navigation SDK costs extra per trip)? | Our app shows route + next turn from Routes API; a "Navigate" button opens Google Maps |
| Q-27 | Expected scale for the pilot and the M8 load test: drivers online at peak, rides per day, outstation bookings per day? | 300 drivers online at peak, 3,000 rides/day, 200 bookings/day |
| Q-29 | How long to keep GPS traces of finished rides? | 90 days, then delete (kept longer only if attached to an SOS or ticket) |

## C. Vendors you need to choose (each one is mocked until then)

| # | Question | Proposed default |
|---|---|---|
| Q-3 | KYC: DigiLocker directly (needs your company onboarded as a DigiLocker requester via API Setu, which takes time) or a vendor that wraps DigiLocker + DL/RC/PAN checks (e.g. Surepass, IDfy, Signzy, HyperVerge, Cashfree)? | Mock until you pick a vendor; build the adapter for the vendor you choose |
| Q-20 | Masked calling (number masking for passenger ↔ driver calls): which provider (e.g. Exotel, Knowlarity, Plivo)? | Mock until chosen |
| Q-21 | Who reviews the Telugu and Hindi translations? | I write first drafts; a native speaker reviews before launch |

## D. Legal, tax and compliance ⚠️ (do not block development)

| # | Question | Proposed default |
|---|---|---|
| Q-4 | Telangana requirements for an aggregator licence, required driver/vehicle documents (permit, fitness, PUC, police verification), and whether white-plate bike taxis are allowed. MVAG 2025 also asks for passenger insurance cover and driver health (₹5 L) and term (₹10 L) insurance — how will these be arranged? | Document list in SPEC §11, all required, editable per state; insurance tracked as an admin checklist, never advertised in the app |
| Q-5 | GST: is ChaloRide liable as e-commerce operator under section 9(5) for each ride type (auto, bike, cab)? GST on commission (18 %)? IGST for inter-state outstation? TDS under section 194-O on payouts? | Engine supports all; I need your CA's answers before M4 merges |
| Q-6 | Telangana welfare fund fee: the Rules in force since 14 Nov 2026 set up to 2 % of eligible worker payouts. Which rate applies, which payouts count (cost-sharing private car owners?), and the filing format? | Admin setting, default 2 % on all commercial partner payouts, excluded for cost-sharing; monthly CSV |
| Q-11 | Private (white-plate) cost sharing: is it lawful in Telangana and Andhra Pradesh for intercity trips? Limits: max trips/day (default 1), fuel cost per km by vehicle class, toll handling. Commercial outstation fare band per km? | Flag stays **off**; defaults 1 trip/day, fuel ₹/km set by admin, tolls split equally; commercial band set by admin |
| Q-22 | Retention after account deletion: how long to keep invoices, ledger and KYC records (GST records generally 72 months; your lawyer may say longer)? | Invoices and ledger 8 years with names minimised; KYC files 3 years after the partner leaves, then deleted |
| Q-25 | Statements in the designs I propose to remove or make data-driven, in addition to fix 6: "refunds in 2–4 hours / within 4 hours" (6.4, 10.5), "Fetch in 10 seconds" (7.3), "24/7 Safety Desk" (6.2, 10.3), "across Telangana" (10.1), "Zero onboarding fee" (10.4), "Instant UPI" (9.5, unless Razorpay enables it). OK? | Yes, remove or drive from settings |
