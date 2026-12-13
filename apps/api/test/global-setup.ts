import postgres from 'postgres';
import { migrate } from '../scripts/migrate';

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:54329/chaloride_test';
  const admin = postgres(url.replace('/chaloride_test', '/postgres'), { max: 1, onnotice: () => {} });
  await admin.unsafe('drop database if exists chaloride_test with (force)');
  await admin.unsafe('create database chaloride_test');
  await admin.end();
  await migrate(url, undefined, () => {});
}
