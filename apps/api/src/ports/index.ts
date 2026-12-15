import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../env';

/* ---------------- OTP delivery ---------------- */
export interface OtpSender {
  /** Returns the code to show on screen only in closed-beta mode. Never returns it when real SMS is used. */
  deliver(phone: string, code: string, opts: { showOnScreen: boolean }): Promise<{ screenCode?: string }>;
}
const betaScreenOtp: OtpSender = {
  async deliver(_phone, code, { showOnScreen }) {
    if (!showOnScreen) throw new Error('No SMS provider configured. Turn on the beta_show_otp flag or connect an SMS provider.');
    return { screenCode: code };
  },
};
const consoleOtp: OtpSender = {
  async deliver(phone, code) {
    console.info(`[otp] ${phone.slice(0, 5)}***** code ${code}`);
    return {};
  },
};
export const otpSender = (): OtpSender => (env().OTP_PROVIDER === 'console' ? consoleOtp : betaScreenOtp);

/* ---------------- Email delivery (login codes) ---------------- */
export interface EmailMessage { to: string; subject: string; text: string }
export interface EmailSender {
  send(msg: EmailMessage): Promise<void>;
}
/** Messages captured by the `mock` provider (tests only). */
export const mockOutbox: EmailMessage[] = [];
const mockEmail: EmailSender = { async send(msg) { mockOutbox.push(msg); } };
const consoleEmail: EmailSender = {
  async send(msg) {
    const [local, domain] = msg.to.split('@');
    console.info(`[email] to ${local!.slice(0, 2)}***@${domain} | ${msg.subject}\n${msg.text}`);
  },
};
/** Gmail SMTP with an app password (free, ~500 messages/day). Needs a Node host: SMTP is not used on Workers. */
const gmailEmail: EmailSender = {
  async send(msg) {
    const { createTransport } = await import('nodemailer');
    const e = env();
    const transport = createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: e.GMAIL_USER!, pass: e.GMAIL_APP_PASSWORD! } });
    await transport.sendMail({ from: { name: e.EMAIL_FROM_NAME, address: e.GMAIL_USER! }, to: msg.to, subject: msg.subject, text: msg.text });
  },
};
export const emailSender = (): EmailSender | null => {
  switch (env().EMAIL_PROVIDER) {
    case 'gmail': return gmailEmail;
    case 'console': return consoleEmail;
    case 'mock': return mockEmail;
    default: return null;
  }
};

/* ---------------- Object storage (KYC files are already encrypted before they get here) ---------------- */
export interface Storage {
  put(key: string, data: Buffer, mime: string): Promise<void>;
  get(key: string): Promise<Buffer>;
}
const localStorage: Storage = {
  async put(key, data) {
    const file = path.resolve(env().STORAGE_DIR, key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
  },
  async get(key) {
    return readFile(path.resolve(env().STORAGE_DIR, key));
  },
};
const supabaseStorage: Storage = {
  async put(key, data) {
    const e = env();
    const res = await fetch(`${e.SUPABASE_URL}/storage/v1/object/${e.SUPABASE_KYC_BUCKET}/${key}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${e.SUPABASE_SERVICE_ROLE_KEY}`, apikey: e.SUPABASE_SERVICE_ROLE_KEY!, 'Content-Type': 'application/octet-stream', 'x-upsert': 'true' },
      body: new Uint8Array(data),
    });
    if (!res.ok) throw new Error(`Storage upload failed (${res.status})`);
  },
  async get(key) {
    const e = env();
    const res = await fetch(`${e.SUPABASE_URL}/storage/v1/object/authenticated/${e.SUPABASE_KYC_BUCKET}/${key}`, {
      headers: { Authorization: `Bearer ${e.SUPABASE_SERVICE_ROLE_KEY}`, apikey: e.SUPABASE_SERVICE_ROLE_KEY! },
    });
    if (!res.ok) throw new Error(`Storage download failed (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  },
};
export const storage = (): Storage => (env().STORAGE_PROVIDER === 'supabase' ? supabaseStorage : localStorage);

/* ---------------- Push (Expo push service is free) ---------------- */
export interface PushMessage { to: string; title: string; body: string; data?: Record<string, unknown>; priority?: 'default' | 'high'; sound?: 'default' | null }
export interface PushSender { send(messages: PushMessage[]): Promise<void> }
export const sentPushes: PushMessage[] = [];
const mockPush: PushSender = { async send(m) { sentPushes.push(...m); } };
const expoPush: PushSender = {
  async send(messages) {
    for (let i = 0; i < messages.length; i += 100) {
      const chunk = messages.slice(i, i + 100);
      try {
        await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(env().EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${env().EXPO_ACCESS_TOKEN}` } : {}) },
          body: JSON.stringify(chunk.map((m) => ({ ...m, sound: m.sound === undefined ? 'default' : m.sound, channelId: 'default' }))),
          signal: AbortSignal.timeout(5000),
        });
      } catch (err) {
        console.warn('[push] send failed', (err as Error).message);
      }
    }
  },
};
export const pushSender = (): PushSender => (env().PUSH_PROVIDER === 'mock' ? mockPush : expoPush);

/* ---------------- KYC checks (mock until a vendor is chosen, Q-3) ---------------- */
export interface KycChecker {
  /** Format/plausibility check of an ID number. Real vendors would verify against government sources. */
  checkNumber(docType: string, number: string): { ok: boolean; masked: string; reason?: string };
}
const FORMATS: Record<string, RegExp> = {
  pan: /^[A-Z]{5}[0-9]{4}[A-Z]$/,
  driving_licence: /^[A-Z]{2}[0-9]{2}[0-9A-Z]{9,13}$/,
  vehicle_rc: /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{1,4}$/,
};
export const mockKyc: KycChecker = {
  checkNumber(docType, raw) {
    const n = raw.toUpperCase().replace(/[\s-]/g, '');
    if (/^\d{12}$/.test(n)) return { ok: false, masked: '', reason: 'Aadhaar numbers are not accepted' };
    const fmt = FORMATS[docType];
    if (fmt && !fmt.test(n)) return { ok: false, masked: '', reason: 'Number format looks wrong' };
    const masked = n.length <= 4 ? '••••' : `${'•'.repeat(Math.max(0, n.length - 4))}${n.slice(-4)}`;
    return { ok: true, masked };
  },
};
