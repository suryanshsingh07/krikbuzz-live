import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query } from '../../db/client.js';
import { signToken, type AuthUser, type UserRole } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error.js';
import type { LoginInput, SignupInput } from './auth.schema.js';

const BCRYPT_ROUNDS = 10;

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  role: UserRole;
  muted_until: Date | null;
  banned: boolean;
}

function toPublicUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    mutedUntil: row.muted_until ? row.muted_until.toISOString() : null,
  };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signup(input: SignupInput): Promise<{ token: string; user: AuthUser }> {
  const email = input.email.trim().toLowerCase();
  const existing = await query<{ id: string }>('SELECT id FROM users WHERE email = $1 LIMIT 1', [
    email,
  ]);
  if (existing.rows.length > 0) {
    throw new AppError(409, 'Email is already registered', { code: 'EMAIL_EXISTS' });
  }

  const passwordHash = await hashPassword(input.password);
  const id = crypto.randomUUID();

  // Always force role = 'fan', never trusting client input.
  const result = await query<UserRow>(
    `INSERT INTO users (id, email, password_hash, name, role)
     VALUES ($1, $2, $3, $4, 'fan')
     RETURNING id, email, password_hash, name, role, muted_until, banned`,
    [id, email, passwordHash, input.name.trim()]
  );

  const user = toPublicUser(result.rows[0]!);
  const token = signToken(user);
  return { token, user };
}

export async function login(input: LoginInput): Promise<{ token: string; user: AuthUser }> {
  const email = input.email.trim().toLowerCase();
  const result = await query<UserRow>(
    `SELECT id, email, password_hash, name, role, muted_until, banned
     FROM users
     WHERE email = $1
     LIMIT 1`,
    [email]
  );

  const row = result.rows[0];
  if (!row) {
    throw new AppError(401, 'Invalid email or password', { code: 'INVALID_CREDENTIALS' });
  }

  const valid = await verifyPassword(input.password, row.password_hash);
  if (!valid) {
    throw new AppError(401, 'Invalid email or password', { code: 'INVALID_CREDENTIALS' });
  }

  if (row.banned) {
    throw new AppError(403, 'Account is banned', { code: 'USER_BANNED' });
  }

  const user = toPublicUser(row);
  const token = signToken(user);
  return { token, user };
}

export async function updateProfileName(userId: string, name: string): Promise<AuthUser> {
  const result = await query<UserRow>(
    `UPDATE users
     SET name = $2, updated_at = now()
     WHERE id = $1
     RETURNING id, email, password_hash, name, role, muted_until, banned`,
    [userId, name.trim()]
  );
  const row = result.rows[0];
  if (!row) {
    throw new AppError(404, 'User not found', { code: 'USER_NOT_FOUND' });
  }
  return toPublicUser(row);
}
