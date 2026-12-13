/** All money is integer paise. 1 rupee = 100 paise. */
export type Paise = number;

export function assertPaise(v: number, label = 'amount'): Paise {
  if (!Number.isSafeInteger(v)) throw new Error(`${label} must be an integer number of paise`);
  return v;
}

/** Round half away from zero to an integer. */
export function roundHalfUp(v: number): number {
  return v < 0 ? -Math.round(-v) : Math.round(v);
}

/** amount × basisPoints / 10_000, rounded half-up to whole paise. */
export function applyBp(amount: Paise, bp: number): Paise {
  return roundHalfUp((amount * bp) / 10_000);
}

/** Round paise to the nearest whole rupee (half-up). */
export function roundToRupee(p: Paise): Paise {
  return roundHalfUp(p / 100) * 100;
}

/** Round paise up to the next multiple of `stepRupees` rupees. */
export function ceilToRupees(p: Paise, stepRupees: number): Paise {
  const step = stepRupees * 100;
  return Math.ceil(p / step) * step;
}

/** Round paise to the nearest multiple of `stepRupees` rupees (half-up). */
export function roundToRupees(p: Paise, stepRupees: number): Paise {
  const step = stepRupees * 100;
  return roundHalfUp(p / step) * step;
}

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** ₹1,250 or ₹145.50 */
export function formatINR(p: Paise): string {
  const sign = p < 0 ? '-' : '';
  const abs = Math.abs(p);
  const rupees = abs / 100;
  const text = abs % 100 === 0 ? inr.format(rupees) : rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${sign}₹${text}`;
}

export const rupees = (r: number): Paise => roundHalfUp(r * 100);
