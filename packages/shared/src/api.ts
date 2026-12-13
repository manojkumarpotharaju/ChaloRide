import type { CityVehicleType, FareBreakdown, RideState } from '@chaloride/core';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}

export interface ApiClientOptions {
  baseUrl: string;
  getToken?: () => string | null | Promise<string | null>;
  onUnauthorized?: () => void;
  timeoutMs?: number;
}

export function createApi(opts: ApiClientOptions) {
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const token = opts.getToken ? await opts.getToken() : null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 20_000);
    let res: Response;
    try {
      res = await fetch(`${opts.baseUrl}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: ctrl.signal,
      });
    } catch {
      throw new ApiError(0, 'OFFLINE', 'No internet connection. Check your network and try again.');
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    if (!res.ok) {
      if (res.status === 401) opts.onUnauthorized?.();
      const e = data?.error ?? {};
      throw new ApiError(res.status, e.code ?? 'ERROR', e.message ?? 'Something went wrong', e.details);
    }
    return data as T;
  }
  return {
    get: <T>(p: string) => request<T>('GET', p),
    post: <T>(p: string, b?: unknown) => request<T>('POST', p, b ?? {}),
    put: <T>(p: string, b?: unknown) => request<T>('PUT', p, b ?? {}),
    patch: <T>(p: string, b?: unknown) => request<T>('PATCH', p, b ?? {}),
    del: <T>(p: string) => request<T>('DELETE', p),
  };
}
export type Api = ReturnType<typeof createApi>;

/* ---------- response shapes used by the apps ---------- */
export interface LatLngT { lat: number; lng: number }
export interface PlaceAddr extends LatLngT { address: string }
export interface PublicConfig {
  brand: { appName: string; partnerAppName: string; beta: boolean; emergencyNumber: string };
  support: { phone: string | null; email: string | null };
  flags: { outstation: boolean; privateCarSharing: boolean; prepaidPayments: boolean; pooling: boolean; scheduledRides: boolean; inviteOnly: boolean };
  minAppVersion: string;
  cancelReasonsValid: string[];
  cities: Array<{ id: string; name: string; slug: string; lat: number; lng: number; radius_km: number; vehicle_types: CityVehicleType[] }>;
}
export interface OtpStartRes { challengeId: string; expiresInS: number; digits: number; betaCode: string | null }
export interface OtpVerifyRes { token: string; isNewUser: boolean; roles: string[] }
export interface Me {
  id: string; phone: string; fullName: string | null; email: string | null; gender: 'female' | 'male' | 'other' | null; language: 'en' | 'te' | 'hi';
  referralCode: string; foundingRiderNumber: number | null; rating: number; ratingCount: number; roles: string[]; profileComplete: boolean;
  completedRides: number; partner: { partnerType: string | null; status: string; foundingPartnerNumber: number | null } | null; outstandingFeePaise: number;
}
export interface PlaceResult { name: string; address: string; lat: number; lng: number }
export interface QuoteOption { vehicleType: CityVehicleType; seats: number; etaMin: number | null; fare: FareBreakdown; coupon: { code: string; discountPaise?: number; error?: string } | null }
export interface QuoteRes { quoteId: string; expiresInS: number; distanceM: number; durationS: number; polyline: string; surgeX100: number; outstandingFeePaise: number; options: QuoteOption[]; prepaidEnabled: boolean }
export interface RideView {
  id: string; code: string; state: RideState; vehicleType: CityVehicleType; paymentMode: 'direct' | 'prepaid';
  pickup: PlaceAddr; drop: PlaceAddr; polyline: string | null; distanceM: number; durationS: number; fare: FareBreakdown; totalPaise: number; outstandingFeePaise: number;
  pin?: string;
  driver: { id: string; name: string; rating: number; ratingCount: number; completedTrips: number; foundingPartner: number | null } | null;
  vehicle: { registrationNo: string; makeModel: string; color: string | null; vehicleClass: string } | null;
  driverLocation: (LatLngT & { heading: number | null; at: string }) | null;
  passenger: { name: string | null; rating: number } | null;
  assignedAt: string | null; arrivedAt: string | null; startedAt: string | null; completedAt: string | null;
  cancelledBy: string | null; cancelReason: string | null; cancelFeePaise: number; createdAt: string; rated: boolean; searchRound: number;
}
export interface DriverOffer {
  rideId: string; expiresAt: string; pickupDistanceM: number; vehicleType: CityVehicleType; totalPaise: number; driverSharePaise: number; paymentMode: 'direct' | 'prepaid';
  pickup: PlaceAddr; drop: PlaceAddr; tripDistanceM: number; tripDurationS: number;
}
export interface DriverState { online: boolean; blockers: string[]; offer: DriverOffer | null; activeRide: RideView | null; today: { trips: number; earnedPaise: number } }
export interface PartnerMe {
  partnerType: string | null; status: string; statusNote: string | null; kycGender: 'female' | 'male' | 'other' | null; foundingPartnerNumber: number | null;
  vehicle: { id: string; registration_no: string; plate_type: string; vehicle_class: string; make_model: string; fuel: string; year: number; color: string | null; seats: number } | null;
  documents: Array<{ id: string; doc_type: string; status: string; number_masked: string | null; valid_until: string | null; rejection_reason: string | null }>;
  requiredDocs: string[]; availableTypes: string[]; canPublishOutstation: boolean; outstationEnabled: boolean; blockers: string[];
}
export interface TripSearchItem {
  tripId: string; code: string; departureAt: string; fromSeq: number; toSeq: number; fromName: string; toName: string; fromEta: string; toEta: string;
  pricePerSeatPaise: number; seatsLeft: number; instantBook: boolean; womenOnly: boolean; pricingMode: string;
  driver: { name: string; rating: number }; vehicle: { makeModel: string; registrationNo: string };
}
export interface TripDetail {
  id: string; code: string; state: string; departureAt: string; seatsTotal: number; fullPricePaise: number; distanceM: number; polyline: string;
  instantBook: boolean; womenOnly: boolean; rules: { noSmoking?: boolean; luggage?: string; pets?: boolean }; pricingMode: string;
  driver: { id: string; name: string; rating: number; ratingCount: number; idVerified: boolean };
  vehicle: { makeModel: string; registrationNo: string; color: string | null };
  stops: Array<{ seq: number; name: string; lat: number; lng: number; eta: string; cum_distance_m: number }>;
  segments: Array<{ seq: number; seats_total: number; seats_booked: number }>;
  bookings?: BookingView[];
}
export interface BookingView {
  id: string; code: string; tripId: string; state: string; seats: number; pricePaise: number; couponDiscountPaise: number; fromSeq: number; toSeq: number;
  fromName: string; toName: string; fromEta: string; toEta: string; fromLocation: LatLngT; departureAt: string; tripState: string; expiresAt: string | null;
  paymentMode: string; pin?: string; driver: { name: string; rating: number; vehicle: string; registrationNo: string }; passenger: { name: string; rating: number };
}
