/**
 * Creates (or resets) an admin with password + authenticator (TOTP).
 * Usage: pnpm admin:create --email you@example.com --name "Your Name" --password 'long password' [--role super_admin]
 * Prints a secret to add to Google Authenticator / Microsoft Authenticator / 2FAS.
 */
import { closeDb, db } from '../src/db';
import { hashPassword, newTotpSecret, sealString } from '../src/lib/crypto';

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const email = arg('email')?.toLowerCase();
const name = arg('name') ?? 'Super Admin';
const password = arg('password');
const role = arg('role') ?? 'super_admin';
if (!email || !password || password.length < 12) {
  console.error('Usage: pnpm admin:create --email you@example.com --name "Your Name" --password "at least 12 characters"');
  process.exit(1);
}
const secret = newTotpSecret();
await db()`insert into admin_users (email, full_name, password_hash, totp_secret_enc, role) values (${email}, ${name}, ${hashPassword(password)}, ${sealString(secret)}, ${role})
           on conflict (email) do update set password_hash = excluded.password_hash, totp_secret_enc = excluded.totp_secret_enc, role = excluded.role, status = 'active'`;
await db()`insert into audit_log (actor_type, action, entity, entity_id) values ('system', 'admin.bootstrap', 'admin_user', ${email})`;
console.info(`\nAdmin ready: ${email} (${role})`);
console.info(`Authenticator secret: ${secret}`);
console.info(`Or open this on your phone: otpauth://totp/ChaloRide%20Admin:${encodeURIComponent(email)}?secret=${secret}&issuer=ChaloRide\n`);
await closeDb();
