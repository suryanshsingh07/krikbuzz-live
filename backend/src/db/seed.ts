import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'node:url';
import { config } from '../config.js';
import { closeDb, query, runMigrations } from './client.js';

const BCRYPT_ROUNDS = 10;

async function seedPrivilegedUser(opts: {
  email: string;
  password: string;
  name: string;
  role: 'admin' | 'superadmin';
}): Promise<'created' | 'exists'> {
  const normalizedEmail = opts.email.trim().toLowerCase();

  // Superadmin is unique across the whole table via partial unique index.
  if (opts.role === 'superadmin') {
    const existingSuper = await query<{ id: string; email: string }>(
      `SELECT id, email FROM users WHERE role = 'superadmin' LIMIT 1`
    );
    if (existingSuper.rows.length > 0) {
      return 'exists';
    }
  }

  const existingByEmail = await query<{ id: string; role: string }>(
    `SELECT id, role FROM users WHERE email = $1 LIMIT 1`,
    [normalizedEmail]
  );
  if (existingByEmail.rows.length > 0) {
    return 'exists';
  }

  const passwordHash = await bcrypt.hash(opts.password, BCRYPT_ROUNDS);
  await query(
    `INSERT INTO users (id, email, password_hash, name, role)
     VALUES ($1, $2, $3, $4, $5)`,
    [crypto.randomUUID(), normalizedEmail, passwordHash, opts.name, opts.role]
  );
  return 'created';
}

export async function seedDemoMatch(): Promise<void> {
  await query(
    `INSERT INTO matches (id, title, team_a, team_b, status, starts_at, overs_limit, is_demo, seed)
     VALUES ('demo', 'Coastal Strikers vs Highland Rovers', 'Coastal Strikers', 'Highland Rovers', 'live', now(), 20, true, 202601)
     ON CONFLICT (id) DO NOTHING`
  );
}

export async function runSeed(): Promise<void> {
  if (config.SUPERADMIN_EMAIL && config.SUPERADMIN_PASSWORD) {
    const status = await seedPrivilegedUser({
      email: config.SUPERADMIN_EMAIL,
      password: config.SUPERADMIN_PASSWORD,
      name: config.SUPERADMIN_NAME,
      role: 'superadmin',
    });
    console.log(`[seed] superadmin: ${status}`);
  } else {
    console.warn('[seed] SUPERADMIN_EMAIL/SUPERADMIN_PASSWORD not set; skipping superadmin seed');
  }

  if (config.ADMIN_EMAIL && config.ADMIN_PASSWORD) {
    const status = await seedPrivilegedUser({
      email: config.ADMIN_EMAIL,
      password: config.ADMIN_PASSWORD,
      name: config.ADMIN_NAME,
      role: 'admin',
    });
    console.log(`[seed] admin: ${status}`);
  } else {
    console.warn('[seed] ADMIN_EMAIL/ADMIN_PASSWORD not set; skipping admin seed');
  }

  await seedDemoMatch();
  console.log('[seed] demo match ensured');
}

// Allow running directly: `npm run seed --workspace=backend`
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMigrations()
    .then((applied) => {
      if (applied.length > 0) console.log('[migrate] applied:', applied.join(', '));
      return runSeed();
    })
    .then(() => closeDb())
    .catch(async (err) => {
      console.error('[seed] failed:', err);
      await closeDb();
      process.exit(1);
    });
}
