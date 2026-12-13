/**
 * Outstation segments: a trip with stops 0..n has segments 0..n-1, segment i = stop i → stop i+1.
 * A booking from stop a to stop b (a < b) occupies segments a..b-1.
 * This mirrors the SQL in book_seats() and is used for UI previews and tests.
 */
export interface SegmentSeats { seq: number; seatsTotal: number; seatsBooked: number }

export function segmentRange(fromSeq: number, toSeq: number): number[] {
  if (!Number.isInteger(fromSeq) || !Number.isInteger(toSeq) || fromSeq < 0 || toSeq <= fromSeq)
    throw new Error('Pickup stop must come before the drop stop');
  return Array.from({ length: toSeq - fromSeq }, (_, i) => fromSeq + i);
}

export function seatsAvailable(segments: SegmentSeats[], fromSeq: number, toSeq: number): number {
  const range = new Set(segmentRange(fromSeq, toSeq));
  const used = segments.filter((s) => range.has(s.seq));
  if (used.length !== range.size) throw new Error('Unknown segment');
  return Math.min(...used.map((s) => s.seatsTotal - s.seatsBooked));
}

/** Pure version of the locking algorithm (without the locks): all-or-nothing. */
export function applyBooking(segments: SegmentSeats[], fromSeq: number, toSeq: number, seats: number): SegmentSeats[] {
  if (seats < 1) throw new Error('At least one seat');
  if (seatsAvailable(segments, fromSeq, toSeq) < seats) throw new Error('SEATS_UNAVAILABLE');
  const range = new Set(segmentRange(fromSeq, toSeq));
  return segments.map((s) => (range.has(s.seq) ? { ...s, seatsBooked: s.seatsBooked + seats } : s));
}

export function releaseBooking(segments: SegmentSeats[], fromSeq: number, toSeq: number, seats: number): SegmentSeats[] {
  const range = new Set(segmentRange(fromSeq, toSeq));
  return segments.map((s) => {
    if (!range.has(s.seq)) return s;
    if (s.seatsBooked < seats) throw new Error('Release exceeds booked seats');
    return { ...s, seatsBooked: s.seatsBooked - seats };
  });
}
