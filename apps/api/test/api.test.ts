import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allowedPairs, bookingMachine, rideMachine, tripMachine } from '@chaloride/core';
import { createApp } from '../src/app';
import { closeDb, db } from '../src/db';
import { runDailyJobs } from '../src/routes/public';
import { clearConfigCache } from '../src/services/config';
import { env, setEnvForTests, setRuntimeEnvVars } from '../src/env';
import { hashPassword, verifyPassword } from '../src/lib/crypto';
import { sharedLimit } from '../src/lib/rate-limit';
import { mockOutbox } from '../src/ports';
import { SYNTHETIC_PHONE_ID, SYNTHETIC_PHONE_INPUT } from '@chaloride/shared';
import { adminLogin, AMEERPET, approvedPartner, call, goOnline, HITEC, login, nextPhone, setSetting } from './helpers';

let admin: string;
beforeAll(async () => {
  admin = await adminLogin();
  await db()`update state_settings set cancel_grace_sec = 0`;
  clearConfigCache();
});
afterAll(async () => { await closeDb(); });

async function freeDrivers() {
  await db()`update driver_presence set online = false, busy_ride_id = null`;
}

async function bookRide(token: string, vehicleType = 'auto', couponCode?: string) {
  const q = await call('POST', '/rides/quote', { pickup: HITEC, drop: AMEERPET, couponCode }, token);
  expect(q.status).toBe(200);
  const r = await call('POST', '/rides', { quoteId: q.data.quoteId, vehicleType, paymentMode: 'direct', couponCode }, token);
  return { quote: q.data, ride: r };
}

describe('database guarantees', () => {
  it('every table has row level security enabled', async () => {
    const rows = await db()`select tablename from pg_tables where schemaname = 'public' and tablename <> 'spatial_ref_sys' and not rowsecurity`;
    expect(rows.map((r) => r.tablename)).toEqual([]);
  });
  it('DB transition tables match the TypeScript state machines', async () => {
    for (const [table, m] of [['ride_allowed_transitions', rideMachine], ['trip_allowed_transitions', tripMachine], ['booking_allowed_transitions', bookingMachine]] as const) {
      const rows = await db().unsafe(`select from_state, to_state from ${table} order by from_state || to_state`);
      const fromDb = rows.map((r) => `${r.from_state}>${r.to_state}`).sort();
      const fromTs = allowedPairs(m as never).map(([a, b]) => `${a}>${b}`).sort();
      expect(fromDb).toEqual(fromTs);
    }
  });
  it('ledger rejects unbalanced journals and edits', async () => {
    await expect(db().begin(async (t) => {
      const [j] = await t`insert into ledger_journals (kind, ref_type, ref_id, idem_key) values ('test', 'test', gen_random_uuid(), ${'x' + Date.now()}) returning id`;
      const [a] = await t`select id from ledger_accounts where code = 'rounding'`;
      await t`insert into ledger_entries (journal_id, account_id, debit_paise) values (${j!.id}, ${a!.id}, 100)`;
    })).rejects.toThrow(/UNBALANCED/);
    await expect(db()`update audit_log set action = 'x'`).rejects.toThrow(/APPEND_ONLY/);
  });
});

describe('shared rate limits', () => {
  it('enforces concurrent requests atomically and resets an expired window', async () => {
    const key = 'test:concurrent-limit';
    const results = await Promise.all(Array.from({ length: 20 }, () => sharedLimit(key, 10, 60_000)));
    expect(results.filter(Boolean)).toHaveLength(10);
    await db()`update rate_limits set reset_at = now() - interval '1 second' where key = ${key}`;
    expect(await sharedLimit(key, 10, 60_000)).toBe(true);
  });

  it('shares admin and public limits across API instances', async () => {
    const ip = '192.0.2.77';
    const adminKey = `admin-login:${ip}`;
    const trackKey = `track:${ip}`;
    await db()`insert into rate_limits (key, n, reset_at) values
      (${adminKey}, 9, now() + interval '15 minutes'),
      (${trackKey}, 59, now() + interval '1 minute')`;
    const first = createApp();
    const second = createApp();
    const login = { email: 'nobody@test.local', password: 'not-a-real-password', totp: '123456' };
    const adminRequest = (app: ReturnType<typeof createApp>) => app.request('/v1/auth/admin/login', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify(login),
    });
    expect((await adminRequest(first)).status).toBe(401);
    expect((await adminRequest(second)).status).toBe(429);
    const trackRequest = (app: ReturnType<typeof createApp>) => app.request('/v1/public/track/invalid', { headers: { 'x-forwarded-for': ip } });
    expect((await trackRequest(first)).status).toBe(404);
    expect((await trackRequest(second)).status).toBe(429);
  });

  it('keeps synthetic-only limits independent of the shared table', async () => {
    const previous = env().SYNTHETIC_DATA_ONLY;
    const ip = '192.0.2.78';
    try {
      setEnvForTests({ SYNTHETIC_DATA_ONLY: true });
      const app = createApp();
      const request = () => app.request('/v1/auth/admin/login', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
        body: JSON.stringify({ email: 'nobody@test.local', password: 'not-a-real-password', totp: '123456' }),
      });
      for (let i = 0; i < 10; i++) expect((await request()).status).toBe(401);
      expect((await request()).status).toBe(429);
      const rows = await db()`select key from rate_limits where key = ${`admin-login:${ip}`}`;
      expect(rows).toHaveLength(0);
    } finally {
      setEnvForTests({ SYNTHETIC_DATA_ONLY: previous });
    }
  });

  it('removes expired counters without deleting active windows', async () => {
    await db()`insert into rate_limits (key, n, reset_at) values
      ('test:expired-limit', 1, now() - interval '1 second'),
      ('test:active-limit', 1, now() + interval '1 hour')`;
    await runDailyJobs();
    const rows = await db()`select key from rate_limits where key in ('test:expired-limit', 'test:active-limit')`;
    expect(rows.map((row) => row.key)).toEqual(['test:active-limit']);
  });
});

