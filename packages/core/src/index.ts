export * from './money';
export * from './fare';
export * from './stateMachines';
export * from './geo';
export * from './segments';
export * from './offers';

/** 4-digit ride/boarding PIN (brief fix 9). `rand` returns a uniform integer in [0, n). */
export function makePin(rand: (n: number) => number): string {
  return String(rand(10_000)).padStart(4, '0');
}

/** 6-digit login OTP (brief fix 9). */
export function makeOtp(rand: (n: number) => number): string {
  return String(rand(1_000_000)).padStart(6, '0');
}

/** Constant-time string compare for PINs/OTPs. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Indian mobile number → E.164 (+91XXXXXXXXXX) or null. */
export function normalizeIndianPhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? `+91${ten}` : null;
}

/** Registration plate normalisation: "ts 07 ab 1234" → "TS07AB1234". */
export function normalizePlate(input: string): string | null {
  const s = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/.test(s) || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(s) ? s : null;
}

export function formatPlate(p: string): string {
  const m = /^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/.exec(p);
  return m ? [m[1], m[2], m[3], m[4]].filter(Boolean).join(' ') : p;
}

export function maskPhone(e164: string): string {
  return e164.length > 6 ? `${e164.slice(0, 3)} ${'•'.repeat(5)} ${e164.slice(-4)}` : '••••';
}
