import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { env } from '../env';

const masterKey = () => {
  const k = Buffer.from(env().KYC_MASTER_KEY, 'base64');
  if (k.length !== 32) throw new Error('KYC_MASTER_KEY must decode to 32 bytes');
  return k;
};

const MAGIC = Buffer.from('CRK1');

function gcmEncrypt(key: Buffer, plain: Buffer) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return { iv, tag: c.getAuthTag(), ct };
}

function gcmDecrypt(key: Buffer, iv: Buffer, tag: Buffer, ct: Buffer) {
  const d = createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]);
}

/**
 * Envelope encryption for KYC files: a random data key encrypts the file; the master key wraps the data key.
 * Layout: MAGIC(4) | wrapIv(12) | wrapTag(16) | wrappedKey(32) | iv(12) | tag(16) | ciphertext
 */
export function sealFile(plain: Buffer): Buffer {
  const dataKey = randomBytes(32);
  const wrap = gcmEncrypt(masterKey(), dataKey);
  const body = gcmEncrypt(dataKey, plain);
  return Buffer.concat([MAGIC, wrap.iv, wrap.tag, wrap.ct, body.iv, body.tag, body.ct]);
}

export function openFile(sealed: Buffer): Buffer {
  if (!sealed.subarray(0, 4).equals(MAGIC)) throw new Error('Not a sealed file');
  let o = 4;
  const take = (n: number) => { const b = sealed.subarray(o, o + n); o += n; return b; };
  const wIv = take(12), wTag = take(16), wKey = take(32), iv = take(12), tag = take(16);
  const dataKey = gcmDecrypt(masterKey(), wIv, wTag, wKey);
  return gcmDecrypt(dataKey, iv, tag, sealed.subarray(o));
}

export const sealString = (s: string) => sealFile(Buffer.from(s, 'utf8')).toString('base64');
export const openString = (b64: string) => openFile(Buffer.from(b64, 'base64')).toString('utf8');

/** HMAC for document numbers (duplicate detection without storing the number). */
export const piiHash = (value: string) => createHmac('sha256', env().PII_HASH_KEY).update(value.toUpperCase().replace(/\s/g, '')).digest('hex');

/** Keyed hash of a login code, bound to its challenge id, so a database copy alone cannot recover codes. */
export const otpHash = (challengeId: string, code: string) => createHmac('sha256', env().PII_HASH_KEY).update(`otp:${challengeId}:${code}`).digest('hex');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const randomDigits = (n: number) => randomInt(0, n);

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function humanCode(prefix: string, len = 6) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
  return `${prefix}-${s}`;
}

/* ---------- passwords (scrypt) ---------- */
export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const syntheticOnly = env().SYNTHETIC_DATA_ONLY;
  // Test hashes stay below Workers Free's CPU cap and are never accepted outside synthetic-only mode.
  const hash = scryptSync(pw, salt, 64, { N: syntheticOnly ? 128 : 16384, r: 8, p: 1 });
  return `${syntheticOnly ? 'scrypt-test' : 'scrypt'}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, saltB64, hashB64] = stored.split('$');
  const syntheticOnly = env().SYNTHETIC_DATA_ONLY;
  const cost = alg === 'scrypt' && !syntheticOnly ? 16384
    : alg === 'scrypt-test' && syntheticOnly ? 128
      : null;
  if (cost === null || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const got = scryptSync(pw, Buffer.from(saltB64, 'base64'), expected.length, { N: cost, r: 8, p: 1 });
  return timingSafeEqual(expected, got);
}

/* ---------- TOTP (RFC 6238, SHA-1, 30 s, 6 digits) ---------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string): Buffer {
  const clean = s.replace(/=+$/, '').toUpperCase();
  let bits = 0, value = 0; const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error('Invalid base32');
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export function totpAt(secretB32: string, timeMs: number): string {
  const counter = Math.floor(timeMs / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', base32Decode(secretB32)).update(buf).digest();
  const off = h[h.length - 1]! & 0xf;
  const code = ((h.readUInt32BE(off) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0');
  return code;
}

/** Accepts the current code and one step either side (clock drift). */
export function verifyTotp(secretB32: string, code: string, nowMs = Date.now()): boolean {
  return [-1, 0, 1].some((w) => {
    const c = totpAt(secretB32, nowMs + w * 30_000);
    return c.length === code.length && timingSafeEqual(Buffer.from(c), Buffer.from(code));
  });
}

export const newTotpSecret = () => base32Encode(randomBytes(20));