describe('auth (closed beta)', () => {
  it('rejects numbers that are not invited', async () => {
    const r = await call('POST', '/auth/otp/start', { phone: nextPhone(), app: 'user' });
    expect(r.status).toBe(403);
    expect(r.data.error.code).toBe('NOT_INVITED');
  });
  it('6-digit code, wrong code counted, right code signs in', async () => {
    const phone = nextPhone();
    await db()`insert into beta_invites (phone) values (${phone})`;
    const s = await call('POST', '/auth/otp/start', { phone: phone.slice(3), app: 'user' });
    expect(s.data.betaCode).toMatch(/^\d{6}$/);
    const wrong = s.data.betaCode === '000000' ? '111111' : '000000';
    expect((await call('POST', '/auth/otp/verify', { challengeId: s.data.challengeId, code: wrong })).status).toBe(400);
    const ok = await call('POST', '/auth/otp/verify', { challengeId: s.data.challengeId, code: s.data.betaCode });
    expect(ok.status).toBe(200);
    expect((await call('GET', '/me', undefined, ok.data.token)).data.phone).toBe(phone);
    // code cannot be reused
    expect((await call('POST', '/auth/otp/verify', { challengeId: s.data.challengeId, code: s.data.betaCode })).status).toBe(400);
  });
  it('admin login needs the authenticator code', async () => {
    const r = await call('POST', '/auth/admin/login', { email: 'nobody@test.local', password: 'whatever-long', totp: '123456' });
    expect(r.status).toBe(401);
  });
});

