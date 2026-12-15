import { Hono } from 'hono';
import { normalizePlate } from '@chaloride/core';
import { NUMBERED_DOCS, REQUIRED_DOCS, SetPartnerType, UploadDocument, VehicleInput, canPublishOutstation, type DocType, type PartnerType } from '@chaloride/shared';
import { randomUUID } from 'node:crypto';
import { db, tx } from '../db';
import { env } from '../env';
import { bad, conflict, forbidden } from '../lib/errors';
import { piiHash, sealFile } from '../lib/crypto';
import { body } from '../lib/http';
import { mockKyc, storage } from '../ports';
import { requirePartner, requireUser, type AppVars } from '../services/auth';
import { audit } from '../services/common';
import { flag } from '../services/config';
import { onlineBlockers } from './driver';

export const partnerRoutes = new Hono<{ Variables: AppVars }>();
partnerRoutes.use('*', requireUser, requirePartner);

/** Which partner types can sign up here (fix 10: bike only where enabled; private cars only behind the flag). */
async function availableTypes(): Promise<PartnerType[]> {
  const [bike] = await db()`select bool_or(enabled) bike_on from city_vehicle_types where vehicle_type = 'bike'`;
  const out: PartnerType[] = [];
  if (bike?.bike_on) out.push('bike');
  out.push('auto', 'commercial_cab');
  if (await flag('private_car_sharing')) out.push('private_car');
  return out;
}

partnerRoutes.get('/me', async (c) => {
  const uid = c.get('user').id;
  const [p] = await db()`select * from partners where user_id = ${uid}`;
  const [v] = await db()`select id, registration_no, plate_type, vehicle_class, make_model, fuel, year, color, seats from vehicles where partner_id = ${uid} and is_active order by created_at desc limit 1`;
  const docs = await db()`select distinct on (doc_type) id, doc_type, status, number_masked, valid_until, rejection_reason, created_at
                          from kyc_documents where partner_id = ${uid} order by doc_type, created_at desc`;
  const pt = p?.partner_type as PartnerType | null;
  return c.json({
    partnerType: pt, status: p?.status, statusNote: p?.status_note, kycGender: p?.kyc_gender ?? null, foundingPartnerNumber: p?.founding_number,
    vehicle: v ?? null, documents: docs, requiredDocs: pt ? REQUIRED_DOCS[pt] : [],
    availableTypes: await availableTypes(), canPublishOutstation: canPublishOutstation(pt) && (pt !== 'private_car' || (await flag('private_car_sharing'))),
    outstationEnabled: await flag('outstation'), blockers: p?.status === 'approved' ? await onlineBlockers(uid) : [],
  });
});

partnerRoutes.post('/type', async (c) => {
  const { partnerType } = await body(c, SetPartnerType);
  if (!(await availableTypes()).includes(partnerType)) throw bad('TYPE_UNAVAILABLE', 'This partner type is not open yet');
  const uid = c.get('user').id;
  const r = await db()`update partners set partner_type = ${partnerType} where user_id = ${uid} and status in ('draft','action_required') returning user_id`;
  if (!r.length) throw conflict('LOCKED', 'Your application is under review. Contact support to change your partner type.');
  return c.json({ ok: true });
});

const CLASS_FOR: Record<PartnerType, string[]> = {
  bike: ['two_wheeler'], auto: ['three_wheeler'], commercial_cab: ['hatchback', 'sedan', 'suv'], private_car: ['hatchback', 'sedan', 'suv'],
};

partnerRoutes.post('/vehicle', async (c) => {
  const b = await body(c, VehicleInput);
  const uid = c.get('user').id;
  const plate = normalizePlate(b.registrationNo);
  if (!plate) throw bad('PLATE_INVALID', 'Enter the registration number like TS 09 AB 1234');
  await tx(async (t) => {
    const [p] = await t`select partner_type, status from partners where user_id = ${uid}`;
    if (!p?.partner_type) throw bad('TYPE_FIRST', 'Choose your partner type first');
    if (!['draft', 'action_required'].includes(p.status as string)) throw conflict('LOCKED', 'Your application is under review');
    if (!CLASS_FOR[p.partner_type as PartnerType].includes(b.vehicleClass)) throw bad('CLASS_MISMATCH', 'This vehicle class does not match your partner type');
    const [dup] = await t`select 1 from vehicles where registration_no = ${plate} and is_active and partner_id <> ${uid}`;
    if (dup) throw conflict('PLATE_TAKEN', 'This vehicle is already registered with another partner');
    await t`update vehicles set is_active = false where partner_id = ${uid} and is_active`;
    await t`insert into vehicles (partner_id, registration_no, plate_type, vehicle_class, make_model, fuel, year, color, seats)
            values (${uid}, ${plate}, ${p.partner_type === 'private_car' ? 'white' : 'yellow'}, ${b.vehicleClass}, ${b.makeModel}, ${b.fuel}, ${b.year}, ${b.color ?? null}, ${b.seats})`;
  });
  return c.json({ ok: true, registrationNo: plate });
});

