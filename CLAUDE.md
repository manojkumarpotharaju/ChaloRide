# CLAUDE.md — working rules for this repo

ChaloRide: Indian ride-hailing + intercity ride-sharing, launching in Hyderabad.
Read `docs/SPEC.md` (what), `docs/PLAN.md` (when, current status), `docs/OPEN_QUESTIONS.md` (decisions) before changing anything.

## Current phase: free closed beta
Read `docs/BETA.md` first: own OTP (code on screen for invited numbers), polling instead of Realtime, PostGIS matching instead of Redis,
OpenStreetMap instead of Google, pay-the-driver-directly, 0 % platform fee. Do not add paid services unless the task says so.
Remaining work is in `docs/COPILOT_TASKS.md`.

## Workflow
- One branch per task (`t-205-deviation-alerts`). Update `docs/COPILOT_TASKS.md` and `docs/PLAN.md` when done.
- Tell the owner before doing anything that costs money or leaves a free tier.
- Never commit secrets. Add every new variable to `.env.example` (name + comment, no value).

## Commands
```
pnpm install                # install (pnpm, hoisted node_modules for React Native)
pnpm db:up                  # local Postgres + PostGIS via Docker (optional)
pnpm db:migrate             # apply supabase/migrations/*.sql (reads apps/api/.env)
pnpm dev:api | dev:admin | dev:web | dev:user | dev:partner
pnpm admin:create --email … --name … --password …
pnpm sim:drivers --count 3  # simulated drivers (dev only)
pnpm test                   # core unit tests + API integration tests (TEST_DATABASE_URL)
pnpm typecheck
pnpm check:sample-data      # fails if design sample data leaked into code
pnpm check:i18n             # en/te/hi key parity
New SQL: add supabase/migrations/000N_name.sql (never edit an applied one).
```

## Architecture rules (do not break)
1. **The API (`apps/api`) is the only reader/writer of the database** in the beta. Apps and web talk only to the API.
2. **Every table has RLS enabled** (no client policies). The API test `every table has row level security enabled` fails otherwise.
3. **State changes only through `packages/core` state machines** + `transition()`; the DB trigger rejects anything else. Add a transition in TypeScript **and** the generated `*_allowed_transitions` seed in the same PR.
4. **Money is integer paise** (`bigint`, `_paise` suffix). No floats. Rounding lives in `packages/core/money`.
5. **Ledger is append-only and balanced.** Never update or delete entries; post a reversing journal.
6. **Seat booking only via `book_seats()` / `release_seats()`**; lock segments in ascending `seq`.
7. **Matching:** Redis is a fast filter; the conditional DB update decides the winner.
8. **External services only through ports** in `packages/shared/src/ports`. New provider = new adapter + mock + entry in `docs/MOCKS.md`.
9. **Webhooks and jobs are idempotent** and signature-verified (Razorpay, Clerk/Svix, QStash).
10. No long-lived servers. Beta timers = lazy advancement on polls + Cloudflare daily Cron Trigger. Cloudflare Free is for synthetic-data testing only; do not use it for real tester data because execution is global.

## Product rules from the brief (easy to get wrong)
- Name is **ChaloRide**; designs say VahanGo. All names/domains/contacts come from `packages/shared/src/config/brand.ts`.
- **Never ship design sample data** (company, address, GSTIN, people, phones, plates, UPI IDs, figures, coupon codes).
- Login OTP = **6 digits**. Ride/boarding PIN = **4 digits**. The driver never sees the passenger's PIN; driver screens show "Enter PIN".
- Cancellation fee = admin setting, default **10 % of fare, max ₹100**. No fixed ₹25.
- A ride/booking is **prepaid or cash, never both**. No stored-value wallet; rewards are coupons.
- **No police integration**: "Call 112" opens the dialer and logs the tap.
- Private (white-plate) cars: cost sharing only, capped price, no earnings/commission language, flag `private_car_sharing` **off by default**, enforced in the API.
- Bike taxi visible only where admin enabled it. Outstation results default to "All"; "Women-Only" shows only women-only trips.
- Never write unproven claims (income figures, insurance amounts, verification times, refund times, "DPDP compliant", "0% fee").
- Never store full Aadhaar numbers or accept Aadhaar uploads. KYC files are encrypted before storage.
- PostHog/Sentry: **no personal data, no coordinates**. Add analytics properties only via the allow-list.
- Policy pages show marked placeholder text until legal text arrives.

## Code conventions
- TypeScript strict; zod at every API boundary; shared schemas in `packages/shared`.
- UI: tokens from `packages/ui-tokens` only (no raw hex), components from `ui-native` / `ui-web`. Do not paste exported design HTML. Text on amber is always indigo `#1E1B4B`.
- Every screen handles empty, loading, offline and error states.
- All user-facing strings via i18n keys in `en`, `te`, `hi`. Fonts: Inter + Noto Sans Telugu/Devanagari fallbacks.
- SQL: one migration per change, never edit an applied migration; regenerate types.
- Tests are required for fares, seat locking, state machines, access rules (RLS) and payments. Show test output in the PR.
- No TODOs or placeholders in finished features. Unfinished = hidden behind a flag and listed in the PR.
