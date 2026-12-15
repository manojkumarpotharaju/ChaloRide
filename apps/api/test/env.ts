import { inject } from 'vitest';

// Test environment. Uses a throwaway database created by global-setup.ts.
process.env.NODE_ENV = 'test';
const testDatabaseUrl = inject('testDatabaseUrl');
if (!testDatabaseUrl) throw new Error('Tests require the disposable database created by global-setup.ts');
process.env.DATABASE_URL = testDatabaseUrl;
process.env.AUTH_JWT_SECRET = 'test-secret-test-secret-test-secret-123456';
process.env.KYC_MASTER_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.PII_HASH_KEY = 'test-pii-hash-key-test-pii-hash-key-1234';
process.env.CRON_SECRET = 'test-cron-secret-123';
process.env.MAPS_PROVIDER = 'fixture';
process.env.PUSH_PROVIDER = 'mock';
process.env.STORAGE_PROVIDER = 'local';
process.env.STORAGE_DIR = '/tmp/chaloride-test-storage';
process.env.EMAIL_PROVIDER = 'mock';
