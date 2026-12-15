import { z } from 'zod';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(8787),
  DATABASE_URL: z.string().min(1),
  SYNTHETIC_DATA_ONLY: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  AUTH_JWT_SECRET: z.string().min(32, 'AUTH_JWT_SECRET must be at least 32 characters'),
  KYC_MASTER_KEY: z.string().min(40, 'KYC_MASTER_KEY: base64 of 32 random bytes (openssl rand -base64 32)'),
  PII_HASH_KEY: z.string().min(32),
  CRON_SECRET: z.string().min(16).optional(),
  PUBLIC_WEB_URL: z.string().url().default('http://localhost:3000'),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:3001'),
  MAPS_PROVIDER: z.enum(['osm', 'fixture']).default('osm'),
  MAPS_USER_AGENT: z.string().default('ChaloRide-beta/0.1 (closed beta)'),
  OTP_PROVIDER: z.enum(['beta_screen', 'console']).default('beta_screen'),
  EMAIL_PROVIDER: z.enum(['none', 'console', 'mock', 'gmail']).default('none'),
  EMAIL_FROM_NAME: z.string().default('ChaloRide'),
  GMAIL_USER: z.preprocess((v) => (v === '' ? undefined : v), z.string().email().optional()),
  GMAIL_APP_PASSWORD: z.preprocess((v) => (v === '' ? undefined : v), z.string().optional()),
  STORAGE_PROVIDER: z.enum(['local', 'supabase']).default('local'),
  STORAGE_DIR: z.string().default('./storage'),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_KYC_BUCKET: z.string().default('kyc'),
  PUSH_PROVIDER: z.enum(['expo', 'mock']).default('expo'),
  EXPO_ACCESS_TOKEN: z.string().optional(),
  SENTRY_DSN: z.string().optional(),
});

export type EnvT = z.infer<typeof Env>;

let cached: EnvT | null = null;
let runtimeOverrides: Record<string, string> = {};

export function setRuntimeEnvVars(values: Record<string, string>) {
  runtimeOverrides = values;
  cached = null;
}

export function env(): EnvT {
  if (!cached) {
    const parsed = Env.safeParse({ ...process.env, ...runtimeOverrides });
    if (!parsed.success) {
      const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
      throw new Error(`Invalid environment:\n${msg}`);
    }
    if (parsed.data.STORAGE_PROVIDER === 'supabase' && (!parsed.data.SUPABASE_URL || !parsed.data.SUPABASE_SERVICE_ROLE_KEY))
      throw new Error('STORAGE_PROVIDER=supabase needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
    if (parsed.data.NODE_ENV === 'production' && parsed.data.STORAGE_PROVIDER === 'local')
      throw new Error('Production cannot use local file storage (Vercel has a read-only file system). Set STORAGE_PROVIDER=supabase');
    if (parsed.data.EMAIL_PROVIDER === 'gmail' && (!parsed.data.GMAIL_USER || !parsed.data.GMAIL_APP_PASSWORD))
      throw new Error('EMAIL_PROVIDER=gmail needs GMAIL_USER and GMAIL_APP_PASSWORD');
    if (parsed.data.NODE_ENV === 'production' && !parsed.data.SYNTHETIC_DATA_ONLY && parsed.data.EMAIL_PROVIDER !== 'gmail')
      throw new Error('Real-user production requires email login codes (EMAIL_PROVIDER=gmail); the phone OTP providers are for testing only');
    if (parsed.data.SYNTHETIC_DATA_ONLY && parsed.data.EMAIL_PROVIDER === 'gmail')
      throw new Error('Synthetic-only mode must not send email: email addresses are real personal data');
    cached = parsed.data;
  }
  return cached;
}

/** Tests override env. */
export function setEnvForTests(e: Partial<EnvT>) {
  cached = { ...env(), ...e } as EnvT;
}
