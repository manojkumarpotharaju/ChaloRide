import { formatINR } from '@chaloride/core';
export const inr = formatINR;
export const km = (m: number) => `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
export const mins = (s: number) => Math.max(1, Math.round(s / 60));
export const VEHICLE_ICON = { bike: 'two-wheeler', auto: 'electric-rickshaw', auto_pool: 'groups', mini: 'directions-car', sedan: 'local-taxi', cab_pool: 'commute' } as const;