describe('email login codes', () => {
  const lastCode = (to: string) => {
    const msg = [...mockOutbox].reverse().find((m) => m.to === to);
    return msg?.text.match(/\b(\d{6})\b/)?.[1];
  };
  let seq = 0;
  const nextEmail = () => `tester${Date.now()}${++seq}@example.com`;

  it('invited number signs up by email; code is single-use and stored only as a keyed hash', async () => {
    const phone = nextPhone();
    const email = nextEmail();
    await db()`insert into beta_invites (phone) values (${phone})`;
    const s = await call('POST', '/auth/email/start', { email: email.toUpperCase(), phone: phone.slice(3), app: 'user' });
    expect(s.status).toBe(200);
    expect(s.data.betaCode).toBeNull();
    const code = lastCode(email)!;
    expect(code).toMatch(/^\d{6}$/);
    const [ch] = await db()`select code_hash, email, channel from otp_challenges where id = ${s.data.challengeId}`;
    expect(ch).toMatchObject({ email, channel: 'email' });
    expect(ch!.code_hash).not.toContain(code);
    const wrong = code === '000000' ? '111111' : '000000';
    expect((await call('POST', '/auth/otp/verify', { challengeId: s.data.challengeId, code: wrong })).status).toBe(400);
    const ok = await call('POST', '/auth/otp/verify', { challengeId: s.data.challengeId, code });
    expect(ok.status).toBe(200);
    expect(ok.data.isNewUser).toBe(true);
    const me = await call('GET', '/me', undefined, ok.data.token);
    expect(me.data).toMatchObject({ phone, email });
    expect((await call('POST', '/auth/otp/verify', { challengeId: s.data.challengeId, code })).status).toBe(400);

    // returning user: same email + phone gets a new code and the same account
    const again = await call('POST', '/auth/email/start', { email, phone, app: 'user' });
    const back = await call('POST', '/auth/otp/verify', { challengeId: again.data.challengeId, code: lastCode(email)! });
    expect(back.status).toBe(200);
    expect(back.data.isNewUser).toBe(false);
    expect((await call('GET', '/me', undefined, back.data.token)).data.id).toBe(me.data.id);
  });

  it('gives the same answer and sends nothing for uninvited, mismatched or taken numbers', async () => {
    const invited = nextPhone();
    const email = nextEmail();
    await db()`insert into beta_invites (phone) values (${invited})`;
    const first = await call('POST', '/auth/email/start', { email, phone: invited, app: 'user' });
    await call('POST', '/auth/otp/verify', { challengeId: first.data.challengeId, code: lastCode(email)! });
    const before = mockOutbox.length;

    const cases = [
      { email: nextEmail(), phone: nextPhone() }, // not invited
      { email, phone: nextPhone() }, // registered email, wrong number
      { email: nextEmail(), phone: invited }, // number already has an account
    ];
    for (const c of cases) {
      const r = await call('POST', '/auth/email/start', { ...c, app: 'user' });
      expect(r.status).toBe(200);
      expect(Object.keys(r.data).sort()).toEqual(['betaCode', 'challengeId', 'digits', 'expiresInS']);
      expect((await call('POST', '/auth/otp/verify', { challengeId: r.data.challengeId, code: '123456' })).status).toBe(400);
    }
    expect(mockOutbox.length).toBe(before);
  });

  it('locks a challenge after 5 wrong codes and limits codes per address', async () => {
    const phone = nextPhone();
    const email = nextEmail();
    await db()`insert into beta_invites (phone) values (${phone})`;
    const s = await call('POST', '/auth/email/start', { email, phone, app: 'user' });
    const code = lastCode(email)!;
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await call('POST', '/auth/otp/verify', { challengeId: s.data.challengeId, code: wrong });
    expect((await call('POST', '/auth/otp/verify', { challengeId: s.data.challengeId, code })).status).toBe(429);
    for (let i = 0; i < 4; i++) expect((await call('POST', '/auth/email/start', { email, phone, app: 'user' })).status).toBe(200);
    expect((await call('POST', '/auth/email/start', { email, phone, app: 'user' })).status).toBe(429);
  });

  it('marks the challenge unusable when the email cannot be sent', async () => {
    const phone = nextPhone();
    const email = nextEmail();
    await db()`insert into beta_invites (phone) values (${phone})`;
    const original = mockOutbox.push;
    mockOutbox.push = () => { throw new Error('smtp down'); };
    try {
      const r = await call('POST', '/auth/email/start', { email, phone, app: 'user' });
      expect(r.status).toBe(502);
      expect(r.data.error.code).toBe('EMAIL_SEND_FAILED');
    } finally {
      mockOutbox.push = original;
    }
    const [open] = await db()`select count(*)::int n from otp_challenges where email = ${email} and consumed_at is null`;
    expect(open!.n).toBe(0);
  });

  it('is disabled in synthetic-only mode and when no email provider is set', async () => {
    const previous = { s: env().SYNTHETIC_DATA_ONLY, p: env().EMAIL_PROVIDER };
    try {
      setEnvForTests({ SYNTHETIC_DATA_ONLY: true });
      expect((await call('POST', '/auth/email/start', { email: nextEmail(), phone: nextPhone(), app: 'user' })).status).toBe(403);
      setEnvForTests({ SYNTHETIC_DATA_ONLY: false, EMAIL_PROVIDER: 'none' });
      expect((await call('POST', '/auth/email/start', { email: nextEmail(), phone: nextPhone(), app: 'user' })).status).toBe(503);
    } finally {
      setEnvForTests({ SYNTHETIC_DATA_ONLY: previous.s, EMAIL_PROVIDER: previous.p });
    }
  });
});