/* 7.3 / 7.4: upload one document or photo. Encrypted before storage; Aadhaar is refused. */
partnerRoutes.post('/documents', async (c) => {
  if (env().SYNTHETIC_DATA_ONLY) throw forbidden('Document uploads are disabled in synthetic-only testing.');
  const b = await body(c, UploadDocument);
  const uid = c.get('user').id;
  const [p] = await db()`select status from partners where user_id = ${uid}`;
  if (!p || !['draft', 'action_required', 'approved'].includes(p.status as string)) throw forbidden('Uploads are closed for your account');
  let masked: string | null = null, hash: string | null = null;
  if ((NUMBERED_DOCS as readonly string[]).includes(b.docType)) {
    if (!b.number) throw bad('NUMBER_REQUIRED', 'Enter the document number');
    const chk = mockKyc.checkNumber(b.docType, b.number);
    if (!chk.ok) throw bad('NUMBER_INVALID', chk.reason);
    masked = chk.masked; hash = piiHash(b.number);
    const [dup] = await db()`select 1 from kyc_documents where number_hash = ${hash} and doc_type = ${b.docType} and partner_id <> ${uid} and status <> 'rejected'`;
    if (dup) throw conflict('DOC_DUPLICATE', 'This document is already used by another partner account');
  }
  const bytes = Buffer.from(b.imageBase64, 'base64');
  if (bytes.length > 4_000_000) throw bad('FILE_TOO_LARGE', 'File is larger than 4 MB');
  const key = `partners/${uid}/${b.docType}/${randomUUID()}.bin`;
  await storage().put(key, sealFile(bytes), 'application/octet-stream');
  const [v] = await db()`select id from vehicles where partner_id = ${uid} and is_active limit 1`;
  const isVehicleDoc = ['vehicle_rc', 'insurance', 'permit', 'fitness', 'puc', 'photo_front', 'photo_back', 'photo_interior', 'photo_side'].includes(b.docType);
  const [row] = await db()`insert into kyc_documents (partner_id, vehicle_id, doc_type, number_masked, number_hash, storage_key, mime, valid_until)
                           values (${uid}, ${isVehicleDoc ? v?.id ?? null : null}, ${b.docType}, ${masked}, ${hash}, ${key}, ${b.mime}, ${b.validUntil ?? null}) returning id`;
  return c.json({ id: row!.id, numberMasked: masked });
});

partnerRoutes.post('/submit', async (c) => {
  const uid = c.get('user').id;
  await tx(async (t) => {
    const [p] = await t`select partner_type, status from partners where user_id = ${uid} for update`;
    if (!p?.partner_type) throw bad('TYPE_FIRST', 'Choose your partner type first');
    const [v] = await t`select 1 from vehicles where partner_id = ${uid} and is_active`;
    if (!v) throw bad('VEHICLE_FIRST', 'Add your vehicle details');
    const docs = await t`select distinct on (doc_type) doc_type, status from kyc_documents where partner_id = ${uid} order by doc_type, created_at desc`;
    const have = new Map(docs.map((d) => [d.doc_type as DocType, d.status as string]));
    const missing = REQUIRED_DOCS[p.partner_type as PartnerType].filter((d) => !have.has(d) || have.get(d) === 'rejected' || have.get(d) === 'expired');
    if (missing.length) throw bad('DOCS_MISSING', 'Upload all required documents', missing);
    const [me] = await t`select full_name from users where id = ${uid}`;
    if (!me?.full_name) throw bad('PROFILE_INCOMPLETE', 'Add your full name in your profile');
    await t`update partners set status = 'submitted', status_note = null where user_id = ${uid}`;
    await audit(t, { actorType: 'user', actorId: uid, action: 'partner.submitted', entity: 'partner', entityId: uid });
  });
  return c.json({ ok: true });
});
