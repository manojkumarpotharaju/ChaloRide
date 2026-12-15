import { z } from 'zod';
import { CITY_VEHICLE_TYPES } from '@chaloride/core';
import { ADMIN_ROLES, DOC_TYPES, PARTNER_TYPES } from './constants';

export const LatLng = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
export const Place = LatLng.extend({ address: z.string().min(1).max(300) });
export type PlaceT = z.infer<typeof Place>;
const phone = z.string().min(10).max(16);
const pin = z.string().regex(/^\d{4}$/);
const lang = z.enum(['en', 'te', 'hi']);

/* auth */
export const OtpStart = z.object({ phone, app: z.enum(['user', 'partner', 'web']) });
export const EmailOtpStart = z.object({ email: z.string().trim().toLowerCase().pipe(z.email().max(254)), phone, app: z.enum(['user', 'partner', 'web']), lang: z.enum(['en', 'te', 'hi']).default('en') });
export const OtpVerify = z.object({ challengeId: z.string().uuid(), code: z.string().regex(/^\d{6}$/), referralCode: z.string().max(16).optional() });
export const AdminLogin = z.object({ email: z.string().email(), password: z.string().min(8).max(200), totp: z.string().regex(/^\d{6}$/) });

/* me */
export const UpdateMe = z.object({
  fullName: z.string().trim().min(2).max(80).optional(),
  gender: z.enum(['female', 'male', 'other']).nullable().optional(),
  language: lang.optional(),
  email: z.string().email().nullable().optional(),
});
export const PushToken = z.object({ token: z.string().min(10).max(300), platform: z.string().max(20).optional() });
export const TrustedContact = z.object({ name: z.string().trim().min(1).max(60), phone, relation: z.string().max(30).optional(), mode: z.enum(['auto_share', 'sos_only']) });
export const ApplyReferral = z.object({ code: z.string().trim().min(4).max(16) });
export const Consent = z.object({ purpose: z.enum(['location', 'notifications', 'kyc', 'marketing']), granted: z.boolean() });

/* rides */
export const QuoteRequest = z.object({ pickup: Place, drop: Place, couponCode: z.string().max(16).optional() });
export const CreateRide = z.object({ quoteId: z.string().uuid(), vehicleType: z.enum(CITY_VEHICLE_TYPES), paymentMode: z.enum(['direct', 'prepaid']), couponCode: z.string().max(16).optional() });
export const CancelRide = z.object({ reason: z.string().min(2).max(60), note: z.string().max(300).optional() });
export const RateRide = z.object({ stars: z.number().int().min(1).max(5), tags: z.array(z.string().max(30)).max(8).default([]), comment: z.string().max(500).optional() });

/* driver */
export const DriverLocation = LatLng.extend({ heading: z.number().min(0).max(360).optional(), speedKmh: z.number().min(0).max(250).optional() });
export const StartWithPin = z.object({ pin });
export const CompleteRide = z.object({ earlyReason: z.string().max(200).optional() });

/* partner onboarding */
export const SetPartnerType = z.object({ partnerType: z.enum(PARTNER_TYPES) });
export const VehicleInput = z.object({
  registrationNo: z.string().min(4).max(15),
  vehicleClass: z.enum(['two_wheeler', 'three_wheeler', 'hatchback', 'sedan', 'suv']),
  makeModel: z.string().trim().min(2).max(60),
  fuel: z.enum(['petrol', 'diesel', 'cng', 'electric', 'hybrid']),
  year: z.number().int().min(1990).max(2100),
  color: z.string().max(30).optional(),
  seats: z.number().int().min(1).max(8),
});
export const UploadDocument = z.object({
  docType: z.enum(DOC_TYPES),
  number: z.string().trim().max(30).optional(),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  imageBase64: z.string().min(100).max(6_000_000),
  mime: z.enum(['image/jpeg', 'image/png', 'application/pdf']),
});

/* outstation */
export const PublishTrip = z.object({
  stops: z.array(Place.extend({ name: z.string().trim().min(2).max(80) })).min(2).max(8),
  departureAt: z.string().datetime(),
  seats: z.number().int().min(1).max(7),
  pricePerSeatPaise: z.number().int().min(100),
  tollsPaise: z.number().int().min(0).max(1_000_000).default(0),
  instantBook: z.boolean().default(false),
  womenOnly: z.boolean().default(false),
  rules: z.object({ noSmoking: z.boolean().default(true), luggage: z.enum(['small', 'medium', 'large']).default('medium'), pets: z.boolean().default(false) }).default({ noSmoking: true, luggage: 'medium', pets: false }),
});
export const SearchTrips = z.object({
  fromLat: z.coerce.number(), fromLng: z.coerce.number(), toLat: z.coerce.number(), toLng: z.coerce.number(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), seats: z.coerce.number().int().min(1).max(7).default(1),
  womenOnly: z.enum(['true', 'false']).optional(),
});
export const BookSeats = z.object({ fromSeq: z.number().int().min(0), toSeq: z.number().int().min(1), seats: z.number().int().min(1).max(7), couponCode: z.string().max(16).optional(), idemKey: z.string().min(8).max(64) });