describe('synthetic-only authentication', () => {
  it('rejects test-only OTP delivery in real-user production', () => {
    const production = {
      NODE_ENV: 'production',
      STORAGE_PROVIDER: 'supabase',
      SUPABASE_URL: 'https://example.invalid',
      SUPABASE_SERVICE_ROLE_KEY: 'test-key',
    };
    try {
      for (const provider of ['beta_screen', 'console']) {
        setRuntimeEnvVars({ ...production, SYNTHETIC_DATA_ONLY: 'false', OTP_PROVIDER: provider });
        expect(() => env()).toThrow(/requires email login codes/);
      }
      setRuntimeEnvVars({ ...production, SYNTHETIC_DATA_ONLY: 'false', EMAIL_PROVIDER: 'gmail' });
      expect(() => env()).toThrow(/GMAIL_USER and GMAIL_APP_PASSWORD/);
      setRuntimeEnvVars({ ...production, SYNTHETIC_DATA_ONLY: 'false', EMAIL_PROVIDER: 'gmail', GMAIL_USER: 'codes@example.com', GMAIL_APP_PASSWORD: 'app-password' });
      expect(env().EMAIL_PROVIDER).toBe('gmail');
      setRuntimeEnvVars({ ...production, SYNTHETIC_DATA_ONLY: 'true', EMAIL_PROVIDER: 'gmail', GMAIL_USER: 'codes@example.com', GMAIL_APP_PASSWORD: 'app-password' });
      expect(() => env()).toThrow(/must not send email/);
      setRuntimeEnvVars({ ...production, SYNTHETIC_DATA_ONLY: 'true', OTP_PROVIDER: 'beta_screen' });
      expect(env().SYNTHETIC_DATA_ONLY).toBe(true);
      setRuntimeEnvVars({ NODE_ENV: 'development', SYNTHETIC_DATA_ONLY: 'false', OTP_PROVIDER: 'beta_screen' });
      expect(env().NODE_ENV).toBe('development');
    } finally {
      setRuntimeEnvVars({});
    }
  });

  it('blocks document uploads in synthetic-only mode', async () => {
    const partner = await login('partner');
    const previous = env().SYNTHETIC_DATA_ONLY;
    try {
      setEnvForTests({ SYNTHETIC_DATA_ONLY: true });
      const response = await call('POST', '/partner/documents', {}, partner.token);
      expect(response.status).toBe(403);
    } finally {
      setEnvForTests({ SYNTHETIC_DATA_ONLY: previous });
    }
  });

  it('accepts test hashes only when synthetic-only mode is enabled', async () => {
    const previous = env().SYNTHETIC_DATA_ONLY;
    try {
      setEnvForTests({ SYNTHETIC_DATA_ONLY: false });
      const regularHash = hashPassword('a synthetic test password');
      setEnvForTests({ SYNTHETIC_DATA_ONLY: true });
      const testHash = hashPassword('a synthetic test password');

      expect(testHash.startsWith('scrypt-test$')).toBe(true);
      expect(verifyPassword('a synthetic test password', testHash)).toBe(true);
      expect(verifyPassword('a synthetic test password', regularHash)).toBe(false);

      setEnvForTests({ SYNTHETIC_DATA_ONLY: false });
      expect(verifyPassword('a synthetic test password', testHash)).toBe(false);
      expect(verifyPassword('a synthetic test password', regularHash)).toBe(true);

      setEnvForTests({ SYNTHETIC_DATA_ONLY: true });
      expect((await call('POST', '/public/invite-request', { name: 'Test User', phone: '9000000000', roleWanted: 'passenger' })).status).toBe(403);
      expect((await call('POST', '/public/deletion-request', { phone: '9000000000' })).status).toBe(403);
    } finally {
      setEnvForTests({ SYNTHETIC_DATA_ONLY: previous });
    }
  });

  it('requires an explicit invite even when the beta invite setting is off', async () => {
    const [current] = await db()`select enabled from feature_flags where key = 'beta_invite_only'`;
    const previous = env().SYNTHETIC_DATA_ONLY;
    try {
      await db()`update feature_flags set enabled = false where key = 'beta_invite_only'`;
      clearConfigCache();
      setEnvForTests({ SYNTHETIC_DATA_ONLY: true });
      const realPhone = await call('POST', '/auth/otp/start', { phone: nextPhone(), app: 'user' });
      expect(realPhone.status).toBe(400);
      const notInvited = await call('POST', '/auth/otp/start', { phone: SYNTHETIC_PHONE_INPUT, app: 'user' });
      expect(notInvited.status).toBe(403);
      await db()`insert into beta_invites (phone) values (${SYNTHETIC_PHONE_ID}) on conflict do nothing`;
      const syntheticPhone = await call('POST', '/auth/otp/start', { phone: SYNTHETIC_PHONE_INPUT, app: 'user' });
      expect(syntheticPhone.status).toBe(200);
      expect(syntheticPhone.data.betaCode).toMatch(/^\d{6}$/);
      const [challenge] = await db()`select phone from otp_challenges where phone = ${SYNTHETIC_PHONE_ID} order by created_at desc limit 1`;
      expect(challenge?.phone).toBe(SYNTHETIC_PHONE_ID);
    } finally {
      await db()`delete from otp_challenges where phone = ${SYNTHETIC_PHONE_ID}`;
      await db()`delete from beta_invites where phone = ${SYNTHETIC_PHONE_ID}`;
      await db()`update feature_flags set enabled = ${current?.enabled ?? true} where key = 'beta_invite_only'`;
      clearConfigCache();
      setEnvForTests({ SYNTHETIC_DATA_ONLY: previous });
    }
  });
});

describe('partner KYC', () => {
  it('refuses Aadhaar numbers and approval with unverified documents', async () => {
    const p = await login('partner');
    await call('POST', '/partner/type', { partnerType: 'auto' }, p.token);
    const r = await call('POST', '/partner/documents', { docType: 'pan', number: '1234 5678 9012', imageBase64: Buffer.alloc(300).toString('base64'), mime: 'image/jpeg' }, p.token);
    expect(r.status).toBe(400);
    expect(r.data.error.message).toMatch(/Aadhaar/);
    const ap = await call('POST', `/admin/partners/${p.id}/approve`, {}, admin);
    expect(ap.status).toBe(400);
  });
  it('documents are encrypted at rest and decryptable only via admin', async () => {
    const d = await approvedPartner(admin);
    const [doc] = await db()`select id, storage_key from kyc_documents where partner_id = ${d.id} limit 1`;
    const { readFile } = await import('node:fs/promises');
    const raw = await readFile(`/tmp/chaloride-test-storage/${doc!.storage_key}`);
    expect(raw.subarray(0, 4).toString()).toBe('CRK1');
    const res = await (await import('./helpers')).app.request(`/v1/admin/documents/${doc!.id}/file`, { headers: { Authorization: `Bearer ${admin}` } });
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).equals(Buffer.alloc(300, 1))).toBe(true);
  });
  it('expired insurance blocks going online', async () => {
    const d = await approvedPartner(admin);
    await db()`update kyc_documents set valid_until = '2020-01-01' where partner_id = ${d.id} and doc_type = 'insurance'`;
    await runDailyJobs();
    const r = await call('POST', '/driver/online', HITEC, d.token);
    expect(r.status).toBe(403);
    expect(r.data.error.details).toContain('doc_expired:insurance');
  });
  it('a KYC reviewer cannot change pricing', async () => {
    const reviewer = await adminLogin('kyc_reviewer');
    expect((await call('GET', '/admin/pricing', undefined, reviewer)).status).toBe(403);
  });
});

