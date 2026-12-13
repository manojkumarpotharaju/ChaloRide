# ChaloRide — closed beta

Ride-hailing (auto, mini, sedan; bike and pools behind switches) and intercity seat sharing for Hyderabad.
This build is set up for a **free, invite-only beta** with friends, family and a few drivers.

| What | Where | Status |
|---|---|---|
| Passenger app (Expo, Android + iOS) | `apps/mobile-user` | Built: login, booking, live ride, PIN, SOS, share, chat, outstation, offers, support |
| Partner app (Expo) | `apps/mobile-partner` | Built: onboarding + KYC upload, online/offers, PIN start, trip, outstation publish + checklist, earnings |
| API (Hono on Vercel / Node) | `apps/api` | Built + 23 integration tests |
| Admin panel (Next.js) | `apps/admin` | Built: invites, KYC review, users, rides, pricing, SOS console, support/feedback, offers, finance, audit, admins |
| Website (Next.js) | `apps/web` | Built: landing + invite form, drive with us, live trip tracking, policies (placeholders), account deletion |
| Domain logic | `packages/core` | Fares, state machines, seat segments, coupons — 32 unit tests |
| Shared | `packages/shared` | Brand config, design tokens, API types, en/te/hi strings |
| Mobile kit | `packages/app-kit` | Components, keyless map, shared screens |
| Database | `supabase/migrations` | Postgres + PostGIS, RLS on every table, seat locking, state guards, ledger |

**Beta choices (all free):** 0 % platform fee · passengers pay drivers directly (cash/UPI) · login codes shown on screen for invited numbers (no SMS bill) · maps from OpenStreetMap (no API key) · live updates by polling (no realtime bill) · matching inside Postgres (no Redis bill). Every one of these sits behind an interface so the paid version can be switched on later. Details: [`docs/BETA.md`](docs/BETA.md). Remaining work in small steps for Copilot: [`docs/COPILOT_TASKS.md`](docs/COPILOT_TASKS.md).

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

**B. Supabase (free; needed anyway when friends test)**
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

### Phone apps (Expo Go)
1. Find your computer's Wi-Fi IP (`ipconfig` on Windows, `ipconfig getifaddr en0` on Mac), e.g. `192.168.1.10`.
2. Create `apps/mobile-user/.env` and `apps/mobile-partner/.env`:
   ```
   EXPO_PUBLIC_API_URL=http://192.168.1.10:8787
   EXPO_PUBLIC_WEB_URL=http://192.168.1.10:3000
   ```
3. `pnpm dev:user` (or `pnpm dev:partner`) → scan the QR code with Expo Go (phone on the same Wi-Fi).
   Not on the same network? `cd apps/mobile-user && npx expo start --tunnel`.
4. Before logging in, add your number in **Admin → Beta invites**. The 6-digit code appears on the screen (beta mode).

### Test a full ride alone
1. Admin → **Pricing**: check the starting rates (they are only placeholders chosen for the beta) → Save.
2. Book a ride in the passenger app near the map centre.
3. In a new terminal: `pnpm sim:drivers --count 3 --api http://localhost:8787 --lat <your lat> --lng <your lng>`.
   Simulated drivers accept, drive to you, start with your PIN, drive to the drop and complete. (Dev only.)

Or use a second phone with the partner app: sign up as a partner, upload photos, then approve the documents in **Admin → KYC review**, go online, and accept your own ride.

---

## 2. Put it online for friends (free)

| Piece | Free host | How |
|---|---|---|
| Database + document storage | Supabase free | As in 1B. Free projects pause after a week without use — open the dashboard to resume. |
| API | Vercel Hobby | New Project → import repo → **Root Directory `apps/api`** → Framework "Other" (build uses `vercel.json`). Add every variable from `apps/api/.env` and set `STORAGE_PROVIDER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PUBLIC_WEB_URL`, `CORS_ORIGINS` (your admin + web URLs). Settings → Functions → Region **Mumbai (bom1)**. |
| Admin | Vercel Hobby | New Project → Root `apps/admin` → env `NEXT_PUBLIC_API_URL=https://<api>.vercel.app` |
| Website | Vercel Hobby | New Project → Root `apps/web` → env `NEXT_PUBLIC_API_URL=…` |
| Android app for testers | EAS Build free tier | `cd apps/mobile-user && npx eas-cli build -p android --profile preview` → share the APK link on WhatsApp. Same for the partner app. Set `EXPO_PUBLIC_API_URL` to the Vercel API URL in `eas.json` env or EAS environment variables. |
| iPhone testers | Expo Go via `--tunnel` while your computer runs, or TestFlight later (needs Apple Developer, $99/yr) | |

Vercel Hobby is for non-commercial use; that fits a free closed beta. Move to Pro before charging anyone.

---

## 3. Everyday commands
```bash
pnpm test           # core + API tests (API tests need TEST_DATABASE_URL pointing at a Postgres+PostGIS server)
pnpm typecheck      # all packages and apps
pnpm check:sample-data   # fails if sample data from the designs sneaks into code
pnpm check:i18n          # en / te / hi have the same keys
```
API tests create and drop a database named `chaloride_test`, e.g.:
`TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/chaloride_test pnpm test`

## 4. Where things are
- Product + technical spec: `docs/SPEC.md` · Beta changes: `docs/BETA.md` · Next steps: `docs/COPILOT_TASKS.md`
- Open questions for you, your CA and your lawyer: `docs/OPEN_QUESTIONS.md`
- Rules for AI assistants working in this repo: `CLAUDE.md` (Copilot reads it too if you point it there)
