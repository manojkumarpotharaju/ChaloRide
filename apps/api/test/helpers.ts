import { createApp } from '../src/app';
import { db } from '../src/db';
import { hashPassword, newTotpSecret, sealString, totpAt } from '../src/lib/crypto';
import { clearConfigCache } from '../src/services/config';

export const app = createApp();

export async function call<T = any>(method: string, path: string, body?: unknown, token?: string): Promise<{ status: number; data: T }> {
  const res = await app.request(`/v1${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : undefined } as { status: number; data: T };
}

let phoneSeq = 9_000_000_000;
export const nextPhone = () => `+91${++phoneSeq}`;

export async function login(app: 'user' | 'partner' = 'user', opts: { name?: string; gender?: 'female' | 'male' } = {}) {
  const phone = nextPhone();
  await db()`insert into beta_invites (phone) values (${phone}) on conflict do nothing`;
  const s = await call('POST', '/auth/otp/start', { phone, app });
  if (s.status !== 200) throw new Error(`otp start ${s.status} ${JSON.stringify(s.data)}`);
  const v = await call('POST', '/auth/otp/verify', { challengeId: s.data.challengeId, code: s.data.betaCode });
  if (v.status !== 200) throw new Error(`otp verify ${v.status} ${JSON.stringify(v.data)}`);
  const token = v.data.token as string;
  await call('PATCH', '/me', { fullName: opts.name ?? 'Test Person', gender: opts.gender ?? 'male' }, token);
  const me = await call('GET', '/me', undefined, token);
  return { token, id: me.data.id as string, phone };
}

export async function adminLogin(role = 'super_admin') {
  const email = `admin-${Math.random().toString(36).slice(2)}@test.local`;
  const secret = newTotpSecret();
  await db()`insert into admin_users (email, full_name, password_hash, totp_secret_enc, role) values (${email}, 'Test Admin', ${hashPassword('correct horse battery')}, ${sealString(secret)}, ${role})`;
  const r = await call('POST', '/auth/admin/login', { email, password: 'correct horse battery', totp: totpAt(secret, Date.now()) });
  if (r.status !== 200) throw new Error(`admin login ${r.status} ${JSON.stringify(r.data)}`);
  return r.data.token as string;
}

const IMG = Buffer.alloc(300, 1).toString('base64');

/** Creates an approved partner with a vehicle near `at`. */
export async function approvedPartner(admin: string, kind: 'auto' | 'commercial_cab' = 'auto', at = { lat: 17.4474, lng: 78.3762 }, opts: { gender?: 'female' | 'male'; vehicleClass?: string } = {}) {
  const p = await login('partner', { name: 'Driver Person', gender: opts.gender });
  await call('POST', '/partner/type', { partnerType: kind }, p.token);
  const plate = `TS${String(Math.floor(Math.random() * 90) + 10)}UB${String(Math.floor(Math.random() * 9000) + 1000)}`;
  const vc = kind === 'auto' ? 'three_wheeler' : opts.vehicleClass ?? 'sedan';
  const v = await call('POST', '/partner/vehicle', { registrationNo: plate, vehicleClass: vc, makeModel: kind === 'auto' ? 'Bajaj RE' : 'Maruti Dzire', fuel: 'cng', year: 2023, seats: kind === 'auto' ? 3 : 5 }, p.token);
  if (v.status !== 200) throw new Error(`vehicle ${JSON.stringify(v.data)}`);
  const me = await call('GET', '/partner/me', undefined, p.token);
  const numbers: Record<string, string> = {
    driving_licence: `TS09${String(Date.now()).slice(-11)}`, pan: `ABCDE${String(Math.floor(Math.random() * 9000) + 1000)}F`,
    vehicle_rc: plate, insurance: `INS${Math.random().toString().slice(2, 12)}`, permit: `PRM${Math.random().toString().slice(2, 10)}`,
  };
  for (const docType of me.data.requiredDocs as string[]) {
    const r = await call('POST', '/partner/documents', { docType, number: numbers[docType], validUntil: '2030-01-01', imageBase64: IMG, mime: 'image/jpeg' }, p.token);
    if (r.status !== 200) throw new Error(`doc ${docType} ${JSON.stringify(r.data)}`);
  }
  const sub = await call('POST', '/partner/submit', {}, p.token);
  if (sub.status !== 200) throw new Error(`submit ${JSON.stringify(sub.data)}`);
  const docs = await db()`select id from kyc_documents where partner_id = ${p.id}`;
  for (const d of docs) await call('POST', `/admin/documents/${d.id}/review`, { status: 'verified' }, admin);
  if (opts.gender) await call('PATCH', `/admin/partners/${p.id}`, { kycGender: opts.gender }, admin);
  const ap = await call('POST', `/admin/partners/${p.id}/approve`, {}, admin);
  if (ap.status !== 200) throw new Error(`approve ${JSON.stringify(ap.data)}`);
  return { ...p, plate, at };
}

export async function goOnline(token: string, at: { lat: number; lng: number }) {
  const r = await call('POST', '/driver/online', at, token);
  if (r.status !== 200) throw new Error(`online ${JSON.stringify(r.data)}`);
}

export async function setSetting(key: string, value: unknown) {
  await db()`update app_settings set value = ${db().json(value as never)} where key = ${key}`;
  clearConfigCache();
}

export const HITEC = { lat: 17.4474, lng: 78.3762, address: 'HITEC City, Madhapur, Hyderabad' };
export const AMEERPET = { lat: 17.4375, lng: 78.4482, address: 'Ameerpet Metro Station, Hyderabad' };