describe('city ride end to end', () => {
  it('book → offer → accept → arrive → PIN → complete → rate', async () => {
    await freeDrivers();
    const d = await approvedPartner(admin);
    await goOnline(d.token, { lat: 17.4480, lng: 78.3770 });
    const p = await login('user');
    const { quote, ride } = await bookRide(p.token);
    expect(quote.options.length).toBeGreaterThan(0);
    expect(quote.options.every((o: any) => o.fare.platformFeePaise === 0)).toBe(true);
    expect(quote.options.find((o: any) => o.vehicleType === 'bike')).toBeUndefined(); // fix 10
    expect(ride.status).toBe(201);
    expect(ride.data.state).toBe('SEARCHING');
    expect(ride.data.pin).toMatch(/^\d{4}$/);
    const pin = ride.data.pin as string;

    const st = await call('GET', '/driver/state', undefined, d.token);
    expect(st.data.offer.rideId).toBe(ride.data.id);
    expect(st.data.offer.paymentMode).toBe('direct');

    const acc = await call('POST', `/driver/offers/${ride.data.id}/accept`, {}, d.token);
    expect(acc.status).toBe(200);
    expect(acc.data.pin).toBeUndefined(); // fix 1: the driver never sees the PIN

    expect((await call('POST', `/driver/rides/${ride.data.id}/start`, { pin }, d.token)).status).toBe(409); // not arrived yet
    expect((await call('POST', `/driver/rides/${ride.data.id}/arrived`, {}, d.token)).status).toBe(200);
    const wrong = pin === '0000' ? '1111' : '0000';
    expect((await call('POST', `/driver/rides/${ride.data.id}/start`, { pin: wrong }, d.token)).status).toBe(400);
    expect((await call('POST', `/driver/rides/${ride.data.id}/start`, { pin }, d.token)).data.state).toBe('IN_PROGRESS');

    expect((await call('POST', `/driver/rides/${ride.data.id}/complete`, {}, d.token)).status).toBe(400); // far from drop
    await call('POST', '/driver/location', { lat: AMEERPET.lat, lng: AMEERPET.lng }, d.token);
    const done = await call('POST', `/driver/rides/${ride.data.id}/complete`, {}, d.token);
    expect(done.data.state).toBe('COMPLETED');

    expect((await call('POST', `/rides/${ride.data.id}/rate`, { stars: 5, tags: ['polite'] }, p.token)).status).toBe(200);
    expect((await call('POST', `/rides/${ride.data.id}/rate`, { stars: 4 }, p.token)).status).toBe(409);
    expect((await call('POST', `/driver/rides/${ride.data.id}/rate`, { stars: 5 }, d.token)).status).toBe(200);
    const hist = await call('GET', '/rides', undefined, p.token);
    expect(hist.data.items[0].state).toBe('COMPLETED');
    const earn = await call('GET', '/driver/earnings?days=1', undefined, d.token);
    expect(earn.data.daily[0].trips).toBe(1);
    expect(earn.data.daily[0].fee_paise).toBe(0);
  });

  it('exactly one of 30 concurrent drivers wins the ride', async () => {
    await freeDrivers();
    await setSetting('offers_per_round', 30);
    try {
      const drivers = [];
      for (let i = 0; i < 30; i++) drivers.push(await approvedPartner(admin));
      for (const d of drivers) await goOnline(d.token, { lat: 17.4470 + Math.random() * 0.002, lng: 78.3760 + Math.random() * 0.002 });
      const p = await login('user');
      const { ride } = await bookRide(p.token);
      const offered = await db()`select count(*)::int n from ride_offers where ride_id = ${ride.data.id}`;
      expect(offered[0]!.n).toBe(30);
      const results = await Promise.all(drivers.map((d) => call('POST', `/driver/offers/${ride.data.id}/accept`, {}, d.token)));
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(29);
      const [busy] = await db()`select count(*)::int n from driver_presence where busy_ride_id = ${ride.data.id}`;
      expect(busy!.n).toBe(1);
    } finally {
      await setSetting('offers_per_round', 3);
    }
  }, 300_000);

  it('DB trigger blocks skipping states even outside the API', async () => {
    const p = await login('user');
    await freeDrivers();
    const { ride } = await bookRide(p.token);
    await expect(db()`update rides set state = 'COMPLETED' where id = ${ride.data.id}`).rejects.toThrow(/ILLEGAL_TRANSITION/);
  });

  it('cancellation: free before assignment, 10 % up to ₹100 after, added to the next ride', async () => {
    await freeDrivers();
    const p = await login('user');
    const first = await bookRide(p.token);
    const c1 = await call('POST', `/rides/${first.ride.data.id}/cancel`, { reason: 'changed_plans' }, p.token);
    expect(c1.data.feePaise).toBe(0);

    const d = await approvedPartner(admin);
    await goOnline(d.token, { lat: 17.4480, lng: 78.3770 });
    const second = await bookRide(p.token);
    await call('POST', `/driver/offers/${second.ride.data.id}/accept`, {}, d.token);
    const c2 = await call('POST', `/rides/${second.ride.data.id}/cancel`, { reason: 'changed_plans' }, p.token);
    const fare = second.ride.data.fare.farePaise as number;
    expect(c2.data.feePaise).toBe(Math.min(Math.round(fare * 0.1), 10_000));

    const third = await bookRide(p.token);
    expect(third.ride.data.outstandingFeePaise).toBe(c2.data.feePaise);
    expect(third.ride.data.totalPaise).toBe(third.ride.data.fare.totalPaise + c2.data.feePaise);
    await call('POST', `/rides/${third.ride.data.id}/cancel`, { reason: 'driver_late' }, p.token);
  });

  it('driver cancel sends the ride back to searching and excludes that driver', async () => {
    await freeDrivers();
    const d = await approvedPartner(admin);
    await goOnline(d.token, { lat: 17.4480, lng: 78.3770 });
    const p = await login('user');
    const { ride } = await bookRide(p.token);
    expect((await call('POST', `/driver/offers/${ride.data.id}/accept`, {}, d.token)).status).toBe(200);
    expect((await call('POST', `/driver/rides/${ride.data.id}/cancel`, { reason: 'vehicle_issue' }, d.token)).status).toBe(200);
    const v = await call('GET', `/rides/${ride.data.id}`, undefined, p.token);
    expect(v.data.state).toBe('SEARCHING');
    const st = await call('GET', '/driver/state', undefined, d.token);
    expect(st.data.offer?.rideId).not.toBe(ride.data.id);
    await call('POST', `/rides/${ride.data.id}/cancel`, { reason: 'changed_plans' }, p.token);
  });
});

