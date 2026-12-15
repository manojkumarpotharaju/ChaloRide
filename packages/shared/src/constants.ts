import type { CityVehicleType } from '@chaloride/core';

export const SYNTHETIC_PHONE_INPUT = '0000000000';
export const SYNTHETIC_PHONE_ID = 'synthetic:test-user';

export const PARTNER_TYPES = ['bike', 'auto', 'commercial_cab', 'private_car'] as const;
export type PartnerType = (typeof PARTNER_TYPES)[number];

export const DOC_TYPES = [
  'driving_licence', 'pan', 'vehicle_rc', 'insurance', 'permit', 'fitness', 'puc', 'police_verification',
  'photo_front', 'photo_back', 'photo_interior', 'photo_side', 'profile_photo',
] as const;
export type DocType = (typeof DOC_TYPES)[number];

/** Documents whose expiry blocks going online. */
export const EXPIRING_DOCS: readonly DocType[] = ['driving_licence', 'insurance', 'permit', 'fitness', 'puc'];

/** Documents that carry an ID number (stored masked + hashed, never in full). */
export const NUMBERED_DOCS: readonly DocType[] = ['driving_licence', 'pan', 'vehicle_rc', 'insurance', 'permit'];

/**
 * Beta document list per partner type (SPEC §11; to be confirmed for Telangana, Q-4).
 * Aadhaar is deliberately absent: it is never uploaded or stored.
 */
export const REQUIRED_DOCS: Record<PartnerType, readonly DocType[]> = {
  bike: ['profile_photo', 'driving_licence', 'pan', 'vehicle_rc', 'insurance', 'photo_front', 'photo_back'],
  auto: ['profile_photo', 'driving_licence', 'pan', 'vehicle_rc', 'insurance', 'permit', 'photo_front', 'photo_back', 'photo_interior'],
  commercial_cab: ['profile_photo', 'driving_licence', 'pan', 'vehicle_rc', 'insurance', 'permit', 'photo_front', 'photo_back', 'photo_interior'],
  private_car: ['profile_photo', 'driving_licence', 'pan', 'vehicle_rc', 'insurance', 'photo_front', 'photo_back'],
};

/** Which city ride types a partner can serve. Private cars never do city rides. */
export function cityTypesForPartner(partnerType: PartnerType, vehicleClass: string): CityVehicleType[] {
  if (partnerType === 'bike') return ['bike'];
  if (partnerType === 'auto') return ['auto', 'auto_pool'];
  if (partnerType === 'commercial_cab') return vehicleClass === 'hatchback' ? ['mini', 'cab_pool'] : ['sedan', 'mini', 'cab_pool'];
  return [];
}

/** The vehicle_type a driver is indexed under in driver_presence. */
export function presenceTypeFor(partnerType: PartnerType, vehicleClass: string): string | null {
  if (partnerType === 'bike') return 'bike';
  if (partnerType === 'auto') return 'auto';
  if (partnerType === 'commercial_cab') return vehicleClass === 'hatchback' ? 'mini' : 'sedan';
  return null;
}

/** Which presence types may receive a ride of this type. */
export function presenceTypesForRide(rideType: CityVehicleType): string[] {
  switch (rideType) {
    case 'bike': return ['bike'];
    case 'auto': case 'auto_pool': return ['auto'];
    case 'mini': case 'cab_pool': return ['mini', 'sedan'];
    case 'sedan': return ['sedan'];
  }
}

export const canPublishOutstation = (t: PartnerType | null | undefined) => t === 'commercial_cab' || t === 'private_car';

export const PASSENGER_CANCEL_REASONS = [
  'driver_not_moving', 'driver_late', 'driver_asked_to_cancel', 'vehicle_mismatch', 'safety_concern',
  'changed_plans', 'wrong_pickup', 'found_other_ride',
] as const;
export const DRIVER_CANCEL_REASONS = ['passenger_not_reachable', 'passenger_no_show', 'vehicle_issue', 'unsafe_pickup', 'other'] as const;
/** Driver reasons that are considered valid (no penalty). */
export const VALID_DRIVER_CANCEL_REASONS = ['passenger_no_show', 'unsafe_pickup'] as const;

export const RIDE_RATING_TAGS = ['safe_driving', 'on_time', 'polite', 'clean_vehicle', 'good_route'] as const;
export const PASSENGER_RATING_TAGS = ['on_time', 'polite', 'clear_pickup', 'respectful'] as const;

export const ADMIN_ROLES = ['super_admin', 'ops_manager', 'kyc_reviewer', 'safety_officer', 'finance', 'support_agent'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_PERMISSIONS = [
  'overview.view', 'kyc.review', 'users.view', 'users.block', 'rides.view', 'rides.manage', 'pricing.edit',
  'settings.edit', 'invites.manage', 'offers.manage', 'safety.respond', 'support.respond', 'finance.view',
  'finance.payout', 'audit.view', 'admins.manage',
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<AdminRole, readonly AdminPermission[]> = {
  super_admin: ADMIN_PERMISSIONS,
  ops_manager: ['overview.view', 'kyc.review', 'users.view', 'users.block', 'rides.view', 'rides.manage', 'pricing.edit', 'settings.edit', 'invites.manage', 'offers.manage', 'safety.respond', 'support.respond', 'audit.view'],
  kyc_reviewer: ['overview.view', 'kyc.review', 'users.view'],
  safety_officer: ['overview.view', 'safety.respond', 'rides.view', 'users.view'],
  finance: ['overview.view', 'finance.view', 'finance.payout', 'rides.view', 'offers.manage'],
  support_agent: ['overview.view', 'support.respond', 'rides.view', 'users.view', 'invites.manage'],
};
