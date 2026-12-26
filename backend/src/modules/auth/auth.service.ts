import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from '../../config.js';
import { query } from '../../db/client.js';
import { signToken, type AuthUser, type UserRole } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error.js';
import type {
  ChangePasswordInput,
  LoginInput,
  ResetPasswordInput,
  SignupInput,
} from './auth.schema.js';
import { sendPasswordResetEmail } from './mailer.js';

const BCRYPT_ROUNDS = 10;
const RESET_TTL_MINUTES = 30;

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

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

export async function changePassword(userId: string, input: ChangePasswordInput): Promise<void> {
  const result = await query<{ id: string; password_hash: string }>(
    'SELECT id, password_hash FROM users WHERE id = $1 LIMIT 1',
    [userId]
  );
  const row = result.rows[0];
  if (!row) {
    throw new AppError(404, 'User not found', { code: 'USER_NOT_FOUND' });
  }

  const valid = await verifyPassword(input.currentPassword, row.password_hash);
  if (!valid) {
    throw new AppError(400, 'Current password is incorrect', { code: 'WRONG_PASSWORD' });
  }

  if (input.currentPassword === input.newPassword) {
    throw new AppError(400, 'New password must be different from the current password', {
      code: 'SAME_PASSWORD',
    });
  }

  const newHash = await hashPassword(input.newPassword);
  await query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [
    userId,
    newHash,
  ]);
}

export async function requestPasswordReset(
  rawEmail: string
): Promise<{ ok: true; message: string }> {
  const email = rawEmail.trim().toLowerCase();
  const genericMessage =
    'If an account exists for this email, a one-time password reset link has been sent to your inbox.';

  const userRes = await query<{ id: string; name: string; email: string; banned: boolean }>(
    'SELECT id, name, email, banned FROM users WHERE email = $1 LIMIT 1',
    [email]
  );
  const user = userRes.rows[0];
  if (!user || user.banned) {
    return { ok: true, message: genericMessage };
  }

  // Invalidate any older unused reset tokens for this user so only the latest link works.
  await query(
    `UPDATE password_reset_tokens
     SET used_at = now()
     WHERE user_id = $1 AND used_at IS NULL`,
    [user.id]
  );

  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + RESET_TTL_MINUTES * 60_000);

  await query(
    `INSERT INTO password_reset_tokens (id, user_id, email, token_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [crypto.randomUUID(), user.id, email, tokenHash, expiresAt.toISOString()]
  );

  const baseUrl = config.FRONTEND_URL.replace(/\/+$/, '');
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}&email=${encodeURIComponent(email)}`;

  try {
    await sendPasswordResetEmail({
      to: email,
      name: user.name,
      resetUrl,
      expiresMinutes: RESET_TTL_MINUTES,
    });
  } catch (err) {
    console.error('[MAIL] Failed to send reset email:', err instanceof Error ? err.message : err);
  }

  return { ok: true, message: genericMessage };
}

export async function resetPasswordWithToken(input: ResetPasswordInput): Promise<void> {
  const email = input.email.trim().toLowerCase();
  const tokenHash = sha256(input.token.trim());

  // Atomically claim the one-time token for this exact email if unused and unexpired.
  const claimed = await query<{ user_id: string }>(
    `UPDATE password_reset_tokens
     SET used_at = now()
     WHERE token_hash = $1
       AND email = $2
       AND used_at IS NULL
       AND expires_at > now()
     RETURNING user_id`,
    [tokenHash, email]
  );

  const row = claimed.rows[0];
  if (!row) {
    throw new AppError(400, 'This reset link is invalid, expired, or has already been used.', {
      code: 'INVALID_RESET_TOKEN',
    });
  }

  const newHash = await hashPassword(input.newPassword);
  await query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [
    row.user_id,
    newHash,
  ]);

  // Also invalidate any remaining unused tokens for this user.
  await query(
    `UPDATE password_reset_tokens
     SET used_at = now()
     WHERE user_id = $1 AND used_at IS NULL`,
    [row.user_id]
  );
}