describe('offers and ledger', () => {
  it('a coupon with budget 0 is off; with budget it subsidises the driver via the ledger', async () => {
    await freeDrivers();
    const p = await login('user');
    const off = await bookRide(p.token, 'auto', 'WELCOME50');
    expect(off.ride.status).toBe(400);
    await db()`update coupons set budget_paise = 100000 where code = 'WELCOME50'`;
    const d = await approvedPartner(admin);
    await goOnline(d.token, { lat: 17.4480, lng: 78.3770 });
    const { ride } = await bookRide(p.token, 'auto', 'WELCOME50');
    expect(ride.status).toBe(201);
    const discount = ride.data.fare.couponDiscountPaise as number;
    expect(discount).toBeGreaterThan(0);
    expect(discount).toBeLessThanOrEqual(5000);
    await call('POST', `/driver/offers/${ride.data.id}/accept`, {}, d.token);
    await call('POST', `/driver/rides/${ride.data.id}/arrived`, {}, d.token);
    await call('POST', `/driver/rides/${ride.data.id}/start`, { pin: ride.data.pin }, d.token);
    await call('POST', '/driver/location', { lat: AMEERPET.lat, lng: AMEERPET.lng }, d.token);
    await call('POST', `/driver/rides/${ride.data.id}/complete`, {}, d.token);
    const earn = await call('GET', '/driver/earnings', undefined, d.token);
    expect(earn.data.platformOwesYouPaise).toBe(discount);
    const fin = await call('GET', '/admin/finance', undefined, admin);
    expect(fin.data.payables.find((x: any) => x.driver_id === d.id).balance_paise).toBe(discount);
    expect((await call('POST', `/admin/finance/payouts/${d.id}`, { amountPaise: discount + 1, reference: 'UPI123' }, admin)).status).toBe(400);
    expect((await call('POST', `/admin/finance/payouts/${d.id}`, { amountPaise: discount, reference: 'UPI123' }, admin)).status).toBe(200);
    expect((await call('GET', '/driver/earnings', undefined, d.token)).data.platformOwesYouPaise).toBe(0);
  });
  it('pricing rejects a platform fee that leaves drivers under 80 %', async () => {
    const pr = await call('GET', '/admin/pricing', undefined, admin);
    const body = {
      cityId: pr.data.cityId,
      stateSettings: { ...pr.data.stateSettings },
      outstation: { commercialMinPaisePerKm: 150, commercialMaxPaisePerKm: 350, fuelHatchbackPaisePerKm: 700, fuelSedanPaisePerKm: 800, fuelSuvPaisePerKm: 1000, privateMaxTripsPerDay: 1, minSubRoutePricePaise: 5000, routeBufferM: 3000, requestHoldMin: 30 },
      rateCards: pr.data.rateCards.map((r: any) => ({ ...r, commissionBp: r.vehicleType === 'auto' ? 2500 : 0 })),
    };
    const r = await call('PUT', '/admin/pricing', body, admin);
    expect(r.status).toBe(400);
    expect(r.data.error.message).toMatch(/80/);
  });
});

