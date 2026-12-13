# Accounts and keys

> **Closed beta (current):** you only need free accounts at **Supabase**, **Vercel** and **Expo** (for tester APKs), plus GitHub if you want CI.
> Everything else below is for later, when you decide to pay (see `docs/BETA.md`). Secrets you generate yourself are listed in the README.


## How access works (keeps your secrets away from me)

- **I need one thing from you: write access to a GitHub repository** (e.g. `your-org/chaloride`). Connect it to this session, or create it and give me push access. I push milestone branches and open PRs. I never push to `main`.
- **You paste every secret yourself** into GitHub Actions secrets (CI and migrations), Vercel project environment variables (web, admin, api) and EAS secrets (mobile apps). Don't paste secrets into this chat.
- I keep `.env.example` current with the variable names below. For local runs in my workspace I use mocks and local services, so I don't need your production keys.
- Use **separate projects or keys for development and production** everywhere. Only development/test keys are needed until M8.

## What to create, and when

| # | Service | When | What to create | Variables (names only) | Cost now |
|---|---|---|---|---|---|
| 1 | **GitHub** | M1 | Private repo `chaloride`; branch protection on `main` (PR + CI required) | GitHub Actions secrets hold the values below | Free |
| 2 | **Supabase** | M1 | Org + project `chaloride-dev` in **Mumbai (ap-south-1)**; later `chaloride-prod`. Enable PostGIS (I do this in a migration). | `SUPABASE_URL`, `SUPABASE_ANON_KEY` (publishable), `SUPABASE_SERVICE_ROLE_KEY` (API only), `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD`, `SUPABASE_ACCESS_TOKEN` (CI migrations) | Free. Free projects pause after a period of inactivity; fine for dev |
| 3 | **Clerk** | M1 | Application `ChaloRide` (development instance). Enable phone number + SMS code, email + password, TOTP MFA. Turn on the **Supabase integration** (Clerk dashboard → Integrations). Add a webhook endpoint (I give you the URL after the first deploy). | `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_WEBHOOK_SIGNING_SECRET`, `CLERK_DOMAIN` | Free. **Production SMS codes and MFA need Clerk Pro + per-SMS fees** (see Q-2) |
| 4 | **Vercel** | M1 | Team; import the GitHub repo three times as projects `chaloride-web` (root `apps/web`), `chaloride-admin` (`apps/admin`), `chaloride-api` (`apps/api`); function region **Mumbai (bom1)** | Same variables per project as listed in `.env.example` | Hobby is free but **non-commercial only**; Pro is required before launch |
| 5 | **Upstash** | M1 | Redis database `chaloride-dev` (Mumbai if offered, else nearest Asia region); QStash enabled | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY` | Free (500 K Redis commands/month) |
| 6 | **Expo / EAS** | M1 | Expo account + org; I create two projects (`chaloride-user`, `chaloride-partner`) | `EXPO_TOKEN` (CI), EAS project IDs (not secret) | Free plan has limited monthly cloud builds; local builds are unlimited |
| 7 | **Sentry** | M1 | Org + 5 projects (user, partner, web, admin, api). Set data region if you prefer EU. | `SENTRY_DSN_*` (per app), `SENTRY_AUTH_TOKEN` (source maps), `SENTRY_ORG` | Free developer plan |
| 8 | **PostHog** | M1 | Project `chaloride` (US or EU cloud). Disable session recording and autocapture of inputs. | `POSTHOG_KEY`, `POSTHOG_HOST` | Free tier |
| 9 | **Google Maps Platform** | M3 (create in M1 if convenient) | Google Cloud project with billing enabled (card required, India free caps apply); enable Maps SDK Android/iOS, Maps JavaScript, Places (New), Routes, Geocoding. Create **4 restricted keys**. | `GOOGLE_MAPS_SERVER_KEY` (API-restricted), `GOOGLE_MAPS_ANDROID_KEY` (package + SHA-1), `GOOGLE_MAPS_IOS_KEY` (bundle ID), `GOOGLE_MAPS_WEB_KEY` (HTTP referrers) | Free within monthly caps; set a **budget alert** at ₹500 |
| 10 | **Razorpay** | M4 | Account in **test mode**; ask Razorpay support to enable **Route** on test mode, and later VPA (UPI) settlements for Route. Webhook URL from me. | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Test mode free; live needs business KYC |
| 11 | **Resend** | M4 | Account; verify the sending domain (DNS records in Cloudflare) | `RESEND_API_KEY`, `EMAIL_FROM` | Free tier |
| 12 | **Cloudflare** | When you have the domain | Add the domain; I'll send the exact DNS records (Vercel, Resend, Clerk) | None for me | Domain cost only |
| 13 | **KYC vendor** (Q-3) | Before M8 (mock until then) | Sandbox account | `KYC_PROVIDER`, `KYC_API_KEY`, `KYC_API_SECRET` | Vendor pricing |
| 14 | **Telephony / SMS vendor** (Q-2, Q-20) | Before M8 | Sandbox; DLT entity + templates for SMS | `TELEPHONY_*`, `SMS_*` | Vendor pricing + DLT fees |
| 15 | **Apple Developer / Google Play** | M8 (or earlier for TestFlight) | Org accounts (D-U-N-S number needed for Apple org) | Handled in EAS | $99/yr Apple, $25 one-time Google |

## Secrets you generate yourself (any machine)

```bash
openssl rand -base64 32   # KYC_MASTER_KEY      – wraps per-file keys for KYC documents
openssl rand -base64 32   # PII_HASH_KEY        – HMAC for document-number duplicate checks
openssl rand -base64 32   # ANALYTICS_ID_SALT   – derives the anonymous analytics id
```
Store them only in Vercel (api project) and GitHub Actions secrets. Back up `KYC_MASTER_KEY` offline; losing it makes stored KYC files unreadable.

## Values that are not secret (send in chat)

Brand config (Q-1): domain, support email and phone, grievance officer name and email, legal entity name, address, GSTIN, CIN. Placeholders are never printed; invoices stay off until these are set.

## Provider switches (all default to `mock` in dev)

`AUTH_PROVIDER`, `MAPS_PROVIDER`, `PAYMENT_PROVIDER`, `KYC_PROVIDER`, `TELEPHONY_PROVIDER`, `SMS_PROVIDER`, `PUSH_PROVIDER`, `EMAIL_PROVIDER`, `ANALYTICS_PROVIDER`, `ERROR_PROVIDER`. Production refuses to start if any of these is `mock` without an explicit allow-list entry.
