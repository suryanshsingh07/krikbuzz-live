import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { hasDatabaseConfig, query } from '../db/client.js';
import { AppError } from './error.js';

export type UserRole = 'fan' | 'admin' | 'superadmin';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  mutedUntil?: string | null;
  banned?: boolean;
}

export interface JwtPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  iat?: number;
  exp?: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(user: AuthUser): string {
  const payload: JwtPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
  return jwt.sign(payload, config.JWT_SECRET, {
    expiresIn: config.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, config.JWT_SECRET) as JwtPayload;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const [scheme, value] = header.split(' ');
  if (scheme !== 'Bearer' || !value || value.trim() === '') return null;
  return value.trim();
}

async function resolveUserFromPayload(payload: JwtPayload): Promise<AuthUser> {
  if (!hasDatabaseConfig()) {
    return {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
      role: payload.role,
    };
  }

  // Always read current role/ban/mute status from Postgres so demotions and bans apply immediately.
  const result = await query<{
    id: string;
    email: string;
    name: string;
    role: UserRole;
    muted_until: Date | null;
    banned: boolean;
  }>(
    `SELECT id, email, name, role, muted_until, banned FROM users WHERE id = $1 LIMIT 1`,
    [payload.sub]
  );

  const row = result.rows[0];
  if (!row) {
    throw new AppError(401, 'Invalid or expired token', { code: 'UNAUTHORIZED' });
  }
  if (row.banned) {
    throw new AppError(403, 'Account is banned', { code: 'USER_BANNED' });
  }

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    mutedUntil: row.muted_until ? row.muted_until.toISOString() : null,
    banned: row.banned,
  };
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    next(new AppError(401, 'Authentication required', { code: 'UNAUTHORIZED' }));
    return;
  }

  try {
    const payload = verifyToken(token);
    req.user = await resolveUserFromPayload(payload);
    next();
  } catch (err) {
    if (err instanceof AppError) {
      next(err);
      return;
    }
    next(new AppError(401, 'Invalid or expired token', { code: 'UNAUTHORIZED' }));
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    next();
    return;
  }

  try {
    const payload = verifyToken(token);
    req.user = await resolveUserFromPayload(payload);
  } catch {
    // Public endpoints keep working without auth when an optional token is stale.
  }
  next();
}
