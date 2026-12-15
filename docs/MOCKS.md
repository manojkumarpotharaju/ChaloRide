# Mocks in use

Updated at the end of every milestone. "Mock" means the external service is replaced by an in-repo adapter behind its port (SPEC §15). Production refuses to start with a mock unless it is allow-listed here.

| Port | Beta implementation | Paid / later |
|---|---|---|
| OTP delivery | `beta_screen` (code shown in app for invited numbers) or `console` | MSG91 / Clerk (T-301) |
| Email login codes | `gmail` (dedicated Gmail account + app password, SMTP, free) · `console` (dev) · `mock` (tests) | Paid email service with own domain, or SMS (T-301) |
| Maps | `osm` (Photon + OSRM) · `fixture` for tests/offline | Google (T-304) |
| Map display | MapLibre + OpenFreeMap in WebView | react-native-maps + Google (optional) |
| Storage (KYC) | `local` (dev) · `supabase` (deployed) — files AES-256-GCM encrypted first | — |
| Push | Expo Push (free) · `mock` in tests | — |
| KYC checks | Number-format mock + manual admin review | Vendor / DigiLocker (T-307) |
| Payments | None — pay driver directly; ledger records offer subsidies | Razorpay (T-302) |
| Telephony | None — chat only | Exotel etc. (T-308) |
| Realtime | Polling | Supabase Realtime (T-305) |
| Matching timers | Lazy rounds on poll + Cloudflare daily Cron Trigger | QStash (T-306) |
| Cloud hosting | Cloudflare Workers Free + Hyperdrive, with a separate synthetic-only database | India-resident hosting before any real-user beta |
| Analytics / errors | Not wired | PostHog / Sentry free tiers (T-210, T-211) |
