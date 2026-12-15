import { randomBytes } from 'node:crypto';
import postgres from 'postgres';
import type { TestProject } from 'vitest/node';
import { migrate } from '../scripts/migrate';

declare module 'vitest' {
  export interface ProvidedContext {
    testDatabaseUrl: string;
  }
}

export default async function setup(project: TestProject) {
  const template = new URL(process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:54329/postgres');
  const name = `chaloride_test_${randomBytes(12).toString('hex')}`;
  const adminUrl = new URL(template);
  adminUrl.pathname = '/postgres';
  const testUrl = new URL(template);
  testUrl.pathname = `/${name}`;
  const admin = postgres(adminUrl.toString(), { max: 1, onnotice: () => {} });
  let created = false;
  const cleanup = async () => {
    try {
      if (created) await admin.unsafe(`drop database "${name}" with (force)`);
    } finally {
      await admin.end();
    }
  };
  try {
    await admin.unsafe(`create database "${name}"`);
    created = true;
    const probe = postgres(testUrl.toString(), { max: 1, onnotice: () => {} });
    try {
      const [row] = await probe`select current_database() as name`;
      if (row?.name !== name) throw new Error('Test database connection points to the wrong database');
    } finally {
      await probe.end();
    }
    await migrate(testUrl.toString(), undefined, () => {});
    project.provide('testDatabaseUrl', testUrl.toString());
    return cleanup;
  } catch (error) {
    try {
      await cleanup();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Test database setup and cleanup both failed');
    }
    throw error;
  }
}
