import { Hono } from 'hono';
import { ChatSend, CreateShare, CreateTicket, RaiseSos, SosUserAction, TicketReply } from '@chaloride/shared';
import { db, pointWkt, tx } from '../db';
import { env } from '../env';
import { bad, conflict, notFound } from '../lib/errors';
import { humanCode, randomToken, sha256 } from '../lib/crypto';
import { body, uuidParam } from '../lib/http';
import { requireFixtureLocations } from '../lib/synthetic-location';
import { requireUser, type AppVars } from '../services/auth';
import { notifyKey } from '../services/common';
import { setting } from '../services/config';

export const safetyRoutes = new Hono<{ Variables: AppVars }>();
safetyRoutes.use('*', requireUser);

async function participantRole(uid: string, ref: { rideId?: string; bookingId?: string }): Promise<'passenger' | 'driver'> {
  if (ref.rideId) {
    const [r] = await db()`select passenger_id, driver_id from rides where id = ${ref.rideId}`;
    if (r?.passenger_id === uid) return 'passenger';
    if (r?.driver_id === uid) return 'driver';
  } else if (ref.bookingId) {
    const [b] = await db()`select b.passenger_id, t.driver_id from bookings b join trips t on t.id = b.trip_id where b.id = ${ref.bookingId}`;
    if (b?.passenger_id === uid) return 'passenger';
    if (b?.driver_id === uid) return 'driver';
  }
  throw notFound('Trip');
}

/* ---------------- SOS (3.4, 8.5). No police integration: the app offers "Call 112" and logs the tap (fix 5). ---------------- */
safetyRoutes.post('/sos', async (c) => {
  const b = await body(c, RaiseSos);
  if (b.lat !== undefined && b.lng !== undefined) requireFixtureLocations({ lat: b.lat, lng: b.lng });
  const uid = c.get('user').id;
  if (!b.rideId && !b.bookingId) throw bad('TRIP_REQUIRED', 'SOS needs an active trip');
  const role = await participantRole(uid, b);
  const loc = b.lat !== undefined && b.lng !== undefined ? pointWkt({ lat: b.lat, lng: b.lng }) : null;
  const id = await tx(async (t) => {
    const [existing] = await t`select id from sos_events where raised_by = ${uid} and status in ('open','acknowledged') and coalesce(ride_id::text, booking_id::text) = ${b.rideId ?? b.bookingId!}`;
    if (existing) return existing.id as string;
    const [s] = await t`insert into sos_events (ride_id, booking_id, raised_by, raised_role, location) values (${b.rideId ?? null}, ${b.bookingId ?? null}, ${uid}, ${role}, ${loc}::geography) returning id`;
    await t`insert into sos_actions (sos_id, action, actor_type, actor_id) values (${s!.id as string}, 'raised', 'user', ${uid})`;
    return s!.id as string;
  });
  // Live share link for trusted contacts (sent through the phone's share sheet: WhatsApp/SMS, free).
  const link = await createShareLink(uid, b);
  const contacts = await db()`select name, phone from trusted_contacts where user_id = ${uid} order by created_at`;
  return c.json({ sosId: id, emergencyNumber: '112', shareUrl: link.url, contacts });
});

safetyRoutes.post('/sos/:id/action', async (c) => {
  const { action } = await body(c, SosUserAction);
  const id = uuidParam(c);
  const uid = c.get('user').id;
  const [s] = await db()`select id from sos_events where id = ${id} and raised_by = ${uid}`;
  if (!s) throw notFound('SOS');
  await db()`insert into sos_actions (sos_id, action, actor_type, actor_id) values (${id}, ${action}, 'user', ${uid})`;
  return c.json({ ok: true });
});

safetyRoutes.post('/sos/:id/location', async (c) => {
  const b = await body(c, RaiseSos);
  const id = uuidParam(c);
  if (b.lat === undefined || b.lng === undefined) throw bad('LOCATION', 'Location required');
  requireFixtureLocations({ lat: b.lat, lng: b.lng });
  const r = await db()`update sos_events set location = ${pointWkt({ lat: b.lat, lng: b.lng })}::geography where id = ${id} and raised_by = ${c.get('user').id} and status in ('open','acknowledged') returning id`;
  if (!r.length) throw notFound('SOS');
  return c.json({ ok: true });
});

/* ---------------- Trip-share links (10.3) ---------------- */
async function createShareLink(uid: string, ref: { rideId?: string; bookingId?: string }) {
  await participantRole(uid, ref);
  const maxH = Number(await setting('share_link_max_hours', 12));
  const token = randomToken(32);
  await db()`insert into share_links (token_hash, ride_id, booking_id, created_by, expires_at)
             values (${sha256(token)}, ${ref.rideId ?? null}, ${ref.bookingId ?? null}, ${uid}, now() + make_interval(hours => ${maxH}))`;
  const base = env().PUBLIC_WEB_URL;
  return { url: `${base}/track/${token}`, expiresInH: maxH };
}

safetyRoutes.post('/share', async (c) => {
  const b = await body(c, CreateShare);
  if (!b.rideId && !b.bookingId) throw bad('TRIP_REQUIRED', 'Choose a trip to share');
  return c.json(await createShareLink(c.get('user').id, b));
});