describe('outstation', () => {
  const LB = { name: 'LB Nagar Metro', lat: 17.3486, lng: 78.5476, address: 'LB Nagar, Hyderabad' };
  const SRY = { name: 'Suryapet', lat: 17.14, lng: 79.62, address: 'Suryapet, Telangana' };
  const VJA = { name: 'Vijayawada Bus Station', lat: 16.5097, lng: 80.6185, address: 'Vijayawada, Andhra Pradesh' };
  const tomorrow = () => { const d = new Date(Date.now() + 26 * 3600_000); d.setUTCHours(1, 0, 0, 0); return d; };
  const dateStr = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

  async function publish(driverToken: string, extra: Record<string, unknown> = {}) {
    const prev = await call('POST', '/outstation/trips/price-preview', { stops: [LB, SRY, VJA], seats: 3, tollsPaise: 0 }, driverToken);
    expect(prev.status).toBe(200);
    const price = Math.round(((prev.data.minPaise + prev.data.maxPaise) / 2) / 500) * 500;
    const r = await call('POST', '/outstation/trips', { stops: [LB, SRY, VJA], departureAt: tomorrow().toISOString(), seats: 3, pricePerSeatPaise: price, tollsPaise: 0, instantBook: true, womenOnly: false, ...extra }, driverToken);
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    return r.data.id as string;
  }

  it('sub-route search, per-segment seats, and no overselling', async () => {
    const d = await approvedPartner(admin, 'commercial_cab', HITEC);
    const tripId = await publish(d.token);
    const a = await login('user'), b = await login('user'), c = await login('user');
    const s = await call('GET', `/outstation/search?fromLat=${LB.lat}&fromLng=${LB.lng}&toLat=${SRY.lat}&toLng=${SRY.lng}&date=${dateStr(tomorrow())}&seats=1`, undefined, a.token);
    const hit = s.data.items.find((x: any) => x.tripId === tripId);
    expect(hit.fromSeq).toBe(0);
    expect(hit.toSeq).toBe(1);
    // wrong direction finds nothing
    const back = await call('GET', `/outstation/search?fromLat=${SRY.lat}&fromLng=${SRY.lng}&toLat=${LB.lat}&toLng=${LB.lng}&date=${dateStr(tomorrow())}&seats=1`, undefined, a.token);
    expect(back.data.items.find((x: any) => x.tripId === tripId)).toBeUndefined();

    expect((await call('POST', `/outstation/trips/${tripId}/book`, { fromSeq: 0, toSeq: 1, seats: 3, idemKey: 'a-' + Date.now() }, a.token)).status).toBe(201);
    expect((await call('POST', `/outstation/trips/${tripId}/book`, { fromSeq: 1, toSeq: 2, seats: 2, idemKey: 'b-' + Date.now() }, b.token)).status).toBe(201);
    const full = await call('POST', `/outstation/trips/${tripId}/book`, { fromSeq: 0, toSeq: 2, seats: 1, idemKey: 'c-' + Date.now() }, c.token);
    expect(full.status).toBe(409);
    expect(full.data.error.code).toBe('SEATS_UNAVAILABLE');
    const segs = await db()`select seq, seats_booked from trip_segments where trip_id = ${tripId} order by seq`;
    expect(segs.map((x) => x.seats_booked)).toEqual([3, 2]);
  });

  it('30 parallel bookings on a 3-seat trip: exactly 3 succeed', async () => {
    const d = await approvedPartner(admin, 'commercial_cab', HITEC);
    const tripId = await publish(d.token);
    const users = [];
    for (let i = 0; i < 30; i++) users.push(await login('user'));
    const res = await Promise.all(users.map((u, i) => call('POST', `/outstation/trips/${tripId}/book`, { fromSeq: i % 2, toSeq: 2, seats: 1, idemKey: `p${i}-${Date.now()}` }, u.token)));
    expect(res.filter((r) => r.status === 201).length).toBe(3);
    const segs = await db()`select seats_booked, seats_total from trip_segments where trip_id = ${tripId}`;
    for (const s of segs) expect(s.seats_booked).toBeLessThanOrEqual(s.seats_total as number);
  });

  it('boarding needs the passenger PIN, which the driver never receives', async () => {
    const d = await approvedPartner(admin, 'commercial_cab', HITEC);
    const tripId = await publish(d.token, { instantBook: false });
    const a = await login('user');
    const bk = await call('POST', `/outstation/trips/${tripId}/book`, { fromSeq: 0, toSeq: 2, seats: 1, idemKey: 'pin-' + Date.now() }, a.token);
    expect((await call('GET', `/outstation/bookings/${bk.data.id}`, undefined, a.token)).data.state).toBe('REQUESTED');
    await call('POST', `/outstation/bookings/${bk.data.id}/accept`, {}, d.token);
    const mine = await call('GET', `/outstation/bookings/${bk.data.id}`, undefined, a.token);
    expect(mine.data.pin).toMatch(/^\d{4}$/);
    const driverView = await call('GET', `/outstation/my-trips/${tripId}`, undefined, d.token);
    expect(JSON.stringify(driverView.data)).not.toContain(`"pin":"${mine.data.pin}"`);
    expect(driverView.data.bookings[0].pin).toBeUndefined();
    const wrong = mine.data.pin === '0000' ? '1111' : '0000';
    expect((await call('POST', `/outstation/bookings/${bk.data.id}/board`, { pin: wrong }, d.token)).status).toBe(400);
    expect((await call('POST', `/outstation/bookings/${bk.data.id}/board`, { pin: mine.data.pin }, d.token)).status).toBe(200);
  });

  it('private car sharing is off by default and enforced by the API', async () => {
    const d = await approvedPartner(admin, 'commercial_cab', HITEC);
    await db()`update partners set partner_type = 'private_car' where user_id = ${d.id}`;
    const r = await call('POST', '/outstation/trips', { stops: [LB, SRY], departureAt: tomorrow().toISOString(), seats: 2, pricePerSeatPaise: 30000 }, d.token);
    expect(r.status).toBe(403);
  });

  it('women-only trips are invisible to others; "Women-Only" filter shows only them', async () => {
    const w = await approvedPartner(admin, 'commercial_cab', HITEC, { gender: 'female' });
    const tripId = await publish(w.token, { womenOnly: true });
    const man = await login('user', { gender: 'male' });
    const woman = await login('user', { gender: 'female' });
    const q = `/outstation/search?fromLat=${LB.lat}&fromLng=${LB.lng}&toLat=${VJA.lat}&toLng=${VJA.lng}&date=${dateStr(tomorrow())}&seats=1`;
    expect((await call('GET', q, undefined, man.token)).data.items.find((x: any) => x.tripId === tripId)).toBeUndefined();
    const all = await call('GET', q, undefined, woman.token);
    expect(all.data.items.find((x: any) => x.tripId === tripId)).toBeDefined();
    const only = await call('GET', q + '&womenOnly=true', undefined, woman.token);
    expect(only.data.items.length).toBeGreaterThan(0);
    expect(only.data.items.every((x: any) => x.womenOnly)).toBe(true);
  });
});

