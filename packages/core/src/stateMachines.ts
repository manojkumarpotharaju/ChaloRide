/** Single source of truth for every lifecycle. The DB trigger tables are checked against these in tests. */

export type Machine<S extends string, E extends string> = {
  name: string;
  terminal: readonly S[];
  transitions: Readonly<Record<E, Readonly<{ from: readonly S[]; to: S }>>>;
};

export class TransitionError extends Error {
  constructor(public readonly machine: string, public readonly from: string, public readonly event: string) {
    super(`${machine}: event "${event}" is not allowed from state "${from}"`);
  }
}

export function nextState<S extends string, E extends string>(m: Machine<S, E>, from: S, event: E): S {
  const t = m.transitions[event];
  if (!t || !t.from.includes(from)) throw new TransitionError(m.name, from, event);
  return t.to;
}

export function canTransition<S extends string, E extends string>(m: Machine<S, E>, from: S, event: E): boolean {
  const t = m.transitions[event];
  return !!t && t.from.includes(from);
}

/** Flattened (from, to) pairs — what the DB trigger allows. */
export function allowedPairs<S extends string, E extends string>(m: Machine<S, E>): Array<[S, S]> {
  const set = new Map<string, [S, S]>();
  for (const t of Object.values(m.transitions) as Array<{ from: readonly S[]; to: S }>)
    for (const f of t.from) set.set(`${f}>${t.to}`, [f, t.to]);
  return [...set.values()].sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]));
}

/* ---------- City ride ---------- */
export const RIDE_STATES = [
  'REQUESTED', 'SEARCHING', 'PAYMENT_FAILED', 'NO_DRIVERS', 'DRIVER_ASSIGNED', 'DRIVER_ARRIVED',
  'IN_PROGRESS', 'COMPLETED', 'CANCELLED_BY_PASSENGER', 'CANCELLED_BY_ADMIN',
] as const;
export type RideState = (typeof RIDE_STATES)[number];
export type RideEvent =
  | 'payment_captured' | 'cash_confirmed' | 'payment_failed' | 'retry_payment' | 'driver_accept'
  | 'search_exhausted' | 'driver_arrived' | 'start_with_pin' | 'complete' | 'admin_end'
  | 'driver_cancel' | 'passenger_cancel' | 'admin_cancel';

const RIDE_ACTIVE: RideState[] = ['REQUESTED', 'SEARCHING', 'PAYMENT_FAILED', 'DRIVER_ASSIGNED', 'DRIVER_ARRIVED', 'IN_PROGRESS'];

export const rideMachine: Machine<RideState, RideEvent> = {
  name: 'ride',
  terminal: ['NO_DRIVERS', 'COMPLETED', 'CANCELLED_BY_PASSENGER', 'CANCELLED_BY_ADMIN'],
  transitions: {
    payment_captured: { from: ['REQUESTED'], to: 'SEARCHING' },
    cash_confirmed: { from: ['REQUESTED'], to: 'SEARCHING' },
    payment_failed: { from: ['REQUESTED'], to: 'PAYMENT_FAILED' },
    retry_payment: { from: ['PAYMENT_FAILED'], to: 'REQUESTED' },
    driver_accept: { from: ['SEARCHING'], to: 'DRIVER_ASSIGNED' },
    search_exhausted: { from: ['SEARCHING'], to: 'NO_DRIVERS' },
    driver_arrived: { from: ['DRIVER_ASSIGNED'], to: 'DRIVER_ARRIVED' },
    start_with_pin: { from: ['DRIVER_ARRIVED'], to: 'IN_PROGRESS' },
    complete: { from: ['IN_PROGRESS'], to: 'COMPLETED' },
    admin_end: { from: ['IN_PROGRESS'], to: 'COMPLETED' },
    driver_cancel: { from: ['DRIVER_ASSIGNED', 'DRIVER_ARRIVED'], to: 'SEARCHING' },
    passenger_cancel: { from: ['REQUESTED', 'SEARCHING', 'PAYMENT_FAILED', 'DRIVER_ASSIGNED', 'DRIVER_ARRIVED'], to: 'CANCELLED_BY_PASSENGER' },
    admin_cancel: { from: RIDE_ACTIVE, to: 'CANCELLED_BY_ADMIN' },
  },
};

export const isRideActive = (s: RideState) => RIDE_ACTIVE.includes(s);

/* ---------- Outstation trip ---------- */
export const TRIP_STATES = ['PUBLISHED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED_BY_DRIVER', 'CANCELLED_BY_ADMIN'] as const;
export type TripState = (typeof TRIP_STATES)[number];
export type TripEvent = 'start' | 'complete' | 'driver_cancel' | 'admin_cancel';
export const tripMachine: Machine<TripState, TripEvent> = {
  name: 'trip',
  terminal: ['COMPLETED', 'CANCELLED_BY_DRIVER', 'CANCELLED_BY_ADMIN'],
  transitions: {
    start: { from: ['PUBLISHED'], to: 'IN_PROGRESS' },
    complete: { from: ['IN_PROGRESS'], to: 'COMPLETED' },
    driver_cancel: { from: ['PUBLISHED'], to: 'CANCELLED_BY_DRIVER' },
    admin_cancel: { from: ['PUBLISHED', 'IN_PROGRESS'], to: 'CANCELLED_BY_ADMIN' },
  },
};

/* ---------- Outstation booking ---------- */
export const BOOKING_STATES = [
  'REQUESTED', 'CONFIRMED', 'DECLINED', 'EXPIRED', 'BOARDED', 'DROPPED',
  'CANCELLED_BY_PASSENGER', 'CANCELLED_BY_DRIVER', 'NO_SHOW',
] as const;
export type BookingState = (typeof BOOKING_STATES)[number];
export type BookingEvent = 'accept' | 'decline' | 'expire' | 'passenger_cancel' | 'driver_cancel' | 'board' | 'drop' | 'no_show';
export const bookingMachine: Machine<BookingState, BookingEvent> = {
  name: 'booking',
  terminal: ['DECLINED', 'EXPIRED', 'DROPPED', 'CANCELLED_BY_PASSENGER', 'CANCELLED_BY_DRIVER', 'NO_SHOW'],
  transitions: {
    accept: { from: ['REQUESTED'], to: 'CONFIRMED' },
    decline: { from: ['REQUESTED'], to: 'DECLINED' },
    expire: { from: ['REQUESTED'], to: 'EXPIRED' },
    passenger_cancel: { from: ['REQUESTED', 'CONFIRMED'], to: 'CANCELLED_BY_PASSENGER' },
    driver_cancel: { from: ['CONFIRMED'], to: 'CANCELLED_BY_DRIVER' },
    board: { from: ['CONFIRMED'], to: 'BOARDED' },
    drop: { from: ['BOARDED'], to: 'DROPPED' },
    no_show: { from: ['CONFIRMED'], to: 'NO_SHOW' },
  },
};

/** Bookings in these states hold seats. */
export const SEAT_HOLDING_BOOKING_STATES: readonly BookingState[] = ['REQUESTED', 'CONFIRMED', 'BOARDED'];