/* ---------------- Chat (passenger ↔ driver, numbers and links masked) ---------------- */
function maskBody(s: string) {
  return s.replace(/(\+?\d[\d\s-]{8,}\d)/g, '•••• (number hidden)').replace(/https?:\/\/\S+/gi, '(link removed)');
}

async function chatGuard(uid: string, kind: 'ride' | 'booking', id: string) {
  const ref = kind === 'ride' ? { rideId: id } : { bookingId: id };
  await participantRole(uid, ref);
  const closeH = Number(await setting('chat_close_hours', 24));
  const [state] = kind === 'ride'
    ? await db()`select completed_at, cancelled_at, passenger_id, driver_id other from rides where id = ${id}`
    : await db()`select b.dropped_at completed_at, null cancelled_at, b.passenger_id, t.driver_id other from bookings b join trips t on t.id = b.trip_id where b.id = ${id}`;
  const ended = (state?.completed_at ?? state?.cancelled_at) as string | null;
  const closed = !!ended && Date.now() - new Date(ended).getTime() > closeH * 3600_000;
  const otherId = state?.passenger_id === uid ? (state?.other as string | null) : (state?.passenger_id as string);
  return { closed, otherId };
}

safetyRoutes.get('/chat/:kind{ride|booking}/:id', async (c) => {
  const kind = c.req.param('kind') as 'ride' | 'booking';
  const id = uuidParam(c);
  const uid = c.get('user').id;
  const g = await chatGuard(uid, kind, id);
  const rows = kind === 'ride'
    ? await db()`select id, sender_id, body, created_at from chat_messages where ride_id = ${id} order by created_at limit 200`
    : await db()`select id, sender_id, body, created_at from chat_messages where booking_id = ${id} order by created_at limit 200`;
  return c.json({ closed: g.closed, items: rows.map((r) => ({ id: r.id, mine: r.sender_id === uid, body: r.body, at: r.created_at })) });
});

safetyRoutes.post('/chat/:kind{ride|booking}/:id', async (c) => {
  const kind = c.req.param('kind') as 'ride' | 'booking';
  const id = uuidParam(c);
  const uid = c.get('user').id;
  const { body: text } = await body(c, ChatSend);
  const g = await chatGuard(uid, kind, id);
  if (g.closed) throw conflict('CHAT_CLOSED', 'This chat has closed');
  const masked = maskBody(text);
  await db()`insert into chat_messages (ride_id, booking_id, sender_id, body) values (${kind === 'ride' ? id : null}, ${kind === 'booking' ? id : null}, ${uid}, ${masked})`;
  if (g.otherId) await notifyKey(g.otherId, 'chat_message', { body: masked.slice(0, 80) }, { [kind === 'ride' ? 'rideId' : 'bookingId']: id, chat: true });
  return c.json({ ok: true, body: masked });
});

/* ---------------- Support & feedback (4.5, 6.4, partner support) ---------------- */
safetyRoutes.post('/support/tickets', async (c) => {
  const b = await body(c, CreateTicket);
  const u = c.get('user');
  if (b.rideId || b.bookingId) await participantRole(u.id, b);
  const priority = b.category === 'safety' ? 'high' : b.category === 'lost_item' ? 'high' : 'medium';
  const id = await tx(async (t) => {
    const [tk] = await t`insert into support_tickets (code, user_id, app, category, priority, subject, ride_id, booking_id, rating)
                         values (${humanCode('TK')}, ${u.id}, ${u.app}, ${b.category}, ${priority}, ${b.subject}, ${b.rideId ?? null}, ${b.bookingId ?? null}, ${b.rating ?? null}) returning id, code`;
    await t`insert into ticket_messages (ticket_id, author_type, author_id, body) values (${tk!.id as string}, 'user', ${u.id}, ${b.body})`;
    return tk!;
  });
  return c.json({ id: id.id, code: id.code }, 201);
});

safetyRoutes.get('/support/tickets', async (c) => {
  const rows = await db()`select id, code, category, status, subject, created_at, updated_at from support_tickets where user_id = ${c.get('user').id} order by created_at desc limit 50`;
  return c.json({ items: rows });
});

safetyRoutes.get('/support/tickets/:id', async (c) => {
  const id = uuidParam(c);
  const [t] = await db()`select id, code, category, status, subject, created_at from support_tickets where id = ${id} and user_id = ${c.get('user').id}`;
  if (!t) throw notFound('Ticket');
  const msgs = await db()`select id, author_type, body, created_at from ticket_messages where ticket_id = ${id} and not internal order by created_at`;
  return c.json({ ...t, messages: msgs });
});

safetyRoutes.post('/support/tickets/:id/messages', async (c) => {
  const { body: text } = await body(c, TicketReply);
  const id = uuidParam(c);
  const uid = c.get('user').id;
  const [t] = await db()`select id from support_tickets where id = ${id} and user_id = ${uid}`;
  if (!t) throw notFound('Ticket');
  await db()`insert into ticket_messages (ticket_id, author_type, author_id, body) values (${id}, 'user', ${uid}, ${text})`;
  await db()`update support_tickets set status = 'open' where id = ${id}`;
  return c.json({ ok: true });
});
