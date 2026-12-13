/**
 * Every visible product name, domain and contact comes from here (brief: one config file).
 * Values that change without a release (support phone/email) are also served by GET /public/config
 * from admin settings and override these.
 */
export const brand = {
  appName: 'ChaloRide',
  partnerAppName: 'ChaloRide Partner',
  adminAppName: 'ChaloRide Admin',
  taglineKey: 'brand.tagline',
  domain: 'chaloride.in', // change when you buy the domain (Q-1)
  supportEmail: null as string | null,
  supportPhone: null as string | null,
  emergencyNumber: '112',
  /** Legal entity for receipts and the website footer. Nothing is printed while these are null. */
  legalEntity: {
    name: null as string | null,
    address: null as string | null,
    gstin: null as string | null,
  },
  beta: true,
} as const;

export type Brand = typeof brand;
