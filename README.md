# ChaloRide — closed beta

Ride-hailing (auto, mini, sedan; bike and pools behind switches) and intercity seat sharing for Hyderabad.
The local synthetic environment is for **fictional data only**. The mobile preview profiles target a separate pilot API; real-ride readiness is not yet verified.

| What | Where | Status |
|---|---|---|
| Passenger app (Expo, Android + iOS) | `apps/mobile-user` | Built: login, booking, live ride, PIN, SOS, share, chat, outstation, offers, support |
| Partner app (Expo) | `apps/mobile-partner` | Built: onboarding + KYC upload, online/offers, PIN start, trip, outstation publish + checklist, earnings |
| API (Hono on Node locally; Cloudflare Worker for synthetic testing) | `apps/api` | Built + 23 integration tests |
| Admin panel (Next.js) | `apps/admin` | Built: invites, KYC review, users, rides, pricing, SOS console, support/feedback, offers, finance, audit, admins |
| Website (Next.js) | `apps/web` | Built: landing + invite form, drive with us, live trip tracking, policies (placeholders), account deletion |
| Domain logic | `packages/core` | Fares, state machines, seat segments, coupons — 32 unit tests |
| Shared | `packages/shared` | Brand config, design tokens, API types, en/te/hi strings |
| Mobile kit | `packages/app-kit` | Components, keyless map, shared screens |
| Database | `supabase/migrations` | Postgres + PostGIS, RLS on every table, seat locking, state guards, ledger |

**Synthetic test choices:** direct payment · test login codes displayed on screen · fixture maps · polling · PostGIS matching. Do not enter real phone numbers, KYC documents, contacts or locations in that environment. The separate pilot uses email login, which also does not verify phone ownership. Details: [`docs/BETA.md`](docs/BETA.md). Remaining work: [`docs/COPILOT_TASKS.md`](docs/COPILOT_TASKS.md).

---

## 1. Run it on your computer (about 20 minutes)

**You need:** Node.js 22 LTS, pnpm (`corepack enable`), and either Docker Desktop (local database) or a free Supabase project. On Android/iPhone install **Expo Go** from the store.

```bash
cd chaloride
pnpm install
```

### Database — pick one

**A. Docker (local only)**
```bash
pnpm db:up            # starts Postgres + PostGIS on localhost:5432
```
Use `DATABASE_URL=postgres://postgres:postgres@localhost:5432/chaloride`.

**B. Separate synthetic-only Supabase project**
1. supabase.com → New project → region **Mumbai (ap-south-1)**.
2. Database → Extensions → enable **postgis**.
3. Project Settings → Database → Connection string → **Session pooler** (port 5432). Use that as `DATABASE_URL`.
4. Storage → New bucket `kyc` → **Private** (do not make it public).

