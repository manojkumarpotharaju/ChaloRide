import { useSyncExternalStore } from 'react';
import type { CityVehicleType } from '@chaloride/core';
import type { PlaceAddr, QuoteRes } from '@chaloride/shared';

/** In-memory booking draft shared by the route → choose → confirm screens. */
export interface Draft { pickup?: PlaceAddr; drop?: PlaceAddr; quote?: QuoteRes; vehicle?: CityVehicleType; coupon?: string }
let draft: Draft = {};
const subs = new Set<() => void>();
export const getDraft = () => draft;
export function setDraft(patch: Partial<Draft>) { draft = { ...draft, ...patch }; subs.forEach((s) => s()); }
export function resetDraft() { draft = {}; subs.forEach((s) => s()); }
export function useDraft(): Draft {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => draft, () => draft);
}
