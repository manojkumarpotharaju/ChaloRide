/**
 * DEV ONLY — simulated partner phones so one person can test the whole passenger flow.
 * Creates N approved test drivers (names "Sim Driver NN"), puts them online around a point,
 * auto-accepts offers, drives to pickup, starts with the PIN (read from the dev database), drives to drop, completes.
 *
 *   pnpm sim:drivers --count 3 --api http://localhost:8787 [--lat 17.4474 --lng 78.3762] [--type auto|mini|sedan]
 *
 * Refuses to run when NODE_ENV=production.
 */
import { decodePolyline } from '@chaloride/core';
import { closeDb, db } from '../src/db';

if (process.env.NODE_ENV === 'production') { console.error('sim-drivers is for development only'); process.exit(1); }
const arg = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1]! : d; };
const API = arg('api', 'http://localhost:8787');
const COUNT = Number(arg('count', '3'));
const CENTER = { lat: Number(arg('lat', '17.4474')), lng: Number(arg('lng', '78.3762')) };
const TYPE = arg('type', 'auto') as 'auto' | 'mini' | 'sedan';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api(method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(`${API}/v1${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data: data as any };
}

async function ensureDriver(i: number): Promise<string> {
  const phone = `+9160000${String(10000 + i).slice(-5)}`;
  await db()`insert into beta_invites (phone, name, note) values (${phone}, ${`Sim Driver ${i}`}, 'dev simulator') on conflict do nothing`;
  const s = await api('POST', '/auth/otp/start', undefined, { phone, app: 'partner' });
  if (!s.data.betaCode) throw new Error(`Turn on the beta_show_otp flag for the simulator (${JSON.stringify(s.data)})`);
  const v = await api('POST', '/auth/otp/verify', undefined, { challengeId: s.data.challengeId, code: s.data.betaCode });
  const token = v.data.token as string;
  const me = await api('GET', '/me', token);
  const uid = me.data.id as string;
  await api('PATCH', '/me', token, { fullName: `Sim Driver ${String(i).padStart(2, '0')}` });
  const [p] = await db()`select status from partners where user_id = ${uid}`;
  if (p?.status !== 'approved') {
    const ptype = TYPE === 'auto' ? 'auto' : 'commercial_cab';
    const vclass = TYPE === 'auto' ? 'three_wheeler' : TYPE === 'mini' ? 'hatchback' : 'sedan';
    await db()`update partners set partner_type = ${ptype}, status = 'approved', approved_at = now() where user_id = ${uid}`;
    await db()`update vehicles set is_active = false where partner_id = ${uid}`;
    await db()`insert into vehicles (partner_id, registration_no, plate_type, vehicle_class, make_model, fuel, year, seats)
               values (${uid}, ${`TS00SM${String(1000 + i)}`}, 'yellow', ${vclass}, ${TYPE === 'auto' ? 'Simulated Auto' : 'Simulated Car'}, 'cng', 2024, ${TYPE === 'auto' ? 3 : 4})
               on conflict do nothing`;
    const docs = ptype === 'auto'
      ? ['profile_photo', 'driving_licence', 'pan', 'vehicle_rc', 'insurance', 'permit', 'photo_front', 'photo_back', 'photo_interior']
      : ['profile_photo', 'driving_licence', 'pan', 'vehicle_rc', 'insurance', 'permit', 'photo_front', 'photo_back', 'photo_interior'];
    for (const d of docs) await db()`insert into kyc_documents (partner_id, doc_type, status, valid_until) values (${uid}, ${d}, 'verified', '2035-01-01')`;
  }
  return token;
}

function towards(from: { lat: number; lng: number }, to: { lat: number; lng: number }, metres: number) {
  const dLat = to.lat - from.lat, dLng = to.lng - from.lng;
  const dist = Math.hypot(dLat * 111_000, dLng * 106_000);
  if (dist <= metres) return { ...to };
  const f = metres / dist;
  return { lat: from.lat + dLat * f, lng: from.lng + dLng * f };
}

async function runDriver(i: number) {
  const token = await ensureDriver(i);
  let pos = { lat: CENTER.lat + (Math.random() - 0.5) * 0.02, lng: CENTER.lng + (Math.random() - 0.5) * 0.02 };
  const on = await api('POST', '/driver/online', token, pos);
  if (on.status !== 200) { console.error(`driver ${i} cannot go online`, on.data); return; }
  console.info(`Sim Driver ${i} online near ${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)}`);
  for (;;) {
    const st = await api('GET', '/driver/state', token);
    const ride = st.data.activeRide;
    if (st.data.offer && !ride) {
      await sleep(2000);
      const a = await api('POST', `/driver/offers/${st.data.offer.rideId}/accept`, token);
      console.info(`Sim Driver ${i}: ${a.status === 200 ? 'accepted' : 'missed'} ride ${st.data.offer.rideId.slice(0, 8)}`);
    } else if (ride) {
      if (ride.state === 'DRIVER_ASSIGNED') {
        pos = towards(pos, ride.pickup, 120);
        await api('POST', '/driver/location', token, pos);
        if (Math.abs(pos.lat - ride.pickup.lat) < 1e-6) { await api('POST', `/driver/rides/${ride.id}/arrived`, token); console.info(`Sim Driver ${i}: arrived`); }
      } else if (ride.state === 'DRIVER_ARRIVED') {
        await sleep(4000);
        const [s] = await db()`select pin from ride_secrets where ride_id = ${ride.id}`; // dev shortcut: a real driver asks the passenger
        await api('POST', `/driver/rides/${ride.id}/start`, token, { pin: s!.pin });
        console.info(`Sim Driver ${i}: trip started`);
      } else if (ride.state === 'IN_PROGRESS') {
        const path = ride.polyline ? decodePolyline(ride.polyline) : [ride.drop];
        const next = path.find((p: { lat: number; lng: number }) => Math.hypot((p.lat - pos.lat) * 111_000, (p.lng - pos.lng) * 106_000) > 150) ?? ride.drop;
        pos = towards(pos, next, 350);
        await api('POST', '/driver/location', token, pos);
        if (Math.hypot((pos.lat - ride.drop.lat) * 111_000, (pos.lng - ride.drop.lng) * 106_000) < 200) {
          const c = await api('POST', `/driver/rides/${ride.id}/complete`, token, {});
          console.info(`Sim Driver ${i}: completed (${c.status})`);
          await api('POST', `/driver/rides/${ride.id}/rate`, token, { stars: 5, tags: ['polite'] });
        }
      }
    } else {
      pos = { lat: pos.lat + (Math.random() - 0.5) * 0.0005, lng: pos.lng + (Math.random() - 0.5) * 0.0005 };
      await api('POST', '/driver/location', token, pos);
    }
    await sleep(3000);
  }
}

console.info(`Starting ${COUNT} simulated ${TYPE} drivers against ${API}. Ctrl+C to stop.`);
process.on('SIGINT', async () => { await closeDb(); process.exit(0); });
await Promise.all(Array.from({ length: COUNT }, (_, i) => runDriver(i + 1).catch((e) => console.error(`driver ${i + 1}:`, e.message))));