### API settings
```bash
cp .env.example apps/api/.env
```
Edit `apps/api/.env`: set `DATABASE_URL`, and generate four secrets (run each line, paste the output):
```bash
openssl rand -base64 32   # AUTH_JWT_SECRET
openssl rand -base64 32   # KYC_MASTER_KEY  ← back this one up; losing it makes uploaded documents unreadable
openssl rand -base64 32   # PII_HASH_KEY
openssl rand -base64 32   # CRON_SECRET
```
(No openssl on Windows? Use `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.)

### Create tables, your admin login, and start
```bash
pnpm db:migrate
pnpm admin:create --email you@example.com --name "Your Name" --password "a long password here"
#  → prints an authenticator secret: add it to Google Authenticator / Microsoft Authenticator / 2FAS
pnpm dev:api          # http://localhost:8787  (check http://localhost:8787/health)
pnpm dev:admin        # http://localhost:3001  (sign in with email + password + authenticator code)
pnpm dev:web          # http://localhost:3000
```
For admin and web, create `.env.local` with `NEXT_PUBLIC_API_URL=http://localhost:8787` (defaults to that if missing).

For a Vercel website build, set `NEXT_PUBLIC_API_URL` in the project environment to the deployed API's HTTPS base URL, without `/v1`, and redeploy. Vercel builds fail when this is missing or invalid instead of sending requests to the visitor's localhost. An API deployment and database are still required; an invite request is not a ride booking.

### Phone apps (Expo Go)
The mobile preview profiles now target the pilot API with email login. These profiles can handle real personal data; confirm provider processing, private document storage, safety and device acceptance before distributing them. Email login does not verify phone ownership. The pilot API currently requires an invite.

The following local steps describe the separate synthetic-only setup:
1. Find your computer's Wi-Fi IP (`ipconfig` on Windows, `ipconfig getifaddr en0` on Mac), e.g. `192.168.1.10`.
2. Create `apps/mobile-user/.env` and `apps/mobile-partner/.env`:
   ```
   EXPO_PUBLIC_API_URL=http://192.168.1.10:8787
   EXPO_PUBLIC_WEB_URL=http://192.168.1.10:3000
   ```
3. `pnpm dev:user` (or `pnpm dev:partner`) → scan the QR code with Expo Go (phone on the same Wi-Fi).
   Not on the same network? `cd apps/mobile-user && npx expo start --tunnel`.
4. Configure synthetic-only mode as described in §2. Add the synthetic ID in **Admin → Beta invites**; the 6-digit test code appears on screen. Never enter a real number.

### Test a full ride
The API ride lifecycle is covered by integration tests. An interactive synthetic ride is not yet available: synthetic mode has one login identity and blocks KYC uploads. Do not upload real documents or use real GPS coordinates to work around this limitation.

---

## 2. Synthetic-data test deployment (Cloudflare Free)

This deployment is **only for fictional test data**. Cloudflare Workers execute on a global network and do not guarantee India-only processing. Never use this setup for real tester accounts, phone numbers, KYC documents, contacts, or personal location data. Use a new Supabase project containing no real records; do not point this deployment at an existing beta or production database. Cloudflare Workers Free allows 10 ms CPU per request and Hyperdrive Free allows 100,000 database queries/day; requests beyond free limits fail rather than becoming paid.

The test deployment uses a lower-cost password hash so admin login can fit the 10 ms Workers CPU limit. `SYNTHETIC_DATA_ONLY=true` is required both when creating the test admin and on the API Worker. Test hashes are rejected when this flag is off; never reuse them or this database for real accounts.

### Prepare the synthetic database

1. Create a separate Supabase project in **Mumbai (`ap-south-1`)**, enable PostGIS, and create a private `kyc` bucket. Use only fabricated data.
2. Copy `.env.example` to `apps/api/.env`. Set the new project's session-pooler `DATABASE_URL`, generate the four API keys as in §1, and set `SYNTHETIC_DATA_ONLY=true`.
3. Run `pnpm db:migrate` and create a fictional admin using an `example.invalid` email and a strong test password:

   ```powershell
   pnpm admin:create --email synthetic-admin@example.invalid --name "Test Admin" --password "a long synthetic-only password"
   ```

   Save the printed TOTP secret only in your authenticator. The generated test password hash is valid only while synthetic-only mode is enabled.

### Deploy API, admin, and website

1. Install Wrangler through the workspace (`pnpm install`) and log in using `pnpm --filter @chaloride/api exec wrangler login`.
2. Create a Cloudflare Hyperdrive configuration pointing to the **synthetic Supabase project**. Enter the connection string in Cloudflare's dashboard, not in chat or source control. Copy its ID into `apps/api/wrangler.jsonc` in place of `REPLACE_WITH_HYPERDRIVE_ID`.
3. Set API secrets without committing them:

   ```powershell
   cd apps/api
   pnpm exec wrangler secret put AUTH_JWT_SECRET
   pnpm exec wrangler secret put KYC_MASTER_KEY
   pnpm exec wrangler secret put PII_HASH_KEY
   pnpm exec wrangler secret put CRON_SECRET
   pnpm exec wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   ```

   Set `SUPABASE_URL` in `apps/api/wrangler.jsonc`. Keep `SYNTHETIC_DATA_ONLY=true`, `MAPS_PROVIDER=fixture`, `OTP_PROVIDER=beta_screen`, and `PUSH_PROVIDER=mock`.
4. Deploy the API: `pnpm --filter @chaloride/api deploy:cloudflare`. Copy its `workers.dev` URL.
5. In both `apps/web/.env.local` and `apps/admin/.env.local`, set `NEXT_PUBLIC_API_URL` to that API URL and `NEXT_PUBLIC_SYNTHETIC_DATA_ONLY=true`. Deploy each app with `pnpm --filter web deploy:cloudflare` and `pnpm --filter admin deploy:cloudflare`.
6. Put the exact admin and web `workers.dev` origins in the API Worker's `CORS_ORIGINS`, set `PUBLIC_WEB_URL` to the web URL, then redeploy the API.
7. Check `https://<api-worker>.workers.dev/health`. Use only fixture places and simulated locations; do not grant/use device GPS. The website warning is shown and invite/deletion intake forms are disabled in this mode.

For a synthetic mobile build, set `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_SYNTHETIC_DATA_ONLY=true` in both mobile apps. The login ID is `0000000000`, stored only as `synthetic:test-user`; add it under Admin → Beta invites. The API rejects real phone numbers in this mode, even if the invite-only setting is disabled.
Synthetic mobile builds use the Ameerpet fixture instead of device GPS and skip push registration/background GPS tracking. Document uploads are disabled in the partner UI and API, so partner KYC onboarding cannot be completed in this mode. Coordinate-bearing API routes accept only exact fixture coordinates. Incoming requests and free text can still contain personal data; do not expose the API publicly until this exposure is resolved and Worker runtime verification succeeds.

Do not distribute these URLs or APKs to real testers. A separate India-resident hosting decision is required before real-user beta data is collected. Creating accounts and resources in Cloudflare or Supabase is left to you; no account or billing settings are changed by these instructions.

---

## 3. Everyday commands
```bash
pnpm test           # core + API tests (API tests need TEST_DATABASE_URL pointing at a Postgres+PostGIS server)
pnpm typecheck      # all packages and apps
pnpm check:sample-data   # fails if sample data from the designs sneaks into code
pnpm check:i18n          # en / te / hi have the same keys
```
API tests create a uniquely named temporary database and remove only that database afterward. Set `TEST_DATABASE_URL` to a Postgres+PostGIS server on which the test role can create databases; the path in the URL is ignored. Never use a production server.

## 4. Where things are
- Product + technical spec: `docs/SPEC.md` · Beta changes: `docs/BETA.md` · Next steps: `docs/COPILOT_TASKS.md`
- Open questions for you, your CA and your lawyer: `docs/OPEN_QUESTIONS.md`
- Rules for AI assistants working in this repo: `CLAUDE.md` (Copilot reads it too if you point it there)