describe('safety & chat', () => {
  it('SOS logs actions, share link shows no phone numbers, chat masks numbers', async () => {
    await freeDrivers();
    const d = await approvedPartner(admin);
    await goOnline(d.token, { lat: 17.4480, lng: 78.3770 });
    const p = await login('user');
    await call('POST', '/me/contacts', { name: 'Sister', phone: '9876543210', mode: 'sos_only' }, p.token);
    const { ride } = await bookRide(p.token);
    await call('POST', `/driver/offers/${ride.data.id}/accept`, {}, d.token);
    const sos = await call('POST', '/safety/sos', { rideId: ride.data.id, lat: 17.44, lng: 78.38 }, p.token);
    expect(sos.status).toBe(200);
    expect(sos.data.emergencyNumber).toBe('112');
    await call('POST', `/safety/sos/${sos.data.sosId}/action`, { action: 'call_112_tapped' }, p.token);
    const console_ = await call('GET', '/admin/sos', undefined, admin);
    expect(console_.data.items.find((s: any) => s.id === sos.data.sosId).status).toBe('open');
    await call('POST', `/admin/sos/${sos.data.sosId}/action`, { action: 'admin_called_112', note: 'Called 112 at desk' }, admin);
    const acts = await db()`select action from sos_actions where sos_id = ${sos.data.sosId} order by id`;
    expect(acts.map((a) => a.action)).toEqual(['raised', 'call_112_tapped', 'admin_called_112']);

    const token = (sos.data.shareUrl as string).split('/track/')[1];
    const pub = await call('GET', `/public/track/${token}`);
    expect(pub.status).toBe(200);
    expect(JSON.stringify(pub.data)).not.toMatch(/\+91\d{10}/);
    expect((await call('GET', '/public/track/not-a-real-token-xxxxxxxxxxxx')).status).toBe(410); // unknown and expired look the same

    const sent = await call('POST', `/safety/chat/ride/${ride.data.id}`, { body: 'call me on 98765 43210 please' }, p.token);
    expect(sent.data.body).not.toContain('98765');
    const other = await login('user');
    expect((await call('GET', `/safety/chat/ride/${ride.data.id}`, undefined, other.token)).status).toBe(404);
  });
});