/* safety, chat, support */
export const RaiseSos = LatLng.partial().extend({ rideId: z.string().uuid().optional(), bookingId: z.string().uuid().optional() });
export const SosUserAction = z.object({ action: z.enum(['call_112_tapped', 'contacts_shared']) });
export const CreateShare = z.object({ rideId: z.string().uuid().optional(), bookingId: z.string().uuid().optional() });
export const ChatSend = z.object({ body: z.string().trim().min(1).max(500) });
export const CreateTicket = z.object({
  category: z.enum(['lost_item', 'fare_dispute', 'safety', 'payment', 'feedback', 'account', 'other']),
  subject: z.string().trim().min(3).max(120),
  body: z.string().trim().min(3).max(2000),
  rideId: z.string().uuid().optional(),
  bookingId: z.string().uuid().optional(),
  rating: z.number().int().min(1).max(5).optional(),
});
export const TicketReply = z.object({ body: z.string().trim().min(1).max(2000) });

/* public */
export const InviteRequest = z.object({ name: z.string().trim().min(2).max(80), phone, roleWanted: z.enum(['passenger', 'partner']), note: z.string().max(300).optional() });
export const DeletionRequest = z.object({ phone });

/* admin */
export const ReviewDocument = z.object({ status: z.enum(['verified', 'rejected']), reason: z.string().max(200).optional(), validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
export const AdminNote = z.object({ note: z.string().trim().min(2).max(500) });
export const AdminInvite = z.object({ phone, name: z.string().max(80).optional(), note: z.string().max(200).optional() });
export const RateCardInput = z.object({
  vehicleType: z.enum(CITY_VEHICLE_TYPES),
  enabled: z.boolean(),
  baseFarePaise: z.number().int().min(0), baseKmIncluded: z.number().min(0).max(10), perKmPaise: z.number().int().min(0),
  perMinPaise: z.number().int().min(0), minFarePaise: z.number().int().min(0), surgeCapX100: z.number().int().min(100).max(500),
  commissionBp: z.number().int().min(0).max(10000), poolDiscountBp: z.number().int().min(0).max(9000),
  freeWaitMin: z.number().int().min(0).max(30), waitPerMinPaise: z.number().int().min(0),
});
export const StateSettingsInput = z.object({
  surgeMinX100: z.number().int().min(10).max(100), surgeMaxX100: z.number().int().min(100).max(500),
  minDriverShareBp: z.number().int().min(0).max(10000), cancellationFeeBp: z.number().int().min(0).max(10000),
  cancellationFeeCapPaise: z.number().int().min(0), cancelGraceSec: z.number().int().min(0).max(3600),
  gstEnabled: z.boolean(), gstRateBp: z.number().int().min(0).max(2800), welfareFeeBp: z.number().int().min(0).max(1000),
});
export const OutstationSettingsInput = z.object({
  commercialMinPaisePerKm: z.number().int().min(0), commercialMaxPaisePerKm: z.number().int().min(0),
  fuelHatchbackPaisePerKm: z.number().int().min(0), fuelSedanPaisePerKm: z.number().int().min(0), fuelSuvPaisePerKm: z.number().int().min(0),
  privateMaxTripsPerDay: z.number().int().min(0).max(5), minSubRoutePricePaise: z.number().int().min(0),
  routeBufferM: z.number().int().min(500).max(20000), requestHoldMin: z.number().int().min(5).max(720),
});
export const PricingUpdate = z.object({
  cityId: z.string().uuid(),
  stateSettings: StateSettingsInput,
  outstation: OutstationSettingsInput,
  rateCards: z.array(RateCardInput),
});
export const SettingsUpdate = z.object({
  flags: z.record(z.string(), z.boolean()).optional(),
  settings: z.record(z.string(), z.unknown()).optional(),
});
export const CouponInput = z.object({
  code: z.string().regex(/^[A-Z0-9]{4,16}$/), title: z.string().min(3).max(80), description: z.string().min(3).max(200),
  kind: z.enum(['flat', 'percent']), value: z.number().int().min(1), maxDiscountPaise: z.number().int().min(0),
  minFarePaise: z.number().int().min(0), scope: z.enum(['city', 'outstation', 'any']), vehicleTypes: z.array(z.string()).nullable(),
  firstNRidesOnly: z.number().int().min(1).nullable(), validFrom: z.string().datetime().nullable(), validTo: z.string().datetime().nullable(),
  usageLimitTotal: z.number().int().min(1).nullable(), usageLimitPerUser: z.number().int().min(1).max(50),
  audience: z.enum(['all', 'referral']), budgetPaise: z.number().int().min(0), active: z.boolean(),
});
export const SosAdminAction = z.object({ action: z.enum(['acknowledged', 'admin_called_112', 'admin_called_user', 'note', 'resolved', 'false_alarm']), note: z.string().max(500).optional() });
export const TicketUpdate = z.object({ status: z.enum(['open', 'in_progress', 'resolved']).optional(), priority: z.enum(['low', 'medium', 'high']).optional(), assignToMe: z.boolean().optional() });
export const CreateAdmin = z.object({ email: z.string().email(), fullName: z.string().min(2).max(80), role: z.enum(ADMIN_ROLES), password: z.string().min(12).max(200) });
export const ManualPayout = z.object({ amountPaise: z.number().int().min(1), reference: z.string().trim().min(3).max(60) });
